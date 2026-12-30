#include <Arduino.h>
#include <stdio.h>
#include <Wire.h>
#include <DHT.h>
#include <math.h>
#include <esp_system.h>

// ACS712 stays disabled pending current-reference validation. ADXL345 and DHT11
// are enabled from user-reported physical verification of their sensor paths.
constexpr bool ACS712_WIRING_CONFIRMED = true;
constexpr bool ADXL345_WIRING_CONFIRMED = true;
constexpr bool DHT11_WIRING_CONFIRMED = true;

constexpr uint8_t ACS712_ADC_PIN = 34;
constexpr uint8_t I2C_SDA_PIN = 21;
constexpr uint8_t I2C_SCL_PIN = 22;
constexpr uint8_t ADXL345_ADDRESS = 0x53;
constexpr uint32_t ADXL345_SAMPLE_PERIOD_US = 10000;
constexpr size_t ADXL345_WINDOW_SAMPLES = 100;
constexpr float ADXL345_G_PER_LSB = 0.0039f;
constexpr uint8_t ADXL345_REG_DEVID = 0x00;
constexpr uint8_t ADXL345_REG_BW_RATE = 0x2C;
constexpr uint8_t ADXL345_REG_POWER_CTL = 0x2D;
constexpr uint8_t ADXL345_REG_DATA_FORMAT = 0x31;
constexpr uint8_t ADXL345_REG_DATAX0 = 0x32;
constexpr uint8_t DHT_DATA_PIN = 4;
constexpr uint8_t DHT_SENSOR_TYPE = DHT11;
constexpr uint32_t OUTPUT_INTERVAL_MS = 2000;
constexpr uint16_t ZERO_CALIBRATION_SAMPLES = 2000;
constexpr uint8_t CALIBRATION_BLOCK_SAMPLES = 25;
constexpr uint8_t CALIBRATION_BLOCK_COUNT = ZERO_CALIBRATION_SAMPLES / CALIBRATION_BLOCK_SAMPLES;
constexpr uint8_t RUNTIME_MEDIAN_SAMPLES = 21;
constexpr uint8_t CURRENT_AVERAGE_WINDOWS = 5;
constexpr float DIVIDER_R1_OHMS = 36000.0f;
constexpr float DIVIDER_R2_OHMS = 4700.0f;
constexpr float DIVIDER_RATIO = DIVIDER_R2_OHMS / (DIVIDER_R1_OHMS + DIVIDER_R2_OHMS);
constexpr float ACS712_SENSITIVITY_V_PER_A = 0.185f;

DHT dht(DHT_DATA_PIN, DHT_SENSOR_TYPE);
bool adxl345Ready = false;
bool dhtStarted = false;
bool acsCalibrationReady = false;
float zeroSensorVoltageV = NAN;
float currentHistory[CURRENT_AVERAGE_WINDOWS] = {};
uint8_t currentHistoryCount = 0;
uint8_t nextCurrentHistoryIndex = 0;
float currentHistorySum = 0.0f;
uint32_t previousOutputMs = 0;
uint32_t nextAdxlSampleUs = 0, lastAdxlProbeUs = 0;
size_t adxlWindowCount = 0;
float adxlXWindow[ADXL345_WINDOW_SAMPLES], adxlYWindow[ADXL345_WINDOW_SAMPLES], adxlZWindow[ADXL345_WINDOW_SAMPLES];
float accelXG = NAN, accelYG = NAN, accelZG = NAN, accelMagnitudeG = NAN;
float vibrationRmsG = NAN, vibrationP2PG = NAN;
bool vibrationWindowReady = false;
char bootIdHex[17] = {};

void initializeBootId() {
  const uint64_t bootId = (static_cast<uint64_t>(esp_random()) << 32) | esp_random();
  snprintf(bootIdHex, sizeof(bootIdHex), "%016llX", static_cast<unsigned long long>(bootId));
}

bool addressAcknowledges(uint8_t address) {
  Wire.beginTransmission(address);
  return Wire.endTransmission() == 0;
}

bool writeAdxl345Register(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readAdxl345Register(uint8_t reg, uint8_t &value) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(ADXL345_ADDRESS, static_cast<size_t>(1), true) != 1 || Wire.available() < 1) return false;
  value = static_cast<uint8_t>(Wire.read());
  return true;
}

