from __future__ import annotations

import importlib.util
import json
from pathlib import Path


SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "run_experiments.py"
SPEC = importlib.util.spec_from_file_location("lab_experiment_runner", SCRIPT)
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)


def test_scenario_catalog_matches_the_documented_eight_scenarios():
    assert set(runner.SCENARIOS) == {"S0", "S1", "S2", "S3a", "S3b", "S3c", "S4a", "S4b"}
    assert runner.SCENARIOS["S3a"]["expected"] == "unresolved"
    assert runner.SCENARIOS["S3b"]["expected"] == "timeout"
    assert runner.SCENARIOS["S3c"]["expected"] == "origin"


def test_hijack_rov_on_waits_for_rejection_instead_of_propagation(monkeypatch):
    monkeypatch.setattr(runner, "run", lambda *_args, **_kwargs: {"stdout": "", "returncode": 0})
    monkeypatch.setattr(runner, "wait_until", lambda predicate, **_kwargs: (_ for _ in ()).throw(AssertionError("predicate unexpectedly required wait") ) if not predicate() else None)

    validator_output = "% Network not in table"
    monkeypatch.setattr(runner, "vt", lambda node, command: "" if node == "router-validator" else "Network present")

    runner.hijack(True, rov=True)


def test_hijack_rov_off_waits_for_validator_propagation(monkeypatch):
    observed = []

    def fake_wait(predicate, **kwargs):
        assert predicate()

    monkeypatch.setattr(runner, "run", lambda *_args, **_kwargs: {"stdout": "", "returncode": 0})
    monkeypatch.setattr(runner, "wait_until", fake_wait)
    monkeypatch.setattr(runner, "vt", lambda node, command: "65020" if node == "router-validator" else "Network present")

    runner.hijack(True, rov=False)


def test_selected_run_writes_history_without_overwriting_full_suite(tmp_path, monkeypatch):
    monkeypatch.setattr(runner, "RES", tmp_path)
    latest = tmp_path / "latest.json"
    latest.write_text('{"scope":"full-suite"}', encoding="utf-8")
    monkeypatch.setattr(runner, "sessions_up", lambda: True)
    monkeypatch.setattr(runner, "wait_until", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(runner, "prepare_scenario", lambda _spec: {"components": {"rov": False}})
    monkeypatch.setattr(
        runner,
        "scenario",
        lambda sid, name, rov, expected, delay: {
            "id": sid,
            "name": name,
            "rov_enabled": rov,
            "expected_served_by": expected,
            "observed_served_by": expected,
            "status": "passed",
            "evidence": {},
        },
    )

    assert runner.run_selected("S1") == 0
    assert latest.read_text(encoding="utf-8") == '{"scope":"full-suite"}'
    files = list((tmp_path / "history").glob("*.json"))
    assert len(files) == 1
    assert json.loads(files[0].read_text(encoding="utf-8"))["selected_scenario"] == "S1"


def test_selected_run_returns_failure_when_scenario_does_not_match(tmp_path, monkeypatch):
    monkeypatch.setattr(runner, "RES", tmp_path)
    monkeypatch.setattr(runner, "sessions_up", lambda: True)
    monkeypatch.setattr(runner, "wait_until", lambda *_args, **_kwargs: None)
    monkeypatch.setattr(runner, "prepare_scenario", lambda _spec: {})
    monkeypatch.setattr(
        runner,
        "scenario",
        lambda *_args: {
            "id": "S1",
            "status": "failed",
            "expected_served_by": "decoy",
            "observed_served_by": "unknown",
        },
    )

    assert runner.run_selected("S1") == 1


def test_session_history_keeps_only_the_ten_most_recent_runs(tmp_path, monkeypatch):
    monkeypatch.setattr(runner, "RES", tmp_path)
    monkeypatch.setattr(runner, "SESSION_ID", "session-test")
    for index in range(11):
        runner.write_selected_result({"run_id": f"run-{index:02d}"})

    history = list((tmp_path / "history").glob("*.json"))
    assert len(history) == runner.MAX_SESSION_RUNS
    assert {path.stem for path in history} == {f"run-{index:02d}" for index in range(1, 11)}
