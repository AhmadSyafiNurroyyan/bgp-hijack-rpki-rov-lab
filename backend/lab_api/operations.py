from __future__ import annotations

import subprocess
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


ACTION_COMMANDS = {
    "build": [("make", "build")],
    "up": [("make", "up")],
    "down": [("make", "down")],
    "clean": [("make", "clean")],
}
ACTION_TIMEOUTS = {
    "build": 900,
    "up": 1200,
    "down": 300,
    "clean": 120,
    "routinator-start": 30,
    "routinator-stop": 30,
}
MAX_OUTPUT_CHARS = 20000


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class OperationConflict(Exception):
    pass


class OperationManager:
    def __init__(self, project_root: Path, lab_name: str, executor=None):
        self.project_root = project_root
        self.lab_name = lab_name
        self.executor = executor or self._execute
        self._lock = threading.RLock()
        self._operations: dict[str, dict[str, Any]] = {}
        self._active_id: str | None = None

    @staticmethod
    def _execute(command: tuple[str, ...], cwd: Path, timeout: int) -> subprocess.CompletedProcess:
        return subprocess.run(
            list(command),
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            shell=False,
        )

    def submit(self, action: str) -> dict[str, Any]:
        if action in ACTION_COMMANDS:
            commands = ACTION_COMMANDS[action]
        elif action in ("routinator-start", "routinator-stop"):
            verb = "start" if action.endswith("start") else "stop"
            commands = [("docker", verb, f"clab-{self.lab_name}-rpki-server")]
        else:
            raise ValueError("Unsupported lab action")

        operation_id = str(uuid.uuid4())
        operation = {
            "id": operation_id,
            "action": action,
            "status": "queued",
            "created_at": utc_now(),
            "started_at": None,
            "finished_at": None,
            "exit_code": None,
            "output": "",
            "error": None,
        }
        with self._lock:
            if self._active_id is not None:
                active = self._operations[self._active_id]
                if active["status"] in ("queued", "running"):
                    raise OperationConflict(f"Operation {active['id']} is still {active['status']}")
            self._operations[operation_id] = operation
            self._active_id = operation_id

        thread = threading.Thread(
            target=self._run,
            args=(operation_id, action, commands),
            daemon=True,
            name=f"lab-operation-{action}",
        )
        thread.start()
        return self.get(operation_id)

    def _run(self, operation_id: str, action: str, commands: list[tuple[str, ...]]) -> None:
        timeout = ACTION_TIMEOUTS[action]
        output: list[str] = []
        with self._lock:
            self._operations[operation_id]["status"] = "running"
            self._operations[operation_id]["started_at"] = utc_now()

        try:
            for command in commands:
                result = self.executor(command, self.project_root, timeout)
                combined = (result.stdout or "") + (result.stderr or "")
                if combined:
                    output.append(f"$ {' '.join(command)}\n{combined.rstrip()}")
                if result.returncode != 0:
                    with self._lock:
                        operation = self._operations[operation_id]
                        operation["status"] = "failed"
                        operation["exit_code"] = result.returncode
                        operation["error"] = f"Command failed with exit code {result.returncode}: {' '.join(command)}"
                    break
            else:
                with self._lock:
                    self._operations[operation_id]["status"] = "succeeded"
                    self._operations[operation_id]["exit_code"] = 0
        except subprocess.TimeoutExpired as exc:
            if exc.stdout:
                output.append(str(exc.stdout))
            if exc.stderr:
                output.append(str(exc.stderr))
            with self._lock:
                operation = self._operations[operation_id]
                operation["status"] = "failed"
                operation["error"] = f"Operation exceeded its {timeout}-second timeout"
        except FileNotFoundError as exc:
            with self._lock:
                operation = self._operations[operation_id]
                operation["status"] = "failed"
                operation["error"] = f"Required executable is unavailable: {exc.filename}"
        except OSError as exc:
            with self._lock:
                operation = self._operations[operation_id]
                operation["status"] = "failed"
                operation["error"] = f"Could not start operation: {exc}"
        finally:
            rendered = "\n\n".join(output)
            if len(rendered) > MAX_OUTPUT_CHARS:
                rendered = rendered[-MAX_OUTPUT_CHARS:] + "\n[Earlier output truncated]"
            with self._lock:
                operation = self._operations[operation_id]
                operation["output"] = rendered
                operation["finished_at"] = utc_now()

    def get(self, operation_id: str) -> dict[str, Any] | None:
        with self._lock:
            operation = self._operations.get(operation_id)
            return dict(operation) if operation else None

    def active(self) -> dict[str, Any] | None:
        with self._lock:
            if self._active_id is None:
                return None
            operation = self._operations[self._active_id]
            if operation["status"] not in ("queued", "running"):
                return None
            return dict(operation)
