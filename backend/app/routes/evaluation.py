from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.db_models import ChatMessage, ChatSession, Document, ExtractedItem, User
from app.utils.security import get_current_user

router = APIRouter(prefix="/api/evaluation", tags=["Evaluation"])


@router.get("/metrics")
def get_real_evaluation_metrics(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Compute evaluation metrics strictly from real database records (never fabricated)."""
    doc_q = db.query(Document)
    if current_user.role != "admin":
        doc_q = doc_q.filter(Document.owner_id == current_user.id)
    docs = doc_q.all()

    completed_docs = [d for d in docs if d.status == "Completed"]
    avg_processing_ms = (
        round(sum(d.processing_time_ms for d in completed_docs) / len(completed_docs), 1)
        if completed_docs
        else None
    )

    doc_ids = [d.id for d in completed_docs]
    items = db.query(ExtractedItem).filter(ExtractedItem.document_id.in_(doc_ids)).all() if doc_ids else []
    populated_items = [i for i in items if i.value != "Not found in document"]
    items_with_citations = [i for i in populated_items if i.source_page is not None and i.supporting_text.strip()]

    extraction_citation_rate = (
        round((len(items_with_citations) / len(populated_items)) * 100, 1)
        if populated_items
        else None
    )
    avg_extraction_confidence = (
        round((sum(i.confidence for i in populated_items) / len(populated_items)) * 100, 1)
        if populated_items
        else None
    )

    msg_q = (
        db.query(ChatMessage)
        .join(ChatSession, ChatMessage.session_id == ChatSession.id)
        .filter(ChatMessage.role == "assistant")
    )
    if current_user.role != "admin":
        msg_q = msg_q.filter(ChatSession.user_id == current_user.id)
    assistant_msgs = msg_q.all()

    grounded_msgs = [m for m in assistant_msgs if m.grounded]
    grounded_with_citations = [m for m in grounded_msgs if m.citations and len(m.citations) > 0]
    refusal_msgs = [m for m in assistant_msgs if not m.grounded]

    answer_grounding_rate = (
        round(((len(grounded_with_citations) + len(refusal_msgs)) / len(assistant_msgs)) * 100, 1)
        if assistant_msgs
        else None
    )
    citation_correctness_rate = (
        round((len(grounded_with_citations) / len(grounded_msgs)) * 100, 1)
        if grounded_msgs
        else None
    )
    avg_rag_latency_ms = (
        round(sum(m.latency_ms for m in assistant_msgs) / len(assistant_msgs), 1)
        if assistant_msgs
        else None
    )

    return {
        "sample_sizes": {
            "total_documents": len(docs),
            "completed_documents": len(completed_docs),
            "extracted_fields_count": len(populated_items),
            "total_qa_responses": len(assistant_msgs),
            "grounded_answers": len(grounded_msgs),
            "unanswerable_refusals": len(refusal_msgs),
        },
        "metrics": {
            "extraction_citation_rate": extraction_citation_rate,
            "avg_extraction_confidence": avg_extraction_confidence,
            "answer_grounding_rate": answer_grounding_rate,
            "citation_correctness_rate": citation_correctness_rate,
            "avg_processing_ms": avg_processing_ms,
            "avg_rag_latency_ms": avg_rag_latency_ms,
        },
        "per_document_breakdown": [
            {
                "document_id": d.id,
                "filename": d.original_filename,
                "file_type": d.file_type,
                "page_count": d.page_count,
                "chunk_count": d.chunk_count,
                "processing_time_ms": d.processing_time_ms,
                "overall_confidence": d.overall_confidence,
            }
            for d in completed_docs[:15]
        ],
    }
