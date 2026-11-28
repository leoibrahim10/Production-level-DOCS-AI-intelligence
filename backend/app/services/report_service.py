from __future__ import annotations

import io
from datetime import datetime, timezone
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.db_models import (
    ChatMessage,
    Document,
    DocumentComparison,
    DocumentSummary,
    ExtractedItem,
)

NAVY = colors.HexColor("#0F172A")
BLUE = colors.HexColor("#2563EB")
SLATE = colors.HexColor("#475569")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")


def _esc(text: Any) -> str:
    s = str(text or "")
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build_document_json_report(
    document: Document,
    summary: DocumentSummary | None,
    items: List[ExtractedItem],
    messages: List[ChatMessage],
) -> Dict[str, Any]:
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "report_type": "DocuMind AI Document Intelligence Report",
        "document": {
            "id": document.id,
            "filename": document.original_filename,
            "file_type": document.file_type,
            "page_count": document.page_count,
            "word_count": document.word_count,
            "status": document.status,
            "review_status": document.review_status,
            "overall_confidence": document.overall_confidence,
            "created_at": document.created_at.isoformat(),
        },
        "summary": {
            "overview": summary.overview,
            "main_objective": summary.main_objective,
            "important_points": summary.important_points,
            "key_findings": summary.key_findings,
            "important_dates_and_amounts": summary.important_dates_and_amounts,
            "important_clauses_or_conditions": summary.important_clauses_or_conditions,
            "final_conclusion": summary.final_conclusion,
            "model": f"{summary.provider}/{summary.model_name}",
        }
        if summary
        else None,
        "extracted_information": [
            {
                "category": item.category,
                "label": item.label,
                "value": item.value,
                "source_page": item.source_page,
                "supporting_text": item.supporting_text,
                "confidence": item.confidence,
            }
            for item in items
        ],
        "important_clauses": [
            {
                "label": item.label,
                "value": item.value,
                "source_page": item.source_page,
                "supporting_text": item.supporting_text,
            }
            for item in items
            if item.category in ("important_clauses", "obligations", "important_conditions")
            and item.value != "Not found in document"
        ],
        "qa_history": [
            {
                "role": m.role,
                "content": m.content,
                "grounded": m.grounded,
                "citations": m.citations,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
    }


def build_document_pdf_report(
    document: Document,
    summary: DocumentSummary | None,
    items: List[ExtractedItem],
    messages: List[ChatMessage],
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("DMTitle", parent=styles["Title"], textColor=NAVY, fontSize=20, spaceAfter=6)
    h2_style = ParagraphStyle("DMH2", parent=styles["Heading2"], textColor=NAVY, fontSize=13, spaceBefore=14, spaceAfter=6)
    body_style = ParagraphStyle("DMBody", parent=styles["BodyText"], textColor=SLATE, fontSize=9.5, leading=13.5)
    small_style = ParagraphStyle("DMSmall", parent=styles["BodyText"], textColor=SLATE, fontSize=8.5, leading=11.5)

    story: List[Any] = []
    story.append(Paragraph("DocuMind AI — Document Intelligence Report", title_style))
    story.append(
        Paragraph(
            f"<b>File:</b> {_esc(document.original_filename)} &nbsp;|&nbsp; "
            f"<b>Pages:</b> {document.page_count} &nbsp;|&nbsp; "
            f"<b>Confidence:</b> {document.overall_confidence}% &nbsp;|&nbsp; "
            f"<b>Generated:</b> {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
            small_style,
        )
    )
    story.append(Spacer(1, 10))

    # Summary Section
    story.append(Paragraph("1. Executive Summary", h2_style))
    if summary:
        story.append(Paragraph(f"<b>Overview:</b> {_esc(summary.overview)}", body_style))
        story.append(Spacer(1, 4))
        story.append(Paragraph(f"<b>Main Objective:</b> {_esc(summary.main_objective)}", body_style))
        story.append(Spacer(1, 4))
        for heading, bullets in [
            ("Important Points", summary.important_points),
            ("Key Findings", summary.key_findings),
            ("Important Dates & Amounts", summary.important_dates_and_amounts),
            ("Important Clauses & Conditions", summary.important_clauses_or_conditions),
        ]:
            story.append(Paragraph(f"<b>{heading}:</b>", body_style))
            for b in bullets:
                story.append(Paragraph(f"&bull; {_esc(b)}", small_style))
            story.append(Spacer(1, 3))
        story.append(Paragraph(f"<b>Conclusion:</b> {_esc(summary.final_conclusion)}", body_style))
    else:
        story.append(Paragraph("No AI summary has been generated for this document yet.", body_style))

    # Extracted Information Table
    story.append(Paragraph("2. Extracted Information & Clauses", h2_style))
    if items:
        table_data = [[
            Paragraph("<b>Category</b>", small_style),
            Paragraph("<b>Field</b>", small_style),
            Paragraph("<b>Extracted Value</b>", small_style),
            Paragraph("<b>Page</b>", small_style),
            Paragraph("<b>Conf.</b>", small_style),
        ]]
        for item in items:
            table_data.append([
                Paragraph(_esc(item.category.replace("_", " ").title()), small_style),
                Paragraph(_esc(item.label), small_style),
                Paragraph(_esc(item.value), small_style),
                Paragraph(str(item.source_page) if item.source_page else "-", small_style),
                Paragraph(f"{int(item.confidence * 100)}%", small_style),
            ])
        t = Table(table_data, colWidths=[1.2 * inch, 1.3 * inch, 3.2 * inch, 0.55 * inch, 0.65 * inch], repeatRows=1)
        t.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ])
        )
        story.append(t)
    else:
        story.append(Paragraph("No structured information extracted yet.", body_style))

    # Q&A History
    story.append(Paragraph("3. AI Question & Answer History", h2_style))
    if messages:
        for msg in messages:
            role_label = "Question" if msg.role == "user" else "DocuMind Answer"
            story.append(Paragraph(f"<b>{role_label}:</b> {_esc(msg.content)}", body_style))
            if msg.citations:
                pages = ", ".join(f"Page {c.get('page_number')}" for c in msg.citations)
                story.append(Paragraph(f"<i>Sources: {_esc(pages)}</i>", small_style))
            story.append(Spacer(1, 4))
    else:
        story.append(Paragraph("No Q&A history recorded for this document.", body_style))

    doc.build(story)
    return buf.getvalue()


