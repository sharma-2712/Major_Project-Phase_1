# Phase 6A — ACS712-05B Calibration and Noise Investigation

**Status:** Latest user-reported same-session meter and firmware readings are recorded below. The divider has an initial physical check, but ACS712 current accuracy is **not verified** against a known current reference.

## 1. Observed setup and readings

The supplied setup is ACS712-05B powered at 5 V, common ground with an ESP32 Dev Module, divider R1=36 kOhm and R2=4.7 kOhm, divider node at GPIO34, and motor disconnected.

The values below are observations from the user, kept distinct by source/run:

| Observation | Value |
| --- | ---: |
| Same-session multimeter ACS712 OUT-to-GND, motor disconnected | 2.555 V |
| Same-session multimeter GPIO34 divider-junction-to-GND | 0.291 V |
| Nominal-divider estimate from the latest multimeter OUT value | 0.295049 V |
| Latest firmware zero ADC calibration (mean of block medians) | approximately 306.54 mV |
| Latest firmware reconstructed zero sensor offset | approximately 2.6545 V |
| Latest firmware runtime ADC readings | approximately 304–311 mV |
| Earlier software offset from a previous run | 2.6580 V (text) and 2.6656 V (earlier screenshot); superseded by the latest firmware value above |
| Earlier runtime ADC samples from a previous run | 0.298, 0.303, 0.313, 0.305, 0.307 V; retained only as history |

The 306.54 mV / 2.6545 V values are user-reported output from the updated firmware's 2,000-sample calibration. The code does not hard-code that offset; it calculates a fresh value at startup with the motor disconnected. The older 2.6580 V and 2.6656 V values are retained as earlier-run observations only.

## 2. Divider and current calculation check

The code's divider math is correct for the stated topology (36 kOhm from sensor OUT to the junction and 4.7 kOhm from junction to ground):

```text
ratio = 4.7 / (36 + 4.7) = 0.1154791155
V_ADC = V_sensor * ratio
V_sensor = V_ADC / ratio
I_A = (V_sensor - measured_zero_sensor_voltage) / 0.185
```

For the latest 2.555 V external zero-current measurement, the nominal divider estimate is `2.555 * 0.1154791155 = 0.295049 V`. The multimeter measured 0.291 V at the junction, 4.05 mV (about 1.37%) below the nominal estimate. This matches the user's description of an acceptable initial divider check, but does not validate current accuracy.

The firmware's 306.54 mV zero calibration reconstructs to `0.30654 / 0.1154791155 = 2.6545 V`, consistent with the reported 2.6545 V. This verifies the firmware's divider compensation arithmetic. It is 15.54 mV higher than the same-session 291 mV junction measurement. The runtime 304–311 mV readings are 13–20 mV above that DMM junction value. The latest same-session data therefore shows a meaningful ADC-to-meter discrepancy that remains to be resolved; it is not erased by the firmware's zero calibration.

The sensitivity after the divider is about `0.185 * 0.115479 = 0.02136 V/A` at the ADC. The motor's 0.16 A rating corresponds to only about 3.42 mV at GPIO34.

## 3. Why the readings fluctuate and the offset differs

The latest firmware runtime values span 304–311 mV. Relative to its 306.54 mV zero calibration, the unaveraged per-reading differences are -2.54 to +4.46 mV at GPIO34. Under the existing formula, that corresponds to approximately -0.119 to +0.209 A before the five-reading moving average. These are calculated offsets while the motor is disconnected, not real motor current. The final filtered-current values were not supplied, so their range is not inferred here.

The motor's 0.16 A rating corresponds to only about 3.42 mV at GPIO34. The 15.54 mV difference between the firmware's zero calibration and same-session multimeter junction reading is over four times this expected ADC-side signal. Filtering can reduce random variation but cannot resolve a calibration bias or prove that the current conversion is accurate.

The latest DMM pair implies an effective ratio of `0.291 / 2.555 = 0.113894`, versus the nominal 0.115479. That is about 1.37% lower and agrees with the junction-voltage difference above. The firmware's 306.54 mV is about 5.34% above the 291 mV junction measurement. Possible contributors include actual resistor tolerances, ESP32 ADC transfer/calibration residual, sensor/supply/ground noise, and probe or contact effects. Since the DMM and firmware readings are reported from the same session, different-session drift is not the explanation for this latest comparison. The data does not identify one cause conclusively.

Espressif's Arduino-ESP32 API documents `analogRead()` as a raw, non-calibrated result and `analogReadMilliVolts()` as a calibrated millivolt result. Each call performs one ADC conversion. The current sketch calls both functions separately, so raw-code and millivolt medians summarize separate conversions. `analogReadMilliVolts()` is preferable to scaling raw codes with an assumed 3.3 V full scale, but it is not an end-to-end calibration of this sensor and divider against the user's meter. The exact Arduino-ESP32/ESP-IDF version and the board's eFuse calibration availability were not supplied, so the calibration scheme used on this particular board cannot be confirmed from the readings alone. Espressif documents chip-to-chip Vref variation and a software ADC calibration driver; calibration corrects part of that variation, not every source of measurement error. [Arduino-ESP32 ADC API](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/adc.html) · [ESP-IDF ADC calibration](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-reference/peripherals/adc_calibration.html).

For a classic ESP32, Espressif's Arduino API lists the 11 dB range as about 150–3100 mV and 0 dB as about 100–950 mV. The current 291–311 mV input is within both stated ranges, though it is near the lower end of the 11 dB range. A controlled software-only comparison at 0 dB could be considered after recording the Arduino core version, but the present data does not prove changing attenuation will remove the discrepancy. No attenuation, pin, resistor, or wiring change was made in this update. [Arduino-ESP32 ADC attenuation table](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/adc.html#analogsetattenuation).

