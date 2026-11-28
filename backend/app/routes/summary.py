from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import AuditLog, DocumentPage, DocumentSummary, User
from app.schemas.documents import SummaryOut
from app.services.extraction_service import generate_document_summary
from app.services.llm_service import LLMConfigurationError, LLMProviderError
from app.utils.security import get_authorized_document, get_current_user

router = APIRouter(prefix="/api/documents", tags=["Summarization"])


@router.post("/{document_id}/summarize", response_model=SummaryOut)
def summarize_document(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    if doc.status != "Completed":
        raise HTTPException(
            status_code=400,
            detail=f"Document is currently '{doc.status}'. Wait until processing completes before summarizing.",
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
        result = generate_document_summary(doc, pages)
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    summary = DocumentSummary(
        document_id=doc.id,
        provider=result["provider"],
        model_name=result["model_name"],
        overview=result["overview"],
        main_objective=result["main_objective"],
        important_points=result["important_points"],
        key_findings=result["key_findings"],
        important_dates_and_amounts=result["important_dates_and_amounts"],
        important_clauses_or_conditions=result["important_clauses_or_conditions"],
        final_conclusion=result["final_conclusion"],
    )
    db.add(summary)
    db.add(
        AuditLog(
            user_id=current_user.id,
            document_id=doc.id,
            action="SUMMARY_GENERATED",
            detail=f"Generated structured summary for {doc.original_filename}",
        )
    )
    db.commit()
    db.refresh(summary)
    return SummaryOut.model_validate(summary)
