# Phase 6B — Integrated ESP32 Sensor Firmware

## Summary

The integrated firmware combines the ACS712-05B, ADXL345, and DHT11. It emits one JSON object every 2,000 ms at 115200 baud. ADXL345 is acquired on a 10,000 µs schedule (100 Hz); the DHT11 is read at the two-second output cadence. Individual sensor failures produce `null` fields and a sensor-specific status while the other sensor paths continue to be serviced.

The user has now reported successful integrated ESP32 Serial Monitor operation with readings from all three sensors and JSON records at approximately the expected two-second cadence. Physical integrated sensor output is therefore marked successful based on that report. These results do not establish motor operation or validated current accuracy.

No microphone, gyro, or motor-drive/PWM logic is present. The Isolation Forest model and feature pipeline were not changed.

## Hardware and sensor behavior

| Sensor | Firmware pins / interface | Processing |
| --- | --- | --- |
| ACS712-05B | Divider output GPIO34; 36 kΩ / 4.7 kΩ divider | 12-bit ADC, 11 dB attenuation; existing 2,000-sample startup zero calibration as 80 medians of 25; runtime median of 21 and five-output moving average |
| ADXL345 | I2C SDA 21, SCL 22; address 0x53 | Checks DEVID 0x00 = 0xE5; full-resolution ±2 g; 100 Hz ODR; 0.0039 g/LSB conversion; computes magnitude and vibration statistics |
| DHT11 | DATA GPIO4 | Reads ambient °C and relative humidity every 2,000 ms using Adafruit DHT library |

The ADC divider and calibration implementation were preserved. `sensor_status.acs712` becomes `sampled_accuracy_unverified` when a finite current estimate is available; it does not certify current accuracy. Zero calibration assumes no current is flowing at startup. An invalid ADC range or failed zero calibration yields `current_a: null` and a failure status.

ADXL345 vibration metrics use non-overlapping 100-sample windows. Each axis's window mean is removed; vector RMS is `sqrt(mean(dx²+dy²+dz²))`, and `vibration_p2p_g` is the range of the demeaned 3-axis vector magnitude over the window. These are descriptive acceleration statistics, not validated fault thresholds. If ADXL345 initialization, I2C probing, or a read fails, its current values and vibration fields are null and initialization is retried. This does not interrupt ACS712 or DHT11 handling.

DHT11 non-finite values serialize as null and receive `read_failed_or_timeout`; this reading is ambient air only, not motor surface or winding temperature. DHT11's two-second period is respected. The three sensor enable flags are set for the stated, user-confirmed configuration; motor PWM remains absent.

## JSON output

Every output record has this shape (shown with unavailable values, not physical data):

```json
{
  "device_id": "esp32_motor_01",
  "timestamp_ms": 0,
  "current_a": null,
  "accel_x_g": null,
  "accel_y_g": null,
  "accel_z_g": null,
  "accel_magnitude_g": null,
  "vibration_rms_g": null,
  "vibration_p2p_g": null,
  "temperature_c": null,
  "humidity_percent": null,
  "sensor_status": {
    "acs712": "zero_calibration_failed",
    "adxl345": "not_found_or_identity_or_initialization_failed",
    "dht11": "read_failed_or_timeout"
  }
}
```

Working status values include `sampled_accuracy_unverified` for ACS712, `sampled_0x53_devid_e5` for ADXL345 after a valid vibration window, and `sampled_ambient_air` for DHT11. Status strings are not physical health labels.

## User-reported physical results

The following are the actual ranges reported from Serial Monitor; no additional samples or summary statistics are inferred:

