from __future__ import annotations

import json
import shutil
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any


SESSION_RETENTION = timedelta(hours=24)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class SessionManager:
    def __init__(self, project_root: Path):
        self.sessions_root = project_root / "results" / "sessions"
        self._lock = threading.RLock()

    def create(self) -> str:
        with self._lock:
            self.cleanup_expired()
            session_id = str(uuid.uuid4())
            self._write_activity(session_id, utc_now())
            return session_id

    def touch(self, session_id: str) -> Path:
        with self._lock:
            parsed_id = self._parse_id(session_id)
            session_path = self.sessions_root / parsed_id
            now = utc_now()
            if not session_path.exists():
                self.cleanup_expired()
            metadata_path = session_path / "session.json"
            last_activity = self._last_activity(metadata_path, session_path)
            if last_activity is not None and now - last_activity >= SESSION_RETENTION:
                shutil.rmtree(session_path)
                self.cleanup_expired()
            self._write_activity(parsed_id, now)
            return session_path

    def session_path(self, session_id: str) -> Path:
        return self.sessions_root / self._parse_id(session_id)

    def cleanup_expired(self) -> None:
        with self._lock:
            if not self.sessions_root.is_dir():
                return
            now = utc_now()
            for session_path in self.sessions_root.iterdir():
                if not session_path.is_dir():
                    continue
                try:
                    self._parse_id(session_path.name)
                except ValueError:
                    continue
                last_activity = self._last_activity(session_path / "session.json", session_path)
                if last_activity is not None and now - last_activity >= SESSION_RETENTION:
                    shutil.rmtree(session_path)

    def _write_activity(self, session_id: str, timestamp: datetime) -> None:
        session_path = self.sessions_root / session_id
        session_path.mkdir(parents=True, exist_ok=True)
        metadata: dict[str, Any] = {
            "session_id": session_id,
            "last_activity": timestamp.isoformat(),
        }
        temporary_path = session_path / "session.json.tmp"
        temporary_path.write_text(json.dumps(metadata), encoding="utf-8")
        temporary_path.replace(session_path / "session.json")

    @staticmethod
    def _last_activity(metadata_path: Path, session_path: Path) -> datetime | None:
        if metadata_path.is_file():
            try:
                metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
                timestamp = datetime.fromisoformat(metadata["last_activity"])
                return timestamp if timestamp.tzinfo else timestamp.replace(tzinfo=timezone.utc)
            except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError):
                return datetime.fromtimestamp(metadata_path.stat().st_mtime, timezone.utc)
        if session_path.exists():
            return datetime.fromtimestamp(session_path.stat().st_mtime, timezone.utc)
        return None

    @staticmethod
    def _parse_id(session_id: str) -> str:
        try:
            parsed = uuid.UUID(session_id)
        except (ValueError, AttributeError, TypeError) as exc:
            raise ValueError("A valid session ID is required") from exc
        if str(parsed) != session_id.lower():
            raise ValueError("A valid session ID is required")
        return str(parsed)
