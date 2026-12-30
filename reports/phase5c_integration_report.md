# Phase 5C — Full Stack API and Database Integration

## Integration summary

The React app now uses Axios to call the Express API. Express serves the existing dataset manifest, saved Phase 2 feature windows, saved Phase 3 recording scores and stage comparisons, and proxies model information/recording analysis to FastAPI. The FastAPI service loads the existing Isolation Forest and the calibration artifacts. It does not train or write a model.

MongoDB schemas, connection handling, and idempotent upserts are implemented. This environment has `mongosh` but no MongoDB server listening locally (`ECONNREFUSED 127.0.0.1:27017`), and no MongoDB URI was supplied. Database writes and duplicate-upsert behaviour therefore could not be exercised against a live database. The API reports database state without exposing connection strings, and new analysis requests return 503 until MongoDB is connected.

No measurements, labels, or recordings were fabricated. The source HDF5 ZIP and model files were not modified.

## API endpoints

### FastAPI (`http://127.0.0.1:8000`)

| Method and route | Purpose |
| --- | --- |
| `GET /health` | Reports model load state and model version. `/api/health` remains as a Phase 5A compatibility alias. |
| `GET /model/info` | Returns model type, feature names/order, estimator count, training/holdout counts, score direction, version, and window/recording thresholds. |
| `POST /predict` | Scores one ordered feature vector. Body is `{ "features": { ...23 saved feature names in feature_columns.json order... } }`. |
| `POST /predict/recording` | Accepts `{ "recording_id": "..." }`, reads that ID from the fixed project manifest/archive, extracts Phase 2 windows, and returns per-window scores plus their recording median. |

Feature prediction rejects missing, extra, reordered, nonnumeric, NaN, and infinite values. The model computes `anomaly_score = -IsolationForest.score_samples(X)`; higher means more anomalous relative to the Stage I reference.

Single-window warning levels use the saved Phase 3 **window** thresholds. Recording predictions use the Phase 4 **recording-median** thresholds: q95 `0.5107014125`, q97.5 `0.5437475950`, q99 `0.5460528472`. q99 is returned as a reference-tail marker; it does not create a separate validated severity class. Warning values are `normal_like_behaviour`, `deviation_warning`, or `severe_anomaly_warning`. They are provisional and do not assert physical fault.

### Express (`http://127.0.0.1:5000`)

| Method and route | Purpose |
| --- | --- |
| `GET /api/health` | Express, MongoDB configuration/connection status, and FastAPI/model reachability. |
| `GET /api/dashboard/summary` | Dataset counts, saved stage comparisons, latest timestamped dataset score, threshold set, and model file metadata. |
| `GET /api/recordings?stage=I&page=1&limit=50&sort=timestamp_desc&q=...` | Paged/filterable manifest plus saved Phase 3 recording summaries. Limit is validated to 1–100. |
| `GET /api/recordings/:id` | One known manifest recording and its existing saved score/metadata. |
| `GET /api/recordings/:id/features` | Saved Phase 2 feature windows for the known recording ID; includes feature values, not raw waveforms. |
| `POST /api/analyze` | Body must contain only `{ "recordingId": "..." }`. Calls FastAPI on the fixed configured base URL and persists the result in MongoDB. |
| `GET /api/history?page=1&limit=50` | MongoDB-persisted API analyses. Returns 503 when MongoDB is not connected. |
| `GET /api/model/info` | Proxies FastAPI model metadata. |

Successful responses use `{ "status": "ok", "data": ... }` where applicable. Errors use `{ "status": "error", "error": { "code": ..., "message": ... } }`. FastAPI validation errors are HTTP 422 with an error code/message in `detail`.

## MongoDB schemas

All schemas use strict Mongoose fields and timestamps. None stores sensor measurements.

- **Recording:** unique `recordingId`, source timestamp, `experimentalStage`, and dataset source.
- **AnalysisResult:** `recordingId`, timestamp, `experimentalStage`, median `anomalyScore`, `warningLevel`, `modelVersion`, aggregation name, window count, and window anomaly scores.
- **MonitoringHistory:** recording ID, source timestamp, experimental stage, anomaly score, warning level, model version, and dataset analysis source.

`AnalysisResult` and `MonitoringHistory` have unique compound indexes on `{ recordingId, modelVersion }`. Reanalyzing the same recording under the same model version uses an upsert, so it updates the existing row rather than adding a duplicate. A different model artifact hash creates a distinct versioned result. `Recording` is upserted by its unique recording ID.

## Data flow

