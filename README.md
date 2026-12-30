# Motor Health Monitoring

An experimental motor-health monitoring system that combines an Isolation Forest anomaly model with live ESP32 sensor telemetry. It includes a React dashboard, an Express API, and a FastAPI machine-learning service.

> **Important:** The anomaly and warning results are provisional, reference-relative indicators. They are not validated physical fault diagnoses. The sensor firmware is for sensor monitoring and does not drive the motor.

## Features

- Explore processed DC motor recordings and model-based anomaly scores.
- View dashboard, monitoring, anomaly, signal, report, model, and settings pages.
- Receive live ESP32 telemetry over USB serial and optionally store it in MongoDB.
- Score prepared feature rows or recordings with the Isolation Forest model.
- Inspect model information, including features and provisional warning thresholds.

## Project structure

| Path | Description |
| --- | --- |
| `frontend/` | React and Vite web dashboard |
| `backend/` | Express API, MongoDB persistence, and USB serial ingestion |
| `ml-service/` | FastAPI service for model and hardware-reference predictions |
| `src/` | Dataset preprocessing, feature extraction, training, and analysis scripts |
| `models/` | Saved model and calibration artifacts used by the ML service |
| `dataset/` | Raw recordings and processed datasets/manifests |
| `results/` | Analysis outputs and reports |
| `hardware/esp32/` | Sensor verification and integrated ESP32 firmware |
| `reports/` | Project and experiment reports |

## Requirements

- Python and pip, with a version supported by the packages in `ml-service/requirements.txt`
- Node.js and npm
- MongoDB or MongoDB Atlas for database-backed history and telemetry features
- An ESP32 and the required sensors for live hardware monitoring (optional)

## Setup

Run each service from its own folder. The commands below use PowerShell.

### 1. Machine-learning service

From the project root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r ml-service\requirements.txt
Set-Location ml-service
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

The service expects model and calibration files in `models/`, the recording manifest and archive in `dataset/`, and phase 3/4 results under `results/`. The service uses repository-relative defaults; optional environment-variable path overrides are listed in `ml-service/.env.example`.

### 2. Backend API

In a second terminal, from the project root:

```powershell
Set-Location backend
npm ci
Copy-Item .env.example .env
```

Edit `backend/.env` and set `MONGODB_URI` to your MongoDB connection string. Keep credentials private; do not commit `.env`. Set `SERIAL_PORT` to the ESP32's COM port when using hardware (for example, `COM5`). Start the API:

```powershell
npm run dev
```

The API listens at `http://127.0.0.1:5000`. Without a MongoDB URI, database-backed features are unavailable, but the server can still start.

### 3. Web dashboard

In a third terminal, from the project root:

```powershell
Set-Location frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite (normally `http://127.0.0.1:5173`). The example environment file points the dashboard to the local backend and ML service.

### Optional: ESP32 telemetry

Upload a suitable sketch from `hardware/esp32/` using Arduino IDE, select the correct board and serial port, then configure the same port in `backend/.env`. See [hardware/esp32/README.md](hardware/esp32/README.md) for wiring, library requirements, serial format, and safety notes. Keep motor power disconnected during sensor-only tests.

## Tests and checks

Run these from the corresponding service folder:

```powershell
# backend
npm run test:serial

# frontend
npm run build
npm run test:routes
npm run test:integration
npm run test:hardware
```

## Data, models, and GitHub

`.gitignore` excludes local virtual environments, dependency folders, secrets, caches, and generated frontend build output. It intentionally does not ignore `dataset/`, `models/`, or `results/`, since the current ML service uses files in those directories.

GitHub blocks individual files larger than 100 MB. If any dataset or generated artifact exceeds that limit, use Git LFS or an external data/artifact store rather than committing it as a regular Git file. Never upload credentials or private data.
