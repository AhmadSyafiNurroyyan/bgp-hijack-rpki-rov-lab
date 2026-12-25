# Local lab API

Run the API from the repository root in the Linux/WSL2 environment that hosts Docker and Containerlab:

```bash
python -m pip install -r backend/requirements.txt
PYTHONPATH=backend python -m lab_api.main
```

By default it binds to `127.0.0.1:8000`. It refuses non-loopback binding. Mutating requests must come from the dashboard's approved local development or preview origin. The API accepts only fixed action names; it does not accept shell commands or arbitrary process arguments.

The API supports lab lifecycle actions (`build`, `up`, `down`, `clean`), selected scenario runs, feature toggles (`rov`, `hijack`, `dns64`, `nat64`), baseline reset, and separate Routinator start/stop. Scenario runs prepare their documented state and leave it active for inspection. `ROV` changes the FRR route policy; Routinator service control changes the supporting RTR service.

The API accepts only enumerated action payloads. It never accepts a shell command, container name, or arbitrary process argument from a request. Containerlab operations require Docker and Containerlab in the Linux/WSL2 host environment. Runtime operation states are held in memory; experiment results and confirmed feature state are written under the ignored `results/` directory.

The dashboard creates a UUID session per browser tab and sends it in the `X-Lab-Session` header. Results, control state, and operation lookups are scoped to that session; the latest 10 experiment results are retained, and inactive session data is cleaned up after 24 hours. Read-only CLI access uses a fixed node-and-command catalog; the API does not accept free-form commands.

Run API unit tests from the repository root:

```bash
PYTHONPATH=backend python -m pytest -q backend/tests
```
