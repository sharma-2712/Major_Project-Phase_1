# Phase 5D — Complete System Testing and Validation

**Date:** 2026-12-28  
**Overall status:** **PASS WITH WARNINGS**

All API, model, Atlas persistence, frontend build, route, and integration checks executed in this phase passed. The browser could not reach the local Vite process, so visual checks at desktop, tablet, and mobile viewport sizes remain unverified. The workspace also has no Git metadata, so Git's tracked-file state could not be inspected.

## 1. Executive summary

The React/Vite frontend builds successfully. Express and FastAPI started successfully, and the in-process integration checks verified Express-to-FastAPI communication. Atlas ping, collection access, analysis persistence, idempotent repeat analysis, and frontend Axios history retrieval all passed. The existing model and Phase 2 extraction pipeline were left unchanged.

The prediction smoke test reproduced the saved Phase 3 score for the same Phase 2 window and raw HDF5 recording to a tolerance below `1e-12`. The established recording-median reference thresholds are present in the live model-info response: q95 `0.5107014124718938`, q97.5 `0.5437475950083304`, and q99 `0.5460528472176572`.

## 2. Project architecture verified

| Service | Technology | Local port | Role |
| --- | --- | ---: | --- |
| Frontend | React, Vite, Tailwind CSS, Axios, Chart.js | 5173 | Dataset dashboard and API client |
| Backend | Node.js, Express, Mongoose | 5000 | Dataset API, analysis orchestration, Atlas persistence |
| ML service | Python, FastAPI, scikit-learn | 8000 | Loads the saved Isolation Forest and Phase 2 feature pipeline |
| Database | MongoDB Atlas | configured database: `test` | Recording metadata, analysis results, monitoring history |

The ML service calls `src/preprocess.py` and `src/extract_features.py` through the existing predictor. No alternative extraction path was introduced.

## 3. Service startup verification

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Start FastAPI with saved model | Uvicorn starts; model loads | Startup completed; FastAPI smoke and in-process API tests reported the model loaded | PASS |
| Start Express entry point | API listens on port 5000 | `npm start` listened on `127.0.0.1:5000`; Atlas connection reported connected | PASS |
| Start Vite development server | Vite listens on port 5173 | Vite reported ready on `127.0.0.1:5173` | PASS |
| Express to FastAPI | Health/model requests succeed | `backend/verify-system.js`, `backend/smoke-test.js`, and Atlas verifier reached the ML service | PASS |
| Express to MongoDB Atlas | Ping succeeds | Atlas ping succeeded; expected collections were listed | PASS |
| Load environment safely | URI is loaded without printing it | `backend/.env` exists and the verifier confirmed configuration; URI value was not output | PASS |

### Startup commands

Run each command from its service folder in a separate Windows PowerShell window:

```powershell
# ml-service
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000

# backend
npm start

# frontend
npm run dev
```

The backend reads `backend/.env`. The frontend uses the configured API base URL or its local default at `http://127.0.0.1:5000/api`.

## 4. Backend API test results

The actual route names were read from `backend/routes/` and `backend/server.js`.

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| `GET /api/health` | 200 with Express, ML, and DB state | 200; ML loaded in the service integration test; Atlas ping true in the connected run | PASS |
| `GET /api/dashboard/summary` | 200 with real project summary | 200; 377 recordings and four stage summaries | PASS |
| `GET /api/recordings?limit=2` | 200 with paginated recording metadata | 200; two typed metadata rows | PASS |
| `GET /api/recordings/:id` | 200 for a manifest recording | 200; stage and recording metadata returned | PASS |
| `GET /api/recordings/:id/features` | 200 with Phase 2 windows | 200; three windows and numeric feature values returned | PASS |
| `GET /api/model/info` | 200 with model and calibration metadata | 200; Isolation Forest, 23 features, 1,000 trees, and Phase 4 thresholds returned | PASS |
| `POST /api/analyze` | Successful persisted analysis | 200 in the rerun; persistence response contained a saved result | PASS |
| `GET /api/history` | 200 with persisted history | 200; matching Atlas history item returned through the frontend Axios client | PASS |
| Invalid recording ID | 400 validation response | 400 | PASS |
| Unknown recording ID in manifest | 404 | 404 | PASS |
| Invalid stage query | 400 | 400 | PASS |
| Missing `recordingId` | 400 | 400 | PASS |
| Malformed JSON | 400 with safe error code | 400 `invalid_json`; no stack returned | PASS |
| Unpersisted analysis/history in isolated test | 503, no false success | Both returned 503 when the test service had no DB connection | PASS |

