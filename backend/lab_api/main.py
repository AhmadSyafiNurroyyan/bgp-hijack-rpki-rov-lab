from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Literal

import yaml
from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict

from .operations import OperationConflict, OperationManager
from .runtime import get_lab_status
from .topology import load_topology


PROJECT_ROOT = Path(__file__).resolve().parents[2]
ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
}


class ActionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["build", "up", "down", "clean", "routinator-start", "routinator-stop"]


def _lab_name() -> str:
    with (PROJECT_ROOT / "topology.clab.yml").open(encoding="utf-8") as file:
        data = yaml.safe_load(file)
    name = data.get("name") if isinstance(data, dict) else None
    if not isinstance(name, str) or not name:
        raise RuntimeError("topology.clab.yml must define a lab name")
    return name


def create_app(manager: OperationManager | None = None) -> FastAPI:
    app = FastAPI(title="BGP ROV Lab Local API", version="0.1.0")
    app.state.operation_manager = manager or OperationManager(PROJECT_ROOT, _lab_name())
    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(ALLOWED_ORIGINS),
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    @app.middleware("http")
    async def protect_browser_actions(request: Request, call_next):
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            origin = request.headers.get("origin")
            if origin not in ALLOWED_ORIGINS:
                return Response(
                    content=json.dumps({"detail": "Browser actions require an approved local dashboard origin"}),
                    status_code=status.HTTP_403_FORBIDDEN,
                    media_type="application/json",
                )
        return await call_next(request)

    @app.get("/api/health")
    def health():
        return {"available": True, "service": "local-lab-api"}

    @app.get("/api/lab/status")
    def lab_status():
        return get_lab_status(PROJECT_ROOT, _lab_name())

    @app.get("/api/topology")
    def topology():
        try:
            return load_topology(PROJECT_ROOT)
        except (OSError, ValueError, yaml.YAMLError) as exc:
            raise HTTPException(status_code=500, detail=f"Could not load repository topology: {exc}") from exc

    @app.get("/api/results/latest")
    def latest_result():
        path = PROJECT_ROOT / "results" / "latest.json"
        if not path.is_file():
            return {"available": False, "result": None, "error": "No experiment results are available yet"}
        try:
            with path.open(encoding="utf-8") as file:
                result = json.load(file)
        except (OSError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=500, detail=f"Latest result file is invalid: {exc}") from exc
        if not isinstance(result, dict) or not isinstance(result.get("scenarios"), list):
            raise HTTPException(status_code=500, detail="Latest result file does not match the experiment result format")
        return {"available": True, "result": result, "error": None}

    @app.get("/api/results/history")
    def result_history():
        directory = PROJECT_ROOT / "results" / "history"
        if not directory.is_dir():
            return {"available": False, "runs": [], "error": "No experiment history is available yet"}
        runs = []
        for path in sorted(directory.glob("*.json"), reverse=True):
            try:
                with path.open(encoding="utf-8") as file:
                    result = json.load(file)
            except (OSError, json.JSONDecodeError) as exc:
                raise HTTPException(status_code=500, detail=f"History file {path.name} is invalid: {exc}") from exc
            if not isinstance(result, dict) or not isinstance(result.get("scenarios"), list):
                raise HTTPException(status_code=500, detail=f"History file {path.name} has an invalid result format")
            runs.append(result)
        return {"available": bool(runs), "runs": runs, "error": None if runs else "No experiment history is available yet"}

    @app.post("/api/operations", status_code=status.HTTP_202_ACCEPTED)
    def start_operation(request: ActionRequest):
        try:
            return app.state.operation_manager.submit(request.action)
        except OperationConflict as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    @app.get("/api/operations/active")
    def active_operation():
        return {"operation": app.state.operation_manager.active()}

    @app.get("/api/operations/{operation_id}")
    def get_operation(operation_id: str):
        operation = app.state.operation_manager.get(operation_id)
        if operation is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Operation not found")
        return operation

    return app


app = create_app()


def run() -> None:
    import uvicorn

    host = os.environ.get("LAB_API_HOST", "127.0.0.1")
    if host not in ("127.0.0.1", "::1", "localhost"):
        raise RuntimeError("The lab API must bind to loopback; remote binding is disabled")
    uvicorn.run("lab_api.main:app", host=host, port=int(os.environ.get("LAB_API_PORT", "8000")))


if __name__ == "__main__":
    run()
