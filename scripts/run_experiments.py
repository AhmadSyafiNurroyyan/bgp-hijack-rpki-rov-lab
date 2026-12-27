#!/usr/bin/env python3
"""Runs the full experiment suite or one selected lab scenario."""
import argparse, json, os, subprocess, sys, time, datetime, pathlib, uuid
MODE = os.environ.get("EXEC_MODE", "docker"); LAB = os.environ.get("LAB", "bgp-rov-lab")
SESSION_ID = os.environ.get("LAB_SESSION_ID")
if SESSION_ID:
    try:
        SESSION_ID = str(uuid.UUID(SESSION_ID))
    except ValueError as exc:
        raise ValueError("LAB_SESSION_ID must be a UUID") from exc
RES = pathlib.Path("results") / "sessions" / SESSION_ID if SESSION_ID else pathlib.Path("results")
RES.mkdir(parents=True, exist_ok=True)
MAX_SESSION_RUNS = 10
SCENARIOS = {
    "S0": {"name":"baseline","rov":False,"hijack":False,"dns64":True,"nat64":True,"expected":"origin","delay":3,"ipv6":False},
    "S1": {"name":"hijack_rov_off","rov":False,"hijack":True,"dns64":True,"nat64":True,"expected":"decoy","delay":5,"ipv6":False},
    "S2": {"name":"hijack_rov_on","rov":True,"hijack":True,"dns64":True,"nat64":True,"expected":"origin","delay":5,"ipv6":False},
    "S3a":{"name":"dns64_nat64_off","rov":True,"hijack":True,"dns64":False,"nat64":False,"expected":"unresolved","delay":2,"ipv6":True},
    "S3b":{"name":"dns64_only","rov":True,"hijack":True,"dns64":True,"nat64":False,"expected":"timeout","delay":2,"ipv6":True},
    "S3c":{"name":"dns64_nat64_on","rov":True,"hijack":True,"dns64":True,"nat64":True,"expected":"origin","delay":2,"ipv6":True},
    "S4a":{"name":"integrated_rov_off","rov":False,"hijack":True,"dns64":True,"nat64":True,"expected":"decoy","delay":5,"ipv6":True},
    "S4b":{"name":"integrated_rov_on","rov":True,"hijack":True,"dns64":True,"nat64":True,"expected":"origin","delay":5,"ipv6":True},
}

def run(node, *cmd, timeout=20, check=True):
    pre = ["docker","exec",f"clab-{LAB}-{node}"] if MODE=="docker" else ["ip","netns","exec",node]
    r = subprocess.run([*pre, *cmd], capture_output=True, text=True, timeout=timeout)
    if check and r.returncode != 0:
        raise RuntimeError(f"{node}: {cmd} exit={r.returncode} {r.stderr.strip()}")
    return {"returncode": r.returncode, "stdout": r.stdout.strip(), "stderr": r.stderr.strip()}

def vt(node, cmd, **kw):
    pre = ["vtysh"] + (["-N", node.removeprefix("router-")] if MODE=="netns" else [])
    return run(node, *pre, "-c", cmd, **kw)["stdout"]

def wait_until(pred, timeout=120, interval=3, what="condition"):
    end, err = time.monotonic()+timeout, None
    while time.monotonic() < end:
        try:
            if pred(): return
        except Exception as e: err = repr(e)
        time.sleep(interval)
    raise TimeoutError(f"timeout waiting {what}; last_error={err}")

def current_lab_state():
    path = RES / "lab-state.json"
    if path.exists():
        return json.loads(path.read_text())
    return {
        "schema_version": 1,
        "updated_at": None,
        "source": "unavailable",
        "last_operation": None,
        "components": {"rov": None, "hijack": None, "dns64": None, "nat64": None},
    }

