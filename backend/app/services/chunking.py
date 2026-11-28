from __future__ import annotations

from dataclasses import dataclass
from typing import List

from app.services.document_parser import ExtractedPage


@dataclass
class TextChunk:
    chunk_index: int
    page_number: int
    section_heading: str | None
    text_content: str


def chunk_pages(
    pages: List[ExtractedPage],
    chunk_size: int = 850,
    overlap: int = 150,
) -> List[TextChunk]:
    """Split document pages into overlapping chunks while preserving exact page boundaries."""
    chunks: List[TextChunk] = []
    chunk_idx = 0

    for page in pages:
        text = (page.text_content or "").strip()
        if not text:
            continue

        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        current = ""

        for para in paragraphs:
            if len(para) > chunk_size:
                if current:
                    chunks.append(
                        TextChunk(
                            chunk_index=chunk_idx,
                            page_number=page.page_number,
                            section_heading=page.heading,
                            text_content=current.strip(),
                        )
                    )
                    chunk_idx += 1
                    current = ""

                start = 0
                while start < len(para):
                    end = min(start + chunk_size, len(para))
                    piece = para[start:end].strip()
                    if piece:
                        chunks.append(
                            TextChunk(
                                chunk_index=chunk_idx,
                                page_number=page.page_number,
                                section_heading=page.heading,
                                text_content=piece,
                            )
                        )
                        chunk_idx += 1
                    if end == len(para):
                        break
                    start = max(0, end - overlap)
                continue

            candidate = f"{current}\n\n{para}".strip() if current else para
            if len(candidate) <= chunk_size:
                current = candidate
            else:
                if current:
                    chunks.append(
                        TextChunk(
                            chunk_index=chunk_idx,
                            page_number=page.page_number,
                            section_heading=page.heading,
                            text_content=current.strip(),
                        )
                    )
                    chunk_idx += 1
                    tail = current[-overlap:] if len(current) > overlap else current
                    current = f"{tail}\n\n{para}".strip()
                else:
                    current = para

        if current.strip():
            chunks.append(
                TextChunk(
                    chunk_index=chunk_idx,
                    page_number=page.page_number,
                    section_heading=page.heading,
                    text_content=current.strip(),
                )
            )
            chunk_idx += 1

    return chunks