The endpoint checks asserted the response structures and important data types. Sample responses contained no MongoDB URI or stack trace.

## 5. Machine-learning integration results

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Load saved model and feature list | Existing model loads with 23 features | Loaded; model reports 1,000 estimators and 23 features | PASS |
| Single-window score agreement | Match saved Phase 3 row within `1e-12` | Matched the saved Phase 3 score within the asserted tolerance | PASS |
| Raw recording score agreement | Reuse Phase 2 pipeline and match saved recording median within `1e-12` | Three extracted windows; median matched the saved Phase 3 recording summary within tolerance | PASS |
| Score validity | Finite anomaly scores | Single-window and recording-median scores were finite | PASS |
| Feature validation | Missing and reordered features are rejected | Both returned HTTP 422 | PASS |
| Recording-data validation | Unavailable recording returns an error | FastAPI returned HTTP 404 for an unavailable recording ID | PASS |
| q95 threshold | `0.5107014124718938` for recording median | Exact value returned by model info | PASS |
| q97.5 threshold | `0.5437475950083304` for recording median | Exact value returned by model info | PASS |
| q99 threshold | `0.5460528472176572` for recording median | Exact value returned by model info | PASS |
| Warning bands | Normal-like through q95; deviation above q95 through q97.5; severe above q97.5 | Boundary checks passed for all three statuses | PASS |

These statuses remain provisional reference-relative anomaly indicators, not confirmed physical fault diagnoses. The score remains `-IsolationForest.score_samples(X)`, so a larger score means a more anomalous deviation from the Stage I reference.

## 6. MongoDB Atlas persistence results

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Atlas ping | `{ ping: 1 }` succeeds | Succeeded | PASS |
| Database name | Report actual configured database | `test` | PASS |
| Collections | `recordings`, `analysisresults`, `monitoringhistories` accessible | All three accessible | PASS |
| Analysis repeat | Same recording/model identity is idempotent | Both requests returned HTTP 200 on this rerun; second response had `deduplicated=true` | PASS |
| Duplicate counts | One record per identity in each collection | Recording=1, AnalysisResult=1, MonitoringHistory=1 | PASS |
| Stored metadata and linkage | Stage, score, window count, recording ID, model version, and history identity agree | Verified against the API result; score was finite and history matched the same recording/model | PASS |
| History retrieval | Frontend Axios sees the saved row | `GET /api/history` returned HTTP 200 and the matching persisted result | PASS |
| Safe DB failure | Local refusal produces safe failure state | A local-only MongoDB URI at loopback port 1 failed as expected; status was disconnected with a sanitized `MongooseServerSelectionError` category | PASS |

The database remains `test`; it was not renamed. No Atlas records were deleted. The Atlas check reused the existing dataset recording/model identity and confirmed the unique upsert behavior.

## 7. Frontend dashboard test results

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Production build | Vite build succeeds | `npm run build` succeeded; 2,333 modules transformed | PASS |
| Route rendering | All dashboard routes render | Dashboard, monitoring, anomaly, signal, reports, model, and settings routes passed | PASS |
| Frontend Axios integration | Client reads real API data | Summary, model, recordings, health, and persisted history checks passed through Axios | PASS |
| Error/loading components and navigation source | Components resolve and routes exist | Route smoke check rendered all pages; loading/error states are present in page components | PASS |
| Desktop/tablet/mobile browser layout | Verify at multiple viewports | Local Vite server started, but the in-app browser could not connect to the local server; viewport inspection was not completed | BLOCKED |

The route test confirmed the CSS includes tablet and mobile breakpoints at 1100px, 780px, and 520px. This is source-level evidence only; it does not replace visual browser verification.

