from __future__ import annotations

import os
import subprocess
import sys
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
    "scenario": 600,
    "toggle": 300,
    "reset": 300,
    "routinator-start": 60,
    "routinator-stop": 60,
    "cli": 12,
}
SCENARIO_IDS = {"S0", "S1", "S2", "S3a", "S3b", "S3c", "S4a", "S4b"}
FEATURES = {"rov", "hijack", "dns64", "nat64"}
MAX_OUTPUT_CHARS = 20000
NODE_IDS = {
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
}
CLI_CATALOG = {
    node_id: {
        "ipv4-addresses": {
            "label": "Show IPv4 and IPv6 addresses",
            "description": "List interface addresses assigned to this node.",
            "display_command": "ip address show",
            "executable": ("ip", "address", "show"),
        },
        "routes": {
            "label": "Show routes",
            "description": "List the node's current kernel routing table.",
            "display_command": "ip route show",
            "executable": ("ip", "route", "show"),
        },
    }
    for node_id in NODE_IDS - {"router-isp", "router-origin", "router-hijacker", "router-validator", "rpki-server"}
}
for router_id in ("router-isp", "router-origin", "router-hijacker", "router-validator"):
    CLI_CATALOG[router_id] = {
        "version": {
            "label": "Show FRRouting version",
            "description": "Display the FRRouting version and build information.",
            "display_command": 'vtysh -c "show version"',
            "executable": ("vtysh", "-c", "show version"),
        },
        "bgp-summary": {
            "label": "Show BGP summary",
            "description": "Inspect BGP peers and their current session states.",
            "display_command": 'vtysh -c "show bgp summary"',
            "executable": ("vtysh", "-c", "show bgp summary"),
        },
        "ipv4-routes": {
            "label": "Show IPv4 routes",
            "description": "Inspect IPv4 routes installed in the router's RIB.",
            "display_command": 'vtysh -c "show ip route"',
            "executable": ("vtysh", "-c", "show ip route"),
        },
    }
    if router_id == "router-validator":
        CLI_CATALOG[router_id]["rpki-cache"] = {
            "label": "Show RTR cache connections",
            "description": "Inspect the validator's connections to RPKI caches.",
            "display_command": 'vtysh -c "show rpki cache-connection"',
            "executable": ("vtysh", "-c", "show rpki cache-connection"),
        }
CLI_CATALOG["rpki-server"] = {
    "version": {
        "label": "Show Routinator version",
        "description": "Display the Routinator version installed on this service node.",
        "display_command": "routinator --version",
        "executable": ("routinator", "--version"),
    }
}


