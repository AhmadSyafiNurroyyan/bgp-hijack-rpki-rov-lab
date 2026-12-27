<p align="center">
  <img src="docs/assets/dashboard/homepage.png" width="920" alt="BGP64 Lab homepage">
</p>

<h1 align="center">BGP Hijack, RPKI ROV and NAT64/DNS64 Lab</h1>

<p align="center">
  A reproducible Containerlab environment for observing BGP prefix hijacking,
  RPKI Route Origin Validation, and IPv6 access to IPv4 services.
</p>

<p align="center">
  <a href="https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab/actions/workflows/run-experiments.yml">
    <img src="https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab/actions/workflows/run-experiments.yml/badge.svg" alt="Experiment workflow status">
  </a>
  <a href="https://containerlab.dev">
    <img src="https://img.shields.io/badge/lab-Containerlab-2f6b45" alt="Containerlab lab">
  </a>
</p>

<p align="center">
  <a href="#dashboard-preview">Dashboard preview</a> |
  <a href="#quick-start">Quick start</a> |
  <a href="#technology-stack">Technology stack</a> |
  <a href="#project-structure">Project structure</a> |
  <a href="#documentation">Documentation</a>
</p>

## Overview

The lab combines BGP hijacking and IPv6-to-IPv4 connectivity in one isolated topology. It contains **10 nodes across 4 autonomous systems**, with **4 eBGP sessions** and a separate **RTR connection** for RPKI data.

| AS      | Role                                                                          |
| :------ | :---------------------------------------------------------------------------- |
| AS65000 | ISP transit. Route filtering is disabled for the experiment.                  |
| AS65010 | Origin. Announces `203.0.113.0/24`.                                           |
| AS65020 | Hijacker. Announces the lab-specific `203.0.113.0/25`.                        |
| AS65001 | Validator network. Runs ROV and contains the clients and NAT64/DNS64 gateway. |

Routinator supplies VRPs to `router-validator` over RTR. The router applies the ROV policy. `rpki-server` is a supporting service, not an autonomous system or an FRR router.

<p align="center">
  <img src="docs/assets/topology.png" width="920" alt="Reference diagram of the lab topology">
</p>

### Experiment scenarios

The runner covers eight scenarios. These are expected outcomes, not fabricated dashboard results.

| Scenario | Conditions                     | Expected outcome      |
| :------- | :----------------------------- | :-------------------- |
| S0       | Baseline                       | Origin                |
| S1       | Hijack on, ROV off             | Decoy                 |
| S2       | Hijack on, ROV on              | Origin                |
| S3a      | DNS64 off, NAT64 off           | Name does not resolve |
| S3b      | DNS64 on, NAT64 off            | Connection times out  |
| S3c      | DNS64 on, NAT64 on             | Origin                |
| S4a      | Integrated IPv6/NAT64, ROV off | Decoy                 |
| S4b      | Integrated IPv6/NAT64, ROV on  | Origin                |

The `/25` announcement is deliberately specific to this simulation. It is not a recommendation for public Internet routing.

## Dashboard preview

The dashboard is the operational and educational interface for this lab. It covers the live topology, lab lifecycle, experiment runs, result evidence, and implementation guidance.

|                                         Overview                                         |                                          Lab Control                                          |
| :--------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------: |
| <img src="docs/assets/dashboard/overview.PNG" width="440" alt="Dashboard overview page"> | <img src="docs/assets/dashboard/labcontrol.PNG" width="440" alt="Lab control dashboard page"> |

|                                                  Topology                                                   |                                            Lab Experiments                                            |
| :---------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------: |
| <img src="docs/assets/dashboard/topology-canvas.png" width="440" alt="Interactive network topology canvas"> | <img src="docs/assets/dashboard/labexperiments.PNG" width="440" alt="Lab experiments dashboard page"> |

<p align="center">
  <img src="docs/assets/dashboard/implementationguide.PNG" width="920" alt="Implementation guide dashboard page">
</p>

## Quick start

Run the lab commands inside a Linux host or a Debian/Ubuntu WSL2 distribution. For WSL2, clone the repository inside the Linux filesystem, such as under `~/`, and run Docker, Containerlab, the API, and the frontend from that same distribution.

### Requirements

