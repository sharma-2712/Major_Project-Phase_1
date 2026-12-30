# Phase 6D — Live Hardware Sensor Dashboard Integration

## Implementation

Integrated the existing USB telemetry endpoints into both the main Dashboard and Motor Monitoring pages. The React client calls:

- `GET /api/hardware/status` for COM port and database status.
- `GET /api/hardware/latest` for the latest stored sensor record.
- `GET /api/hardware/history?limit=60` for recent persisted records.

The telemetry hook refreshes approximately every two seconds. It schedules the next poll only after the current status/latest/history requests settle, so slow requests do not overlap. A failed endpoint leaves the last successful value available and shows an API error. Missing numeric values remain `null` in the API and display as “Unavailable”; chart points with unavailable values remain gaps.

The interface displays:

- ACS712 current in amperes, explicitly labelled **accuracy unverified**.
- ADXL345 X, Y, and Z acceleration in g.
- Vibration RMS and peak-to-peak in g.
- DHT11 ambient temperature in °C, explicitly labelled as ambient air and **not motor casing temperature**.
- DHT11 relative humidity in percent.
- USB serial connection, configured port and baud rate, Atlas database status, sensor status, last stored reading time, ingest counters, and stale-reading notices.
- History charts for current, three acceleration axes, vibration RMS/peak-to-peak, ambient temperature, and humidity, plus a recent readings table.

Disconnected serial, unavailable Atlas/API, unavailable sensors, null values, and readings older than ten seconds have distinct visible states. Telemetry is presented as sensor data only. It does not create or display a confirmed motor fault diagnosis and is not submitted to the F.A.I.R. Isolation Forest.

## Verification evidence and live-data status

The user reported that Phase 6C physically received and persisted 26 real ESP32 JSON records on COM5 at 115200 baud, with zero malformed or rejected records and a successful Atlas ping. This report preserves that as **user-provided prior Phase 6C evidence**; it is not a new live observation by this Phase 6D run.

The Phase 6D automated frontend-to-Express integration run verified that the Axios hardware client reads `/api/hardware/status` and handles latest/history responses when Atlas is unavailable in the isolated test. In that test, `/api/hardware/latest` and `/api/hardware/history` returned the expected `503` because the test process has no Atlas connection. No ESP32 reading was observed on the React page during this run, and no screenshot of live readings was captured. Therefore, **physical dashboard display of live ESP32 readings is not yet verified**.

The implementation is ready to display records once the normal backend is running with COM5 available and Atlas connected. To complete visual verification, open the React dashboard while the backend owns COM5, confirm USB and Atlas both show connected, and check that the displayed reading timestamp and values update from the persisted records. Capture a screenshot only after those real values are visible.

## Tests

- `frontend`: `npm run build` — **passed**. Vite emitted a chunk-size warning (main JS bundle is about 564 kB minified) and an ineffective dynamic-import warning because `LinePlot` is now used by both existing and hardware chart views. These warnings do not fail the build.
- `frontend`: `npm run test:routes` — **passed** for all seven routes and responsive breakpoint checks.
- `frontend`: `npm run test:integration` — **passed**. Existing dashboard, model, health, and recordings checks passed. Added checks verified the hardware status API response types and expected unavailable responses for latest/history without test Atlas connectivity.
- `backend`: `npm run test:serial` — **passed**, 5 tests covering payload validation, null preservation, newline parsing, idempotent upsert behavior, configured-port detection, and simulated reconnect.
- `backend`: `npm run verify:system` — **passed**. Hardware status and pagination validation passed; latest/history correctly returned `503` because the isolated verification process had no database connection. Existing backend and ML-service checks passed.

These automated tests do not establish a new physical USB-to-Atlas-to-browser pass. In particular, the 26-record Phase 6C count is not asserted by the test suite.

## Data and model safeguards

- No sensor measurements are synthesized or substituted for nulls.
- The displayed sensor units are preserved from the ESP32 payload.
- ACS712 current accuracy remains unverified.
- DHT11 output is ambient temperature and humidity only.
- No confirmed fault diagnosis is produced from these readings.
- No Isolation Forest model, threshold, training data, or feature pipeline was changed.
- No motor PWM, MOSFET, or motor-control behavior was enabled.

## Files changed

