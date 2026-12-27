from __future__ import annotations

import json
import threading
from pathlib import Path

from lab_api import runtime


def test_lab_status_runs_bgp_and_rtr_probes_concurrently(monkeypatch):
    node_names = (
        "router-isp",
        "router-origin",
        "web-server-origin",
        "router-hijacker",
        "decoy-target",
        "router-validator",
        "rpki-server",
        "gateway-nat64-dns64",
        "client-v6",
        "client-dualstack",
    )
    probe_barrier = threading.Barrier(3, timeout=3)

    def fake_run_readonly(command, timeout=8):
        if command[1] == "ps":
            output = "\n".join(f"clab-bgp-rov-lab-{name}\trunning" for name in node_names)
            return output, None

        probe_barrier.wait()
        if command[-1] == "show bgp summary json":
            router = command[2].removeprefix("clab-bgp-rov-lab-")
            peer = "198.51.100.2" if router == "router-isp" else "198.51.100.9"
            remote_as = 65010 if router == "router-isp" else 65000
            return json.dumps({
                "ipv4Unicast": {
                    "peers": {
                        peer: {
                            "remoteAs": remote_as,
                            "state": "Established",
                        }
                    }
                }
            }), None
        return json.dumps({"connections": [{"state": "connected"}]}), None

    monkeypatch.setattr(runtime, "_run_readonly", fake_run_readonly)
    project_root = Path(__file__).resolve().parents[2]

    status = runtime.get_lab_status(project_root, "bgp-rov-lab")

    assert status["state"] == "running"
    assert status["bgp_peers"]["state"] == "available"
    assert len(status["bgp_peers"]["peers"]) == 2
    assert status["rtr"]["state"] == "connected"
