from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sse_starlette.sse import EventSourceResponse

from app.database import get_db
from app.models.db_models import AuditLog, ChatMessage, ChatSession, User
from app.schemas.documents import ChatMessageOut, ChatRequest, ChatResponse
from app.services.llm_service import LLMConfigurationError, LLMProviderError
from app.services.rag_service import answer_question, stream_answer_question
from app.utils.security import get_authorized_document, get_current_user

router = APIRouter(prefix="/api/chat", tags=["AI Assistant (RAG)"])


def _get_or_create_session(
    db: Session,
    user: User,
    document_id: str,
    session_id: str | None,
) -> ChatSession:
    if session_id:
        session = (
            db.query(ChatSession)
            .filter(
                ChatSession.id == session_id,
                ChatSession.user_id == user.id,
                ChatSession.document_id == document_id,
            )
            .first()
        )
        if session:
            return session

    session = (
        db.query(ChatSession)
        .filter(ChatSession.user_id == user.id, ChatSession.document_id == document_id)
        .order_by(ChatSession.created_at.desc())
        .first()
    )
    if session:
        return session

    session = ChatSession(user_id=user.id, document_id=document_id, title="Document Q&A")
    db.add(session)
    db.commit()
    db.refresh(session)
    return session


@router.get("/sessions/{document_id}")
def get_document_chat_history(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_document(document_id, current_user, db)
    session = (
        db.query(ChatSession)
        .filter(ChatSession.user_id == current_user.id, ChatSession.document_id == document_id)
        .order_by(ChatSession.created_at.desc())
        .first()
    )
    if not session:
        return {"session_id": None, "messages": []}

    return {
        "session_id": session.id,
        "messages": [ChatMessageOut.model_validate(m) for m in session.messages],
    }


@router.delete("/sessions/{document_id}")
def clear_document_chat_history(
    document_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_document(document_id, current_user, db)
    db.query(ChatSession).filter(
        ChatSession.user_id == current_user.id,
        ChatSession.document_id == document_id,
    ).delete()
    db.commit()
    return {"cleared": True}


@router.post("", response_model=ChatResponse)
def chat_with_document(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(payload.document_id, current_user, db)
    if doc.status != "Completed":
        raise HTTPException(status_code=400, detail="Document indexing is not completed yet.")

    session = _get_or_create_session(db, current_user, doc.id, payload.session_id)
    history = list(session.messages)

    user_msg = ChatMessage(session_id=session.id, role="user", content=payload.question.strip())
    db.add(user_msg)
    db.flush()

    try:
        rag_res = answer_question(doc.id, payload.question.strip(), history, top_k=payload.top_k)
    except LLMConfigurationError as exc:
        db.rollback()
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMProviderError as exc:
        db.rollback()
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    assistant_msg = ChatMessage(
        session_id=session.id,
        role="assistant",
        content=rag_res["answer"],
        citations=rag_res["citations"],
        grounded=rag_res["grounded"],
        latency_ms=rag_res["latency_ms"],
    )
    db.add(assistant_msg)
    db.add(
        AuditLog(
            user_id=current_user.id,
            document_id=doc.id,
            action="QUESTION_ANSWERED",
            detail=f"Q: {payload.question.strip()[:90]}",
        )
    )
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return ChatResponse(
        session_id=session.id,
        user_message=ChatMessageOut.model_validate(user_msg),
        assistant_message=ChatMessageOut.model_validate(assistant_msg),
    )


@router.post("/stream")
async def stream_chat_with_document(
    payload: ChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    doc = get_authorized_document(payload.document_id, current_user, db)
    if doc.status != "Completed":
        raise HTTPException(status_code=400, detail="Document indexing is not completed yet.")

    session = _get_or_create_session(db, current_user, doc.id, payload.session_id)
    history = list(session.messages)

    user_msg = ChatMessage(session_id=session.id, role="user", content=payload.question.strip())
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    session_id = session.id
    doc_id = doc.id
    user_id = current_user.id
    question_text = payload.question.strip()

    async def event_generator():
        try:
            yield {
                "event": "session",
                "data": json.dumps({"session_id": session_id, "user_message_id": user_msg.id}),
            }
            async for event in stream_answer_question(doc_id, question_text, history, top_k=payload.top_k):
                if event["type"] == "token":
                    yield {"event": "token", "data": json.dumps({"text": event["text"]})}
                elif event["type"] == "done":
                    assistant_msg = ChatMessage(
                        session_id=session_id,
                        role="assistant",
                        content=event["answer"],
                        citations=event["citations"],
                        grounded=event["grounded"],
                        latency_ms=event["latency_ms"],
                    )
                    db.add(assistant_msg)
                    db.add(
                        AuditLog(
                            user_id=user_id,
                            document_id=doc_id,
                            action="QUESTION_ANSWERED",
                            detail=f"Q: {question_text[:90]}",
                        )
                    )
                    db.commit()
                    db.refresh(assistant_msg)
                    yield {
                        "event": "done",
                        "data": json.dumps(
                            {
                                "session_id": session_id,
                                "assistant_message": {
                                    "id": assistant_msg.id,
                                    "role": assistant_msg.role,
                                    "content": assistant_msg.content,
                                    "citations": assistant_msg.citations,
                                    "grounded": assistant_msg.grounded,
                                    "latency_ms": assistant_msg.latency_ms,
                                    "created_at": assistant_msg.created_at.isoformat(),
                                },
                            }
                        ),
                    }
        except (LLMConfigurationError, LLMProviderError) as exc:
            yield {"event": "error", "data": json.dumps({"detail": str(exc)})}
        except Exception as exc:
            yield {"event": "error", "data": json.dumps({"detail": f"Streaming failed: {exc}"})}

    return EventSourceResponse(event_generator())