- Git and GNU Make
- Docker Engine that works for your user without `sudo`
- [Containerlab](https://containerlab.dev/install/)
- Python 3 and `venv`
- Node.js `^20.19.0` or `>=22.12.0`, plus npm, as required by Vite 8
- A working `/dev/net/tun` device for Tayga

For Windows, first install [WSL2](https://learn.microsoft.com/windows/wsl/install), then set up Docker Engine and Containerlab inside the Linux distribution. The Makefile invokes Containerlab with `sudo` by default. Docker image builds use the current user, so confirm `docker info` works without `sudo`.

### 1. Clone and deploy the lab

```bash
cd ~
git clone https://github.com/AhmadSyafiNurroyyan/bgp-hijack-rpki-rov-lab.git
cd bgp-hijack-rpki-rov-lab

docker info
containerlab version
test -c /dev/net/tun

make help
make up
```

`make help` lists the available lifecycle, experiment, and validation targets. `make up` builds the `lab-tools` image and deploys `topology.clab.yml`, starting the actual containers, including the FRRouting routers.

### 2. Start the local API

Open another Linux/WSL2 terminal, go to the repository root, then install and start the API:

```bash
cd ~/bgp-hijack-rpki-rov-lab
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
PYTHONPATH=backend python -m lab_api.main
```

The API listens on `127.0.0.1:8000` by default. Keep it running while using the dashboard.

### 3. Start the dashboard

Open a third terminal:

```bash
cd ~/bgp-hijack-rpki-rov-lab/frontend
npm ci
npm run dev
```

Open the local URL printed by Vite, usually `http://localhost:5173`. Vite proxies `/api` requests to the API on port `8000`. The browser does not run Docker, Containerlab, or shell commands.

The dashboard can report live lab state only when the API is running on the Docker and Containerlab host. If the lab is stopped or data is unavailable, the interface reports that state rather than substituting demo results.

### Stop the lab

Stop the frontend and API with `Ctrl+C`. Then, from the repository root:

```bash
make down
```

This destroys the Containerlab topology and removes the resources it created.

## Technology stack

<div align="center">
  <table>
    <tr>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/react" width="44" alt="React"><br><sub><b>React</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/typescript" width="44" alt="TypeScript"><br><sub><b>TypeScript</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/vite" width="44" alt="Vite"><br><sub><b>Vite</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/tailwindcss" width="44" alt="Tailwind CSS"><br><sub><b>Tailwind CSS</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/python" width="44" alt="Python"><br><sub><b>Python</b></sub></td>
    </tr>
    <tr>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/fastapi" width="44" alt="FastAPI"><br><sub><b>FastAPI</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/pytest" width="44" alt="pytest"><br><sub><b>pytest</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/vitest" width="44" alt="Vitest"><br><sub><b>Vitest</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/docker" width="44" alt="Docker"><br><sub><b>Docker</b></sub></td>
      <td align="center" width="110"><img src="https://cdn.simpleicons.org/githubactions" width="44" alt="GitHub Actions"><br><sub><b>GitHub Actions</b></sub></td>
    </tr>
  </table>
</div>

**Frontend:** React, TypeScript, Vite, Tailwind CSS, and React Flow via `@xyflow/react`.

**API:** Python, FastAPI, Uvicorn, and PyYAML.

**Network lab:** Containerlab, Docker, FRRouting, Routinator, Tayga, Unbound, and NSD.

**Quality checks:** pytest, Vitest, Oxlint, TypeScript, and GitHub Actions.

## Project structure

```text
.
├── backend/
│   ├── lab_api/              FastAPI runtime and lab operations
│   └── tests/                API tests
├── configs/                  FRRouting, Routinator, and gateway configuration
├── docker/lab-tools/         Image for lab services and test clients
├── docs/                     Setup, topology, experiments, and design notes
├── frontend/
│   ├── public/assets/        Logo, topology, and node icons
│   └── src/                  React dashboard
├── scripts/                  Lab helpers and experiment runner
├── tests/                    Assertions for experiment results
├── www/                      Origin and decoy HTTP content
├── .github/workflows/        Experiment CI workflow
├── Makefile                  Lab build, lifecycle, and test targets
└── topology.clab.yml         10-node Containerlab topology
```

Experiment output is written under `results/`. This runtime data is ignored by Git.

## Run tests

Run the integration scenarios after deploying the lab. `make test` runs the eight scenarios, writes runtime evidence under `results/`, and checks the results with pytest:

```bash
# From the repository root
make test
```

To re-run only the scenario runner or only its assertions:

```bash
make experiments
make check
```

Run API tests separately:

```bash
# From the repository root
PYTHONPATH=backend python -m pytest -q backend/tests
```

Run frontend checks:

```bash
# From the frontend directory
npm run lint
npm run typecheck
npm run test
npm run build
```

## Documentation

| Guide                                                | Contents                                           |
| :--------------------------------------------------- | :------------------------------------------------- |
| [Build guide](docs/build-guide.md)                   | Host requirements and lab construction             |
| [Topology](docs/topology-documentation.md)           | Nodes, addressing, links, and routing policy       |
| [Experiments](docs/experiments.md)                   | Scenario commands, expected outcomes, and evidence |
| [Implementation notes](docs/implementation-notes.md) | Design choices and troubleshooting                 |
| [Automation design](docs/automation-design.md)       | Result collection, assertions, and CI              |
| [Problem and solution](docs/problem-and-solution.md) | Context and research references                    |
| [Backend API](backend/README.md)                     | API setup, supported operations, and tests         |

## Scope and limitations

- `make up` and `make test` require a Linux or WSL2 host with Docker, Containerlab, and `/dev/net/tun` available. Commands in this README are not intended for Windows PowerShell directly.
- The lab uses documentation prefixes and private ASNs. It does not route traffic to the public Internet.
- The `/25` hijack is a controlled lab scenario. Most networks on the public Internet filter IPv4 prefixes longer than `/24`.
- Local SLURM data feeds Routinator. It is not a production RPKI deployment.
- Runtime measurements and experiment results depend on the host and must come from an actual run.

## Author

**AhmadSyafiNurroyyan**
