#include <Arduino.h>
#include <Wire.h>
#include <math.h>

constexpr uint8_t ADXL345_ADDRESS = 0x53;
constexpr uint8_t I2C_SDA_PIN = 21;
constexpr uint8_t I2C_SCL_PIN = 22;
constexpr uint32_t SAMPLE_PERIOD_US = 10000; // ADXL345 configured for 100 Hz.
constexpr size_t WINDOW_SAMPLES = 100;
constexpr float G_PER_LSB = 0.0039f; // Full-resolution mode: nominal 3.9 mg/LSB.

constexpr uint8_t REG_DEVID = 0x00;
constexpr uint8_t REG_BW_RATE = 0x2C;
constexpr uint8_t REG_POWER_CTL = 0x2D;
constexpr uint8_t REG_DATA_FORMAT = 0x31;
constexpr uint8_t REG_DATAX0 = 0x32;

bool sensorReady = false;
uint32_t nextSampleUs = 0;
uint32_t lastProbeUs = 0;
uint32_t lastSampleUs = 0;
uint32_t windowStartUs = 0;
uint32_t sampleCountTotal = 0;
uint32_t sampleIntervalUs = 0;
size_t windowCount = 0;
float xWindow[WINDOW_SAMPLES], yWindow[WINDOW_SAMPLES], zWindow[WINDOW_SAMPLES];
float vibrationRmsG = NAN;
float vibrationP2PG = NAN;
float measuredSampleRateHz = NAN;
bool vibrationWindowReady = false;

bool writeRegister(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readRegister(uint8_t reg, uint8_t &value) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(ADXL345_ADDRESS, static_cast<size_t>(1), true) != 1 || Wire.available() < 1) return false;
  value = static_cast<uint8_t>(Wire.read());
  return true;
}

bool readAxes(int16_t &x, int16_t &y, int16_t &z) {
  Wire.beginTransmission(ADXL345_ADDRESS);
  Wire.write(REG_DATAX0);
  if (Wire.endTransmission(false) != 0) return false;
  constexpr size_t BYTE_COUNT = 6;
  if (Wire.requestFrom(ADXL345_ADDRESS, BYTE_COUNT, true) != BYTE_COUNT || Wire.available() < BYTE_COUNT) {
    while (Wire.available()) Wire.read();
    return false;
  }
  auto readLittleEndianSigned = []() -> int16_t {
    const uint8_t low = static_cast<uint8_t>(Wire.read());
    const uint8_t high = static_cast<uint8_t>(Wire.read());
    return static_cast<int16_t>((static_cast<uint16_t>(high) << 8) | low);
  };
  x = readLittleEndianSigned();
  y = readLittleEndianSigned();
  z = readLittleEndianSigned();
  return true;
}

bool initializeSensor() {
  Wire.beginTransmission(ADXL345_ADDRESS);
  if (Wire.endTransmission() != 0) return false;
  uint8_t deviceId = 0;
  if (!readRegister(REG_DEVID, deviceId) || deviceId != 0xE5) return false;
  // Full-resolution +/-2 g, 100 Hz output data rate, measurement mode.
  if (!writeRegister(REG_POWER_CTL, 0x00) ||
      !writeRegister(REG_DATA_FORMAT, 0x08) ||
      !writeRegister(REG_BW_RATE, 0x0A) ||
      !writeRegister(REG_POWER_CTL, 0x08)) return false;
  delay(10);
  windowCount = 0;
  vibrationWindowReady = false;
  return true;
}

void printUnavailable(const char *status) {
  Serial.print("{\"status\":\""); Serial.print(status);
  Serial.println("\",\"address\":null,\"device_id\":null,\"accel_x_g\":null,\"accel_y_g\":null,\"accel_z_g\":null,\"accel_magnitude_g\":null,\"vibration_rms_g\":null,\"vibration_p2p_g\":null}");
}

void finishWindow(uint32_t nowUs) {
  if (windowCount != WINDOW_SAMPLES) return;
  float meanX = 0, meanY = 0, meanZ = 0;
  for (size_t i = 0; i < WINDOW_SAMPLES; ++i) {
    meanX += xWindow[i]; meanY += yWindow[i]; meanZ += zWindow[i];
  }
  meanX /= WINDOW_SAMPLES; meanY /= WINDOW_SAMPLES; meanZ /= WINDOW_SAMPLES;
  float sumSquares = 0;
  float minDynamicMagnitude = INFINITY, maxDynamicMagnitude = -INFINITY;
  for (size_t i = 0; i < WINDOW_SAMPLES; ++i) {
    const float dx = xWindow[i] - meanX;
    const float dy = yWindow[i] - meanY;
    const float dz = zWindow[i] - meanZ;
    const float dynamicMagnitude = sqrtf(dx * dx + dy * dy + dz * dz);
    sumSquares += dx * dx + dy * dy + dz * dz;
    if (dynamicMagnitude < minDynamicMagnitude) minDynamicMagnitude = dynamicMagnitude;
    if (dynamicMagnitude > maxDynamicMagnitude) maxDynamicMagnitude = dynamicMagnitude;
  }
  vibrationRmsG = sqrtf(sumSquares / WINDOW_SAMPLES);
  vibrationP2PG = maxDynamicMagnitude - minDynamicMagnitude;
  const uint32_t elapsedUs = nowUs - windowStartUs;
  measuredSampleRateHz = elapsedUs > 0 ? (WINDOW_SAMPLES - 1) * 1000000.0f / elapsedUs : NAN;
  vibrationWindowReady = true;
  windowCount = 0;
}

