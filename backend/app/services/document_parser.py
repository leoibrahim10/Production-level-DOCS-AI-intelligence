from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List

import fitz  # PyMuPDF
from docx import Document as DocxDocument

from app.config import get_settings


@dataclass
class ExtractedPage:
    page_number: int
    heading: str | None
    text_content: str
    word_count: int
    ocr_used: bool = False


@dataclass
class ParsedDocument:
    pages: List[ExtractedPage] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    ocr_used: bool = False

    @property
    def page_count(self) -> int:
        return len(self.pages)

    @property
    def word_count(self) -> int:
        return sum(p.word_count for p in self.pages)

    @property
    def char_count(self) -> int:
        return sum(len(p.text_content) for p in self.pages)


def _detect_heading(text: str) -> str | None:
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if len(stripped) <= 90 and (
            stripped.isupper()
            or re.match(r"^(?:\d+\.|\d+\.\d+|Section\s+\d+|Article\s+[IVX0-9]+|CLAUSE\s+\d+)", stripped, re.IGNORECASE)
        ):
            return stripped
        if len(stripped) <= 65 and not stripped.endswith("."):
            return stripped
        break
    return None


def _clean_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _ocr_pdf_page(page: fitz.Page) -> str:
    settings = get_settings()
    if not settings.ENABLE_OCR_FALLBACK:
        return ""
    try:
        import pytesseract
        from PIL import Image

        if settings.TESSERACT_CMD:
            pytesseract.pytesseract.tesseract_cmd = settings.TESSERACT_CMD

        pix = page.get_pixmap(dpi=200)
        mode = "RGBA" if pix.alpha else "RGB"
        img = Image.frombytes(mode, [pix.width, pix.height], pix.samples)
        return _clean_text(pytesseract.image_to_string(img))
    except Exception:
        return ""


def parse_pdf(file_path: Path) -> ParsedDocument:
    doc = fitz.open(str(file_path))
    pages: List[ExtractedPage] = []
    any_ocr = False

    try:
        raw_meta = doc.metadata or {}
        metadata = {
            "title": raw_meta.get("title") or file_path.stem,
            "author": raw_meta.get("author") or "",
            "subject": raw_meta.get("subject") or "",
            "creator": raw_meta.get("creator") or "",
            "source_format": "PDF",
        }

        for idx, page in enumerate(doc, start=1):
            blocks = page.get_text("blocks")
            blocks.sort(key=lambda b: (round(b[1], 1), round(b[0], 1)))
            paragraphs = []
            for block in blocks:
                if block[6] == 0:  # text block
                    txt = _clean_text(block[4])
                    if txt:
                        paragraphs.append(txt)

            text = "\n\n".join(paragraphs)
            ocr_used = False

            if len(text.strip()) < 25:
                ocr_text = _ocr_pdf_page(page)
                if ocr_text:
                    text = ocr_text
                    ocr_used = True
                    any_ocr = True

            heading = _detect_heading(text) if text else None
            wc = len(text.split()) if text else 0
            pages.append(
                ExtractedPage(
                    page_number=idx,
                    heading=heading,
                    text_content=text,
                    word_count=wc,
                    ocr_used=ocr_used,
                )
            )
    finally:
        doc.close()

    if not any(p.text_content.strip() for p in pages):
        raise ValueError(
            "No extractable text found in PDF. If this is a scanned PDF, ensure Tesseract OCR is installed."
        )

    return ParsedDocument(pages=pages, metadata=metadata, ocr_used=any_ocr)


