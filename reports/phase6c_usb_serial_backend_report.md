# Phase 6C — USB Serial Backend Integration

## Implementation status

The USB serial ingestion path, MongoDB schema, Express endpoints, and frontend telemetry panel are implemented. `serialport` 13.0.0 is installed in the backend. The service is configured from `backend/.env` with `SERIAL_PORT=COM5` and reads at 115200 baud. In the latest check, COM5 was visible and matched the setting, but opening it was denied as port-in-use/permission-denied. Atlas SRV DNS resolution returned `ECONNREFUSED`. The physical path did **not** complete end to end; no readings were persisted, so physical integration is not claimed as passed.

## Architecture and data flow

1. `server.js` loads `.env`, connects to MongoDB using the existing database module, starts the USB reader, and mounts `/api/hardware` routes. It does not log the MongoDB URI.
2. `serialport` lists local serial ports. The reader opens only the explicitly configured `SERIAL_PORT`; it does not select an arbitrary device. The baud rate is fixed at 115200.
3. A bounded newline decoder buffers incomplete chunks until `\n`, strips optional `\r`, rejects malformed JSON and lines over 8 KiB, and continues processing following lines.
4. Payload validation requires the exact integrated ESP32 schema. The nine measurement fields accept only finite numbers or `null`; null values remain null. Device ID, nonnegative safe-integer ESP32 timestamp, humidity range, and the three sensor-status strings are checked. Extra fields are rejected.
5. Valid readings are upserted into the new `hardware_sensor_readings` collection. The schema stores normalized sensor fields, `deviceId`, `esp32TimestampMs`, server receipt time, individual sensor statuses, the parsed original JSON payload, and the original JSON line.
6. A unique `{ deviceId, esp32TimestampMs }` index plus `$setOnInsert` makes repeated delivery idempotent. If MongoDB is unavailable, validated records enter a bounded 1,000-item in-memory queue; oldest pending records are counted as dropped if that queue fills. The existing `Recording`, `AnalysisResult`, and `MonitoringHistory` collections are not reused or modified.
7. The frontend's Motor Monitoring page polls status, latest reading, and recent history. It shows port/Atlas state, per-sensor status badges, current, acceleration, ambient temperature, humidity, and stored reading history. ACS712 is labelled accuracy-unverified.

No Wi-Fi, motor PWM, or MOSFET control was added. No ML model or feature pipeline was changed.

## API endpoints

| Endpoint | Response behavior |
| --- | --- |
| `GET /api/hardware/status` | `200` with connection state, configured port, baud, discovered port metadata, receive/persist counters, and safe database status. Never includes a connection string. |
| `GET /api/hardware/latest` | `200` with latest persisted reading or `data: null` when the collection is empty; `503` if Atlas is unavailable. |
| `GET /api/hardware/history?page=1&limit=50&deviceId=...` | `200` with newest-first data and pagination; `400` for invalid page/limit/deviceId; `503` if Atlas is unavailable. Maximum limit is 200. |

Error responses follow the existing `{ status: "error", error: { code, message } }` backend format. A line received from serial is not considered persisted until the database upsert succeeds; status counters and `lastPersistedAt` distinguish receipt from persistence.

## Configuration and installation

`backend/.env.example` includes:

```dotenv
SERIAL_PORT=COM5
```

The local `backend/.env` has `SERIAL_PORT=COM5`; the rest of `.env` was not printed or copied into documentation. Replace the port with the path actually reported by the status endpoint if Windows assigns another COM number. Close Arduino IDE Serial Monitor while the backend owns the ESP32 port.

Installation command, run from `backend/`:

```powershell
npm install serialport
```

