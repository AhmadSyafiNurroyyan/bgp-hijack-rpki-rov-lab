#!/usr/bin/env python3
"""Idempotently control the Routinator container used by this lab."""

import argparse
import json
import subprocess
import sys


def main() -> int:
    parser = argparse.ArgumentParser(description="Manage an allowlisted lab service.")
    parser.add_argument("service", choices=("routinator",))
    parser.add_argument("action", choices=("start", "stop"))
    parser.add_argument("--lab", default="bgp-rov-lab")
    args = parser.parse_args()

    container = f"clab-{args.lab}-rpki-server"
    inspect = subprocess.run(
        ["docker", "inspect", "--format", "{{.State.Running}}", container],
        capture_output=True,
        text=True,
        timeout=10,
        check=False,
        shell=False,
    )
    if inspect.returncode != 0:
        print(json.dumps({"status": "failed", "error": inspect.stderr.strip() or "Container not found"}))
        return 1

    should_run = args.action == "start"
    is_running = inspect.stdout.strip().lower() == "true"
    if is_running == should_run:
        print(json.dumps({"status": "succeeded", "service": args.service, "state": "running" if should_run else "stopped", "changed": False}))
        return 0

    result = subprocess.run(
        ["docker", args.action, container],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
        shell=False,
    )
    if result.returncode != 0:
        print(json.dumps({"status": "failed", "error": result.stderr.strip() or f"docker {args.action} failed"}))
        return result.returncode
    print(json.dumps({"status": "succeeded", "service": args.service, "state": "running" if should_run else "stopped", "changed": True}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