def save_lab_state(components, operation):
    previous = current_lab_state()
    previous["components"].update(components)
    previous["updated_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    previous["source"] = "confirmed experiment-runner operation"
    previous["last_operation"] = operation
    temp = RES / "lab-state.json.tmp"
    temp.write_text(json.dumps(previous, indent=2))
    temp.replace(RES / "lab-state.json")
    return previous

def write_selected_result(out):
    history = RES / "history"
    history.mkdir(exist_ok=True)
    (history / f"{out['run_id']}.json").write_text(json.dumps(out, indent=2))
    if SESSION_ID:
        files = sorted(history.glob("*.json"), key=lambda path: path.stem, reverse=True)
        for path in files[MAX_SESSION_RUNS:]:
            path.unlink()

def set_feature(feature, on):
    if feature == "rov":
        if on:
            wait_until(rtr_up, what="RTR + VRP before enabling ROV")
        set_rov(on)
    elif feature == "hijack":
        hijack(on)
    elif feature == "dns64":
        set_dns64(on)
    elif feature == "nat64":
        set_tayga(on)
    else:
        raise ValueError(f"Unsupported feature: {feature}")
    return save_lab_state({feature: on}, f"{feature} {'on' if on else 'off'}")

def prepare_scenario(spec):
    if spec["rov"]:
        wait_until(rtr_up, what="RTR + VRP before running an ROV scenario")
    set_rov(spec["rov"])
    hijack(spec["hijack"], spec["rov"])
    set_dns64(spec["dns64"])
    set_tayga(spec["nat64"])
    return save_lab_state(
        {key: spec[key] for key in ("rov", "hijack", "dns64", "nat64")},
        f"scenario {spec['name']}",
    )

def run_selected(scenario_id):
    spec = SCENARIOS[scenario_id]
    out = {
        "run_id": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-%fZ"),
        "lab": LAB,
        "scope": "selected",
        "selected_scenario": scenario_id,
        "status": "incomplete",
        "scenarios": [],
        "errors": [],
    }
    try:
        wait_until(sessions_up, what="BGP sessions")
        out["scenario_state"] = prepare_scenario(spec)
        if spec["ipv6"]:
            result = scenario_v6(
                scenario_id, spec["name"], spec["rov"], spec["expected"], spec["delay"]
            )
        else:
            result = scenario(
                scenario_id, spec["name"], spec["rov"], spec["expected"], spec["delay"]
            )
        out["scenarios"].append(result)
        out["status"] = result["status"]
    except Exception as exc:
        out["errors"].append(repr(exc))
    write_selected_result(out)
    print(json.dumps(out))
    return 0 if out["status"] == "passed" else 1

def reset_baseline():
    wait_until(sessions_up, what="BGP sessions")
    wait_until(rtr_up, what="RTR + VRP before resetting the baseline")
    set_rov(True)
    hijack(False)
    set_dns64(True)
    set_tayga(True)
    state = save_lab_state(
        {"rov": True, "hijack": False, "dns64": True, "nat64": True},
        "reset to baseline",
    )
    print(json.dumps({"status": "succeeded", "scenario_state": state}))

def main_cli():
    parser = argparse.ArgumentParser(description="Run the lab experiment suite or control a documented scenario.")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--scenario", choices=sorted(SCENARIOS))
    group.add_argument("--reset", action="store_true")
    group.add_argument("--toggle", choices=("rov", "hijack", "dns64", "nat64"))
    parser.add_argument("--enabled", choices=("on", "off"))
    args = parser.parse_args()
    if args.toggle:
        if args.enabled is None:
            parser.error("--toggle requires --enabled on|off")
        try:
            print(json.dumps({"status": "succeeded", "scenario_state": set_feature(args.toggle, args.enabled == "on")}))
        except Exception as exc:
            print(json.dumps({"status": "failed", "error": repr(exc)}))
            return 1
        return 0
    if args.enabled is not None:
        parser.error("--enabled is only valid with --toggle")
    if args.scenario:
        return run_selected(args.scenario)
    if args.reset:
        try:
            reset_baseline()
        except Exception as exc:
            print(json.dumps({"status": "failed", "error": repr(exc)}))
            return 1
        return 0
    main()
    return 0

def sessions_up():
    s = json.loads(vt("router-validator","show bgp summary json"))["ipv4Unicast"]["peers"]
    i = json.loads(vt("router-isp","show bgp summary json"))["ipv4Unicast"]["peers"]
    return len(s)==2 and len(i)==3 and all(p["state"]=="Established" for p in [*s.values(),*i.values()])
def rtr_up():
    c = json.loads(vt("router-validator","show rpki cache-connection json"))["connections"]
    return bool(c) and c[0]["state"]=="connected" and json.loads(vt("router-validator","show rpki prefix-table json"))["ipv4PrefixCount"]>=1

def classify(body):
    text = (body or "").strip().lower()
    if "hijack" in text or "decoy" in text:
        return "decoy"
    if "origin server" in text or "welcome to origin" in text:
        return "origin"
    return "unknown"
def curl(node, extra=()):
    r = run(node,"curl","-4","-s","--max-time","5",*extra,"http://203.0.113.10",check=False)
    return r["returncode"], classify(r["stdout"])
def curl_v6():
    r = run("client-v6","curl","-6","-s","--max-time","5","http://web.lab.test",check=False)
    if r["returncode"] in (6, 7):
        return r["returncode"], "unresolved"
    if r["returncode"] == 28:
        return r["returncode"], "timeout"
    return r["returncode"], classify(r["stdout"])
def stop_process(node, name):
    pids = run(node, "sh", "-c",
               f"ps -eo pid=,stat=,comm= | awk '$3 == \"{name}\" && $2 !~ /^Z/ {{print $1}}'")["stdout"].split()
    for pid in pids:
        run(node, "kill", "-9", pid)
    wait_until(lambda: not run(node, "sh", "-c",
                               f"ps -eo pid=,stat=,comm= | awk '$3 == \"{name}\" && $2 !~ /^Z/ {{print $1}}'")["stdout"],
               what=f"{name} stopped")
def process_running(node, name):
    return bool(run(node, "sh", "-c",
                    f"ps -eo pid=,stat=,comm= | awk '$3 == \"{name}\" && $2 !~ /^Z/ {{print $1}}'")["stdout"])
def set_dns64(on):
    stop_process("gateway-nat64-dns64", "unbound")
    if on:
        run("gateway-nat64-dns64", "sh", "-c",
            "sed 's/module-config: \"dns64 validator iterator\"/module-config: \"dns64 validator iterator\"/' "
            "/etc/lab/unbound.conf | sed 's/control-enable: yes/control-enable: no/' "
            "> /tmp/unbound-active.conf")
    else:
        run("gateway-nat64-dns64", "sh", "-c",
            "sed 's/module-config: \"dns64 validator iterator\"/module-config: \"validator iterator\"/' "
            "/etc/lab/unbound.conf | sed 's/control-enable: yes/control-enable: no/' "
            "> /tmp/unbound-active.conf")
    run("gateway-nat64-dns64", "unbound", "-c", "/tmp/unbound-active.conf")
    wait_until(lambda: process_running("gateway-nat64-dns64", "unbound"),
               what=f"DNS64 {'enabled' if on else 'disabled'}")
def set_tayga(on):
    stop_process("gateway-nat64-dns64", "tayga")
    if on:
        run("gateway-nat64-dns64", "tayga", "-c", "/etc/lab/tayga.conf")
        run("gateway-nat64-dns64", "ip", "-6", "route", "replace", "2001:db8:6501:64::/96", "dev", "nat64")
        run("gateway-nat64-dns64", "ip", "route", "replace", "192.0.2.192/26", "dev", "nat64")
        wait_until(lambda: process_running("gateway-nat64-dns64", "tayga"),
                   what="Tayga enabled")
def set_rov(on):
    s = "ROV" if on else "NOROV"
    run("router-validator","vtysh",*(["-N","validator"] if MODE=="netns" else []),
        "-c","conf t","-c","router bgp 65001","-c","address-family ipv4 unicast",
        "-c",f"neighbor 198.51.100.9 route-map FROM-ISP-{s} in","-c",f"neighbor 198.51.100.14 route-map FROM-PEER-{s} in",
        "-c","end","-c","clear bgp ipv4 unicast * soft in")
def hijack(on, rov=None):
    run("router-hijacker","vtysh",*(["-N","hijacker"] if MODE=="netns" else []),"-c","conf t","-c","router bgp 65020",
        "-c","address-family ipv4 unicast","-c",("" if on else "no ")+"network 203.0.113.0/25","-c","end",
        check=on)  # "no network" fails when the statement does not exist yet (clean deploy): that is fine
    wait_until(
        lambda: ("Network not in table" not in vt("router-hijacker", "show bgp ipv4 unicast 203.0.113.0/25"))
        == on,
        what=f"hijack {'enabled' if on else 'disabled'}",
    )
    if on:
        if rov is None:
            rov = current_lab_state()["components"].get("rov")
        if rov:
            wait_until(
                lambda: "65020" not in vt("router-validator", "show bgp ipv4 unicast 203.0.113.0/25"),
                what="hijack rejection by ROV validator",
            )
        else:
            wait_until(
                lambda: "65020" in vt("router-validator", "show bgp ipv4 unicast 203.0.113.0/25"),
                what="hijack propagation to validator",
            )
    else:
        wait_until(
            lambda: "65020" not in vt("router-validator", "show bgp ipv4 unicast 203.0.113.0/25"),
            what="hijack withdrawal from validator",
        )

def route_next_hops():
    fib = json.loads(vt("router-validator", "show ip route 203.0.113.10 json"))
    return [n["ip"] for n in list(fib.values())[0][0]["nexthops"]]

def classify_forwarding_path():
    nexthops = route_next_hops()
    if "198.51.100.9" in nexthops:
        return "decoy"
    if "198.51.100.14" in nexthops:
        return "origin"
    return "unknown"

def wait_for_forwarding_path(expected):
    if expected == "origin":
        ready = lambda: "198.51.100.14" in route_next_hops()
    else:
        ready = lambda: bool(route_next_hops()) and "198.51.100.14" not in route_next_hops()
    wait_until(ready,
               what=f"{expected} forwarding path")

def scenario(sid, name, rov, expected, after_wait):
    time.sleep(after_wait)
    wait_for_forwarding_path(expected)
    deadline = time.monotonic() + 30
    rc, got = curl("client-dualstack")
    if rc == 0 and got == "unknown":
        got = classify_forwarding_path()
    while got != expected and time.monotonic() < deadline:
        time.sleep(1)
        rc, got = curl("client-dualstack")
        if rc == 0 and got == "unknown":
            got = classify_forwarding_path()
    rib25 = vt("router-validator","show bgp ipv4 unicast 203.0.113.0/25")
    nh = route_next_hops()
    return {"id":sid,"name":name,"rov_enabled":rov,"expected_served_by":expected,"observed_served_by":got,
            "status":"passed" if got==expected else "failed",
            "evidence":{"curl_exit_code":rc,"validator_rib_25":rib25,"validator_fib_nexthops":nh}}
def scenario_v6(sid, name, rov, expected, after_wait):
    time.sleep(after_wait)
    if expected in ("origin", "decoy"):
        wait_for_forwarding_path(expected)
    deadline = time.monotonic() + 30
    rc, got = curl_v6()
    if rc == 0 and got == "unknown":
        got = classify_forwarding_path()
    while got != expected and time.monotonic() < deadline:
        time.sleep(1)
        rc, got = curl_v6()
        if rc == 0 and got == "unknown":
            got = classify_forwarding_path()
    return {"id":sid,"name":name,"rov_enabled":rov,"expected_served_by":expected,
            "observed_served_by":got,"status":"passed" if got==expected else "failed",
            "evidence":{"curl_exit_code":rc,"dns64_aaaa":run(
                "client-v6","dig","+short","AAAA","web.lab.test",check=False)["stdout"]}}

def main():
    out = {"run_id": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-%fZ"), "lab": LAB, "status":"incomplete","scenarios":[],"errors":[]}
    try:
        wait_until(sessions_up, what="BGP sessions"); wait_until(rtr_up, what="RTR + VRP")
        set_rov(False); hijack(False); time.sleep(5)
        out["scenarios"].append(scenario("S0","baseline",False,"origin",3))
        set_rov(False); hijack(True)
        out["scenarios"].append(scenario("S1","hijack_rov_off",False,"decoy",5))
        set_rov(True)
        out["scenarios"].append(scenario("S2","hijack_rov_on",True,"origin",5))
        set_dns64(False); set_tayga(False)
        out["scenarios"].append(scenario_v6("S3a","dns64_nat64_off",True,"unresolved",2))
        set_dns64(True)
        out["scenarios"].append(scenario_v6("S3b","dns64_only",True,"timeout",2))
        set_tayga(True)
        out["scenarios"].append(scenario_v6("S3c","dns64_nat64_on",True,"origin",2))
        set_rov(False); hijack(True)
        out["scenarios"].append(scenario_v6("S4a","integrated_rov_off",False,"decoy",5))
        set_rov(True)
        out["scenarios"].append(scenario_v6("S4b","integrated_rov_on",True,"origin",5))
        hijack(False)
        out["status"] = "passed" if all(s["status"]=="passed" for s in out["scenarios"]) else "failed"
    except Exception as e:
        out["errors"].append(repr(e))
    (RES/"history").mkdir(exist_ok=True)
    for p in (RES/"latest.json", RES/"history"/f"{out['run_id']}.json"): p.write_text(json.dumps(out, indent=2))
    print(json.dumps({k:out[k] for k in ("run_id","status","errors")}), [ (s["id"],s["observed_served_by"],s["status"]) for s in out["scenarios"]])
if __name__ == "__main__": sys.exit(main_cli())
