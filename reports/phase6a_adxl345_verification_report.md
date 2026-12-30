# Phase 6A — ADXL345 Verification

## Status

The firmware and documentation have been updated for ADXL345. **Physical verification is pending.** No ADXL345 Serial Monitor capture was provided, so this report does not claim that address 0x53 responded, DEVID 0xE5 was read, or any acceleration/vibration values were measured. No MPU6050 measurements are presented as ADXL345 results.

## Pin and interface configuration

| ADXL345 signal | ESP32 Dev Module |
| --- | --- |
| VCC | 3.3 V |
| GND | GND |
| SDA | GPIO21 |
| SCL | GPIO22 |
| CS | 3.3 V (I2C mode) |
| SDO | GND (I2C address selection) |

The expected 7-bit I2C address is **0x53**. Firmware initializes the bus with `Wire.begin(21, 22)` and 400 kHz clock. The standalone test checks for an ACK, reads register 0x00, and requires **DEVID = 0xE5** before configuration. This is a firmware expectation, not a confirmed physical result yet.

## Sensor configuration and conversion

Both ADXL345 sketches use only the ESP32 Arduino core `Wire` API; they contain no MPU6050 library, MPU6050 register map, or gyro code.

- `DATA_FORMAT` (0x31) = 0x08: full-resolution mode, ±2 g range.
- `BW_RATE` (0x2C) = 0x0A: 100 Hz output data rate.
- `POWER_CTL` (0x2D) = 0x08 after configuration: measurement mode.
- Acceleration data are read as three signed little-endian 16-bit values beginning at `DATAX0` (0x32).
- Full-resolution sensitivity is nominally 3.9 mg/LSB, so the code converts each axis using `g = raw_counts × 0.0039`.
- Magnitude is `sqrt(x_g² + y_g² + z_g²)`.

The standalone sketch targets 100 samples/second, forms non-overlapping 100-sample windows (nominally one second), and emits JSON at 10 records/second to limit serial output overhead. The rate selected in the ADXL345 register is documented as 100 Hz; the firmware does not currently report an independently measured sample rate, so actual timing still needs bench confirmation.

Vibration values are calculated after subtracting the mean of each axis across the 100-sample window:

- `vibration_rms_g = sqrt(mean(dx² + dy² + dz²))`, where each `d` is that axis's demeaned sample.
- `vibration_p2p_g` is the maximum minus minimum of the demeaned 3-axis vector magnitude `sqrt(dx² + dy² + dz²)` within that window.

Both values are `null` until one full valid window is collected. They are descriptive acceleration statistics, not calibrated vibration velocity, an alarm threshold, or a validated fault diagnosis.

## Files and firmware behavior

- [Standalone ADXL345 test](../hardware/esp32/adxl345_test/adxl345_test.ino): initializes at 0x53, verifies DEVID, configures the sensor, reads XYZ, converts to g, calculates magnitude and window metrics, and reports initialization/read failures. It retries initialization after loss and uses nulls for unavailable values.
- [I2C scanner](../hardware/esp32/adxl345_test/i2c_scanner.ino): scans 0x03 through 0x77 and explicitly reports `ADXL345 address 0x53: DETECTED` or `NOT DETECTED`.
- [Integrated sensor firmware](../hardware/esp32/integrated_sensor_test/integrated_sensor_test.ino): replaces MPU6050 support with ADXL345 register access and 100 Hz acquisition. Its final output fields are `device_id`, `timestamp_ms`, `current_a`, `accel_x_g`, `accel_y_g`, `accel_z_g`, `accel_magnitude_g`, `vibration_rms_g`, `vibration_p2p_g`, `temperature_c`, `humidity_percent`, and `sensor_status`. Missing/disabled/failed inputs serialize as `null`. It includes no gyro fields. ADXL345 and the physically tested DHT11 are enabled; ACS712 remains disabled pending current-reference validation.

The ACS712 startup calibration and runtime median/moving-average functions were preserved. No motor PWM or MOSFET control was added. The historical [MPU6050 verification report](phase6a_mpu6050_verification_report.md) was preserved without edits; it documents earlier preparation and pending physical tests, not successful ADXL345 verification.

## Compilation results

Host C++ syntax checks passed for the standalone ADXL345 sketch, scanner, and integrated sketch using minimal Arduino/Wire/DHT interface stubs. This check does not compile for ESP32 and does not prove linking or sensor operation.

An Arduino CLI target build was attempted for the ADXL345 test using installed platform `esp32:esp32` 4.0.0. The CLI found the platform, but Windows could not start `xtensa-esp32-elf-g++.exe`; it returned **`Illegal System DLL Relocation`**. Therefore the firmware has **not** been successfully compiled for the ESP32 target. The ADXL345 sketches have no third-party accelerometer library dependency. Integrated target compilation also remains pending; it additionally depends on the Adafruit DHT library used by the existing DHT11 code.

## Actual physical results

No Serial Monitor evidence was supplied. The physical-result status is therefore:

| Check | Result |
| --- | --- |
| Scanner sees 0x53 | Not reported |
| DEVID register equals 0xE5 | Not reported |
| X/Y/Z acceleration in g | Not reported |
| Acceleration magnitude | Not reported |
| Vibration RMS | Not reported |
| Vibration peak-to-peak | Not reported |
| Physical verification | **Pending** |

These are unknown results, not zeros and not evidence that the sensor failed.

## Limitations and remaining checks

- Compile and upload the standalone sketch on the ESP32 Dev Module after resolving the local Windows toolchain launch error.
- Capture the scanner output and ADXL345 test initialization plus several JSON lines, including non-null vibration fields. Record the observed address, DEVID, and actual output cadence from that evidence.
- Then verify the integrated sketch separately. Its ADXL fields should remain null if the sensor cannot be read; ACS712 and DHT11 remain disabled as configured.
- A 100 Hz stream has a 50 Hz Nyquist limit. It cannot capture the FF180 motor's nominal 8300 RPM rotational fundamental (about 138 Hz). Mounting, board noise, sensor bandwidth, and scale tolerance also limit interpretation.
- ADXL345 measures acceleration only. It is not equivalent to the F.A.I.R. dataset's original vibration acquisition chain, and its output must not be treated as dataset-compatible without a separate validation study.
- No motor/MOSFET drive is used or required for this sensor-only phase.
