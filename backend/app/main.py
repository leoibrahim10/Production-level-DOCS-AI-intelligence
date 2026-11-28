from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse

from app.config import get_settings
from app.database import init_db
from app.models.db_models import User
from app.routes import (
    auth,
    chat,
    comparison,
    documents,
    evaluation,
    extraction,
    reports,
    settings as settings_route,
    summary,
    upload,
)
from app.services.events import event_broker
from app.utils.security import get_current_user

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    event_broker.set_loop(asyncio.get_running_loop())
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Intelligent Document Analysis, Extraction, Grounded RAG & Comparison Platform",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(upload.router)
app.include_router(documents.router)
app.include_router(summary.router)
app.include_router(extraction.router)
app.include_router(chat.router)
app.include_router(comparison.router)
app.include_router(reports.router)
app.include_router(evaluation.router)
app.include_router(settings_route.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "database": "postgresql" if settings.DATABASE_URL.startswith("postgres") else "sqlite",
    }


@app.get("/api/events/stream")
async def stream_user_events(current_user: User = Depends(get_current_user)):
    return EventSourceResponse(event_broker.stream(current_user.id))
