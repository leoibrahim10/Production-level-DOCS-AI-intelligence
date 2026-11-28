from __future__ import annotations

import json
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List

import faiss

from app.config import get_settings
from app.services.chunking import TextChunk
from app.services.embedding import embed_query, embed_texts


@dataclass
class RetrievedPassage:
    document_id: str
    chunk_index: int
    page_number: int
    section_heading: str | None
    text_content: str
    score: float


class FaissVectorStore:
    """Thread-safe per-document FAISS IndexFlatIP store with JSON metadata."""

    def __init__(self, base_dir: str | Path | None = None) -> None:
        settings = get_settings()
        self.base_dir = Path(base_dir or settings.VECTOR_STORE_DIR).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()

    def _index_path(self, document_id: str) -> Path:
        return self.base_dir / f"doc_{document_id}.index"

    def _meta_path(self, document_id: str) -> Path:
        return self.base_dir / f"doc_{document_id}.meta.json"

    def index_document(self, document_id: str, chunks: List[TextChunk]) -> int:
        if not chunks:
            return 0
        texts = [c.text_content for c in chunks]
        embeddings = embed_texts(texts)
        dim = embeddings.shape[1]

        index = faiss.IndexFlatIP(dim)
        index.add(embeddings)

        metadata = [
            {
                "document_id": document_id,
                "chunk_index": c.chunk_index,
                "page_number": c.page_number,
                "section_heading": c.section_heading,
                "text_content": c.text_content,
            }
            for c in chunks
        ]

        with self._lock:
            faiss.write_index(index, str(self._index_path(document_id)))
            self._meta_path(document_id).write_text(
                json.dumps(metadata, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        return len(chunks)

    def search(self, document_id: str, query: str, top_k: int = 5) -> List[RetrievedPassage]:
        idx_path = self._index_path(document_id)
        meta_path = self._meta_path(document_id)
        if not idx_path.exists() or not meta_path.exists():
            return []

        q_vec = embed_query(query)
        with self._lock:
            index = faiss.read_index(str(idx_path))
            metadata: List[Dict[str, Any]] = json.loads(meta_path.read_text(encoding="utf-8"))

        k = min(top_k, len(metadata))
        if k <= 0:
            return []

        scores, indices = index.search(q_vec, k)
        results: List[RetrievedPassage] = []
        for score, idx in zip(scores[0], indices[0]):
            if idx < 0 or idx >= len(metadata):
                continue
            item = metadata[idx]
            results.append(
                RetrievedPassage(
                    document_id=item["document_id"],
                    chunk_index=item["chunk_index"],
                    page_number=item["page_number"],
                    section_heading=item.get("section_heading"),
                    text_content=item["text_content"],
                    score=float(score),
                )
            )
        return results

    def delete_document(self, document_id: str) -> None:
        with self._lock:
            for p in (self._index_path(document_id), self._meta_path(document_id)):
                if p.exists():
                    p.unlink()


vector_store = FaissVectorStore()
