from __future__ import annotations

import subprocess
import time
import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi.testclient import TestClient

from lab_api.main import ALLOWED_ORIGINS, create_app
from lab_api.operations import OperationManager
from lab_api.topology import load_topology


class FakeExecutor:
    def __init__(self, result_code=0):
        self.commands = []
        self.result_code = result_code

    def __call__(self, command, cwd, timeout, session_id=None):
        self.commands.append((command, cwd, timeout, session_id))
        return subprocess.CompletedProcess(command, self.result_code, "done", "")


def wait_for_operation(client, response, headers=None):
    operation_id = response.json()["id"]
    deadline = time.monotonic() + 2
    result = None
    while time.monotonic() < deadline:
        result = client.get(f"/api/operations/{operation_id}", headers=headers).json()
        if result["status"] not in ("queued", "running"):
            return result
        time.sleep(0.01)
    raise AssertionError("Operation did not finish in time")


def make_client(executor=None, project_root=None):
    fake = executor or FakeExecutor()
    root = project_root or Path(__file__).resolve().parents[2]
    manager = OperationManager(root, "bgp-rov-lab", executor=fake)
    return TestClient(create_app(manager)), fake


def test_mutating_api_requires_approved_dashboard_origin():
    client, _ = make_client()
    denied = client.post("/api/operations", json={"action": "build"})
    assert denied.status_code == 403
    accepted = client.post(
        "/api/operations",
        json={"action": "build"},
        headers={"Origin": sorted(ALLOWED_ORIGINS)[0]},
    )
    assert accepted.status_code == 202


def test_api_rejects_unknown_fields_and_arbitrary_actions():
    client, _ = make_client()
    headers = {"Origin": "http://localhost:5173"}
    assert client.post("/api/operations", json={"action": "shell"}, headers=headers).status_code == 422
    assert client.post(
        "/api/operations",
        json={"action": "build", "command": "docker rm -f"},
        headers=headers,
    ).status_code == 422