def build_comparison_pdf_report(comp: DocumentComparison) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("CompTitle", parent=styles["Title"], textColor=NAVY, fontSize=18, spaceAfter=6)
    h2_style = ParagraphStyle("CompH2", parent=styles["Heading2"], textColor=NAVY, fontSize=12.5, spaceBefore=12, spaceAfter=5)
    body_style = ParagraphStyle("CompBody", parent=styles["BodyText"], textColor=SLATE, fontSize=9.5, leading=13)
    small_style = ParagraphStyle("CompSmall", parent=styles["BodyText"], textColor=SLATE, fontSize=8.5, leading=11)

    res = comp.result or {}
    doc_a = res.get("doc_a", {})
    doc_b = res.get("doc_b", {})

    story: List[Any] = [
        Paragraph("DocuMind AI — Document Comparison Report", title_style),
        Paragraph(
            f"<b>Baseline (A):</b> {_esc(doc_a.get('filename'))} &nbsp;vs.&nbsp; "
            f"<b>Target (B):</b> {_esc(doc_b.get('filename'))}",
            body_style,
        ),
        Spacer(1, 6),
        Paragraph(f"<b>Executive Summary:</b> {_esc(res.get('executive_summary', ''))}", body_style),
        Spacer(1, 4),
        Paragraph(f"<i>Notice: {_esc(res.get('disclaimer', ''))}</i>", small_style),
    ]

    for title, key in [
        ("Added Information (In Document B)", "added_information"),
        ("Removed Information (Missing from Document B)", "removed_information"),
        ("Common Information", "common_information"),
    ]:
        story.append(Paragraph(title, h2_style))
        entries = res.get(key, [])
        if not entries:
            story.append(Paragraph("None identified.", small_style))
        for e in entries:
            label = e.get("category") or e.get("topic") or "Item"
            story.append(Paragraph(f"&bull; <b>{_esc(label)}:</b> {_esc(e.get('detail', ''))}", small_style))

    story.append(Paragraph("Modified Clauses & Wording vs. Meaning", h2_style))
    mods = res.get("modified_clauses", [])
    if mods:
        table_data = [[
            Paragraph("<b>Topic</b>", small_style),
            Paragraph("<b>Type</b>", small_style),
            Paragraph("<b>Document A</b>", small_style),
            Paragraph("<b>Document B</b>", small_style),
            Paragraph("<b>Analysis</b>", small_style),
        ]]
        for m in mods:
            table_data.append([
                Paragraph(_esc(m.get("topic", "")), small_style),
                Paragraph(_esc(m.get("difference_type", "")), small_style),
                Paragraph(_esc(m.get("doc_a_text", "")), small_style),
                Paragraph(_esc(m.get("doc_b_text", "")), small_style),
                Paragraph(_esc(m.get("analysis", "")), small_style),
            ])
        t = Table(table_data, colWidths=[1.0 * inch, 0.95 * inch, 1.65 * inch, 1.65 * inch, 1.65 * inch], repeatRows=1)
        t.setStyle(
            TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ])
        )
        story.append(t)
    else:
        story.append(Paragraph("No modified clauses identified.", small_style))

    doc.build(story)
    return buf.getvalue()
