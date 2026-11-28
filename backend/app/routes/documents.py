from __future__ import annotations

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.db_models import (
    AuditLog,
    ChatMessage,
    ChatSession,
    Document,
    DocumentComparison,
    DocumentSummary,
    ExtractedItem,
    User,
)
from app.schemas.documents import DocumentDetailOut, DocumentListItem, ExtractedItemOut, SummaryOut
from app.services.vector_store import vector_store
from app.utils.security import ensure_safe_path, get_authorized_document, get_current_user

router = APIRouter(prefix="/api/documents", tags=["Documents"])


class ReviewStatusUpdate(BaseModel):
    review_status: str


@router.get("/dashboard/stats")
def get_dashboard_stats(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    doc_q = db.query(Document)
    if current_user.role != "admin":
        doc_q = doc_q.filter(Document.owner_id == current_user.id)

    total_docs = doc_q.count()
    completed_docs = doc_q.filter(Document.status == "Completed").count()
    processing_docs = doc_q.filter(Document.status.in_(["Uploading", "Extracting", "Indexing"])).count()
    failed_docs = doc_q.filter(Document.status == "Failed").count()
    needs_review_count = doc_q.filter(Document.review_status == "Needs review", Document.status == "Completed").count()

    msg_q = (
        db.query(func.count(ChatMessage.id))
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .filter(ChatMessage.role == "user")
    )
    if current_user.role != "admin":
        msg_q = msg_q.filter(ChatSession.user_id == current_user.id)
    total_questions = msg_q.scalar() or 0

    comp_q = db.query(func.count(DocumentComparison.id))
    if current_user.role != "admin":
        comp_q = comp_q.filter(DocumentComparison.user_id == current_user.id)
    total_comparisons = comp_q.scalar() or 0

    logs_q = db.query(AuditLog).order_by(AuditLog.created_at.desc())
    if current_user.role != "admin":
        logs_q = logs_q.filter(AuditLog.user_id == current_user.id)
    recent_activity = [
        {
            "id": log.id,
            "action": log.action,
            "detail": log.detail,
            "document_id": log.document_id,
            "created_at": log.created_at.isoformat(),
        }
        for log in logs_q.limit(12).all()
    ]

    recent_docs = [
        DocumentListItem.model_validate(d)
        for d in doc_q.order_by(Document.created_at.desc()).limit(8).all()
    ]

    return {
        "total_documents": total_docs,
        "processed_documents": completed_docs,
        "processing_documents": processing_docs,
        "failed_documents": failed_docs,
        "needs_review_count": needs_review_count,
        "total_questions_asked": total_questions,
        "total_comparisons": total_comparisons,
        "recent_documents": recent_docs,
        "recent_activity": recent_activity,
    }


@router.get("", response_model=list[DocumentListItem])
def list_documents(
    status_filter: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Document)
    if current_user.role != "admin":
        q = q.filter(Document.owner_id == current_user.id)
    if status_filter:
        q = q.filter(Document.status == status_filter)
    if search:
        q = q.filter(Document.original_filename.ilike(f"%{search.strip()}%"))
    docs = q.order_by(Document.created_at.desc()).all()
    return [DocumentListItem.model_validate(d) for d in docs]


@router.get("/{document_id}", response_model=DocumentDetailOut)
def get_document_detail(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    latest_summary = (
        db.query(DocumentSummary)
        .filter(DocumentSummary.document_id == doc.id)
        .order_by(DocumentSummary.created_at.desc())
        .first()
    )
    items = (
        db.query(ExtractedItem)
        .filter(ExtractedItem.document_id == doc.id)
        .order_by(ExtractedItem.category, ExtractedItem.source_page)
        .all()
    )

    detail = DocumentDetailOut.model_validate(doc)
    detail.latest_summary = SummaryOut.model_validate(latest_summary) if latest_summary else None
    detail.extracted_items = [ExtractedItemOut.model_validate(i) for i in items]
    return detail


@router.get("/{document_id}/status")
def get_document_status(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    return {
        "document_id": doc.id,
        "filename": doc.original_filename,
        "status": doc.status,
        "progress": doc.progress,
        "error_message": doc.error_message,
        "page_count": doc.page_count,
        "chunk_count": doc.chunk_count,
        "updated_at": doc.updated_at.isoformat(),
    }


@router.get("/{document_id}/file")
def download_or_preview_file(
    document_id: str,
    download: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    settings = get_settings()
    safe_path = ensure_safe_path(settings.UPLOAD_DIR, doc.file_path)
    if not safe_path.exists():
        raise HTTPException(status_code=404, detail="Stored document file not found.")
    disposition = "attachment" if download else "inline"
    return FileResponse(
        path=str(safe_path),
        media_type=doc.mime_type,
        headers={"Content-Disposition": f'{disposition}; filename="{doc.original_filename}"'},
    )


@router.get("/{document_id}/page/{page_number}/render")
def render_pdf_page_image(
    document_id: str,
    page_number: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Render a PDF page cleanly to PNG via PyMuPDF for pixel-crisp previewing."""
    doc = get_authorized_document(document_id, current_user, db)
    if doc.file_type != "pdf":
        raise HTTPException(status_code=400, detail="Page image rendering is only available for PDF files.")

    settings = get_settings()
    safe_path = ensure_safe_path(settings.UPLOAD_DIR, doc.file_path)
    if not safe_path.exists():
        raise HTTPException(status_code=404, detail="Document file not found.")

    import fitz

    pdf = fitz.open(str(safe_path))
    try:
        if page_number < 1 or page_number > len(pdf):
            raise HTTPException(status_code=404, detail="Page number out of range.")
        page = pdf[page_number - 1]
        pix = page.get_pixmap(dpi=150)
        img_bytes = pix.tobytes("png")
    finally:
        pdf.close()

    return Response(content=img_bytes, media_type="image/png")


@router.patch("/{document_id}/review")
def update_review_status(
    document_id: str,
    payload: ReviewStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.review_status not in ("Needs review", "Approved"):
        raise HTTPException(status_code=400, detail="Invalid review_status.")
    doc = get_authorized_document(document_id, current_user, db)
    doc.review_status = payload.review_status
    db.add(
        AuditLog(
            user_id=current_user.id,
            document_id=doc.id,
            action="REVIEW_UPDATED",
            detail=f"Marked '{doc.original_filename}' as {payload.review_status}",
        )
    )
    db.commit()
    return {"document_id": doc.id, "review_status": doc.review_status}


@router.delete("/{document_id}")
def delete_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    settings = get_settings()
    try:
        safe_path = ensure_safe_path(settings.UPLOAD_DIR, doc.file_path)
        if safe_path.exists():
            safe_path.unlink()
    except Exception:
        pass

    vector_store.delete_document(doc.id)
    filename = doc.original_filename
    db.delete(doc)
    db.add(
        AuditLog(
            user_id=current_user.id,
            document_id=document_id,
            action="DOCUMENT_DELETED",
            detail=f"Deleted {filename}",
        )
    )
    db.commit()
    return {"deleted": True, "document_id": document_id}
