from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import (
    ChatMessage,
    ChatSession,
    DocumentComparison,
    DocumentSummary,
    ExtractedItem,
    User,
)
from app.services.report_service import (
    build_comparison_pdf_report,
    build_document_json_report,
    build_document_pdf_report,
)
from app.utils.security import get_authorized_document, get_current_user

router = APIRouter(prefix="/api/reports", tags=["Reports & Export"])


@router.get("/{document_id}")
def export_document_report(
    document_id: str,
    format: str = Query(default="pdf", pattern="^(pdf|json)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(document_id, current_user, db)
    summary = (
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
    messages = (
        db.query(ChatMessage)
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .filter(ChatSession.document_id == doc.id)
        .order_by(ChatMessage.created_at)
        .all()
    )

    stem = doc.original_filename.rsplit(".", 1)[0]
    if format == "json":
        payload = build_document_json_report(doc, summary, items, messages)
        return Response(
            content=json.dumps(payload, indent=2, ensure_ascii=False),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{stem}_report.json"'},
        )

    pdf_bytes = build_document_pdf_report(doc, summary, items, messages)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{stem}_report.pdf"'},
    )


@router.get("/comparison/{comparison_id}")
def export_comparison_report(
    comparison_id: str,
    format: str = Query(default="pdf", pattern="^(pdf|json)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    comp = db.query(DocumentComparison).filter(DocumentComparison.id == comparison_id).first()
    if not comp:
        raise HTTPException(status_code=404, detail="Comparison report not found.")
    if current_user.role != "admin" and comp.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to export this comparison.")

    if format == "json":
        return Response(
            content=json.dumps({"id": comp.id, "created_at": comp.created_at.isoformat(), **(comp.result or {})}, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="comparison_{comp.id[:8]}.json"'},
        )

    pdf_bytes = build_comparison_pdf_report(comp)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="comparison_{comp.id[:8]}.pdf"'},
    )
