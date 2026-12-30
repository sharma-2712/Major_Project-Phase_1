# Phase 6A — DHT11 Firmware Preparation and Verification

## Status

The DHT11 test sketch runs on the ESP32 and has been physically verified using the user's Serial Monitor results. The tested data pin was GPIO4, the sampling interval was 2,000 ms, and the reported status was `sampled_ambient_air`.

## Firmware inspection and behavior

The existing `hardware/esp32/dht11_test/dht11_test.ino` already selected GPIO4, used the Adafruit `DHT.h` interface for DHT11, and observed a 2,000 ms interval. It previously printed plain key/value text. The updated sketch keeps the same provisional pin, sensor type, and minimum sample interval, and emits JSON records with:

- `device_id`: `esp32_motor_01`
- `timestamp_ms`: current ESP32 uptime in milliseconds
- `temperature_c`: temperature in Celsius or `null`
- `humidity_percent`: relative humidity percentage or `null`
- `status`: `sampled_ambient_air` or `read_failed_or_sensor_disconnected`

Non-finite values from the library are serialized as JSON `null`; no missing reading is replaced with a fabricated value. The DHT11 measures **ambient air temperature**, not motor casing, winding, bearing, or internal motor temperature.

## Library and compilation

The sketch includes `DHT.h` and expects **DHT sensor library by Adafruit**. Install it through Arduino IDE Library Manager; install/accept **Adafruit Unified Sensor** if Library Manager prompts for that dependency. `DHT.h` was not found in the checked Arduino sketchbook/library directories in this environment.

An Arduino CLI target build in this workspace was attempted with the installed ESP32 platform `esp32:esp32` 4.0.0. Windows failed to start `xtensa-esp32-elf-g++.exe` with **`Illegal System DLL Relocation`**, so this local build attempt did not complete. Separately, the user reports successful physical firmware execution with live Serial Monitor measurements. That successful execution confirms the sketch compiled and ran in the user's Arduino IDE environment; the failed local CLI attempt is an environment-specific toolchain issue, not evidence that the tested firmware failed to compile.

## Arduino IDE instructions

1. Open `hardware/esp32/dht11_test/dht11_test.ino` in Arduino IDE.
2. In **Tools → Manage Libraries**, install **DHT sensor library by Adafruit** and its **Adafruit Unified Sensor** dependency if requested.
3. Select **ESP32 Dev Module** and the actual ESP32 USB/COM port.
4. Click **Verify**. A successful Verify is compilation evidence only; it does not confirm that the physical DHT11 works.
5. Click **Upload** after Verify succeeds.
6. Open **Tools → Serial Monitor** at **115200 baud**. The sketch emits initialization JSON and then one measurement JSON record every 2 seconds.
7. Record Serial Monitor data and any `null` or error status when repeating a test.

## Actual physical sensor results

The user provided these actual Serial Monitor results:

| Check | Result |
| --- | --- |
| Firmware execution | Successful, per user's physical test |
| ESP32 data pin | GPIO4 |
| Sampling interval | 2,000 ms |
| Sensor | DHT11 |
| Ambient temperature | 28.5 °C |
| Relative humidity | Approximately 53.4–56.4% |
| Serial status | `sampled_ambient_air` |
| Physical verification | **Successful for ambient DHT11 readout** |

The humidity is recorded only as the range provided by the user; no average or additional samples are inferred.

## Limitations and next checks

- The local CLI toolchain launch issue remains for reproducible command-line compilation; the user's successful Arduino IDE execution demonstrates the tested firmware did run on hardware.
- The physical test verifies ambient temperature and humidity readout at GPIO4 and 2,000 ms cadence. Repeat captures can be retained if a longer environmental record is needed.
- If future output contains null fields, capture the output and investigate the sensor/interface failure before treating it as a measurement.
- The DHT11 is a low-rate ambient sensor. Its output must not be labelled as motor casing temperature or used as a motor thermal measurement without a suitable contact sensor and validation.
- This sensor-only sketch does not configure motor PWM or MOSFET control.
