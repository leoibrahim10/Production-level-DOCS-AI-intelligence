from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import AuditLog, DocumentComparison, DocumentPage, User
from app.schemas.documents import CompareRequest
from app.services.comparison_service import compare_documents
from app.services.llm_service import LLMConfigurationError, LLMProviderError
from app.utils.security import get_authorized_document, get_current_user

router = APIRouter(prefix="/api/documents", tags=["Comparison"])


@router.post("/compare")
def compare_two_documents(
    payload: CompareRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.doc_a_id == payload.doc_b_id:
        raise HTTPException(status_code=400, detail="Please select two different documents to compare.")

    doc_a = get_authorized_document(payload.doc_a_id, current_user, db)
    doc_b = get_authorized_document(payload.doc_b_id, current_user, db)

    if doc_a.status != "Completed" or doc_b.status != "Completed":
        raise HTTPException(status_code=400, detail="Both documents must finish processing before comparison.")

    pages_a = (
        db.query(DocumentPage)
        .filter(DocumentPage.document_id == doc_a.id)
        .order_by(DocumentPage.page_number)
        .all()
    )
    pages_b = (
        db.query(DocumentPage)
        .filter(DocumentPage.document_id == doc_b.id)
        .order_by(DocumentPage.page_number)
        .all()
    )

    try:
        result = compare_documents(doc_a, pages_a, doc_b, pages_b)
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    comp = DocumentComparison(
        user_id=current_user.id,
        doc_a_id=doc_a.id,
        doc_b_id=doc_b.id,
        result=result,
    )
    db.add(comp)
    db.add(
        AuditLog(
            user_id=current_user.id,
            action="DOCUMENTS_COMPARED",
            detail=f"Compared {doc_a.original_filename} vs {doc_b.original_filename}",
        )
    )
    db.commit()
    db.refresh(comp)

    return {
        "id": comp.id,
        "created_at": comp.created_at.isoformat(),
        **result,
    }


@router.get("/comparisons/list")
def list_comparisons(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(DocumentComparison)
    if current_user.role != "admin":
        q = q.filter(DocumentComparison.user_id == current_user.id)
    comps = q.order_by(DocumentComparison.created_at.desc()).limit(20).all()
    return [
        {
            "id": c.id,
            "doc_a_id": c.doc_a_id,
            "doc_b_id": c.doc_b_id,
            "created_at": c.created_at.isoformat(),
            **(c.result or {}),
        }
        for c in comps
    ]
