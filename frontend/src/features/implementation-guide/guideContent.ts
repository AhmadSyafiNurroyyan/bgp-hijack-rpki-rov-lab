export type GuideSection = {
  id: string
  title: string
  summary: string
  source: string
  body: string[]
  code?: string
  codeSource?: string
  caveat?: string
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'getting-started',
    title: 'Getting started',
    summary: 'Prepare a Linux or WSL2 host, then operate the lab through the repository Makefile targets.',
    source: 'docs/build-guide.md, Phase 0',
    body: [
      'The lab runs in Containerlab on a Linux host with Docker and access to /dev/net/tun. Windows users can run it through WSL2 with Docker Engine and Containerlab.',
      'These are the repository workflows. Deployment requires Containerlab. The dashboard sends actions to a local API. Browser code never runs host commands.',
    ],
    code: 'make build\nmake up\nmake test\nmake down',
    codeSource: 'Makefile',
    caveat: 'This simulation uses documentation prefixes and private ASNs. It is not production-ready and does not connect to the public Internet.',
  },
  {
    id: 'topology',
    title: 'Understand the topology',
    summary: 'Four AS groups and ten nodes make up the origin, transit, hijack, validator, and supporting service roles.',
    source: 'docs/topology-documentation.md, Sections 3 to 8',
    body: [
      'AS65000 is an ISP transit network without route filtering, so the /25 announcement can be observed. AS65010 announces 203.0.113.0/24. AS65020 announces an unauthorized /25. AS65001 contains the validator router and clients.',
      'The four eBGP sessions connect the ISP to the Origin, Hijacker, and Validator, plus a direct link between the Validator and Origin. The RTR connection between Routinator and router-validator uses TCP 3323. It is not a BGP session.',
      'Routinator is a supporting service, not a router or an Autonomous System. The router-validator receives VRPs and applies the ROV route map.',
    ],
    code: 'AS65000  ISP transit\nAS65010  Origin (203.0.113.0/24)\nAS65020  Hijacker (203.0.113.0/25)\nAS65001  Validator (ROV, DNS64/NAT64)',
    codeSource: 'topology.clab.yml, docs/topology-documentation.md',
  },
  {
    id: 'bgp-hijack',
    title: 'BGP hijacking',
    summary: 'A more-specific prefix can attract traffic onto an unintended path in this lab.',
    source: 'docs/experiments.md, E1 to E2',
    body: [
      'The origin announces 203.0.113.0/24, while router-hijacker adds 203.0.113.0/25. The ISP does not filter routes, allowing the longest-prefix match behavior to be tested.',
      'Both web targets use 203.0.113.10. The response body distinguishes the origin server from the decoy. The /25 announcement is specific to this simulation, not a recommendation for the public Internet.',
    ],
    code: 'router bgp 65020\n address-family ipv4 unicast\n  network 203.0.113.0/25',
    codeSource: 'configs/router-hijacker/frr.conf, scripts/run_experiments.py',
    caveat: 'The documentation calls the /25 hijack a lab-specific quirk because many Internet networks filter IPv4 prefixes longer than /24.',
  },
  {
    id: 'rpki-rov',
    title: 'RPKI and Route Origin Validation',
    summary: 'Routinator validates and serves VRPs. FRR on router-validator decides whether to accept or reject a route.',
    source: 'docs/implementation-notes.md, Pitfalls 4 to 7',
    body: [
      'The local SLURM file authorizes AS65010 to originate 203.0.113.0/24 with maxPrefixLength 24. The /25 announcement from AS65020 does not match that prefix and origin authorization.',
      'The ROV toggle changes the inbound FROM-ISP and FROM-PEER route maps. ROV off does not stop Routinator. The dashboard controls the Routinator service separately from router policy.',
    ],
    code: 'route-map FROM-ISP-ROV deny 10\n match rpki invalid\nroute-map FROM-ISP-ROV permit 20\n set local-preference 100',
    codeSource: 'configs/router-validator/frr.conf, configs/rpki-server/local.slurm',
    caveat: 'ROV checks prefix origin validity. It does not verify that the entire AS path is safe, and it cannot stop a hijack that spoofs an authorized origin.',
  },
  {
    id: 'dns64-nat64',
    title: 'DNS64 and NAT64',
    summary: 'DNS64 synthesizes AAAA records. Tayga translates IPv6 traffic to the IPv4 server.',
    source: 'docs/build-guide.md, Phase 7',
    body: [
      'client-v6 uses the Unbound resolver on the gateway. Unbound requests an A record for web.lab.test from the authoritative NSD server, then DNS64 synthesizes an address from the lab prefix.',
      'Tayga uses a TUN interface and the IPv4 pool 192.0.2.192/26. If DNS64 is enabled while Tayga is stopped, a synthesized address can still appear but the connection times out.',
    ],
    code: 'prefix 2001:db8:6501:64::/96\ndynamic-pool 192.0.2.192/26\n\nmodule-config: "dns64 validator iterator"\ndns64-prefix: 2001:db8:6501:64::/96',
    codeSource: 'configs/gateway-nat64/tayga.conf, configs/gateway-nat64/unbound.conf',
    caveat: 'This prefix uses documentation address space and represents only the lab environment. Runtime behavior must be checked against a running lab.',
  },
  {
    id: 'experiments',
    title: 'Experiment scenarios',
    summary: 'Each scenario applies its documented conditions and records actual outcomes and available evidence.',
    source: 'scripts/run_experiments.py, tests/test_results.py',
    body: [
      'The full suite covers a baseline, hijack with ROV off/on, three DNS64/NAT64 conditions, and integrated scenarios through client-v6. The dashboard can run one scenario and keeps its state until Reset to baseline.',
      'Expected outcomes are design criteria. Observed outcomes, run status, FIB next hop, curl exit code, and AAAA records appear only when the runner collects them. An individual run does not prove that the pytest suite passed.',
    ],
    code: 'S0  baseline -> origin\nS1  hijack, ROV off -> decoy\nS2  hijack, ROV on -> origin\nS3a DNS64 off, NAT64 off -> unresolved\nS3b DNS64 on, NAT64 off -> timeout\nS3c DNS64 on, NAT64 on -> origin\nS4a integrated, ROV off -> decoy\nS4b integrated, ROV on -> origin',
    codeSource: 'scripts/run_experiments.py, tests/test_results.py',
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'Start by checking BGP sessions, RTR, route maps, DNS resolution, and the TUN interface.',
    source: 'docs/implementation-notes.md, Pitfalls 1 to 11',
    body: [
      'If BGP is Established but prefixes are not exchanged, check ebgp-requires-policy and the route maps. If RTR is not connected, confirm Routinator is running on port 3323 and that the router loaded VRPs from SLURM.',
      'For NAT64, check /dev/net/tun, NET_ADMIN, IPv4/IPv6 forwarding, and routes to the NAT64 prefix and Tayga pool. For DNS64, the resolver uses a stub zone to NSD at 127.0.0.1:5353.',
      'The documentation marks some behavior as not yet verified. Keep those caveats until runtime versions and test results are recorded.',
    ],
    code: 'docker exec clab-bgp-rov-lab-router-validator vtysh -c "show bgp summary"\ndocker exec clab-bgp-rov-lab-router-validator vtysh -c "show rpki cache-connection"\ndocker exec clab-bgp-rov-lab-gateway-nat64-dns64 ip -br link',
    codeSource: 'docs/experiments.md, docs/implementation-notes.md',
    caveat: 'These checks use the container names that Containerlab derives from the lab name in topology.clab.yml.',
  },
]