## 8. Error handling and edge cases

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Missing FastAPI service | Degraded health and safe model endpoint error | Health returned `degraded`; model info returned HTTP 503 `service_unavailable` | PASS |
| Missing DB connection | Analysis must not claim it persisted | Analysis and history returned HTTP 503 | PASS |
| Invalid feature request | Reject without model score | FastAPI returned HTTP 422 | PASS |
| Malformed request body | Clear client error without stack | Express returned HTTP 400 `invalid_json`; no stack in response | PASS |
| Unapproved CORS origin | Reject request | HTTP 403; configured local frontend origin was allowed | PASS |
| Controlled MongoDB failure | Safe failure state without URI exposure | Disconnected state returned; sanitized driver class only | PASS |

## 9. Security and code-quality review

- `backend/.env` exists and is read by dotenv; its contents and `MONGODB_URI` were never printed.
- `backend/.env.example` has no credential value. `frontend/.env.example` contains local API URLs only.
- `backend/.gitignore` contains `.env`; frontend has no actual `.env` file.
- A source scan of backend, frontend source, and ML service found no credential-pattern candidates.
- CORS accepts the configured local frontend origins and rejects an unapproved origin.
- API request validation, safe error responses, and no-stack client behavior passed the checks above.
- The workspace has no `.git` metadata. Git's index/tracked state and `git check-ignore` therefore could not be verified; the local ignore rule is present.
- The temporary, restricted local MongoDB test URI was supplied only to a one-off local process and was not saved to project files or output.

## 10. Build and regression test results

| Test | Expected result | Actual result | Status |
| --- | --- | --- | --- |
| Frontend `npm run build` | Production output created | Passed | PASS |
| Frontend `npm run test:routes` | Route and responsive-breakpoint checks pass | All seven routes and CSS breakpoint checks passed | PASS |
| Frontend `npm run test:integration` | Axios-to-Express-to-FastAPI smoke checks pass | Passed, including real dataset summary and model info | PASS |
| Backend `npm run verify:system` | API, validation, threshold, CORS, and degraded-service checks pass | All checks passed | PASS |
| Backend `npm run verify:atlas` | Ping, persistence, idempotency, and history checks pass | All checks passed | PASS |
| Python `ml-service/smoke_test.py` | Model and score agreement checks pass | All checks passed | PASS |
| Backend test suite / lint | Run if configured | No separate test or lint script was configured; focused `verify:system` and Atlas scripts were run | NOT CONFIGURED |
| Python test suite / lint | Run if configured | No separate pytest/unittest or lint suite was configured; project smoke test was run | NOT CONFIGURED |

The first Atlas invocation in the restricted execution context returned a safe connection-refused category. The same authorized verifier passed with network access. No model or Phase 2 preprocessing/feature files were changed. The current model SHA-256 prefix remains `7bdcdb9de8065bf8`, matching the previously recorded artifact prefix.

## 11. Screenshots or test evidence

No browser screenshot was available because the in-app browser could not connect to the local Vite port. Test evidence is the console output from the build, route/integration smoke tests, model smoke test, `verify:system`, and `verify:atlas` runs. Test output contained no database credentials or connection strings.

## 12. Known limitations and unresolved issues

1. The browser-level desktop, tablet, and mobile visual review remains blocked; only route rendering, production build, and source-level responsive breakpoints were verified.
2. Git metadata is absent from the workspace, so this run could not verify whether any file is tracked by Git.
3. Atlas is using database name `test`. This was reported as configured and left unchanged.
4. There is no dedicated backend/Python lint or unit-test suite; the focused smoke and verification scripts are the available automated coverage.
5. The dashboard displays dataset-relative anomaly results. It is not a live hardware monitor and does not establish confirmed motor health or fault diagnoses.

## 13. Final Phase 5D status

**PASS WITH WARNINGS.** All exercised critical service, API, model, persistence, idempotency, and build checks passed. Browser visual review and Git-index verification remain explicitly unverified; the phase should not be described as having completed those two checks.

## Files created or modified for Phase 5D

- Created `backend/verify-system.js` — repeatable service/API/error/security smoke checks.
- Modified `backend/package.json` — added `npm run verify:system`.
- Modified `backend/verify-atlas.js` — added assertions for persisted metadata, finite scores, and recording/model history linkage.
- Modified `ml-service/smoke_test.py` — added finite-score and warning-threshold boundary assertions.
- Created `reports/phase5d_complete_system_testing_report.md` — this report.
