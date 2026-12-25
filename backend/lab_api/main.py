from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Literal

import yaml
from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, model_validator

from .operations import OperationConflict, OperationManager, cli_commands
from .runtime import get_lab_status
from .sessions import SessionManager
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
    action: Literal[
        "build",
        "up",
        "down",
        "clean",
        "routinator-start",
        "routinator-stop",
        "scenario",
        "toggle",
        "reset",
        "cli",
    ]
    scenario_id: Literal["S0", "S1", "S2", "S3a", "S3b", "S3c", "S4a", "S4b"] | None = None
    feature: Literal["rov", "hijack", "dns64", "nat64"] | None = None
    enabled: bool | None = None
    node_id: Literal[
        "router-isp",
        "router-origin",
        "router-hijacker",
        "router-validator",
        "web-server-origin",
        "decoy-target",
        "gateway-nat64-dns64",
        "client-v6",
        "client-dualstack",
        "rpki-server",
    ] | None = None
    command_id: str | None = None

    @model_validator(mode="after")
    def validate_action_parameters(self):
        if self.action == "scenario":
            if (
                self.scenario_id is None
                or self.feature is not None
                or self.enabled is not None
                or self.node_id is not None
                or self.command_id is not None
            ):
                raise ValueError("A scenario action requires only a supported scenario_id")
        elif self.action == "toggle":
            if self.feature is None or self.enabled is None or self.scenario_id is not None:
                raise ValueError("A toggle action requires only a supported feature and enabled value")
            if self.node_id is not None or self.command_id is not None:
                raise ValueError("A toggle action does not accept CLI parameters")
        elif self.action == "cli":
            if (
                self.node_id is None
                or self.command_id is None
                or self.scenario_id is not None
                or self.feature is not None
                or self.enabled is not None
            ):
                raise ValueError("A CLI action requires only a supported node_id and command_id")
        elif (
            self.scenario_id is not None
            or self.feature is not None
            or self.enabled is not None
            or self.node_id is not None
            or self.command_id is not None
        ):
            raise ValueError("This action does not accept scenario or feature parameters")
        return self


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
    project_root = app.state.operation_manager.project_root
    app.state.project_root = project_root
    app.state.session_manager = SessionManager(project_root)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=sorted(ALLOWED_ORIGINS),
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "X-Lab-Session"],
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
        session_id = request.headers.get("x-lab-session")
        if session_id:
            try:
                app.state.session_manager.touch(session_id)
            except ValueError as exc:
                return Response(
                    content=json.dumps({"detail": str(exc)}),
                    status_code=status.HTTP_400_BAD_REQUEST,
                    media_type="application/json",
                )
        return await call_next(request)

    @app.get("/api/health")
    def health():
        return {"available": True, "service": "local-lab-api"}

    @app.post("/api/sessions", status_code=status.HTTP_201_CREATED)
    def create_session():
        return {"session_id": app.state.session_manager.create()}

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
    def latest_result(request: Request):
        session_id = request.headers.get("x-lab-session")
        root = (
            app.state.session_manager.session_path(session_id)
            if session_id
            else app.state.project_root / "results"
        )
        path = root / "latest.json"
        history_directory = root / "history"
        history_files = sorted(history_directory.glob("*.json"), reverse=True) if history_directory.is_dir() else []
        latest_history = history_files[0] if history_files else None
        selected_path = latest_history if latest_history is not None else path
        if not selected_path.is_file():
            return {"available": False, "result": None, "error": "No experiment results are available yet"}
        try:
            with selected_path.open(encoding="utf-8") as file:
                result = json.load(file)
        except (OSError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=500, detail=f"Latest result file {selected_path.name} is invalid: {exc}") from exc
        if not isinstance(result, dict) or not isinstance(result.get("scenarios"), list):
            raise HTTPException(status_code=500, detail=f"Latest result file {selected_path.name} has an invalid format")
        return {"available": True, "result": result, "error": None}

    @app.get("/api/results/history")
    def result_history(request: Request):
        session_id = request.headers.get("x-lab-session")
        root = (
            app.state.session_manager.session_path(session_id)
            if session_id
            else app.state.project_root / "results"
        )
        directory = root / "history"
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

    @app.get("/api/lab/control-state")
    def control_state(request: Request):
        session_id = request.headers.get("x-lab-session")
        root = (
            app.state.session_manager.session_path(session_id)
            if session_id
            else app.state.project_root / "results"
        )
        path = root / "lab-state.json"
        if not path.is_file():
            return {
                "available": False,
                "state": None,
                "error": "No confirmed dashboard operation has recorded a lab state yet",
            }
        try:
            with path.open(encoding="utf-8") as file:
                state = json.load(file)
        except (OSError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=500, detail=f"Lab state file is invalid: {exc}") from exc
        if not isinstance(state, dict) or not isinstance(state.get("components"), dict):
            raise HTTPException(status_code=500, detail="Lab state file does not match the control-state format")
        return {"available": True, "state": state, "error": None}

    @app.get("/api/cli/{node_id}/commands")
    def command_catalog(node_id: str):
        try:
            commands = cli_commands(node_id)
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
        return {"node_id": node_id, "commands": commands}

    @app.post("/api/operations", status_code=status.HTTP_202_ACCEPTED)
    def start_operation(request: ActionRequest, http_request: Request):
        try:
            return app.state.operation_manager.submit(
                request.action,
                scenario_id=request.scenario_id,
                feature=request.feature,
                enabled=request.enabled,
                session_id=http_request.headers.get("x-lab-session"),
                node_id=request.node_id,
                command_id=request.command_id,
            )
        except OperationConflict as exc:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc

    @app.get("/api/operations/active")
    def active_operation(request: Request):
        return {"operation": app.state.operation_manager.active(request.headers.get("x-lab-session"))}

    @app.get("/api/operations/{operation_id}")
    def get_operation(operation_id: str, request: Request):
        operation = app.state.operation_manager.get(operation_id, request.headers.get("x-lab-session"))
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