bool initializeAdxl345() {
  if (!addressAcknowledges(ADXL345_ADDRESS)) return false;
  uint8_t deviceId = 0;
  if (!readAdxl345Register(ADXL345_REG_DEVID, deviceId) || deviceId != 0xE5) return false;
  if (!writeAdxl345Register(ADXL345_REG_POWER_CTL, 0x00) ||
      !writeAdxl345Register(ADXL345_REG_DATA_FORMAT, 0x08) ||
      !writeAdxl345Register(ADXL345_REG_BW_RATE, 0x0A) ||
      !writeAdxl345Register(ADXL345_REG_POWER_CTL, 0x08)) return false;
  adxlWindowCount = 0;
  vibrationWindowReady = false;
  accelXG = accelYG = accelZG = accelMagnitudeG = NAN;
  return true;
}

bool readAdxl345Axes(int16_t &x, int16_t &y, int16_t &z) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(ADXL345_REG_DATAX0);
  if (Wire.endTransmission(false) != 0) return false;
  constexpr size_t BYTE_COUNT = 6;
  if (Wire.requestFrom(ADXL345_ADDRESS, BYTE_COUNT, true) != BYTE_COUNT || Wire.available() < BYTE_COUNT) {
    while (Wire.available()) Wire.read();
    return false;
  }
  auto readWord = []() -> int16_t {
    const uint8_t low = static_cast<uint8_t>(Wire.read());
    const uint8_t high = static_cast<uint8_t>(Wire.read());
    return static_cast<int16_t>((static_cast<uint16_t>(high) << 8) | low);
  };
  x = readWord(); y = readWord(); z = readWord();
  return true;
}

void finishAdxl345Window(uint32_t nowUs) {
  if (adxlWindowCount != ADXL345_WINDOW_SAMPLES) return;
  float meanX = 0, meanY = 0, meanZ = 0;
  for (size_t i = 0; i < ADXL345_WINDOW_SAMPLES; ++i) {
    meanX += adxlXWindow[i]; meanY += adxlYWindow[i]; meanZ += adxlZWindow[i];
  }
  meanX /= ADXL345_WINDOW_SAMPLES; meanY /= ADXL345_WINDOW_SAMPLES; meanZ /= ADXL345_WINDOW_SAMPLES;
  float sumSquares = 0, minMagnitude = INFINITY, maxMagnitude = -INFINITY;
  for (size_t i = 0; i < ADXL345_WINDOW_SAMPLES; ++i) {
    const float dx = adxlXWindow[i] - meanX, dy = adxlYWindow[i] - meanY, dz = adxlZWindow[i] - meanZ;
    const float dynamicMagnitude = sqrtf(dx * dx + dy * dy + dz * dz);
    sumSquares += dx * dx + dy * dy + dz * dz;
    if (dynamicMagnitude < minMagnitude) minMagnitude = dynamicMagnitude;
    if (dynamicMagnitude > maxMagnitude) maxMagnitude = dynamicMagnitude;
  }
  vibrationRmsG = sqrtf(sumSquares / ADXL345_WINDOW_SAMPLES);
  vibrationP2PG = maxMagnitude - minMagnitude;
  vibrationWindowReady = true;
  adxlWindowCount = 0;
}