- `frontend/src/hooks/useHardwareTelemetry.js` — non-overlapping two-second polling of all three APIs.
- `frontend/src/components/HardwareTelemetryPanel.jsx` — sensor cards, status/error/stale handling, history charts, and reading table.
- `frontend/src/components/LinePlot.jsx` — optional per-chart options while preserving its existing defaults.
- `frontend/src/pages/DashboardPage.jsx` — live telemetry panel and corrected readiness text.
- `frontend/src/index.css` — responsive telemetry and chart styling.
- `frontend/scripts/smoke-integration.mjs` — hardware API integration checks for status and unavailable latest/history states.
- `reports/phase6d_live_dashboard_report.md` — this report.

## Remaining verification

Run the regular backend with the actual ESP32 connected at COM5 and MongoDB Atlas reachable, then open the React Dashboard or Motor Monitoring page. Confirm the panel shows current stored values and timestamps from real Atlas records and updates as new records arrive. Capture a screenshot of that observed state if a visual artifact is required. Until then, dashboard code and automated integration are verified, while live dashboard presentation remains pending.

## ML service availability fix — Anomaly Detection page

### Cause and configuration

The Anomaly Detection page requests `GET /api/model/info` from Express. Express proxies that request to `${ML_SERVICE_URL}/model/info` and reports the service unavailable if it cannot connect. Inspection found that FastAPI was not listening on port 8000. `backend/.env` also lacked an explicit `ML_SERVICE_URL`; Express's code fallback was already `http://127.0.0.1:8000`, so the missing setting was not by itself the cause, but it made the runtime target implicit.

The configured ports and URLs are:

- FastAPI: `127.0.0.1:8000`
- Express: `127.0.0.1:5000`
- Express ML target in `backend/.env`: `ML_SERVICE_URL=http://127.0.0.1:8000`
- Frontend API base: `http://127.0.0.1:5000/api` (default in `frontend/src/api/client.js`, unless overridden by `VITE_API_BASE_URL`)

The explicit backend `ML_SERVICE_URL` setting was added. Start FastAPI from the project root in Windows PowerShell with:

```powershell
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\ml-service"
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Keep that terminal running. Its startup should report application startup complete and `Uvicorn running on http://127.0.0.1:8000`. Then run Express from a separate terminal:

```powershell
Set-Location "C:\Users\Atul Sharma\Documents\Motor-Health-Monitoring\backend"
npm.cmd start
```

Direct checks are `GET http://127.0.0.1:8000/health` and `GET http://127.0.0.1:8000/model/info`. The page receives metadata through `GET http://127.0.0.1:5000/api/model/info`.

### Verification performed

- FastAPI and Uvicorn are installed in the existing project `.venv`.
- The backend `.env` now explicitly points to `http://127.0.0.1:8000`; no credentials were read into output or added to this report.
- `node backend/smoke-test.js` — **passed**. It started Uvicorn with the project virtual environment, waited for direct `/health` to become healthy with `model_loaded=true`, then verified Express `/api/health` and `/api/model/info`. Express returned the existing model's 23-feature, 1,000-tree metadata and saved Phase 4 recording thresholds. The same run confirmed analysis remains gated on database persistence.
- `frontend npm run test:integration` — **passed**. The frontend API integration received `/model/info` through Express and verified the model metadata alongside health and other API behavior.
- `frontend npm run test:routes` — **passed**, including the `/anomalies` route.

These checks verify the Anomaly page's metadata API path and model response. The direct service process launched in a separate desktop command should remain running while the dashboard is in use; an isolated route test does not prove a live browser session remains connected after its test processes exit. No screenshot of the page with the metadata loaded was captured in this run.

No Isolation Forest artifact, feature list, threshold, calibration data, or training data was modified. No metadata fallback was added and the page continues to show an error if the service becomes unreachable.

### Configured-port rerun

The smoke test now accepts optional `SMOKE_ML_PORT` and otherwise retains its former isolated test port. It was rerun as `$env:SMOKE_ML_PORT='8000'; node smoke-test.js` from `backend/` and **passed**. This run launched Uvicorn on the configured port, waited for its direct `/health` response with the existing model loaded, then confirmed Express `/api/model/info` returned the existing model metadata and saved recording thresholds. The frontend integration and route checks also passed for the `/anomalies` page and metadata API path. Keep FastAPI and Express running in separate terminals for interactive dashboard use; test processes stop after verification. No screenshot of a live browser page was captured.

