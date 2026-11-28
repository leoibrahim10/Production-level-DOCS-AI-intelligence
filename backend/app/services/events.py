from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Dict, List


class EventBroker:
    """In-process pub/sub broker for real-time SSE status updates per user."""

    def __init__(self) -> None:
        self._subscribers: Dict[str, List[asyncio.Queue]] = defaultdict(list)
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def subscribe(self, user_id: str) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=100)
        self._subscribers[user_id].append(queue)
        return queue

    def unsubscribe(self, user_id: str, queue: asyncio.Queue) -> None:
        subs = self._subscribers.get(user_id)
        if subs and queue in subs:
            subs.remove(queue)
            if not subs:
                self._subscribers.pop(user_id, None)

    async def publish(self, user_id: str, event_type: str, data: Dict[str, Any]) -> None:
        payload = {
            "event": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            **data,
        }
        for queue in list(self._subscribers.get(user_id, [])):
            try:
                queue.put_nowait(payload)
            except asyncio.QueueFull:
                pass

    def publish_sync(self, user_id: str, event_type: str, data: Dict[str, Any]) -> None:
        """Thread-safe publish from synchronous background workers."""
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(
                self.publish(user_id, event_type, data),
                self._loop,
            )

    async def stream(self, user_id: str) -> AsyncGenerator[dict, None]:
        queue = self.subscribe(user_id)
        try:
            yield {"event": "connected", "data": '{"status":"connected"}'}
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield {"event": msg["event"], "data": msg}
                except asyncio.TimeoutError:
                    yield {"event": "ping", "data": {"status": "alive"}}
        finally:
            self.unsubscribe(user_id, queue)


event_broker = EventBroker()