The attached image also shows an ESP32 core-dump flash diagnostic line. It is a separate boot/flash diagnostic and does not by itself explain the analog voltage variation. The sensor readings should be investigated independently.

Median filtering and averaging can reduce isolated outliers and some random noise. They cannot correct a persistent ADC bias, wrong physical divider ratio, unstable ground/supply, or inadequate measurement resolution. The updated sketch does not clamp small currents or manufacture zero readings.

## 4. Firmware changes

Updated [acs712_test.ino](../hardware/esp32/acs712_test/acs712_test.ino):

- Keeps GPIO34, the 36 kOhm / 4.7 kOhm divider, 12-bit ADC, and 11 dB attenuation.
- Calibrates at startup from exactly 2,000 ADC sample pairs, grouped into 80 blocks of 25. It takes a median within each block and averages the 80 block medians to derive the actual zero offset.
- Reports the block-median ADC range during calibration, which helps show whether the zero input was stable.
- Uses a 21-sample runtime median for raw ADC and calibrated millivolts.
- Reconstructs ACS712 output using the divider ratio and derives signed current from the measured startup offset.
- Averages the latest five median-derived current readings with a moving average. The first result uses only readings actually received; the buffer is not prefilled with zero.
- Prints raw ADC median, ADC voltage, reconstructed ACS712 voltage, measured zero offset, and median-plus-moving-average current every second at 115200 baud.
- Does not activate the motor or MOSFET and does not alter resistor values.

The integrated sensor sketch now uses the same 2,000-sample calibration and median/moving-average method when its ACS712 wiring-confirmation switch is enabled. Its sensor switches remain disabled by default.

## 5. Exact sketch to open in Arduino IDE

Open this sketch folder and file:

```text
hardware/esp32/acs712_test/acs712_test.ino
```

In Arduino IDE, open `acs712_test.ino` from the `acs712_test` folder, select the ESP32 Dev Module and the correct COM port, then compile and upload that sketch. Open Serial Monitor at **115200 baud**. Keep the motor disconnected during zero calibration and all sensor-only checks. This standalone sketch needs no third-party Arduino library.

The user reports running the updated sketch and supplied the latest firmware measurements above. This workspace still has no ESP32 board core/toolchain, so compilation/upload was not independently performed here.

## 6. Recommended verification sequence

1. Keep motor power disconnected. Confirm the divider is wired exactly as documented and GPIO34 is connected only to the divider junction.
2. With the ACS712 powered, measure ACS712 OUT-to-GND and divider-junction-to-GND with a multimeter during the same run. Do not connect the junction if it exceeds the ESP32 board's ADC input limit.
3. In one same-session run, record the 2,000-sample zero ADC millivolts, block-median range, reconstructed offset, and runtime ADC mV while measuring the divider node with the DMM.
4. For the supplied 2.555 V OUT and nominal resistors, compare the expected 295.049 mV junction with the DMM's 291 mV and firmware's 306.54 mV. Preserve both observations; do not replace one with the other.
5. Record the ESP32 board package/core version and, if available, its ADC calibration/eFuse details. Compare raw ADC codes with `analogReadMilliVolts()` output; do not use a simple 3.3/4095 conversion as a calibrated voltage.
6. If needed, run a controlled software-only attenuation comparison while keeping the physical divider and GPIO34 unchanged. Do not assume it improves accuracy until compared against the DMM.
7. Verify resistor values with power removed, ground continuity, and supply stability if the discrepancy remains. Keep motor power disconnected; do not infer current accuracy from a zero-current run.

## 7. Test status and remaining limitation

| Check | Result | Status |
| --- | --- | --- |
| Divider ratio and example reconstruction arithmetic | Recalculated and matches the shown sensor voltage/current within rounding | PASS |
| Latest same-session multimeter divider check | 2.555 V OUT predicts 0.295049 V; 0.291 V measured (about 1.37% lower) | PASS (initial divider sanity check) |
| Latest firmware-to-DMM ADC comparison | Firmware zero 306.54 mV and runtime 304–311 mV; DMM junction 291 mV | DISCREPANCY REMAINS |
| Current formula and offset domain | Sensor-side voltage minus sensor-side zero offset, divided by 0.185 V/A | PASS |
| Firmware sample/filter source review | 2,000 calibration samples, 25-sample medians, runtime 21-sample median, five-reading current moving average | PASS (source review) |
| Latest firmware zero calibration value | 306.54 mV reconstructs to 2.6545 V using the configured ratio | PASS (arithmetic check) |
| Arduino compilation | No ESP32 board core/toolchain available in checked package directories | NOT TESTED |
| Updated sketch upload / Serial run | User reports same-session firmware output; not independently performed here | USER-REPORTED |
| Physical zero-current stability | Runtime readings still vary by about 7 mV and differ from DMM junction by 13–20 mV | NOT VERIFIED |
| Physical current calibration | No known reference current test supplied | NOT VERIFIED |

The voltage-divider connection has passed an initial multimeter sanity check at the user's stated tolerance. The firmware's 306.54 mV offset is used as reported, not overwritten with the DMM value or forced to zero. The ESP32/DMM difference remains unresolved, and ACS712 current accuracy is **not verified** against a known current reference. The current monitor is not ready to be relied on for physical motor current testing. Keep the motor and MOSFET inactive until the same-session ADC discrepancy is investigated and a later current test uses a known reference current.
