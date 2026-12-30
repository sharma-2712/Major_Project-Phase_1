# ESP32 Sensor Verification

This folder contains sensor-only firmware for the Electronic Spices FF180-2386 project. The sketches do not drive the motor or configure GPIO25 for PWM. The active accelerometer setup targets an ESP32 Dev Module.

## Hardware and pin mapping

| Device/signal | ESP32 pin | Notes |
| --- | --- | --- |
| ACS712-05B divider junction | GPIO34 | ADC1 input-only; keep the divider in circuit |
| ADXL345 SDA | GPIO21 | I2C; address 0x53 with SDO low |
| ADXL345 SCL | GPIO22 | I2C; CS held high for I2C mode |
| DHT11 DATA | GPIO4 | Use a 3.3 V compatible data pull-up/module |
| MOSFET PWM | GPIO25 | Reserved and unused in every sketch |

The chosen pins do not conflict with each other on the classic ESP32 mapping. GPIO34 is input-only on the classic ESP32. Confirm the exact board pinout before wiring: ESP32 family boards do not all expose the same GPIOs.

## Wiring instructions

1. Keep motor power disconnected. Do not connect or activate the motor during sensor-only tests.
2. Power the ESP32 from USB. Use a common ground between the ESP32 and the sensor circuits.
3. ACS712-05B: VCC to 5 V, GND to ESP32 GND, and OUT through the existing divider only. Do not connect ACS712 OUT directly to GPIO34.
4. Keep the specified divider: R1=36 kOhm from ACS712 OUT to the junction; R2=4.7 kOhm from junction to GND; junction to GPIO34. Do not change resistor values based on this firmware.
5. Before joining the divider junction to GPIO34, power only the sensor and use a multimeter to verify that the junction voltage stays below the ESP32 ADC input limit (3.3 V maximum; keep margin). The supplied measured junction voltage is about 0.292 V. Stop if the measurement is above the board's allowed input voltage.
6. ADXL345 configuration: VCC 3.3 V, GND common, SDA GPIO21, SCL GPIO22, CS 3.3 V for I2C, and SDO GND for I2C address 0x53.
7. Connect the DHT11 DATA pin to GPIO4 and GND. Use 3.3 V-compatible VCC and pull-up. Bare DHT11 sensors generally need a pull-up; check the module documentation before adding one.
8. Do not connect the unspecified MOSFET driver or motor supply during Phase 6A.

## ACS712 voltage-divider calculation

The ratio is calculated from the specified resistors:

```text
divider_ratio = 4.7 kOhm / (36 kOhm + 4.7 kOhm)
              = 0.115479...
V_ADC = V_ACS712_OUT * divider_ratio
V_ACS712_OUT = V_ADC / divider_ratio
I_A = (V_ACS712_OUT - measured_zero_offset_V) / 0.185 V/A
```

At the reported 2.549 V sensor output, the ideal divider estimate is about 0.2945 V; the measured 0.292 V is close but not identical. Reconstructing 0.292 V through the nominal ratio gives about 2.528 V. The sketch measures a zero-current offset on the actual ADC at boot instead of assuming 2.500 V. Keep the motor disconnected and confirm zero current throughout this boot calibration.

The divider scales the nominal 185 mV/A sensitivity to about 21.36 mV/A at the ESP32 pin. At 0.16 A, the expected signal change is only about 3.42 mV. ADC quantization, ESP32 ADC nonlinearity, wiring noise, sensor offset drift, and the actual motor current can therefore limit accuracy. Averaging reduces some noise but does not add sensor resolution or establish a calibrated current measurement. The divider values remain unchanged here.

## Firmware and library requirements

Arduino IDE with the Espressif ESP32 board package is the intended workflow. Select **ESP32 Dev Module** for the specified controller. The ADXL345 test and integrated sketch use only Arduino/ESP32 core headers plus `Wire`; they do not use MPU6050 code or an ADXL345 third-party library. DHT11 firmware still uses these libraries:

- Adafruit Unified Sensor
- Adafruit BusIO (installed as a dependency if prompted)
- DHT sensor library by Adafruit

The ACS712 and ADXL345 sketches use only the ESP32 Arduino core. An ESP32 4.0.0 board platform was found, but an earlier target build attempt could not start `xtensa-esp32-elf-g++` because Windows reported `Illegal System DLL Relocation`. The separate DHT library is needed by the DHT11 and integrated sketches.

## Compile, upload, and Serial Monitor

1. Open one sketch folder and open its matching `.ino` file in Arduino IDE.
2. Install the DHT library listed above when compiling DHT11 or integrated firmware.
3. Select **ESP32 Dev Module** and the correct USB/COM port. Compile before uploading. Motor PWM is unused.
4. Open Serial Monitor at **115200 baud**. ACS712 and standalone ADXL345 output at their configured serial rates; integrated JSON is emitted every two seconds while ADXL345 acquisition runs at 100 Hz.
5. `integrated_sensor_test.ino` attempts ADXL345 at 0x53 and reads the physically tested DHT11 on GPIO4. ACS712 runs its existing zero-current calibration and reports a current value with accuracy explicitly unverified. Missing/failed values are `null`.

