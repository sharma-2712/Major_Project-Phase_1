# Phase 6A — Final ESP32 Hardware Configuration

## Final sensor set

The ESP32 Dev Module sensor setup uses only these sensors:

- ACS712-05B current sensor on GPIO34 through the existing 36 kΩ / 4.7 kΩ voltage divider.
- ADXL345 3-axis accelerometer on I2C GPIO21/GPIO22, expected address 0x53.
- DHT11 ambient temperature and relative humidity sensor on GPIO4.

The integrated firmware does not configure or activate motor PWM. GPIO25 remains reserved and unused. No trained Isolation Forest model or ML files are modified by this hardware setup.

## Connections and sensor configuration

| Sensor | ESP32 assignment | Notes |
| --- | --- | --- |
| ACS712-05B | Divider junction to GPIO34 | VCC 5 V, common GND, R1 36 kΩ and R2 4.7 kΩ retained |
| ADXL345 | SDA GPIO21, SCL GPIO22 | VCC 3.3 V, common GND, CS high, SDO low, address 0x53 |
| DHT11 | DATA GPIO4 | Reports ambient air temperature and relative humidity |
| Motor/MOSFET PWM | GPIO25 reserved | Not configured or enabled |

The ADXL345 firmware checks DEVID register 0x00 for 0xE5 and configures a 100 Hz output data rate. It measures acceleration only and is not equivalent to the F.A.I.R. dataset acquisition system. DHT11 is a low-rate ambient sensor; it is not a motor surface or winding temperature sensor.

## Firmware and data format

Sensor firmware resides under `hardware/esp32/`. The integrated sketch retains the existing ACS712 startup calibration and runtime filtering, reads ADXL345 acceleration at 100 Hz, and emits JSON every two seconds. Its sensor fields are `device_id`, `timestamp_ms`, `current_a`, `accel_x_g`, `accel_y_g`, `accel_z_g`, `accel_magnitude_g`, `vibration_rms_g`, `vibration_p2p_g`, `temperature_c`, `humidity_percent`, and `sensor_status`. Missing, disabled, or failed readings serialize as `null`; no gyro measurement is included.

## Verification status

- **ADXL345:** user reports successful detection at 0x53 and real acceleration readings. The exact serial measurement values were not included in the available project notes.
- **DHT11:** user reports successful physical test on GPIO4 at a 2,000 ms interval: 28.5 °C, approximately 53.4–56.4% relative humidity, status `sampled_ambient_air`.
- **ACS712:** firmware calibration logic and divider configuration remain in place. Current-measurement accuracy has not been established against a known current reference; consult `phase6a_acs712_calibration_report.md` for the latest voltage and calibration findings.
- **ESP32 target compilation:** earlier Arduino CLI attempts in this workspace were blocked because Windows could not start the ESP32 compiler (`Illegal System DLL Relocation`). This is separate from user-reported physical execution of the ADXL345 and DHT11 tests.

## Remaining checks

1. Resolve the local ESP32 compiler launch error and perform target builds of the standalone and integrated sketches.
2. Preserve serial captures for ADXL345 address/DEVID and readings, and for the integrated JSON output.
3. Validate ACS712 current against a known reference before treating it as an accurate motor-current measurement.
4. Keep motor and MOSFET PWM disabled until the separate motor-driver design and safety checks are complete.