Additional file changed for this fix: `backend/smoke-test.js` (optional smoke-test port selection).

## Phase 6C/6D stale-telemetry investigation and correction

### What the code and supplied counters show

The user supplied a live status snapshot: 189 received and valid lines, 0 malformed, 0 rejected, 38 inserted, 151 duplicate, 0 queued, with recent line/persistence activity. The integrated ESP32 sketch sets `device_id` to `esp32_motor_01` and sets `timestamp_ms` from Arduino `millis()`. `millis()` is elapsed time since the current boot and resets on ESP32 reboot. Before this correction, both the MongoDB unique index and upsert filter used only `{ deviceId, esp32TimestampMs }`.

Therefore, when a reboot makes `millis()` revisit an earlier timestamp for the same device, that new sensor record collides with a row from an earlier boot. The upsert's `$setOnInsert` intentionally preserves the first document, including its old `serverReceivedAt`; it returns `duplicate` and does not refresh that row. This explains why the latest stored document can be old even while serial receives lines continuously. The 151 duplicate count is consistent with repeated timestamp keys, including reboot resets; an exact sequence could also include replayed same-key lines.

I could not inspect the actual 189 JSON lines or Atlas documents in this run: the local read-only Atlas probe reported disconnected, and no backend process exposing the live COM5 stream was available in this workspace. Thus the exact observed `device_id`/`timestamp_ms` sequence and whether that particular run crossed one or more reboot resets remain unconfirmed. Source inspection establishes the reset behavior. The updated status endpoint now exposes `lastDeviceId`, `lastBootId`, and `lastEsp32TimestampMs`, and history/latest return `boot_id`, so the next connected run can confirm the sequence without dumping credentials.

### Latest-reading and clock review

`GET /api/hardware/latest` orders by `{ serverReceivedAt: -1, _id: -1 }`, which selects the newest persisted receipt time and uses `_id` as a deterministic tie-breaker. This order is appropriate. Under the old dedup key, a repeated timestamp did not create a newer document, so `/latest` correctly returned the newest *stored unique row*, but that row could be stale relative to the live wire stream.

The browser parses `server_received_at` as a JavaScript `Date` and compares its epoch milliseconds with `Date.now()`. MongoDB/Express serializes the receipt date as an ISO timestamp (UTC, normally ending in `Z`). Local timezone affects only `toLocaleTimeString()` display; it does not affect the stale comparison. Tests now cover UTC and explicit-offset timestamps. The stale warning was a correct signal for the stale stored row, not a timezone conversion error.

One status counter was misleading: `lastPersistedAt` had been advanced after duplicate upserts. It now advances only on a newly inserted row. A separate `lastDatabaseOperationAt` tracks successful insert-or-duplicate database responses.

### Fix applied

- Firmware creates a random 64-bit `boot_id` once in `setup()` and includes it as a 16-character hexadecimal string in every newline-delimited JSON record. Existing sensor fields, units, null behavior, sensor calculations, and `timestamp_ms=millis()` remain unchanged; no motor control was added.
- Backend accepts new records with `boot_id` and remains compatible with the previous JSON shape during firmware rollout. Records without it use the `legacy` session marker.
- Upsert and the unique key now use `{ deviceId, bootId, esp32TimestampMs }`. Repeats within the same boot still deduplicate. A reboot with a new boot ID can persist the same uptime timestamp as a distinct record.
- On backend startup, after a successful Atlas connection and before serial ingestion starts, `ensureHardwareBootIndex` creates the boot-aware unique index and removes only the old unique `{ deviceId, esp32TimestampMs }` index. It does not delete or rewrite existing documents. Existing rows without boot ID remain readable as legacy rows.
- Serial status reports the last valid wire device ID, boot ID, and ESP32 timestamp for diagnosis.
- `/api/hardware/latest` retains server receipt-time descending sort with `_id` tie-breaker.
- Frontend freshness parsing is factored into a tested helper; all age comparisons use absolute epoch time. The UI continues to label missing/invalid receipt dates stale rather than inventing a timestamp.