def parse_docx(file_path: Path) -> ParsedDocument:
    docx_doc = DocxDocument(str(file_path))
    core = docx_doc.core_properties
    metadata = {
        "title": core.title or file_path.stem,
        "author": core.author or "",
        "subject": core.subject or "",
        "source_format": "DOCX",
    }

    blocks: List[tuple[str, bool]] = []
    for para in docx_doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style_name = (para.style.name if para.style else "") or ""
        is_heading = style_name.lower().startswith("heading") or style_name.lower() == "title"
        blocks.append((text, is_heading))

    for table in docx_doc.tables:
        rows_text = []
        for row in table.rows:
            cells = [c.text.strip().replace("\n", " ") for c in row.cells]
            if any(cells):
                rows_text.append(" | ".join(cells))
        if rows_text:
            blocks.append(("\n".join(rows_text), False))

    if not blocks:
        raise ValueError("The uploaded DOCX document contains no readable text.")

    pages: List[ExtractedPage] = []
    current_lines: List[str] = []
    current_heading: str | None = None
    current_words = 0
    max_words_per_page = 420

    for text, is_heading in blocks:
        wc = len(text.split())
        if is_heading and current_lines and current_words >= 120:
            joined = "\n\n".join(current_lines)
            pages.append(
                ExtractedPage(
                    page_number=len(pages) + 1,
                    heading=current_heading or _detect_heading(joined),
                    text_content=joined,
                    word_count=len(joined.split()),
                )
            )
            current_lines = []
            current_heading = text
            current_words = 0

        if is_heading and not current_heading:
            current_heading = text

        current_lines.append(text)
        current_words += wc

        if current_words >= max_words_per_page:
            joined = "\n\n".join(current_lines)
            pages.append(
                ExtractedPage(
                    page_number=len(pages) + 1,
                    heading=current_heading or _detect_heading(joined),
                    text_content=joined,
                    word_count=len(joined.split()),
                )
            )
            current_lines = []
            current_heading = None
            current_words = 0

    if current_lines:
        joined = "\n\n".join(current_lines)
        pages.append(
            ExtractedPage(
                page_number=len(pages) + 1,
                heading=current_heading or _detect_heading(joined),
                text_content=joined,
                word_count=len(joined.split()),
            )
        )

    return ParsedDocument(pages=pages, metadata=metadata)


def parse_txt(file_path: Path) -> ParsedDocument:
    raw_bytes = file_path.read_bytes()
    text = None
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            text = raw_bytes.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if text is None:
        raise ValueError("Unable to decode TXT file with supported encodings.")

    text = _clean_text(text)
    if not text:
        raise ValueError("The uploaded TXT file is empty.")

    metadata = {"title": file_path.stem, "source_format": "TXT"}
    pages: List[ExtractedPage] = []

    if "\f" in text:
        raw_pages = [p.strip() for p in text.split("\f") if p.strip()]
        for idx, p_text in enumerate(raw_pages, start=1):
            pages.append(
                ExtractedPage(
                    page_number=idx,
                    heading=_detect_heading(p_text),
                    text_content=p_text,
                    word_count=len(p_text.split()),
                )
            )
    else:
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        buf: List[str] = []
        buf_words = 0
        for para in paragraphs:
            wc = len(para.split())
            buf.append(para)
            buf_words += wc
            if buf_words >= 420:
                joined = "\n\n".join(buf)
                pages.append(
                    ExtractedPage(
                        page_number=len(pages) + 1,
                        heading=_detect_heading(joined),
                        text_content=joined,
                        word_count=len(joined.split()),
                    )
                )
                buf = []
                buf_words = 0
        if buf:
            joined = "\n\n".join(buf)
            pages.append(
                ExtractedPage(
                    page_number=len(pages) + 1,
                    heading=_detect_heading(joined),
                    text_content=joined,
                    word_count=len(joined.split()),
                )
            )

    return ParsedDocument(pages=pages, metadata=metadata)


def parse_document(file_path: Path, file_type: str) -> ParsedDocument:
    ext = file_type.lower().lstrip(".")
    if ext == "pdf":
        return parse_pdf(file_path)
    if ext == "docx":
        return parse_docx(file_path)
    if ext == "txt":
        return parse_txt(file_path)
    raise ValueError(f"Unsupported file format: {file_type}")