void printReading(float x, float y, float z, uint32_t nowUs) {
  if (windowCount == 0) windowStartUs = nowUs;
  xWindow[windowCount] = x; yWindow[windowCount] = y; zWindow[windowCount] = z;
  ++windowCount;
  ++sampleCountTotal;
  finishWindow(nowUs);
  if (sampleCountTotal % 10 != 0) return; // Acquire at 100 Hz; print at 10 Hz.
  const float magnitude = sqrtf(x * x + y * y + z * z);
  Serial.print("{\"status\":\"ok\",\"address\":\"0x53\",\"device_id\":\"0xE5\",\"sample_rate_hz\":");
  if (isfinite(measuredSampleRateHz)) Serial.print(measuredSampleRateHz, 2); else Serial.print("null");
  Serial.print(",\"sample_interval_ms\":"); Serial.print(sampleIntervalUs / 1000.0f, 3);
  Serial.print(",\"accel_x_g\":"); Serial.print(x, 5);
  Serial.print(",\"accel_y_g\":"); Serial.print(y, 5);
  Serial.print(",\"accel_z_g\":"); Serial.print(z, 5);
  Serial.print(",\"accel_magnitude_g\":"); Serial.print(magnitude, 5);
  Serial.print(",\"vibration_window_samples\":"); Serial.print(WINDOW_SAMPLES);
  Serial.print(",\"vibration_rms_g\":");
  if (vibrationWindowReady) Serial.print(vibrationRmsG, 6); else Serial.print("null");
  Serial.print(",\"vibration_p2p_g\":");
  if (vibrationWindowReady) Serial.print(vibrationP2PG, 6); else Serial.print("null");
  Serial.println("}");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(400000);
  sensorReady = initializeSensor();
  if (sensorReady) {
    nextSampleUs = micros();
    lastProbeUs = nextSampleUs;
    Serial.println("{\"status\":\"initialized\",\"address\":\"0x53\",\"device_id\":\"0xE5\",\"data_rate_hz\":100,\"range_g\":2,\"sensitivity_g_per_lsb\":0.0039,\"window_samples\":100,\"serial_baud\":115200}");
  } else {
    printUnavailable("not_detected_or_devid_or_initialization_failed");
  }
}

void loop() {
  uint32_t nowUs = micros();
  if (!sensorReady) {
    static uint32_t lastRetryMs = 0;
    if (millis() - lastRetryMs >= 1000) {
      lastRetryMs = millis();
      sensorReady = initializeSensor();
      if (!sensorReady) printUnavailable("sensor_unavailable");
      else { nextSampleUs = micros(); lastProbeUs = nextSampleUs; Serial.println("{\"status\":\"reconnected\",\"address\":\"0x53\",\"device_id\":\"0xE5\"}"); }
    }
    return;
  }
  if (nowUs - lastProbeUs >= 500000) {
    lastProbeUs = nowUs;
    Wire.beginTransmission(ADXL345_ADDRESS);
    if (Wire.endTransmission() != 0) {
      sensorReady = false;
      windowCount = 0;
      vibrationWindowReady = false;
      printUnavailable("sensor_disconnected");
      return;
    }
  }
  if (static_cast<int32_t>(nowUs - nextSampleUs) < 0) return;
  nextSampleUs += SAMPLE_PERIOD_US;
  if (lastSampleUs != 0) sampleIntervalUs = nowUs - lastSampleUs;
  lastSampleUs = nowUs;
  if (static_cast<int32_t>(nowUs - nextSampleUs) > static_cast<int32_t>(SAMPLE_PERIOD_US)) nextSampleUs = nowUs + SAMPLE_PERIOD_US;
  int16_t rawX = 0, rawY = 0, rawZ = 0;
  if (!readAxes(rawX, rawY, rawZ)) {
    sensorReady = false;
    windowCount = 0;
    vibrationWindowReady = false;
    printUnavailable("i2c_read_failed");
    return;
  }
  printReading(rawX * G_PER_LSB, rawY * G_PER_LSB, rawZ * G_PER_LSB, nowUs);
}
