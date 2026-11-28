from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class DocumentPageOut(BaseModel):
    page_number: int
    heading: Optional[str] = None
    text_content: str
    word_count: int
    ocr_used: bool

    model_config = {"from_attributes": True}


class SummaryOut(BaseModel):
    id: str
    document_id: str
    provider: str
    model_name: str
    overview: str
    main_objective: str
    important_points: List[str]
    key_findings: List[str]
    important_dates_and_amounts: List[str]
    important_clauses_or_conditions: List[str]
    final_conclusion: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ExtractedItemOut(BaseModel):
    id: str
    category: str
    label: str
    value: str
    source_page: Optional[int] = None
    supporting_text: str
    confidence: float

    model_config = {"from_attributes": True}


class DocumentListItem(BaseModel):
    id: str
    original_filename: str
    file_type: str
    file_size: int
    status: str
    progress: int
    error_message: Optional[str] = None
    page_count: int
    word_count: int
    chunk_count: int
    ocr_used: bool
    review_status: str
    overall_confidence: int
    processing_time_ms: int
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentDetailOut(DocumentListItem):
    doc_metadata: Dict[str, Any] = Field(default_factory=dict)
    pages: List[DocumentPageOut] = Field(default_factory=list)
    latest_summary: Optional[SummaryOut] = None
    extracted_items: List[ExtractedItemOut] = Field(default_factory=list)


class ChatRequest(BaseModel):
    document_id: str
    question: str = Field(..., min_length=1, max_length=2000)
    session_id: Optional[str] = None
    top_k: int = Field(default=5, ge=1, le=10)


class CitationOut(BaseModel):
    page_number: int
    section_heading: Optional[str] = None
    excerpt: str
    score: float


class ChatMessageOut(BaseModel):
    id: str
    role: str
    content: str
    citations: List[Dict[str, Any]] = Field(default_factory=list)
    grounded: bool
    latency_ms: int
    created_at: datetime

    model_config = {"from_attributes": True}


class ChatResponse(BaseModel):
    session_id: str
    user_message: ChatMessageOut
    assistant_message: ChatMessageOut


class CompareRequest(BaseModel):
    doc_a_id: str
    doc_b_id: str
