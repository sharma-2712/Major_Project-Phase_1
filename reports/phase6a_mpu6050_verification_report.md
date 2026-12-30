# Phase 6A — MPU6050 Vibration Sensor Verification

## Status

The MPU6050 verification sketch has been prepared and reviewed. **Physical verification is pending.** No ESP32 Serial Monitor output from an MPU6050 test was included with this request, so this report does not claim that a sensor was detected, initialized, or produced valid readings. The actual I2C address, achieved sampling rate, and vibration values remain unknown until the sketch is uploaded and its output is shared.

## Configured pin assignment

| MPU6050 signal | ESP32 Dev Module pin configured in firmware |
| --- | --- |
| SDA | GPIO21 |
| SCL | GPIO22 |

The wiring has already been completed by the user's teammate. This test does not configure GPIO25 or drive motor PWM.

## Firmware inspection and behavior

The prior sketch already used GPIO21/GPIO22, probed 0x68 and 0x69, and initialized the Adafruit MPU6050 driver. It polled every 100 ms (10 Hz), printed acceleration in m/s² and gyro in rad/s, and did not calculate vibration window statistics. Its Adafruit dependency was absent in the local sketchbook, so the updated test uses only the ESP32 Arduino core's `Wire` API and direct MPU6050 registers.

The updated sketch is [mpu6050_test.ino](../hardware/esp32/mpu6050_test/mpu6050_test.ino). It:

- Probes 0x68 first, then 0x69; it checks WHO_AM_I equals 0x68, configures the device, and reports the detected address in the initialization and data records. The firmware has not yet run on the user's board, so no address is physically confirmed.
- Uses SDA 21 and SCL 22, I2C at 400 kHz, ±8 g accelerometer range (4096 LSB/g), ±500 degrees/second gyro range (65.5 LSB/(degree/second)), sample-rate divider 9, and the MPU6050 21 Hz digital low-pass setting.
- Requests 100 samples/second and accumulates 100 samples per nominal one-second window. It reports the measured rate from the elapsed time across each completed window; the requested rate is not proof of achieved rate.
- Converts raw accelerometer counts to g using 4096 LSB/g at ±8 g, and raw gyro counts to degrees/second using 65.5 LSB/(degree/second) at ±500 degrees/second.
- Calculates instantaneous acceleration magnitude as `sqrt(x² + y² + z²)` in g.
- Calculates vibration vector RMS from all three axes after subtracting each axis's mean for that 100-sample window. It reports per-axis peak-to-peak acceleration over the same demeaned window, in g. Removing each window's mean reduces static gravity/DC offset; it does not make this a calibrated vibration measurement.
- Samples internally at the requested 100 Hz while limiting JSON output to 10 records/second to reduce serial-print throttling. Vibration metrics remain `null` until the first complete window.
- Checks the device address periodically, attempts to reinitialize after a disconnect, and emits `null` fields/status messages for missing or non-finite readings rather than inventing values.

The raw acceleration and gyro registers are read in one 14-byte burst. The temperature word is skipped between the accelerometer and gyroscope registers. Non-ACK, identity mismatch, failed register configuration, and short I2C reads are reported as unavailable/error states.

## Actual physical test results

No MPU6050 serial capture or measured values were supplied yet. Therefore:

| Verification item | Actual result |
| --- | --- |
| ESP32 uploaded and ran this sketch | Not reported |
| I2C ACK / detected address (0x68 or 0x69) | Not reported |
| Acceleration X/Y/Z in g | Not reported |
| Gyroscope X/Y/Z in degrees/second | Not reported |
| Acceleration magnitude | Not reported |
| Achieved sampling rate | Not reported; firmware requests 100 Hz and reports measured rate after a complete window |
| Vibration RMS and axis peak-to-peak | Not reported; first result appears after 100 valid samples |
| Physical verification status | **Pending** |

These are unreported results, not zero readings or failed sensor readings.

## Sampling and interpretation limits

The requested acquisition rate is 100 Hz, with a 100-sample window. The reported rate is derived from `(100 - 1) / elapsed_window_seconds`. A 100 Hz sample stream has a 50 Hz Nyquist limit, before considering sensor bandwidth and mounting. The configured 21 Hz low-pass bandwidth further limits the usable band. The motor's nominal 8300 RPM corresponds to about 138 Hz rotational frequency, above this test's Nyquist limit. Consequently, these settings support a basic wiring/readout check and low-frequency motion observation, not characterization of the motor's nominal rotational vibration or diagnosis of bearing/commutator faults.

The MPU6050 measures acceleration at its package location. Mounting stiffness, orientation, board noise, sensor tolerances, temperature, aliasing, and the low-pass filter affect the results. The window RMS is dynamic acceleration about each axis's window mean; it is not a health threshold and has no learned baseline yet. The peak-to-peak values are descriptive only.

## Compile and upload in Arduino IDE

1. Open this exact sketch: `hardware/esp32/mpu6050_test/mpu6050_test.ino` (open the `.ino` inside its matching folder). This sketch needs no third-party sensor library.
2. Select the ESP32 board profile matching the physical board, such as **ESP32 Dev Module** only if that matches the board, and select its connected COM port.
3. Click **Verify** (checkmark) first.
4. Click **Upload**. Motor PWM is unused by this sketch.
5. Open **Tools → Serial Monitor**, select **115200 baud**, and wait at least two seconds for a full window.
6. Save/copy the initialization line and several subsequent JSON records, including at least one record with non-null `vibration_rms_g` and `vibration_p2p_g`. Share them to complete the physical verification. Do not treat a compile success alone as a physical test.

Compilation was attempted using the bundled Arduino CLI and the installed ESP32 platform `esp32:esp32` 4.0.0. The CLI found the board package and entered the build, but the compiler process could not start. Windows returned `Illegal System DLL Relocation` for `xtensa-esp32-elf-g++.exe` (system DLL relocation error). This is an environment/toolchain launch failure, so the sketch was not actually compiled for ESP32 and no target compile-success claim is made. Separately, host `g++` syntax checking passed against minimal Arduino/Wire interface stubs; this checks C++ syntax only, not ESP32 compilation, linking, or device behavior. The firmware no longer depends on absent Adafruit libraries. A next target compile attempt should be made in Arduino IDE on the user's desktop; if the same Windows loader error appears, repair/reinstall the ESP32 board package/toolchain or Arduino IDE toolchain, then retry Verify.

## Remaining tasks

- Compile and upload on the user's ESP32 Dev Module.
- Confirm the actual detected I2C address and verify the output fields are finite while the sensor is stationary and then gently moved by hand.
- Share Serial Monitor records so actual sample rate, acceleration/gyro output, RMS, and peak-to-peak values can be recorded here.
- If vibration analysis at motor rotational frequency is later needed, choose a higher supported acquisition rate and validate the complete sensor, mounting, filtering, and anti-aliasing path before interpreting motor data. Do not connect/run the motor as part of this MPU-only verification.