## Individual tests

- `acs712_test/acs712_test.ino`: reads GPIO34 at 12-bit resolution with 11 dB attenuation. Startup calibration uses 2,000 samples grouped into 80 medians of 25, then averages those block medians. Runtime uses a 21-sample median and a five-output moving average for current. It prints raw ADC median, ADC voltage, reconstructed ACS712 voltage, measured zero offset, and filtered signed current every second. It does not force zero-current output to zero.
- `adxl345_test/adxl345_test.ino`: active standalone accelerometer test; verifies I2C ACK at 0x53 and DEVID 0xE5, configures full-resolution ±2 g, 100 Hz output data rate, and measurement mode. Reports X/Y/Z g, magnitude, dynamic vector RMS, and dynamic-magnitude peak-to-peak over 100 samples. Samples at 100 Hz and prints JSON at 10 Hz. No gyro exists on ADXL345.
- `adxl345_test/i2c_scanner.ino`: scans 0x03 through 0x77 and explicitly reports whether 0x53 responded.
- `mpu6050_test/`: historical MPU6050 firmware and scanner retained for reference only. They are not the active vibration sensor. `reports/phase6a_mpu6050_verification_report.md` remains the historical report and does not establish successful physical verification.
- `dht11_test/dht11_test.ino`: reads ambient temperature and humidity on GPIO4 every two seconds; non-finite readings are printed as null with an error status. **Physically tested:** user-provided Serial Monitor output reported 28.5 °C, approximately 53.4–56.4% relative humidity, and `sampled_ambient_air`. DHT11 temperature is ambient air temperature, not motor surface/winding temperature.
- `integrated_sensor_test/integrated_sensor_test.ino`: emits one JSON object every two seconds. ADXL345 is sampled at 100 Hz, with vibration RMS and peak-to-peak from 100-sample windows; DHT11 reports ambient temperature and humidity. ACS712 uses its 2,000-sample startup calibration, 21-sample median, and five-output moving average; its status marks current accuracy unverified. A failure in one sensor does not suppress the other sensor fields. Failed readings emit `null`. There are no gyroscope fields.

## Phase 6B integrated firmware

Open `hardware/esp32/integrated_sensor_test/integrated_sensor_test.ino` in Arduino IDE, select **ESP32 Dev Module** and its COM port, install **DHT sensor library by Adafruit** (and its Unified Sensor dependency if prompted), then click **Verify** and **Upload**. Open Serial Monitor at **115200 baud**. The sketch emits one JSON object every 2,000 ms; ADXL345 acquisition runs at 100 Hz with 100-sample vibration windows. ACS712 calibration runs at startup and its `sensor_status.acs712` marks accuracy unverified. Keep motor PWM/MOSFET disabled.

Each line is JSON with the integrated sensor keys. Missing/invalid readings are `null`; the following is the valid shape when readings are not currently available (not a set of physical measurements):

```json
{"device_id":"esp32_motor_01","timestamp_ms":0,"current_a":null,"accel_x_g":null,"accel_y_g":null,"accel_z_g":null,"accel_magnitude_g":null,"vibration_rms_g":null,"vibration_p2p_g":null,"temperature_c":null,"humidity_percent":null,"sensor_status":{"acs712":"zero_calibration_failed","adxl345":"not_found_or_identity_or_initialization_failed","dht11":"read_failed_or_timeout"}}
```

## Troubleshooting

- ADXL345 not found: check scanner result, expected address 0x53, DEVID 0xE5, and configured I2C pins. The ADXL345 test emits null on missing/failed reads and retries initialization.
- DHT11 null values: check pin numbering, GND/VCC, DATA pull-up, and the two-second sampling interval.
- ACS712 near-zero or implausible current: confirm the two resistors and divider junction, verify the junction with a multimeter, recalibrate with zero current, and check the ACS712 power and current path. Do not remove the divider.
- Noisy current: verify grounding and sensor wiring. Averaging cannot correct a wrong zero offset or insufficient ADC resolution.
- Compile errors: confirm the board package and library names above; the ESP32 board variant and Arduino core version need to be selected locally.

## Safety and verification status

- No sketch starts the motor, configures motor drive, or enables MOSFET PWM.
- Motor power must remain disconnected during these sensor checks.
- Never exceed the ESP32 ADC input limit. The ACS712 divider must remain connected.
- Verify sensor-board supply ratings and logic levels from the exact module documentation.
- No actual ADXL345 Serial Monitor readings have yet been supplied. Firmware preparation and successful compilation would not by themselves prove physical verification.
- The MOSFET driver model remains unknown. The ESP32 board variant is ESP32 Dev Module per the current project setup.
