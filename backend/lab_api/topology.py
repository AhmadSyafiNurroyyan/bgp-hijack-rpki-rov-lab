from __future__ import annotations

import ipaddress
import re
from pathlib import Path
from typing import Any

import yaml


AS_GROUPS = {
    "AS65000": {"name": "ISP Transit", "nodes": ["router-isp"]},
    "AS65010": {"name": "Origin", "nodes": ["router-origin", "web-server-origin"]},
    "AS65020": {"name": "Hijacker", "nodes": ["router-hijacker", "decoy-target"]},
    "AS65001": {
        "name": "Validator",
        "nodes": [
            "router-validator",
            "gateway-nat64-dns64",
            "client-v6",
            "client-dualstack",
        ],
    },
}
ROUTER_ASN = {
    "router-isp": 65000,
    "router-origin": 65010,
    "router-hijacker": 65020,
    "router-validator": 65001,
}
NODE_ROLE = {
    "router-isp": ("router", "Transit router"),
    "router-origin": ("router", "Origin router"),
    "router-hijacker": ("router", "Hijacker router"),
    "router-validator": ("router", "ROV validator router"),
    "web-server-origin": ("server", "IPv4 origin web server"),
    "decoy-target": ("server", "Hijack decoy web server"),
    "gateway-nat64-dns64": ("gateway", "Tayga NAT64 and Unbound DNS64 gateway"),
    "client-v6": ("client", "IPv6-only client"),
    "client-dualstack": ("client", "Dual-stack control client"),
    "rpki-server": ("rpki", "Routinator RTR service"),
}
IP_ADDRESS = re.compile(r"ip(?:\s+-6)?\s+addr\s+add\s+(\S+)\s+dev\s+(\S+)")
NEIGHBOR = re.compile(r"^\s*neighbor\s+(\S+)\s+remote-as\s+(\d+)", re.MULTILINE)
RTR_CACHE = re.compile(r"^\s*rpki\s+cache\s+(\S+)\s+(\d+)", re.MULTILINE)


def _read_yaml(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as file:
        loaded = yaml.safe_load(file)
    if not isinstance(loaded, dict):
        raise ValueError(f"Topology file has an invalid root: {path}")
    return loaded


def load_topology(project_root: Path) -> dict[str, Any]:
    source = _read_yaml(project_root / "topology.clab.yml")
    topology = source.get("topology", {})
    raw_nodes = topology.get("nodes", {})
    raw_links = topology.get("links", [])
    if not isinstance(raw_nodes, dict) or not isinstance(raw_links, list):
        raise ValueError("Topology nodes or links have an invalid format")

    nodes: dict[str, dict[str, Any]] = {}
    address_owner: dict[str, str] = {}
    for node_id, config in raw_nodes.items():
        if not isinstance(config, dict):
            continue
        addresses: list[dict[str, str]] = []
        for command in config.get("exec", []):
            match = IP_ADDRESS.search(str(command))
            if match:
                address, interface = match.groups()
                addresses.append({"address": address, "interface": interface})
                address_owner[address.split("/")[0]] = node_id
        kind, role = NODE_ROLE.get(node_id, ("node", "Lab node"))
        nodes[node_id] = {
            "id": node_id,
            "label": node_id,
            "kind": kind,
            "role": role,
            "asn": ROUTER_ASN.get(node_id),
            "image": config.get("image"),
            "addresses": addresses,
            "interfaces": sorted({item["interface"] for item in addresses}),
            "connections": [],
            "runtime_status": "unavailable",
        }

    edges = []
    router_neighbors: set[tuple[str, str]] = set()
    rtr_links: set[tuple[str, str]] = set()
    for node_id in nodes:
        config_path = _config_path(project_root, raw_nodes[node_id])
        if not config_path:
            continue
        text = config_path.read_text(encoding="utf-8")
        for address, _asn in NEIGHBOR.findall(text):
            remote_node = address_owner.get(address)
            if remote_node:
                router_neighbors.add(tuple(sorted((node_id, remote_node))))
        for address, _port in RTR_CACHE.findall(text):
            remote_node = address_owner.get(address)
            if remote_node:
                rtr_links.add(tuple(sorted((node_id, remote_node))))

    for index, link in enumerate(raw_links):
        endpoints = link.get("endpoints", []) if isinstance(link, dict) else []
        if len(endpoints) != 2:
            continue
        left, right = (endpoint.split(":", 1)[0] for endpoint in endpoints)
        if left not in nodes or right not in nodes:
            continue
        pair = tuple(sorted((left, right)))
        edge_type = "rtr" if pair in rtr_links else "ebgp" if pair in router_neighbors else "data"
        edge_addresses = [
            item["address"]
            for node_id in (left, right)
            for item in nodes[node_id]["addresses"]
            if item["interface"] == endpoints[0].split(":", 1)[1]
            or item["interface"] == endpoints[1].split(":", 1)[1]
        ]
        subnet = _shared_subnet(edge_addresses)
        label = "RTR · TCP 3323" if edge_type == "rtr" else (
            f"eBGP · {subnet}" if edge_type == "ebgp" and subnet else (
                "eBGP" if edge_type == "ebgp" else subnet or "Lab link"
            )
        )
        edge = {
            "id": f"link-{index}",
            "source": left,
            "target": right,
            "type": edge_type,
            "label": label,
            "addresses": edge_addresses,
        }
        edges.append(edge)
        nodes[left]["connections"].append(right)
        nodes[right]["connections"].append(left)

    groups = [
        {"id": asn, "name": value["name"], "asn": int(asn[2:]), "nodes": value["nodes"]}
        for asn, value in AS_GROUPS.items()
    ]
    return {
        "name": source.get("name", "unknown"),
        "nodes": list(nodes.values()),
        "groups": groups,
        "edges": edges,
        "supporting_services": ["rpki-server"],
        "source": "topology.clab.yml and bound node configuration",
    }


def _config_path(project_root: Path, node: dict[str, Any]) -> Path | None:
    for binding in node.get("binds", []):
        source = str(binding).split(":", 1)[0]
        candidate = project_root / source
        if candidate.name == "frr.conf" and candidate.is_file():
            return candidate
    return None


def _shared_subnet(addresses: list[str]) -> str | None:
    parsed = []
    for address in addresses:
        try:
            parsed.append(ipaddress.ip_interface(address))
        except ValueError:
            continue
    for index, left in enumerate(parsed):
        for right in parsed[index + 1 :]:
            if left.version == right.version and left.network == right.network:
                return str(left.network)
    return None
