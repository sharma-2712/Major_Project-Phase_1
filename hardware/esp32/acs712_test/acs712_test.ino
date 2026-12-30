#include <Arduino.h>
#include <math.h>

// ESP32 Dev Module / classic ESP32 assumptions; GPIO34 is ADC1 input-only.
constexpr uint8_t ACS712_ADC_PIN = 34;
constexpr uint16_t ZERO_CALIBRATION_SAMPLES = 2000;
constexpr uint8_t CALIBRATION_BLOCK_SAMPLES = 25;
constexpr uint8_t CALIBRATION_BLOCK_COUNT = ZERO_CALIBRATION_SAMPLES / CALIBRATION_BLOCK_SAMPLES;
constexpr uint8_t RUNTIME_MEDIAN_SAMPLES = 21;
constexpr uint8_t CURRENT_AVERAGE_WINDOWS = 5;
constexpr float DIVIDER_R1_OHMS = 36000.0f;
constexpr float DIVIDER_R2_OHMS = 4700.0f;
constexpr float DIVIDER_RATIO = DIVIDER_R2_OHMS / (DIVIDER_R1_OHMS + DIVIDER_R2_OHMS);
constexpr float ACS712_SENSITIVITY_V_PER_A = 0.185f;

float zeroSensorVoltageV = NAN;
float currentHistory[CURRENT_AVERAGE_WINDOWS] = {};
uint8_t currentHistoryCount = 0;
uint8_t nextCurrentHistoryIndex = 0;
float currentHistorySum = 0.0f;

struct AdcReading {
  uint32_t rawMedian;
  uint32_t adcMillivoltsMedian;
};

uint32_t medianOf(const uint32_t *values, uint8_t count) {
  uint32_t sorted[CALIBRATION_BLOCK_SAMPLES];
  for (uint8_t i = 0; i < count; ++i) sorted[i] = values[i];
  for (uint8_t i = 1; i < count; ++i) {
    const uint32_t value = sorted[i];
    int8_t j = static_cast<int8_t>(i) - 1;
    while (j >= 0 && sorted[static_cast<uint8_t>(j)] > value) {
      sorted[static_cast<uint8_t>(j + 1)] = sorted[static_cast<uint8_t>(j)];
      --j;
    }
    sorted[static_cast<uint8_t>(j + 1)] = value;
  }
  return sorted[count / 2];
}

AdcReading readMedianAdc(uint8_t count) {
  uint32_t rawSamples[CALIBRATION_BLOCK_SAMPLES];
  uint32_t millivoltSamples[CALIBRATION_BLOCK_SAMPLES];
  for (uint8_t i = 0; i < count; ++i) {
    rawSamples[i] = static_cast<uint32_t>(analogRead(ACS712_ADC_PIN));
    millivoltSamples[i] = static_cast<uint32_t>(analogReadMilliVolts(ACS712_ADC_PIN));
    delayMicroseconds(250);
  }
  return {medianOf(rawSamples, count), medianOf(millivoltSamples, count)};
}

float reconstructSensorVoltage(uint32_t adcMillivolts) {
  return (static_cast<float>(adcMillivolts) / 1000.0f) / DIVIDER_RATIO;
}

float addToCurrentAverage(float medianCurrentA) {
  if (currentHistoryCount == CURRENT_AVERAGE_WINDOWS) {
    currentHistorySum -= currentHistory[nextCurrentHistoryIndex];
  } else {
    ++currentHistoryCount;
  }
  currentHistory[nextCurrentHistoryIndex] = medianCurrentA;
  currentHistorySum += medianCurrentA;
  nextCurrentHistoryIndex = (nextCurrentHistoryIndex + 1) % CURRENT_AVERAGE_WINDOWS;
  return currentHistorySum / currentHistoryCount;
}

void calibrateZeroCurrent() {
  Serial.println("Zero-current calibration: keep motor disconnected; no zero clamp is applied.");
  Serial.println("Sampling 2000 ADC millivolt readings as 80 medians of 25, then averaging the medians.");
  delay(500);

  uint64_t filteredMillivoltSum = 0;
  uint32_t minBlockMedianMv = UINT32_MAX;
  uint32_t maxBlockMedianMv = 0;
  for (uint8_t block = 0; block < CALIBRATION_BLOCK_COUNT; ++block) {
    const AdcReading filteredBlock = readMedianAdc(CALIBRATION_BLOCK_SAMPLES);
    filteredMillivoltSum += filteredBlock.adcMillivoltsMedian;
    if (filteredBlock.adcMillivoltsMedian < minBlockMedianMv) minBlockMedianMv = filteredBlock.adcMillivoltsMedian;
    if (filteredBlock.adcMillivoltsMedian > maxBlockMedianMv) maxBlockMedianMv = filteredBlock.adcMillivoltsMedian;
  }

  const float zeroAdcMillivolts = static_cast<float>(filteredMillivoltSum) / CALIBRATION_BLOCK_COUNT;
  zeroSensorVoltageV = (zeroAdcMillivolts / 1000.0f) / DIVIDER_RATIO;
  Serial.print("Zero calibration samples: "); Serial.println(ZERO_CALIBRATION_SAMPLES);
  Serial.print("Zero ADC voltage (mean of block medians): "); Serial.print(zeroAdcMillivolts, 2); Serial.println(" mV");
  Serial.print("Zero block-median range: "); Serial.print(minBlockMedianMv); Serial.print("-"); Serial.print(maxBlockMedianMv); Serial.println(" mV");
  Serial.print("Calibrated zero sensor voltage: "); Serial.print(zeroSensorVoltageV, 4); Serial.println(" V");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  analogReadResolution(12);
  analogSetPinAttenuation(ACS712_ADC_PIN, ADC_11db);
  pinMode(ACS712_ADC_PIN, INPUT);
  Serial.println("ACS712-05B divided-output test; motor and MOSFET PWM are not controlled by this sketch.");
  Serial.print("Divider ratio: "); Serial.println(DIVIDER_RATIO, 7);
  calibrateZeroCurrent();
}

void loop() {
  const AdcReading reading = readMedianAdc(RUNTIME_MEDIAN_SAMPLES);
  const float adcVoltageV = static_cast<float>(reading.adcMillivoltsMedian) / 1000.0f;
  const float sensorVoltageV = reconstructSensorVoltage(reading.adcMillivoltsMedian);
  const float medianCurrentA = (sensorVoltageV - zeroSensorVoltageV) / ACS712_SENSITIVITY_V_PER_A;
  const float filteredCurrentA = addToCurrentAverage(medianCurrentA);

  Serial.print("Raw ADC: "); Serial.print(reading.rawMedian);
  Serial.print(" | ADC voltage: "); Serial.print(adcVoltageV, 4); Serial.print(" V");
  Serial.print(" | Reconstructed ACS712 voltage: "); Serial.print(sensorVoltageV, 4); Serial.print(" V");
  Serial.print(" | Zero sensor offset: "); Serial.print(zeroSensorVoltageV, 4); Serial.print(" V");
  Serial.print(" | Filtered current (median + 5-window average): ");
  if (isfinite(filteredCurrentA)) Serial.print(filteredCurrentA, 4);
  else Serial.print("null");
  Serial.println(" A");
  delay(1000);
}
