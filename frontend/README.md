# BGP ROV Lab dashboard

The React dashboard provides Overview, Lab Control, Topology, Experiments, and Implementation Guide pages for the local Containerlab project.

## Run locally

```sh
npm install
npm run dev
```

Vite serves the dashboard at `http://127.0.0.1:5173` and proxies `/api` requests to the local backend at `http://127.0.0.1:8000`. Runtime status and lab controls remain unavailable until that backend is running on the lab host.

## Validate

```sh
npm run lint
npm run typecheck
npm test
npm run build
```