The implementation uses `SerialPort.list()` for enumeration and a bounded line decoder over the serial stream. SerialPort documents its cross-platform port API and newline parser approach in the [SerialPort API](https://serialport.io/docs/api-serialport/) and [Readline parser documentation](https://serialport.io/docs/api-parser-readline/).

## Tests and observed environment results

- `npm run test:serial` — **passed, 5 tests**: complete-schema validation, null preservation, malformed/type/extra-field rejection, chunk-split/incomplete newline handling, duplicate upsert behavior, and simulated port disconnect/reconnect at 115200 baud.
- `npm run verify:system` — **passed**: hardware status response, pagination validation, and safe `503` latest/history responses when the isolated system test has no Atlas connection, plus existing backend system checks.
- Frontend `npm run build` — **passed**.
- Frontend `npm run test:routes` — **passed**.
- Frontend `npm run test:integration` — **passed** for existing frontend → Express → FastAPI behavior. The integration test does not use physical USB or Atlas.
- Real `SerialPort.list()` — port enumeration worked. The latest scan listed COM3, COM4, and a Silicon Labs USB-UART at COM5. `SERIAL_PORT=COM5` matches that detected path. A direct open attempt returned an access/port-in-use category; no port data was read. Earlier in this work COM5 was absent during a backend startup scan, showing that enumeration was intermittent.
- MongoDB Atlas diagnosis — `MONGODB_URI` is configured and parses as an `mongodb+srv` URI; the value was never displayed. SRV lookup failed with `ECONNREFUSED` before any TCP connection or authentication attempt. DNS/server host correctness cannot be fully confirmed until SRV resolution succeeds. The available evidence points to DNS resolver/network refusal; Atlas IP allowlist and credentials have not yet been reached or tested. Backend startup's safe database message was `MongoDB Atlas could not be reached ... (Error/ECONNREFUSED)`.
- Backend verification was rerun after `SERIAL_PORT=COM5` was set. `npm run verify:system` passed, including the hardware status endpoint, invalid pagination response, and latest/history unavailable responses while database connectivity is down. The test did not open COM5 or persist real sensor readings.
- No actual ESP32 line was received by the backend in this environment. The user's previously observed serial readings were not replayed or inserted as substitutes. No hardware collection or Atlas reading was created, and no live persistence test passed.

The serial tests use null-valued test payloads and a mocked model/port; those tests verify parser, validation, deduplication, and reconnection behavior only. They are not physical sensor data or an Atlas persistence pass.

## Files created or changed

- `backend/services/sensorPayload.js` — strict JSON schema validation and newline/chunk decoder.
- `backend/services/serialReader.js` — COM enumeration, connection/retry, error counters, queueing, and idempotent persistence.
- `backend/models/HardwareSensorReading.js` — isolated hardware collection schema and unique device/timestamp index.
- `backend/controllers/hardwareController.js` and `backend/routes/hardware.js` — three hardware APIs.
- `backend/server.js` — reader startup and route mount.
- `backend/package.json` and `backend/package-lock.json` — SerialPort dependency and serial test script.
- `backend/.env.example` and local `backend/.env` — serial port setting (the local secret values were not exposed).
- `backend/test/serialReader.test.js` — serial/parser/persistence unit tests.
- `backend/verify-system.js` — hardware API checks.
- `frontend/src/api/hardware.js`, `frontend/src/hooks/useHardwareTelemetry.js`, `frontend/src/components/HardwareTelemetryPanel.jsx` — frontend API integration and panel.
- `frontend/src/pages/MonitoringPage.jsx`, `frontend/src/index.css` — panel placement and styling.
- `reports/phase6c_usb_serial_backend_report.md` — this report.

## Remaining tasks

1. Close Arduino IDE Serial Monitor and any other terminal/app using COM5. Restart the backend and check `/api/hardware/status`. If COM5 still reports access denied, check Device Manager for the USB-UART device and its driver, then use the current path shown in `availablePorts` to update `SERIAL_PORT`.
2. Resolve the DNS `ECONNREFUSED` from the Windows host/network. Verify that the Atlas-provided SRV hostname in the local URI is current without sharing the URI; confirm the host resolver can resolve `_mongodb._tcp` for that hostname. If DNS still refuses, use a network/resolver that permits DNS SRV and outbound MongoDB TLS traffic. Once DNS resolves, verify Atlas cluster availability and allowlist the computer's public egress IP in Atlas Network Access. Credentials/authentication can only be tested after name resolution and network connection succeed.
3. Restart the backend and confirm `/api/hardware/status` reports both serial `connected` and database `connected`.
4. Run the backend while the ESP32 emits newline-delimited JSON; verify `/api/hardware/latest` and `/api/hardware/history` contain real stored records and repeated timestamps do not duplicate.
4. Keep ACS712 accuracy marked unverified until measured against a known current reference. ADXL345 remains an acceleration signal with its calibration/bandwidth limitations; DHT11 remains ambient temperature/humidity.
5. Do not pass hardware features into the F.A.I.R.-trained Isolation Forest until a separate validation establishes compatible feature semantics and units.
