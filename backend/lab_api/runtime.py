from __future__ import annotations

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .topology import ROUTER_ASN, load_topology


def _run_readonly(command: list[str], timeout: int = 8) -> tuple[str | None, str | None]:
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
            shell=False,
        )
    except FileNotFoundError as exc:
        return None, f"Required executable is unavailable: {exc.filename}"
    except subprocess.TimeoutExpired:
        return None, f"Read-only status command exceeded its {timeout}-second timeout"
    except OSError as exc:
        return None, f"Could not run read-only status command: {exc}"
    if result.returncode != 0:
        message = result.stderr.strip() or f"Command exited with {result.returncode}"
        return None, message
    return result.stdout, None


def get_lab_status(project_root: Path, lab_name: str) -> dict[str, Any]:
    topology = load_topology(project_root)
    names = [node["id"] for node in topology["nodes"]]
    output, error = _run_readonly(
        ["docker", "ps", "-a", "--filter", f"name=clab-{lab_name}-", "--format", "{{.Names}}\t{{.State}}"]
    )
    if error:
        return {
            "available": False,
            "state": "unavailable",
            "error": error,
            "observed_at": _now(),
            "nodes": [{"id": name, "state": "unavailable"} for name in names],
            "bgp_peers": {"state": "unavailable", "peers": [], "error": error},
            "rtr": {"state": "unavailable", "error": error},
        }

    states: dict[str, str] = {}
    for line in (output or "").splitlines():
        parts = line.split("\t", 1)
        if len(parts) != 2:
            continue
        prefix = f"clab-{lab_name}-"
        if parts[0].startswith(prefix):
            states[parts[0][len(prefix) :]] = parts[1].strip().lower()
    node_states = [
        {
            "id": name,
            "state": states.get(name, "not-found"),
        }
        for name in names
    ]
    all_running = bool(names) and all(item["state"] == "running" for item in node_states)
    any_running = any(item["state"] == "running" for item in node_states)
    if all_running:
        lab_state = "running"
    elif any_running:
        lab_state = "partial"
    elif any(item["state"] != "not-found" for item in node_states):
        lab_state = "stopped"
    else:
        lab_state = "not-deployed"

    with ThreadPoolExecutor(max_workers=2) as executor:
        bgp_future = executor.submit(_get_bgp_peers, lab_name)
        rtr_future = executor.submit(_get_rtr_status, lab_name)
        bgp = bgp_future.result()
        rtr = rtr_future.result()
    return {
        "available": True,
        "state": lab_state,
        "error": None,
        "observed_at": _now(),
        "nodes": node_states,
        "bgp_peers": bgp,
        "rtr": rtr,
        "routinator_state": next(
            (item["state"] for item in node_states if item["id"] == "rpki-server"),
            "unavailable",
        ),
    }


def _get_bgp_peers(lab_name: str) -> dict[str, Any]:
    peers: list[dict[str, Any]] = []
    errors = []

    def read_router(router: str) -> tuple[str, tuple[str | None, str | None]]:
        command = ["docker", "exec", f"clab-{lab_name}-{router}", "vtysh", "-c", "show bgp summary json"]
        return router, _run_readonly(command)

    with ThreadPoolExecutor(max_workers=2) as executor:
        router_results = executor.map(read_router, ("router-isp", "router-validator"))

    for router, (output, error) in router_results:
        if error:
            errors.append(f"{router}: {error}")
            continue
        try:
            data = json.loads(output or "")
            raw_peers = data["ipv4Unicast"]["peers"]
            for address, details in raw_peers.items():
                peers.append(
                    {
                        "router": router,
                        "local_as": ROUTER_ASN[router],
                        "address": address,
                        "remote_as": details.get("remoteAs"),
                        "state": details.get("state", "unavailable"),
                    }
                )
        except (json.JSONDecodeError, KeyError, TypeError) as exc:
            errors.append(f"{router}: Invalid BGP summary response: {exc}")
    return {
        "state": "available" if not errors else ("partial" if peers else "unavailable"),
        "peers": peers,
        "error": "; ".join(errors) if errors else None,
    }


def _get_rtr_status(lab_name: str) -> dict[str, Any]:
    output, error = _run_readonly(
        [
            "docker",
            "exec",
            f"clab-{lab_name}-router-validator",
            "vtysh",
            "-c",
            "show rpki cache-connection json",
        ]
    )
    if error:
        return {"state": "unavailable", "error": error}
    try:
        data = json.loads(output or "")
        connections = data.get("connections", [])
        if not connections:
            return {"state": "disconnected", "error": None}
        return {
            "state": connections[0].get("state", "unavailable"),
            "error": None,
        }
    except (json.JSONDecodeError, TypeError) as exc:
        return {"state": "unavailable", "error": f"Invalid RTR response: {exc}"}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()
