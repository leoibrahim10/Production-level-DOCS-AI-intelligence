from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import fitz
import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services import llm_service  # noqa: E402


class DeterministicTestLLM(llm_service.LLMProvider):
    """Test double used only in automated pytest runs to verify pipeline wiring without external keys."""

    provider_name = "test_double"
    model_name = "deterministic-v1"

    def generate_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> str:
        if "CEO's home phone" in user_prompt or "favorite color" in user_prompt:
            return "This information was not found in the uploaded document."
        return "Summit Technologies LLC is owed USD $10,013.13 by Acme Co. due June 19, 2026 [Page 1]."

    def generate_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.1) -> dict:
        if "DOC_A" in user_prompt and "DOC_B" in user_prompt:
            return {
                "executive_summary": "Contract ceiling increased from $120,000 to $148,500 and Net terms shifted from 30 to 45 days.",
                "disclaimer": "Automated comparison highlights textual and semantic differences only and does not determine legal significance.",
                "common_information": [{"topic": "Parties", "detail": "Acme Co. and Summit Technologies LLC", "doc_a_page": 1, "doc_b_page": 1}],
                "added_information": [{"category": "Scope", "detail": "24/7 Managed SOC Monitoring", "doc_b_page": 1, "excerpt": "24/7 Managed SOC Monitoring"}],
                "removed_information": [],
                "modified_clauses": [
                    {
                        "topic": "Payment Terms",
                        "difference_type": "numeric_or_date_changed",
                        "doc_a_text": "Net 30 days",
                        "doc_b_text": "Net 45 days",
                        "doc_a_page": 1,
                        "doc_b_page": 1,
                        "analysis": "Payment window extended by 15 days.",
                    }
                ],
                "entity_and_value_diffs": [],
            }
        if "items" in system_prompt:
            return {
                "items": [
                    {
                        "category": "organization_names",
                        "label": "Vendor Name",
                        "value": "Summit Technologies LLC",
                        "source_page": 1,
                        "supporting_text": "Summit Technologies LLC",
                        "confidence": 0.96,
                    },
                    {
                        "category": "monetary_amounts",
                        "label": "Total Due",
                        "value": "USD $10,013.13",
                        "source_page": 1,
                        "supporting_text": "Total Due: USD $10,013.13",
                        "confidence": 0.95,
                    },
                    {
                        "category": "dates",
                        "label": "Due Date",
                        "value": "June 19, 2026",
                        "source_page": 1,
                        "supporting_text": "Due Date: June 19, 2026",
                        "confidence": 0.97,
                    },
                ]
            }
        return {
            "overview": "Invoice INV-2026-00432 issued by Summit Technologies LLC to Acme Co. for cloud and security services.",
            "main_objective": "Request payment of USD $10,013.13 by June 19, 2026.",
            "important_points": ["Total Due is USD $10,013.13 (Page 1)"],
            "key_findings": ["Includes Cloud Migration, Security Assessment, and Data Integration (Page 1)"],
            "important_dates_and_amounts": ["Due Date: June 19, 2026; Total: USD $10,013.13 (Page 1)"],
            "important_clauses_or_conditions": ["Remit via ACH or wire transfer referencing INV-2026-00432 (Page 1)"],
            "final_conclusion": "Acme Co. must settle USD $10,013.13 on or before June 19, 2026.",
        }

    async def stream_text(self, system_prompt: str, user_prompt: str, temperature: float = 0.1):
        yield self.generate_text(system_prompt, user_prompt, temperature)


def _make_sample_pdf_bytes() -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        (
            "SUMMIT TECHNOLOGIES LLC - INVOICE\n"
            "Invoice Number: INV-2026-00432\n"
            "Bill To: Acme Co., 123 Market Street, San Francisco, CA\n"
            "Due Date: June 19, 2026\n"
            "Total Due: USD $10,013.13\n"
            "Services: Cloud Migration Services and Security Assessment."
        ),
    )
    data = doc.tobytes()
    doc.close()
    return data


def _make_sample_docx_bytes() -> bytes:
    d = DocxDocument()
    d.add_heading("MASTER SERVICES AGREEMENT", level=1)
    d.add_paragraph("Client: Acme Co. and Provider: Summit Technologies LLC.")
    d.add_paragraph("Total Contract Ceiling: USD $148,500 payable Net 45 days.")
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(llm_service, "get_llm_provider", lambda: DeterministicTestLLM())
    from app.routes import comparison as comp_route
    from app.services import extraction_service, rag_service

    monkeypatch.setattr(extraction_service, "get_llm_provider", lambda: DeterministicTestLLM())
    monkeypatch.setattr(rag_service, "get_llm_provider", lambda: DeterministicTestLLM())
    monkeypatch.setattr(comp_route, "compare_documents", comp_route.compare_documents)
    from app.services import comparison_service

    monkeypatch.setattr(comparison_service, "get_llm_provider", lambda: DeterministicTestLLM())

    with TestClient(app) as c:
        yield c


