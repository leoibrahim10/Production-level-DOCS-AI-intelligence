from __future__ import annotations

import time
from pathlib import Path
from typing import List

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import SessionLocal, get_db
from app.models.db_models import AuditLog, Document, DocumentChunk, DocumentPage, User
from app.schemas.documents import DocumentListItem
from app.services.chunking import chunk_pages
from app.services.document_parser import parse_document
from app.services.events import event_broker
from app.services.vector_store import vector_store
from app.utils.security import ensure_safe_path, get_current_user, sanitize_filename

router = APIRouter(prefix="/api/documents", tags=["Upload"])

ALLOWED_EXTENSIONS = {".pdf": "pdf", ".docx": "docx", ".txt": "txt"}
ALLOWED_MIMES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "txt": "text/plain",
}


def _process_document_pipeline(document_id: str, user_id: str) -> None:
    db = SessionLocal()
    start = time.perf_counter()
    try:
        doc = db.query(Document).filter(Document.id == document_id).first()
        if not doc:
            return

        # Step 1: Extracting
        doc.status = "Extracting"
        doc.progress = 35
        db.commit()
        event_broker.publish_sync(
            user_id,
            "document_status",
            {"document_id": doc.id, "status": "Extracting", "progress": 35, "filename": doc.original_filename},
        )

        parsed = parse_document(Path(doc.file_path), doc.file_type)

        db.query(DocumentPage).filter(DocumentPage.document_id == doc.id).delete()
        for page in parsed.pages:
            db.add(
                DocumentPage(
                    document_id=doc.id,
                    page_number=page.page_number,
                    heading=page.heading,
                    text_content=page.text_content,
                    word_count=page.word_count,
                    ocr_used=page.ocr_used,
                )
            )

        doc.page_count = parsed.page_count
        doc.word_count = parsed.word_count
        doc.char_count = parsed.char_count
        doc.ocr_used = parsed.ocr_used
        doc.doc_metadata = parsed.metadata
        doc.status = "Indexing"
        doc.progress = 70
        db.commit()
        event_broker.publish_sync(
            user_id,
            "document_status",
            {"document_id": doc.id, "status": "Indexing", "progress": 70, "filename": doc.original_filename},
        )

        # Step 2: Chunking & FAISS Embeddings
        chunks = chunk_pages(parsed.pages)
        db.query(DocumentChunk).filter(DocumentChunk.document_id == doc.id).delete()
        for c in chunks:
            db.add(
                DocumentChunk(
                    document_id=doc.id,
                    chunk_index=c.chunk_index,
                    page_number=c.page_number,
                    section_heading=c.section_heading,
                    text_content=c.text_content,
                    faiss_vector_id=c.chunk_index,
                )
            )

        indexed_count = vector_store.index_document(doc.id, chunks)
        doc.chunk_count = indexed_count
        doc.status = "Completed"
        doc.progress = 100
        doc.overall_confidence = 88
        doc.processing_time_ms = int((time.perf_counter() - start) * 1000)
        db.add(
            AuditLog(
                user_id=user_id,
                document_id=doc.id,
                action="DOCUMENT_INDEXED",
                detail=f"Extracted {doc.page_count} pages, indexed {indexed_count} chunks in {doc.processing_time_ms}ms",
            )
        )
        db.commit()

        event_broker.publish_sync(
            user_id,
            "document_status",
            {
                "document_id": doc.id,
                "status": "Completed",
                "progress": 100,
                "page_count": doc.page_count,
                "chunk_count": doc.chunk_count,
                "filename": doc.original_filename,
            },
        )
    except Exception as exc:
        db.rollback()
        doc = db.query(Document).filter(Document.id == document_id).first()
        if doc:
            doc.status = "Failed"
            doc.progress = 0
            doc.error_message = str(exc)
            doc.processing_time_ms = int((time.perf_counter() - start) * 1000)
            db.commit()
            event_broker.publish_sync(
                user_id,
                "document_status",
                {
                    "document_id": doc.id,
                    "status": "Failed",
                    "progress": 0,
                    "error": str(exc),
                    "filename": doc.original_filename,
                },
            )
    finally:
        db.close()


@router.post("/upload", response_model=List[DocumentListItem], status_code=status.HTTP_201_CREATED)
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not files:
        raise HTTPException(status_code=400, detail="No files provided for upload.")

    settings = get_settings()
    created_docs: List[Document] = []

    for upload in files:
        original_name = upload.filename or "untitled"
        ext = Path(original_name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file type '{ext}' for '{original_name}'. Allowed formats: PDF, DOCX, TXT.",
            )

        content = await upload.read()
        if len(content) == 0:
            raise HTTPException(status_code=400, detail=f"File '{original_name}' is empty.")
        if len(content) > settings.max_file_size_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File '{original_name}' exceeds {settings.MAX_FILE_SIZE_MB} MB limit.",
            )

        file_type = ALLOWED_EXTENSIONS[ext]
        stored_name = sanitize_filename(original_name)
        target_path = ensure_safe_path(settings.UPLOAD_DIR, Path(settings.UPLOAD_DIR) / stored_name)
        target_path.write_bytes(content)

        doc = Document(
            owner_id=current_user.id,
            original_filename=Path(original_name).name,
            stored_filename=stored_name,
            file_path=str(target_path),
            file_type=file_type,
            file_size=len(content),
            mime_type=ALLOWED_MIMES[file_type],
            status="Uploading",
            progress=15,
        )
        db.add(doc)
        db.flush()
        db.add(
            AuditLog(
                user_id=current_user.id,
                document_id=doc.id,
                action="DOCUMENT_UPLOADED",
                detail=f"Uploaded {doc.original_filename} ({doc.file_size} bytes)",
            )
        )
        created_docs.append(doc)

    db.commit()

    for doc in created_docs:
        db.refresh(doc)
        await event_broker.publish(
            current_user.id,
            "document_status",
            {"document_id": doc.id, "status": "Uploading", "progress": 15, "filename": doc.original_filename},
        )
        background_tasks.add_task(_process_document_pipeline, doc.id, current_user.id)

    return [DocumentListItem.model_validate(d) for d in created_docs]
