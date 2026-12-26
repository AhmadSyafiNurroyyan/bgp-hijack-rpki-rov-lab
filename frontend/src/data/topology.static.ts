// Generated from topology.clab.yml with backend/lab_api/topology.py
import type { Topology } from '../types/api'

export const STATIC_TOPOLOGY: Topology = {
  "name": "bgp-rov-lab",
  "nodes": [
    {
      "id": "router-isp",
      "label": "router-isp",
      "kind": "router",
      "role": "Transit router",
      "asn": 65000,
      "image": "quay.io/frrouting/frr:8.4.7",
      "addresses": [
        {
          "address": "198.51.100.1/30",
          "interface": "eth1"
        },
        {
          "address": "198.51.100.5/30",
          "interface": "eth2"
        },
        {
          "address": "198.51.100.9/30",
          "interface": "eth3"
        }
      ],
      "interfaces": [
        "eth1",
        "eth2",
        "eth3"
      ],
      "connections": [
        "router-origin",
        "router-hijacker",
        "router-validator"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "router-origin",
      "label": "router-origin",
      "kind": "router",
      "role": "Origin router",
      "asn": 65010,
      "image": "quay.io/frrouting/frr:8.4.7",
      "addresses": [
        {
          "address": "198.51.100.2/30",
          "interface": "eth1"
        },
        {
          "address": "198.51.100.14/30",
          "interface": "eth2"
        },
        {
          "address": "203.0.113.1/24",
          "interface": "eth3"
        }
      ],
      "interfaces": [
        "eth1",
        "eth2",
        "eth3"
      ],
      "connections": [
        "router-isp",
        "router-validator",
        "web-server-origin"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "web-server-origin",
      "label": "web-server-origin",
      "kind": "server",
      "role": "IPv4 origin web server",
      "asn": null,
      "image": "lab-tools:latest",
      "addresses": [
        {
          "address": "203.0.113.10/24",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-origin"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "router-hijacker",
      "label": "router-hijacker",
      "kind": "router",
      "role": "Hijacker router",
      "asn": 65020,
      "image": "quay.io/frrouting/frr:8.4.7",
      "addresses": [
        {
          "address": "198.51.100.6/30",
          "interface": "eth1"
        },
        {
          "address": "203.0.113.1/25",
          "interface": "eth2"
        }
      ],
      "interfaces": [
        "eth1",
        "eth2"
      ],
      "connections": [
        "router-isp",
        "decoy-target"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "decoy-target",
      "label": "decoy-target",
      "kind": "server",
      "role": "Hijack decoy web server",
      "asn": null,
      "image": "lab-tools:latest",
      "addresses": [
        {
          "address": "203.0.113.10/25",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-hijacker"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "router-validator",
      "label": "router-validator",
      "kind": "router",
      "role": "ROV validator router",
      "asn": 65001,
      "image": "quay.io/frrouting/frr:8.4.7",
      "addresses": [
        {
          "address": "198.51.100.10/30",
          "interface": "eth1"
        },
        {
          "address": "198.51.100.13/30",
          "interface": "eth2"
        },
        {
          "address": "192.0.2.2/30",
          "interface": "eth3"
        },
        {
          "address": "192.168.1.1/30",
          "interface": "eth4"
        },
        {
          "address": "2001:db8:6501:ff::1/64",
          "interface": "eth4"
        },
        {
          "address": "2001:db8:6501:1::1/64",
          "interface": "eth5"
        },
        {
          "address": "192.0.2.129/26",
          "interface": "eth6"
        },
        {
          "address": "2001:db8:6501:2::1/64",
          "interface": "eth6"
        }
      ],
      "interfaces": [
        "eth1",
        "eth2",
        "eth3",
        "eth4",
        "eth5",
        "eth6"
      ],
      "connections": [
        "router-isp",
        "router-origin",
        "rpki-server",
        "gateway-nat64-dns64",
        "client-v6",
        "client-dualstack"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "rpki-server",
      "label": "rpki-server",
      "kind": "rpki",
      "role": "Routinator RTR service",
      "asn": null,
      "image": "nlnetlabs/routinator:v0.15.2",
      "addresses": [
        {
          "address": "192.0.2.1/30",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-validator"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "gateway-nat64-dns64",
      "label": "gateway-nat64-dns64",
      "kind": "gateway",
      "role": "Tayga NAT64 and Unbound DNS64 gateway",
      "asn": null,
      "image": "lab-tools:latest",
      "addresses": [
        {
          "address": "192.168.1.2/30",
          "interface": "eth1"
        },
        {
          "address": "2001:db8:6501:ff::2/64",
          "interface": "eth1"
        },
        {
          "address": "2001:db8:6501:ff::3/64",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-validator"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "client-v6",
      "label": "client-v6",
      "kind": "client",
      "role": "IPv6-only client",
      "asn": null,
      "image": "lab-tools:latest",
      "addresses": [
        {
          "address": "2001:db8:6501:1::2/64",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-validator"
      ],
      "runtime_status": "unavailable"
    },
    {
      "id": "client-dualstack",
      "label": "client-dualstack",
      "kind": "client",
      "role": "Dual-stack control client",
      "asn": null,
      "image": "lab-tools:latest",
      "addresses": [
        {
          "address": "192.0.2.130/26",
          "interface": "eth1"
        },
        {
          "address": "2001:db8:6501:2::2/64",
          "interface": "eth1"
        }
      ],
      "interfaces": [
        "eth1"
      ],
      "connections": [
        "router-validator"
      ],
      "runtime_status": "unavailable"
    }
  ],
  "groups": [
    {
      "id": "AS65000",
      "name": "ISP Transit",
      "asn": 65000,
      "nodes": [
        "router-isp"
      ]
    },
    {
      "id": "AS65010",
      "name": "Origin",
      "asn": 65010,
      "nodes": [
        "router-origin",
        "web-server-origin"
      ]
    },
    {
      "id": "AS65020",
      "name": "Hijacker",
      "asn": 65020,
      "nodes": [
        "router-hijacker",
        "decoy-target"
      ]
    },
    {
      "id": "AS65001",
      "name": "Validator",
      "asn": 65001,
      "nodes": [
        "router-validator",
        "gateway-nat64-dns64",
        "client-v6",
        "client-dualstack"
      ]
    }
  ],
  "edges": [
    {
      "id": "link-0",
      "source": "router-isp",
      "target": "router-origin",
      "type": "ebgp",
      "label": "eBGP \u00b7 198.51.100.0/30",
      "addresses": [
        "198.51.100.1/30",
        "198.51.100.2/30"
      ]
    },
    {
      "id": "link-1",
      "source": "router-isp",
      "target": "router-hijacker",
      "type": "ebgp",
      "label": "eBGP \u00b7 198.51.100.4/30",
      "addresses": [
        "198.51.100.1/30",
        "198.51.100.5/30",
        "198.51.100.6/30",
        "203.0.113.1/25"
      ]
    },
    {
      "id": "link-2",
      "source": "router-isp",
      "target": "router-validator",
      "type": "ebgp",
      "label": "eBGP \u00b7 198.51.100.8/30",
      "addresses": [
        "198.51.100.1/30",
        "198.51.100.9/30",
        "198.51.100.10/30",
        "192.0.2.2/30"
      ]
    },
    {
      "id": "link-3",
      "source": "router-validator",
      "target": "router-origin",
      "type": "ebgp",
      "label": "eBGP \u00b7 198.51.100.12/30",
      "addresses": [
        "198.51.100.13/30",
        "198.51.100.14/30"
      ]
    },
    {
      "id": "link-4",
      "source": "router-validator",
      "target": "rpki-server",
      "type": "rtr",
      "label": "RTR \u00b7 TCP 3323",
      "addresses": [
        "198.51.100.10/30",
        "192.0.2.2/30",
        "192.0.2.1/30"
      ]
    },
    {
      "id": "link-5",
      "source": "router-validator",
      "target": "gateway-nat64-dns64",
      "type": "data",
      "label": "192.168.1.0/30",
      "addresses": [
        "198.51.100.10/30",
        "192.168.1.1/30",
        "2001:db8:6501:ff::1/64",
        "192.168.1.2/30",
        "2001:db8:6501:ff::2/64",
        "2001:db8:6501:ff::3/64"
      ]
    },
    {
      "id": "link-6",
      "source": "router-validator",
      "target": "client-v6",
      "type": "data",
      "label": "2001:db8:6501:1::/64",
      "addresses": [
        "198.51.100.10/30",
        "2001:db8:6501:1::1/64",
        "2001:db8:6501:1::2/64"
      ]
    },
    {
      "id": "link-7",
      "source": "router-validator",
      "target": "client-dualstack",
      "type": "data",
      "label": "192.0.2.128/26",
      "addresses": [
        "198.51.100.10/30",
        "192.0.2.129/26",
        "2001:db8:6501:2::1/64",
        "192.0.2.130/26",
        "2001:db8:6501:2::2/64"
      ]
    },
    {
      "id": "link-8",
      "source": "router-origin",
      "target": "web-server-origin",
      "type": "data",
      "label": "203.0.113.0/24",
      "addresses": [
        "198.51.100.2/30",
        "203.0.113.1/24",
        "203.0.113.10/24"
      ]
    },
    {
      "id": "link-9",
      "source": "router-hijacker",
      "target": "decoy-target",
      "type": "data",
      "label": "203.0.113.0/25",
      "addresses": [
        "198.51.100.6/30",
        "203.0.113.1/25",
        "203.0.113.10/25"
      ]
    }
  ],
  "supporting_services": [
    "rpki-server"
  ],
  "source": "topology.clab.yml and bound node configuration"
}