The new firmware must be compiled and uploaded for reboot-safe deduplication. Until it is uploaded, legacy-format readings remain accepted, but a reboot can still collide under the `legacy` session marker. On the first backend start with Atlas connected, the index migration runs automatically before the COM reader opens. The database index migration could not be executed against live Atlas during this run because this workspace's connection probe was disconnected; only the migration logic was exercised with a test double.

### Tests and limitations

- `backend npm run test:serial` — **passed, 8 tests**, including duplicate retry within the same boot, same timestamp after a new boot, legacy payload acceptance, unique-index migration behavior, and newest-reading sort order.
- `backend npm run verify:system` — **passed**. Isolated test database is intentionally disconnected, so latest/history returned the expected 503; no live Atlas migration occurred.
- `frontend npm run test:hardware` — **passed**, covering fresh/stale receipt times, UTC versus explicit local-offset ISO strings, and missing/invalid timestamps.
- `frontend npm run test:routes` — **passed** for all routes and responsive breakpoint checks.
- `frontend npm run test:integration` — **passed**. Hardware APIs reported the expected unavailable latest/history state in the isolated database test.
- `frontend npm run build` — **passed**. Existing non-blocking Vite bundle-size and `LinePlot` dynamic-import warnings remain.
- Arduino firmware compilation and physical re-upload were not performed in this run. No current sensor values were fabricated, and this report does not claim post-fix live COM5/Atlas verification.

### Browser verification steps

1. Close Arduino IDE Serial Monitor. Open `hardware/esp32/integrated_sensor_test/integrated_sensor_test.ino`, compile it for ESP32 Dev Module, and upload it. Leave motor PWM/MOSFET inactive.
2. Restart the backend after the new code is installed. With Atlas connected, startup should log that the hardware boot-aware deduplication index is ready before the USB serial reader starts on COM5.
3. Open `http://127.0.0.1:5173/monitoring`. Confirm serial and Atlas badges show connected. In serial metadata, confirm the device ID is `esp32_motor_01`, the boot ID is a 16-digit hexadecimal value (not `legacy`), and the ESP32 timestamp advances.
4. Refresh `GET http://127.0.0.1:5000/api/hardware/latest` and `GET http://127.0.0.1:5000/api/hardware/history?limit=20`. Confirm recent records have the current boot ID and recent `server_received_at` values. A repeated identical device/boot/timestamp remains a duplicate; after ESP32 reboot, the boot ID changes and the reset timestamp is inserted as a new row.
5. Confirm the page's displayed receipt time stays within ten seconds of the current time while new rows arrive and the stale notice is absent. After stopping the ESP32 stream, the stale notice should return after ten seconds.

### Additional changed files

- `hardware/esp32/integrated_sensor_test/integrated_sensor_test.ino` — per-boot identity in the JSON envelope.
- `backend/models/HardwareSensorReading.js`, `backend/services/sensorPayload.js`, `backend/services/serialReader.js`, `backend/services/hardwareBootIndex.js`, `backend/controllers/hardwareController.js`, and `backend/server.js` — boot-aware deduplication, migration, and diagnostics.
- `backend/test/serialReader.test.js`, `backend/test/hardwareFreshness.test.js`, and `backend/package.json` — reset/duplicate/index/latest tests.
- `frontend/src/utils/hardwareFreshness.js`, `frontend/src/components/HardwareTelemetryPanel.jsx`, `frontend/scripts/test-hardware-freshness.mjs`, and `frontend/package.json` — testable UTC freshness handling and wire diagnostics.

## Anomaly-page clarification from screenshot review

The recording shown in the user's screenshot, `MOTOR-DC_2020_12_02_18_00_35_Analogico`, maps to experimental Stage IV and `unknown_health_label` in the recording manifest. Its displayed 0.657193 score is a dataset-reference deviation above the provisional thresholds. The Anomaly Detection page reads F.A.I.R. recording IDs and Phase 2 feature windows; it does not consume live ESP32 measurements. A high score for this Stage IV sample is not a diagnosis that the connected motor has failed or is faulty.

The page copy now labels the source as F.A.I.R. dataset analysis, shows the selected recording and stage, states the health label is unknown, and explicitly says live ESP32 data is not an input. Frontend route tests, API integration tests, and production build passed after the clarification. The build still reports its existing non-blocking bundle-size and dynamic-import warnings.
