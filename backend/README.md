# Local lab API

Run the API from the repository root in the Linux/WSL2 environment that hosts Docker and Containerlab:

```bash
python -m pip install -r backend/requirements.txt
PYTHONPATH=backend python -m lab_api.main
```

By default it binds to `127.0.0.1:8000`. It refuses non-loopback binding. Mutating requests must come from the dashboard's approved local development or preview origin. The API accepts only fixed action names; it does not accept shell commands or arbitrary process arguments.

The initial API supports lab lifecycle actions and Routinator service start/stop. Independent scenario execution is added only after the runner can prepare and execute a selected scenario safely. Containerlab operations require Docker and Containerlab in the Linux/WSL2 host environment.

Run API unit tests from the repository root:

```bash
PYTHONPATH=backend python -m pytest -q backend/tests
```