def test_full_end_to_end_pipeline(client: TestClient):
    # 1. Unauthenticated request must fail with 401
    assert client.get("/api/documents").status_code == 401

    # 2. Demo login & user profile
    login_res = client.post("/api/auth/demo")
    assert login_res.status_code == 200
    token_a = login_res.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # 3. Upload PDF, DOCX, and TXT
    pdf_bytes = _make_sample_pdf_bytes()
    docx_bytes = _make_sample_docx_bytes()
    txt_bytes = b"MASTER SERVICES AGREEMENT V1\nClient: Acme Co.\nTotal Contract Ceiling: USD $120,000 payable Net 30 days."

    upload_res = client.post(
        "/api/documents/upload",
        headers=headers_a,
        files=[
            ("files", ("INV-2026-00432.pdf", pdf_bytes, "application/pdf")),
            ("files", ("msa_v2.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")),
            ("files", ("msa_v1.txt", txt_bytes, "text/plain")),
        ],
    )
    assert upload_res.status_code == 201
    docs = upload_res.json()
    assert len(docs) == 3
    pdf_id, docx_id, txt_id = docs[0]["id"], docs[1]["id"], docs[2]["id"]

    # Wait / verify completed status (TestClient runs BackgroundTasks synchronously before returning)
    detail = client.get(f"/api/documents/{pdf_id}", headers=headers_a).json()
    assert detail["status"] == "Completed"
    assert detail["page_count"] == 1
    assert detail["chunk_count"] >= 1

    # 4. Cross-user authorization check (User B cannot view User A's document)
    reg_b = client.post(
        "/api/auth/register",
        json={"email": "other_user_test@example.com", "password": "Password123!", "full_name": "Other User"},
    )
    if reg_b.status_code == 409:
        reg_b = client.post(
            "/api/auth/login",
            json={"email": "other_user_test@example.com", "password": "Password123!"},
        )
    token_b = reg_b.json()["access_token"]
    assert client.get(f"/api/documents/{pdf_id}", headers={"Authorization": f"Bearer {token_b}"}).status_code == 403

    # 5. Summarize & Extract
    sum_res = client.post(f"/api/documents/{pdf_id}/summarize", headers=headers_a)
    assert sum_res.status_code == 200
    assert "Summit Technologies LLC" in sum_res.json()["overview"]

    ext_res = client.post(f"/api/documents/{pdf_id}/extract", headers=headers_a)
    assert ext_res.status_code == 200
    items = ext_res.json()
    assert any(i["value"] == "USD $10,013.13" and i["source_page"] == 1 for i in items)
    assert any(i["value"] == "Not found in document" for i in items)

    # 6. RAG Q&A (grounded + missing answer refusal)
    qa_ok = client.post(
        "/api/chat",
        headers=headers_a,
        json={"document_id": pdf_id, "question": "What is the total amount due?"},
    )
    assert qa_ok.status_code == 200
    assert qa_ok.json()["assistant_message"]["grounded"] is True
    assert len(qa_ok.json()["assistant_message"]["citations"]) >= 1

    qa_missing = client.post(
        "/api/chat",
        headers=headers_a,
        json={"document_id": pdf_id, "question": "What is the CEO's home phone number?"},
    )
    assert qa_missing.status_code == 200
    assert qa_missing.json()["assistant_message"]["grounded"] is False
    assert "not found in the uploaded document" in qa_missing.json()["assistant_message"]["content"].lower()

    # 7. Compare DOCX vs TXT
    comp_res = client.post(
        "/api/documents/compare",
        headers=headers_a,
        json={"doc_a_id": txt_id, "doc_b_id": docx_id},
    )
    assert comp_res.status_code == 200
    comp_id = comp_res.json()["id"]

    # 8. Export PDF & JSON reports
    pdf_report = client.get(f"/api/reports/{pdf_id}?format=pdf", headers=headers_a)
    assert pdf_report.status_code == 200
    assert pdf_report.content[:4] == b"%PDF"

    json_report = client.get(f"/api/reports/{pdf_id}?format=json", headers=headers_a)
    assert json_report.status_code == 200
    assert json_report.json()["document"]["id"] == pdf_id

    comp_pdf = client.get(f"/api/reports/comparison/{comp_id}?format=pdf", headers=headers_a)
    assert comp_pdf.status_code == 200
    assert comp_pdf.content[:4] == b"%PDF"

    # 9. Evaluation metrics
    eval_res = client.get("/api/evaluation/metrics", headers=headers_a)
    assert eval_res.status_code == 200
    assert eval_res.json()["sample_sizes"]["completed_documents"] >= 3

    # 10. Clean up uploaded test documents
    for did in (pdf_id, docx_id, txt_id):
        assert client.delete(f"/api/documents/{did}", headers=headers_a).status_code == 200
