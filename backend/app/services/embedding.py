from __future__ import annotations

import threading
from typing import List

import numpy as np
from sentence_transformers import SentenceTransformer

from app.config import get_settings

_model_lock = threading.Lock()
_model_instance: SentenceTransformer | None = None


def get_embedding_model() -> SentenceTransformer:
    global _model_instance
    if _model_instance is None:
        with _model_lock:
            if _model_instance is None:
                settings = get_settings()
                _model_instance = SentenceTransformer(settings.EMBEDDING_MODEL)
    return _model_instance


def embed_texts(texts: List[str]) -> np.ndarray:
    if not texts:
        return np.empty((0, 384), dtype=np.float32)
    model = get_embedding_model()
    vectors = model.encode(
        texts,
        normalize_embeddings=True,
        show_progress_bar=False,
        convert_to_numpy=True,
    )
    return np.asarray(vectors, dtype=np.float32)


def embed_query(query: str) -> np.ndarray:
    return embed_texts([query])