def cli_commands(node_id: str) -> list[dict[str, str]]:
    commands = CLI_CATALOG.get(node_id)
    if commands is None:
        raise ValueError("Unsupported lab node")
    return [
        {"id": command_id, **{key: str(value) for key, value in details.items() if key != "executable"}}
        for command_id, details in commands.items()
    ]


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

    def _execute(
        self,
        command: tuple[str, ...],
        cwd: Path,
        timeout: int,
        session_id: str | None = None,
    ) -> subprocess.CompletedProcess:
        environment = os.environ.copy()
        environment["LAB"] = self.lab_name
        environment["EXEC_MODE"] = "docker"
        if session_id:
            environment["LAB_SESSION_ID"] = session_id
        return subprocess.run(
            list(command),
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            shell=False,
            env=environment,
        )

    def _expire_stale_active(self) -> None:
        if self._active_id is None:
            return
        active = self._operations[self._active_id]
        if active["status"] not in ("queued", "running"):
            return
        started_at = active.get("started_at") or active["created_at"]
        try:
            reference = datetime.fromisoformat(started_at.replace("Z", "+00:00"))
            elapsed = datetime.now(timezone.utc) - reference.astimezone(timezone.utc)
        except (AttributeError, TypeError, ValueError):
            return
        timeout = ACTION_TIMEOUTS.get(active["action"], 300)
        if elapsed.total_seconds() < timeout:
            return
        active["status"] = "failed"
        active["finished_at"] = utc_now()
        active["exit_code"] = None
        active["error"] = f"Operation exceeded its {timeout}-second timeout"

    def submit(
        self,
        action: str,
        scenario_id: str | None = None,
        feature: str | None = None,
        enabled: bool | None = None,
        session_id: str | None = None,
        node_id: str | None = None,
        command_id: str | None = None,
    ) -> dict[str, Any]:
        if action in ACTION_COMMANDS:
            commands = ACTION_COMMANDS[action]
        elif action in ("routinator-start", "routinator-stop"):
            verb = "start" if action.endswith("start") else "stop"
            commands = [
                (sys.executable, "scripts/manage_lab_service.py", "routinator", verb, "--lab", self.lab_name)
            ]
        elif action == "scenario":
            if scenario_id not in SCENARIO_IDS:
                raise ValueError("A supported scenario ID is required")
            commands = [
                (sys.executable, "scripts/run_experiments.py", "--scenario", scenario_id)
            ]
        elif action == "toggle":
            if feature not in FEATURES or not isinstance(enabled, bool):
                raise ValueError("A supported feature and enabled boolean are required")
            commands = [
                (
                    sys.executable,
                    "scripts/run_experiments.py",
                    "--toggle",
                    feature,
                    "--enabled",
                    "on" if enabled else "off",
                )
            ]
        elif action == "cli":
            if node_id not in CLI_CATALOG or command_id not in CLI_CATALOG[node_id]:
                raise ValueError("A supported node and read-only command are required")
            command_details = CLI_CATALOG[node_id][command_id]
            commands = [
                (
                    "docker",
                    "exec",
                    f"clab-{self.lab_name}-{node_id}",
                    *command_details["executable"],
                )
            ]
        elif action == "reset":
            commands = [(sys.executable, "scripts/run_experiments.py", "--reset")]
        else:
            raise ValueError("Unsupported lab action")

        operation_id = str(uuid.uuid4())
        operation = {
            "id": operation_id,
            "action": action,
            "scenario_id": scenario_id,
            "feature": feature,
            "enabled": enabled,
            "status": "queued",
            "created_at": utc_now(),
            "started_at": None,
            "finished_at": None,
            "exit_code": None,
            "output": "",
            "error": None,
            "node_id": node_id,
            "command_id": command_id,
            "session_id": session_id,
        }
        with self._lock:
            self._expire_stale_active()
            if self._active_id is not None:
                active = self._operations[self._active_id]
                if active["status"] in ("queued", "running"):
                    raise OperationConflict(f"Operation {active['id']} is still {active['status']}")
            self._operations[operation_id] = operation
            self._active_id = operation_id

        thread = threading.Thread(
            target=self._run,
            args=(operation_id, action, commands, session_id),
            daemon=True,
            name=f"lab-operation-{action}",
        )
        thread.start()
        return self.get(operation_id, session_id)

    def _run(
        self,
        operation_id: str,
        action: str,
        commands: list[tuple[str, ...]],
        session_id: str | None = None,
    ) -> None:
        timeout = ACTION_TIMEOUTS[action]
        output: list[str] = []
        with self._lock:
            self._operations[operation_id]["status"] = "running"
            self._operations[operation_id]["started_at"] = utc_now()

        try:
            for command in commands:
                result = self.executor(command, self.project_root, timeout, session_id)
                combined = (result.stdout or "") + (result.stderr or "")
                if combined:
                    display_command = " ".join(command)
                    if action == "cli":
                        operation = self._operations[operation_id]
                        node_id = operation["node_id"]
                        command_id = operation["command_id"]
                        display_command = CLI_CATALOG[node_id][command_id]["display_command"]
                    output.append(f"$ {display_command}\n{combined.rstrip()}")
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

    def get(self, operation_id: str, session_id: str | None = None) -> dict[str, Any] | None:
        with self._lock:
            operation = self._operations.get(operation_id)
            if operation and operation.get("session_id") != session_id:
                return None
            return dict(operation) if operation else None

    def active(self, session_id: str | None = None) -> dict[str, Any] | None:
        with self._lock:
            if self._active_id is None:
                return None
            operation = self._operations[self._active_id]
            if operation["status"] not in ("queued", "running") or operation.get("session_id") != session_id:
                return None
            return dict(operation)