void serviceAdxl345() {
  if (!ADXL345_WIRING_CONFIRMED) return;
  const uint32_t nowUs = micros();
  if (!adxl345Ready) {
    static uint32_t lastRetryMs = 0;
    if (millis() - lastRetryMs >= 1000) {
      lastRetryMs = millis();
      adxl345Ready = initializeAdxl345();
      if (adxl345Ready) { nextAdxlSampleUs = micros(); lastAdxlProbeUs = nextAdxlSampleUs; }
    }
    return;
  }
  if (nowUs - lastAdxlProbeUs >= 500000) {
    lastAdxlProbeUs = nowUs;
    if (!addressAcknowledges(ADXL345_ADDRESS)) {
      adxl345Ready = false; adxlWindowCount = 0; vibrationWindowReady = false;
      accelXG = accelYG = accelZG = accelMagnitudeG = NAN;
      return;
    }
  }
  if (static_cast<int32_t>(nowUs - nextAdxlSampleUs) < 0) return;
  nextAdxlSampleUs += ADXL345_SAMPLE_PERIOD_US;
  if (static_cast<int32_t>(nowUs - nextAdxlSampleUs) > static_cast<int32_t>(ADXL345_SAMPLE_PERIOD_US)) nextAdxlSampleUs = nowUs + ADXL345_SAMPLE_PERIOD_US;
  int16_t rawX = 0, rawY = 0, rawZ = 0;
  if (!readAdxl345Axes(rawX, rawY, rawZ)) {
    adxl345Ready = false; adxlWindowCount = 0; vibrationWindowReady = false;
    accelXG = accelYG = accelZG = accelMagnitudeG = NAN;
    return;
  }
  accelXG = rawX * ADXL345_G_PER_LSB; accelYG = rawY * ADXL345_G_PER_LSB; accelZG = rawZ * ADXL345_G_PER_LSB;
  accelMagnitudeG = sqrtf(accelXG * accelXG + accelYG * accelYG + accelZG * accelZG);
  adxlXWindow[adxlWindowCount] = accelXG; adxlYWindow[adxlWindowCount] = accelYG; adxlZWindow[adxlWindowCount] = accelZG;
  ++adxlWindowCount;
  finishAdxl345Window(nowUs);
}

void printJsonNumber(float value, bool valid, uint8_t decimals) {
  if (valid && isfinite(value)) Serial.print(value, decimals);
  else Serial.print("null");
}