def test_stale_running_operation_does_not_block_next_action():
    manager = OperationManager(Path(__file__).resolve().parents[2], "bgp-rov-lab", executor=FakeExecutor())
    stale_id = str(uuid.uuid4())
    stale_started = (datetime.now(timezone.utc) - timedelta(seconds=30)).isoformat()
    manager._operations[stale_id] = {
        "id": stale_id,
        "action": "cli",
        "scenario_id": None,
        "feature": None,
        "enabled": None,
        "status": "running",
        "created_at": stale_started,
        "started_at": stale_started,
        "finished_at": None,
        "exit_code": None,
        "output": "",
        "error": None,
        "node_id": "router-isp",
        "command_id": "bgp-summary",
        "session_id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    }
    manager._active_id = stale_id

    next_operation = manager.submit("cli", session_id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", node_id="router-isp", command_id="bgp-summary")

    stale = manager.get(stale_id, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
    assert stale["status"] == "failed"
    assert stale["error"] == "Operation exceeded its 12-second timeout"
    assert next_operation["status"] in ("queued", "running", "succeeded")


def test_operation_reports_real_completion():
    client, executor = make_client()
    response = client.post(
        "/api/operations",
        json={"action": "build"},
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 202
    operation_id = response.json()["id"]
    deadline = time.monotonic() + 2
    result = None
    while time.monotonic() < deadline:
        result = client.get(f"/api/operations/{operation_id}").json()
        if result["status"] not in ("queued", "running"):
            break
        time.sleep(0.01)
    assert result["status"] == "succeeded"
    assert result["exit_code"] == 0
    assert executor.commands[0][0] == ("make", "build")


def test_operation_failure_is_not_reported_as_success():
    client, executor = make_client(FakeExecutor(result_code=4))
    response = client.post(
        "/api/operations",
        json={"action": "build"},
        headers={"Origin": "http://localhost:5173"},
    )
    operation_id = response.json()["id"]
    deadline = time.monotonic() + 2
    result = None
    while time.monotonic() < deadline:
        result = client.get(f"/api/operations/{operation_id}").json()
        if result["status"] not in ("queued", "running"):
            break
        time.sleep(0.01)
    assert result["status"] == "failed"
    assert result["exit_code"] == 4
    assert result["error"]
    assert executor.commands[0][0] == ("make", "build")


def test_routinator_service_action_uses_only_the_known_container():
    client, executor = make_client()
    response = client.post(
        "/api/operations",
        json={"action": "routinator-stop"},
        headers={"Origin": "http://localhost:5173"},
    )
    wait_for_operation(client, response)
    command = executor.commands[0][0]
    assert command[1:] == (
        "scripts/manage_lab_service.py",
        "routinator",
        "stop",
        "--lab",
        "bgp-rov-lab",
    )


def test_scenario_and_feature_operations_are_enum_limited():
    client, executor = make_client()
    headers = {"Origin": "http://localhost:5173"}
    scenario = client.post(
        "/api/operations",
        json={"action": "scenario", "scenario_id": "S3b"},
        headers=headers,
    )
    assert scenario.status_code == 202
    wait_for_operation(client, scenario)
    assert executor.commands[0][0][-2:] == ("--scenario", "S3b")

    toggle = client.post(
        "/api/operations",
        json={"action": "toggle", "feature": "dns64", "enabled": False},
        headers=headers,
    )
    wait_for_operation(client, toggle)
    assert executor.commands[1][0][-3:] == ("dns64", "--enabled", "off")

    invalid = client.post(
        "/api/operations",
        json={"action": "toggle", "feature": "shell", "enabled": True},
        headers=headers,
    )
    assert invalid.status_code == 422


def test_topology_contains_ten_nodes_and_distinguishes_rtr():
    root = Path(__file__).resolve().parents[2]
    topology = load_topology(root)
    assert len(topology["nodes"]) == 10
    assert len(topology["groups"]) == 4
    assert sum(edge["type"] == "ebgp" for edge in topology["edges"]) == 4
    assert sum(edge["type"] == "rtr" for edge in topology["edges"]) == 1
    assert next(node for node in topology["nodes"] if node["id"] == "rpki-server")["asn"] is None


def test_results_api_returns_explicit_empty_state_when_results_are_missing(tmp_path):
    client, _ = make_client(project_root=tmp_path)
    result = client.get("/api/results/latest")
    assert result.status_code == 200
    assert result.json()["available"] is False
    assert result.json()["result"] is None


def test_session_results_are_isolated_and_do_not_fall_back_to_global_history(tmp_path):
    client, _ = make_client(project_root=tmp_path)
    origin = {"Origin": "http://localhost:5173"}
    first_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    second_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    results_root = tmp_path / "results"
    global_history = results_root / "history"
    global_history.mkdir(parents=True)
    (global_history / "global.json").write_text(
        json.dumps({"run_id": "global", "scenarios": []}),
        encoding="utf-8",
    )
    first_history = results_root / "sessions" / first_id / "history"
    first_history.mkdir(parents=True)
    (first_history / "first.json").write_text(
        json.dumps({"run_id": "first", "scenarios": []}),
        encoding="utf-8",
    )

    first_headers = {"X-Lab-Session": first_id}
    second_headers = {"X-Lab-Session": second_id}
    assert client.get("/api/results/latest", headers=first_headers).json()["result"]["run_id"] == "first"
    assert client.get("/api/results/history", headers=first_headers).json()["runs"][0]["run_id"] == "first"
    assert client.get("/api/results/latest", headers=second_headers).json()["result"] is None
    assert client.get("/api/results/history", headers=second_headers).json()["runs"] == []


def test_new_session_cleans_inactive_sessions_but_keeps_recent_data(tmp_path):
    client, _ = make_client(project_root=tmp_path)
    origin = {"Origin": "http://localhost:5173"}
    old_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    recent_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    old_directory = tmp_path / "results" / "sessions" / old_id
    recent_directory = tmp_path / "results" / "sessions" / recent_id
    metadata_path = old_directory / "session.json"
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    metadata["last_activity"] = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    metadata_path.write_text(json.dumps(metadata), encoding="utf-8")

    client.post("/api/sessions", headers=origin)

    assert not old_directory.exists()
    assert recent_directory.exists()


def test_first_request_from_a_new_tab_creates_its_session_and_cleans_expired_data(tmp_path):
    client, _ = make_client(project_root=tmp_path)
    origin = {"Origin": "http://localhost:5173"}
    old_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    old_directory = tmp_path / "results" / "sessions" / old_id
    metadata_path = old_directory / "session.json"
    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    metadata["last_activity"] = (datetime.now(timezone.utc) - timedelta(hours=25)).isoformat()
    metadata_path.write_text(json.dumps(metadata), encoding="utf-8")
    new_id = str(uuid.uuid4())

    response = client.get("/api/results/history", headers={"X-Lab-Session": new_id})

    assert response.status_code == 200
    assert not old_directory.exists()
    assert (tmp_path / "results" / "sessions" / new_id / "session.json").is_file()


def test_cli_catalog_and_execution_are_allowlisted_and_session_scoped(tmp_path):
    client, executor = make_client(project_root=tmp_path)
    origin = {"Origin": "http://localhost:5173"}
    session_id = client.post("/api/sessions", headers=origin).json()["session_id"]
    headers = {**origin, "X-Lab-Session": session_id}
    catalog = client.get("/api/cli/router-validator/commands").json()
    assert {item["id"] for item in catalog["commands"]} == {
        "version",
        "bgp-summary",
        "ipv4-routes",
        "rpki-cache",
    }
    response = client.post(
        "/api/operations",
        json={"action": "cli", "node_id": "router-validator", "command_id": "bgp-summary"},
        headers=headers,
    )
    assert response.status_code == 202
    completed = wait_for_operation(client, response, headers=headers)
    assert completed["status"] == "succeeded"
    assert executor.commands[0][0] == (
        "docker",
        "exec",
        "clab-bgp-rov-lab-router-validator",
        "vtysh",
        "-c",
        "show bgp summary",
    )
    assert executor.commands[0][3] == session_id
    assert "$ vtysh -c \"show bgp summary\"" in completed["output"]
    assert client.get(
        f"/api/operations/{completed['id']}",
        headers={"X-Lab-Session": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"},
    ).status_code == 404
    assert client.post(
        "/api/operations",
        json={"action": "cli", "node_id": "router-validator", "command_id": "arbitrary"},
        headers=headers,
    ).status_code == 422
    assert client.post(
        "/api/operations",
        json={
            "action": "cli",
            "node_id": "router-validator",
            "command_id": "bgp-summary",
            "command": "docker rm -f",
        },
        headers=headers,
    ).status_code == 422


def test_cli_catalog_rejects_unknown_nodes():
    client, _ = make_client()
    assert client.get("/api/cli/unknown/commands").status_code == 404