| Sensor / field | Observed value | Status / interpretation |
| --- | --- | --- |
| ACS712 current | Approximately -0.00468 to 0.00468 A | Readings produced; current accuracy remains **unverified** |
| ADXL345 I2C address | 0x53 | Detected |
| ADXL345 DEVID | 0xE5 | Verified |
| ADXL345 acceleration magnitude | Approximately 0.937–0.953 g | Observed while the integrated firmware ran |
| ADXL345 vibration RMS | Approximately 0.00475–0.01580 g | Observed window values |
| ADXL345 vibration peak-to-peak | Approximately 0.00699–0.04379 g | Observed window values |
| DHT11 ambient temperature | 27.5–27.6 °C | Ambient air reading |
| DHT11 relative humidity | 49.3–50.5% | Ambient relative humidity reading |
| JSON cadence | Approximately every 2 seconds | Reported from Serial Monitor |

All three sensors are marked **physically producing readings** based on the user's observation. No motor activation or motor test is claimed.

### ADXL345 calibration and interpretation limits

The reported ADXL345 values show that the device was detected and producing acceleration data. No per-unit offset/scale calibration against a traceable acceleration reference, multi-orientation gravity calibration, or vibration shaker calibration has been reported. The firmware uses the nominal full-resolution 3.9 mg/LSB conversion; unit-to-unit sensitivity and zero-g offsets can affect absolute values. Sensor orientation, board mounting, mechanical coupling, and noise affect vibration results. RMS and peak-to-peak are firmware window statistics, not calibrated severity thresholds.

The acquisition setting is 100 Hz, giving a 50 Hz Nyquist limit. The motor's nominal 8300 RPM corresponds to about 138 Hz, above this limit. This setup cannot resolve that rotational fundamental and is not equivalent to the F.A.I.R. dataset acquisition system.

## Compilation and checks

- **ESP32 target build:** attempted with Arduino CLI and installed ESP32 platform 4.0.0. The build did not complete because Windows failed to start `xtensa-esp32-elf-g++.exe` with `Illegal System DLL Relocation`. This is not a target compile pass.
- **Host C++ check:** the integrated sketch compiled against temporary Arduino/Wire/DHT interface stubs. This verifies host-side C++ syntax only, not ESP32 linking or device operation.
- **JSON/failure-path smoke check:** a temporary mock run with ADXL345 not acknowledging and DHT returning invalid values emitted parseable JSON, included every required key, used null for unavailable sensor readings, retained independent sensor statuses, and contained no obsolete fields. Mock data were used only for this test and are not reported as hardware readings.
- **Observed field types/schema:** the sketch emits `device_id` as a string, `timestamp_ms` as an integer, sensor measurements as finite numeric values or `null`, and `sensor_status` as an object of status strings. No raw Serial Monitor line was included in this update, so validation applies to the firmware's schema and prior mock JSON parse, while the sensor value ranges above are user-reported observations.
- **ACS calibration:** existing calibration and filtering code was retained. The `sampled_accuracy_unverified` status deliberately avoids claiming calibration accuracy.
- **Physical integrated verification:** successful based on user-reported Serial Monitor readings from ACS712, ADXL345, and DHT11. A verbatim integrated JSON line was not included in the update. No motor test occurred.

## Arduino IDE instructions

1. Open `hardware/esp32/integrated_sensor_test/integrated_sensor_test.ino`.
2. Install **DHT sensor library by Adafruit** in Library Manager. Accept **Adafruit Unified Sensor** if prompted.
3. Select **ESP32 Dev Module** and the actual USB/COM port.
4. Click **Verify**. If Windows shows the same system-DLL relocation error, repair/reinstall the ESP32 board package/toolchain or Arduino IDE toolchain and retry. A host syntax check is not a substitute for this target compile.
5. Click **Upload** after Verify succeeds. The sketch never starts motor PWM or the MOSFET.
6. Open Serial Monitor at **115200 baud**. Expect one JSON object every two seconds. Copy several complete lines to validate actual integrated operation and retain any null/status values.

## Remaining verification

- Resolve the ESP32 compiler launch issue and complete a target compile.
- Retain a verbatim integrated Serial Monitor JSON line if exact archival evidence is needed; current physical readings are recorded from the user's reported ranges.
- Validate ACS712 against a known current reference before claiming current-measurement accuracy.
- Keep motor PWM/MOSFET disabled; motor testing and fault diagnosis are outside this verification.