uint32_t medianOfAcsSamples(const uint32_t *values, uint8_t count) {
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

uint32_t readMedianAcsAdcMillivolts(uint8_t samples) {
  uint32_t values[CALIBRATION_BLOCK_SAMPLES];
  for (uint8_t i = 0; i < samples; ++i) {
    values[i] = analogReadMilliVolts(ACS712_ADC_PIN);
    delayMicroseconds(250);
  }
  return medianOfAcsSamples(values, samples);
}

float addToCurrentAverage(float medianCurrentA) {
  if (currentHistoryCount == CURRENT_AVERAGE_WINDOWS) currentHistorySum -= currentHistory[nextCurrentHistoryIndex];
  else ++currentHistoryCount;
  currentHistory[nextCurrentHistoryIndex] = medianCurrentA;
  currentHistorySum += medianCurrentA;
  nextCurrentHistoryIndex = (nextCurrentHistoryIndex + 1) % CURRENT_AVERAGE_WINDOWS;
  return currentHistorySum / currentHistoryCount;
}

void initializeSensors() {
  if (ACS712_WIRING_CONFIRMED) {
    analogReadResolution(12);
    analogSetPinAttenuation(ACS712_ADC_PIN, ADC_11db);
    pinMode(ACS712_ADC_PIN, INPUT);
    delay(500);
    uint64_t filteredMillivoltSum = 0;
    for (uint8_t block = 0; block < CALIBRATION_BLOCK_COUNT; ++block) {
      filteredMillivoltSum += readMedianAcsAdcMillivolts(CALIBRATION_BLOCK_SAMPLES);
    }
    const float zeroAdcMv = static_cast<float>(filteredMillivoltSum) / CALIBRATION_BLOCK_COUNT;
    const float reconstructed = (zeroAdcMv / 1000.0f) / DIVIDER_RATIO;
    if (zeroAdcMv > 50.0f && zeroAdcMv < 800.0f && isfinite(reconstructed)) {
      zeroSensorVoltageV = reconstructed;
      acsCalibrationReady = true;
    }
  }

  if (ADXL345_WIRING_CONFIRMED) {
    Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
    Wire.setClock(400000);
    adxl345Ready = initializeAdxl345();
    if (adxl345Ready) { nextAdxlSampleUs = micros(); lastAdxlProbeUs = nextAdxlSampleUs; }
  }

  if (DHT11_WIRING_CONFIRMED) {
    dht.begin();
    dhtStarted = true;
  }
}

void setup() {
  Serial.begin(115200);
  initializeBootId();
  delay(300);
  initializeSensors();
  previousOutputMs = millis();
}

void loop() {
  serviceAdxl345();
  if (millis() - previousOutputMs < OUTPUT_INTERVAL_MS) return;
  previousOutputMs = millis();
  const uint32_t timestampMs = millis();

  bool currentValid = false;
  bool adcMvValid = false;
  float currentA = NAN;
  float currentAdcMv = NAN;
  float currentSensorVoltageV = NAN;
  const char *acsStatus = "not_enabled_wiring_not_confirmed";
  if (ACS712_WIRING_CONFIRMED) {
    const uint32_t adcMv = readMedianAcsAdcMillivolts(RUNTIME_MEDIAN_SAMPLES);
    adcMvValid = adcMv > 50 && adcMv < 800;
    if (!adcMvValid) acsStatus = "adc_out_of_expected_divider_range";
    else if (!acsCalibrationReady) acsStatus = "zero_calibration_failed";
    else {
      currentAdcMv = static_cast<float>(adcMv);
      currentSensorVoltageV = (currentAdcMv / 1000.0f) / DIVIDER_RATIO;
      const float medianCurrentA = (currentSensorVoltageV - zeroSensorVoltageV) / ACS712_SENSITIVITY_V_PER_A;
      currentA = addToCurrentAverage(medianCurrentA);
      currentValid = isfinite(currentA);
      acsStatus = currentValid ? "sampled_accuracy_unverified" : "invalid_current_calculation";
    }
  }

  const bool accelValid = adxl345Ready && isfinite(accelXG) && isfinite(accelYG) && isfinite(accelZG) && isfinite(accelMagnitudeG);
  const bool vibrationValid = accelValid && vibrationWindowReady && isfinite(vibrationRmsG) && isfinite(vibrationP2PG);

  float ambientTemperatureC = NAN;
  float humidityPercent = NAN;
  bool ambientTemperatureValid = false;
  bool humidityValid = false;
  if (dhtStarted) {
    ambientTemperatureC = dht.readTemperature();
    humidityPercent = dht.readHumidity();
    ambientTemperatureValid = isfinite(ambientTemperatureC);
    humidityValid = isfinite(humidityPercent);
  }

  Serial.print("{\"device_id\":\"esp32_motor_01\",\"boot_id\":\""); Serial.print(bootIdHex);
  Serial.print("\",\"timestamp_ms\":"); Serial.print(timestampMs);
  Serial.print(",\"current_a\":"); printJsonNumber(currentA, currentValid, 5);
  Serial.print(",\"accel_x_g\":"); printJsonNumber(accelXG, accelValid, 5);
  Serial.print(",\"accel_y_g\":"); printJsonNumber(accelYG, accelValid, 5);
  Serial.print(",\"accel_z_g\":"); printJsonNumber(accelZG, accelValid, 5);
  Serial.print(",\"accel_magnitude_g\":"); printJsonNumber(accelMagnitudeG, accelValid, 5);
  Serial.print(",\"vibration_rms_g\":"); printJsonNumber(vibrationRmsG, vibrationValid, 6);
  Serial.print(",\"vibration_p2p_g\":"); printJsonNumber(vibrationP2PG, vibrationValid, 6);
  Serial.print(",\"temperature_c\":"); printJsonNumber(ambientTemperatureC, ambientTemperatureValid, 1);
  Serial.print(",\"humidity_percent\":"); printJsonNumber(humidityPercent, humidityValid, 1);
  Serial.print(",\"sensor_status\":{\"acs712\":\""); Serial.print(acsStatus);
  Serial.print("\",\"adxl345\":\"");
  if (!ADXL345_WIRING_CONFIRMED) Serial.print("disabled");
  else if (!adxl345Ready) Serial.print("not_found_or_identity_or_initialization_failed");
  else if (!accelValid) Serial.print("read_failed_or_invalid");
  else if (!vibrationValid) Serial.print("sampled_0x53_vibration_window_pending");
  else Serial.print("sampled_0x53_devid_e5");
  Serial.print("\",\"dht11\":\"");
  if (!DHT11_WIRING_CONFIRMED) Serial.print("not_enabled_wiring_not_confirmed");
  else if (!dhtStarted || !ambientTemperatureValid || !humidityValid) Serial.print("read_failed_or_timeout");
  else Serial.print("sampled_ambient_air");
  Serial.println("\"}}");
}
