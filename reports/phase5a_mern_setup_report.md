# Phase 5A — MERN Stack Project Setup

## Summary

Created a React/Vite frontend, an Express API, and a FastAPI model service in `frontend/`, `backend/`, and `ml-service/`. Existing `dataset/`, `models/`, `src/`, `reports/`, `results/`, and `.venv/` remain in place. No dataset or saved model artifact was modified, and no sensor data or prediction labels were added.

## Existing project inspection

Before setup, the project contained the existing Python pipeline and reports, three model artifacts, processed dataset tables and source workbook/ZIP, Phase 2/3/4 results, and the project `.venv`. The dataset folder had 7 files, models had 3, reports had 6, results had 29, and `src/` had 11. The existing Python environment is Python 3.13.2 with scikit-learn 1.10.0 and joblib 1.6.0.

The three required artifacts were checked:

- `models/isolation_forest.joblib`
- `models/feature_columns.json`
- `models/anomaly_calibration.json`

The ML service loaded the existing artifact successfully and verified an `IsolationForest` with 23 input features and 1,000 estimators. It does not fit or save a model.

## Created structure

```text
frontend/
  src/App.jsx                 Sidebar layout and five React Router pages
  src/main.jsx
  src/index.css
  index.html
  vite.config.js
  package.json / package-lock.json
  .env.example
backend/
  server.js
  config/database.js
  routes/health.js
  controllers/healthController.js
  models/README.md
  middleware/README.md
  package.json / package-lock.json
  .env.example
ml-service/
  main.py
  predictor.py
  schemas.py
  requirements.txt
  .env.example
```

The frontend has Dashboard, Motor Monitoring, Anomaly Analysis, Historical Reports, and Model Information pages, with a reusable sidebar and page component. They are setup placeholders and do not connect to sensor hardware or the model yet. `backend/models/` and `backend/middleware/` are ready for later additions; no sensor schema or sample data was invented.

## Installed dependencies

Resolved frontend versions (saved in `frontend/package-lock.json`):

- React 19.3.1, React DOM 19.3.1, Vite 8.4.6, React plugin 6.4.0
- Tailwind CSS 4.3.5 and `@tailwindcss/vite` 4.3.5
- React Router DOM 7.18.8, Axios 1.23.0
- Chart.js 4.6.4, react-chartjs-2 6.0.2, Lucide React 1.96.0

Resolved backend versions (saved in `backend/package-lock.json`): Express 5.3.0, Mongoose 9.13.7, dotenv 18.0.10, cors 2.8.6, helmet 9.0.0, and morgan 1.12.1.

Installed in the existing `.venv`: FastAPI 0.169.1, Uvicorn 0.58.0 (standard extras), and their runtime dependencies. Existing scikit-learn 1.10.0 and joblib 1.6.0 were retained. These are setup dependencies only; existing Python environment packages were not otherwise replaced intentionally.

Tailwind uses the current official Vite plugin pattern: `@tailwindcss/vite` is registered in `vite.config.js` and `src/index.css` imports `tailwindcss`. See [Tailwind CSS: Install with Vite](https://tailwindcss.com/docs/installation/using-vite). Project scaffolding follows the [Vite getting started guide](https://vite.dev/guide/).

## Service and environment configuration

| Service | Local port | Health endpoint | Environment example |
| --- | ---: | --- | --- |
| React/Vite | 5173 | `/` | `frontend/.env.example` |
| Express | 5000 | `GET /api/health` | `backend/.env.example` |
| FastAPI | 8000 | `GET /api/health` | `ml-service/.env.example` |

Express reads `PORT`, `CORS_ORIGIN`, and optional `MONGODB_URI` from `backend/.env`. It reports whether MongoDB is configured/connected. No MongoDB credentials are included. The frontend examples contain only local API URLs. FastAPI resolves the three model file paths relative to the project root by default and accepts optional path overrides in its `.env`.

No real `.env` file or secrets were created. Each service directory ignores `.env`; the frontend and backend also ignore `node_modules`, and the frontend ignores `dist`.

## Starting the services in Windows PowerShell

Start each command in its own PowerShell terminal from the project root. Use `npm.cmd` to avoid PowerShell execution-policy errors when `npm.ps1` is blocked.

**Terminal 1 — frontend:**

```powershell
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\frontend"
npm.cmd run dev
```

Open `http://127.0.0.1:5173/`.

**Terminal 2 — backend:**

```powershell
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\backend"
npm.cmd start
```

Check `http://localhost:5000/api/health`. To use a local MongoDB instance, copy `.env.example` to `.env` and set `MONGODB_URI` first. The API can start without MongoDB configured.

**Terminal 3 — ML service:**

```powershell
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\ml-service"
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Check `http://127.0.0.1:8000/api/health`. It reports model load status, model type, input count, and estimator count. If setup is repeated on a machine where the service packages are missing, run from the project root:

```powershell
.\.venv\Scripts\python.exe -m pip install -r ml-service\requirements.txt
```

## Verification and errors

- `npm.cmd run build` in `frontend/` succeeded with Vite 8.4.6.
- Frontend dev server printed its ready message on port 5173.
- Express printed its listening message on port 5000.
- Uvicorn completed startup on port 8000.
- Direct model loader check succeeded: `IsolationForest`, 23 features, 1,000 estimators; calibration JSON loaded.
- HTTP requests to all three loopback URLs timed out from this execution environment, including elevated probes. The server startup logs were successful, but endpoint responses could not be confirmed here. Please run the health URLs from a local PowerShell/browser session after starting the services.

Initial package-manager attempts inside the restricted environment encountered DNS/network access errors or stalled. Re-running npm/pip installs with the approved network-enabled install path succeeded. A PowerShell `npm` invocation also hit the local script execution policy; `npm.cmd` is the documented workaround.

## Out of scope for this phase

No hardware connectivity, sensor ingestion, database schema, dashboard data integration, model scoring endpoint, or artificial data was implemented. FastAPI currently verifies and loads the saved model artifacts only. The health-state wording remains unconnected to API outputs.
