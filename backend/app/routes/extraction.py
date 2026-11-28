from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import AuditLog, DocumentPage, ExtractedItem, User
from app.schemas.documents import ExtractedItemOut
from app.services.extraction_service import compute_overall_confidence, extract_document_information
from app.services.llm_service import LLMConfigurationError, LLMProviderError
from app.utils.security import get_authorized_document, get_current_user

router = APIRouter(prefix="/api/documents", tags=["Information Extraction"])


@router.post("/{document_id}/extract", response_model=list[ExtractedItemOut])
def extract_information(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    if doc.status != "Completed":
        raise HTTPException(
            status_code=400,
            detail=f"Document is currently '{doc.status}'. Wait until processing completes before extracting.",
        )

    pages = (
        db.query(DocumentPage)
        .filter(DocumentPage.document_id == doc.id)
        .order_by(DocumentPage.page_number)
        .all()
    )
    if not pages:
        raise HTTPException(status_code=400, detail="No extracted pages available for this document.")

    try:
        items_data = extract_document_information(doc, pages)
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    db.query(ExtractedItem).filter(ExtractedItem.document_id == doc.id).delete()
    created: list[ExtractedItem] = []
    for entry in items_data:
        item = ExtractedItem(
            document_id=doc.id,
            category=entry["category"],
            label=entry["label"],
            value=entry["value"],
            source_page=entry["source_page"],
            supporting_text=entry["supporting_text"],
            confidence=entry["confidence"],
        )
        db.add(item)
        created.append(item)

    doc.overall_confidence = compute_overall_confidence(items_data)
    db.add(
        AuditLog(
            user_id=current_user.id,
            document_id=doc.id,
            action="INFORMATION_EXTRACTED",
            detail=f"Extracted {len(created)} items from {doc.original_filename} (avg confidence {doc.overall_confidence}%)",
        )
    )
    db.commit()
    for item in created:
        db.refresh(item)

    return [ExtractedItemOut.model_validate(i) for i in created]
