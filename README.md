# DocuMind AI — Intelligent Document Analysis & Information Extraction System

Full-stack AI-powered document intelligence platform built with **React + Tailwind CSS**, **FastAPI**, **PyMuPDF**, **python-docx**, **Sentence Transformers**, **FAISS**, **Gemini API** (modular provider layer), **ReportLab**, and **SQLAlchemy** (PostgreSQL in production / SQLite locally).

## Architecture Overview

- **Backend (`backend/`)**:
  - `app/main.py`: FastAPI entrypoint, CORS, SSE event stream (`/api/events/stream`), health check.
  - `app/models/db_models.py`: SQLAlchemy models (`User`, `Document`, `DocumentPage`, `DocumentChunk`, `DocumentSummary`, `ExtractedItem`, `ChatSession`, `ChatMessage`, `DocumentComparison`, `AuditLog`).
  - `app/services/document_parser.py`: Page-aware PDF (PyMuPDF + optional Tesseract OCR fallback), DOCX (`python-docx`), and TXT extraction.
  - `app/services/chunking.py` & `embedding.py` & `vector_store.py`: Overlapping chunking + `all-MiniLM-L6-v2` embeddings + persistent per-document FAISS `IndexFlatIP`.
  - `app/services/llm_service.py`: Modular `LLMProvider` abstraction supporting **Google Gemini** (`google-genai`) and **OpenAI-Compatible** endpoints.
  - `app/services/extraction_service.py`, `rag_service.py`, `comparison_service.py`, `report_service.py`.
- **Frontend (`frontend/`)**:
  - React + Vite + Tailwind CSS + Lucide icons.
  - Split-screen traceable Document Workspace with dark navy PDF/page viewer, clickable page citations, streaming RAG Q&A, structured field extraction with confidence badges, side-by-side comparison, PDF/JSON exports, and real evaluation metrics.

## Quick Start (Local Development)

### 1. Backend
```powershell
cd "D:\Hackathon Project\backend"
copy .env.example .env
# Edit .env and add your GEMINI_API_KEY (or configure it in the Settings UI)
.\.venv\Scripts\uvicorn app.main:app --reload --port 8000
```

### 2. Frontend
```powershell
cd "D:\Hackathon Project\frontend"
npm run dev
```

Open `http://localhost:5173`. Click **One-Click Demo Analyst Login** or register a new account.

## Production Deployment (PostgreSQL + Docker)
```bash
GEMINI_API_KEY=your_key docker compose up --build -d
```