1. The browser’s Axios client calls `VITE_API_BASE_URL` (default `http://127.0.0.1:5000/api`).
2. Express reads fixed, project-owned CSV/JSON artifacts for existing recording metadata, Phase 2 feature windows, Stage comparisons, and saved Phase 3 scores. It does not accept file paths from requests.
3. `POST /api/analyze` accepts only a validated recording ID. Express verifies it against the manifest, calls FastAPI at the configured service base URL, and then upserts metadata and analysis results into MongoDB.
4. FastAPI resolves recording IDs through the fixed manifest and ZIP path. It imports and calls the existing `src/preprocess.py` and `src/extract_features.py` functions (`inspect_recording`, `workbook_records`, `complete_window_starts`, `extract_window`, with the existing 1-second and 50% overlap settings). It selects the saved 23 feature columns in model order and scores the windows. It does not create a second preprocessing implementation.
5. The recording anomaly score is the median of its window scores. Per-window scores are retained in the analysis result for audit. Existing Phase 3 scores shown in browsing/history tables are identified as saved Phase 3 results, not new predictions.

The current API exposes feature windows and frequency feature values, but not raw high-rate waveform arrays. The time-domain chart therefore stays explicitly unavailable. RPM and temperature are not fabricated as time series.

## Frontend integration

- Dashboard calls `GET /dashboard/summary` and `/health` for actual dataset counts, score/stage comparisons, and model-service readiness.
- Motor Monitoring loads actual manifest metadata and saved scores; waveform panels remain no-data.
- Anomaly Detection loads the real saved score/thresholds and can submit an explicit `POST /analyze` action for the latest dataset recording.
- Signal Analysis loads actual Phase 2 window features, renders vibration frequency features from those stored values, and leaves raw waveform/time-domain output unavailable.
- Historical Reports loads real saved Phase 3 summaries and separately requests MongoDB analysis history. It displays API/database errors rather than inventing an empty-success result.
- Model Information calls FastAPI for the loaded model and threshold details.
- Settings displays backend, database, and ML service health without returning credentials.

All pages have loading, empty, or error states for API-backed content. The original warning disclaimer is preserved throughout.

## Environment configuration

Copy the examples to local `.env` files only when needed:

- `backend/.env.example`: `PORT`, `CORS_ORIGIN`, `MONGODB_URI`, `ML_SERVICE_URL`.
- `ml-service/.env.example`: local host/port guidance and optional fixed model artifact overrides. HTTP requests cannot set paths.
- `frontend/.env.example`: `VITE_API_BASE_URL` and the documented local ML URL. The React app calls Express; it does not call FastAPI directly.

No actual `.env` files or MongoDB credentials were created. Express binds to loopback by default and allows only the configured frontend origins (default localhost and 127.0.0.1 on port 5173).

## Start commands (Windows PowerShell)

If MongoDB is installed locally, start the MongoDB service or provide a reachable `MONGODB_URI` in `backend/.env`. Then use three PowerShell terminals from the project root:

```powershell
# Terminal 1
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\ml-service"
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

```powershell
# Terminal 2
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\backend"
npm.cmd start
```

```powershell
# Terminal 3
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\frontend"
npm.cmd run dev
```

Use `npm.cmd` in PowerShell when execution policy prevents invoking `npm.ps1`.

## Verification

- `ml-service/smoke_test.py` passed model health/info checks, strict ordered feature validation, and a raw HDF5 recording prediction using the existing Phase 2 functions. The sample recording’s calculated 3-window median matched its saved Phase 3 median within `1e-12`.
- `backend/smoke-test.js` started Uvicorn as a child process and exercised Express over HTTP. Health reached the ML service; dashboard summary, recording list/detail, Phase 2 feature windows, and proxied model info returned expected project data. Invalid stage filtering was rejected. Analysis correctly returned 503 when MongoDB was unavailable.
- `frontend/scripts/smoke-integration.mjs` imported the actual Vite-transformed Axios client, started Express and FastAPI, and verified Axios → Express → FastAPI health/model info and actual dataset summary/recording responses. It also confirmed the analysis route returns the expected MongoDB-required 503.
- Frontend production build and all seven React route smoke checks passed after Axios integration.
- Live MongoDB writes and browser visual inspection could not be verified in this environment because no MongoDB daemon is available and the in-app browser cannot reach the local loopback server. The frontend Axios → Express → ML HTTP hop was verified by the integration smoke test.

## Issues and resolutions

- **MongoDB daemon unavailable:** `mongosh` is installed, but connecting to `127.0.0.1:27017` returned `ECONNREFUSED`. The application remains able to serve saved project files and model metadata; persistence endpoints clearly report unavailable until a MongoDB server is configured. No fallback database or fake persisted records were introduced.
- **Raw waveform panels remain unavailable:** the existing Phase 2 output contains extracted features, while the current public API does not return high-rate raw samples. Feature/frequency summaries are real; no time-domain data is synthesized.
- **Security boundary:** API input accepts recording IDs and feature values only. It does not accept arbitrary filesystem paths. MongoDB URIs and other secrets are read only from environment variables and are never included in API responses.
