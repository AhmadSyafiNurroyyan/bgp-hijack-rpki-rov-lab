from __future__ import annotations

import subprocess
import time
from pathlib import Path

from fastapi.testclient import TestClient

from lab_api.main import ALLOWED_ORIGINS, create_app
from lab_api.operations import OperationManager
from lab_api.topology import load_topology


class FakeExecutor:
    def __init__(self, result_code=0):
        self.commands = []
        self.result_code = result_code

    def __call__(self, command, cwd, timeout):
        self.commands.append((command, cwd, timeout))
        return subprocess.CompletedProcess(command, self.result_code, "done", "")


def wait_for_operation(client, response):
    operation_id = response.json()["id"]
    deadline = time.monotonic() + 2
    result = None
    while time.monotonic() < deadline:
        result = client.get(f"/api/operations/{operation_id}").json()
        if result["status"] not in ("queued", "running"):
            return result
        time.sleep(0.01)
    raise AssertionError("Operation did not finish in time")


def make_client(executor=None):
    fake = executor or FakeExecutor()
    root = Path(__file__).resolve().parents[2]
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


def test_results_api_returns_explicit_empty_state_when_results_are_missing():
    client, _ = make_client()
    result = client.get("/api/results/latest")
    assert result.status_code == 200
    assert result.json()["available"] is False
    assert result.json()["result"] is None
