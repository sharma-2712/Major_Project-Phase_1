#include <Arduino.h>
#include <Wire.h>
#include <math.h>

// Sensor-only MPU6050 test. No motor or PWM pin is configured here.
constexpr uint8_t I2C_SDA_PIN = 21;
constexpr uint8_t I2C_SCL_PIN = 22;
constexpr uint32_t SAMPLE_PERIOD_US = 10000;  // 100 Hz target.
constexpr size_t WINDOW_SAMPLES = 100;        // Nominally 1 second.
constexpr float ACCEL_LSB_PER_G = 4096.0f;    // MPU6050 +/-8 g range.
constexpr float GYRO_LSB_PER_DPS = 65.5f;     // MPU6050 +/-500 dps range.
constexpr uint8_t REG_SMPLRT_DIV = 0x19;
constexpr uint8_t REG_CONFIG = 0x1A;
constexpr uint8_t REG_GYRO_CONFIG = 0x1B;
constexpr uint8_t REG_ACCEL_CONFIG = 0x1C;
constexpr uint8_t REG_ACCEL_XOUT_H = 0x3B;
constexpr uint8_t REG_PWR_MGMT_1 = 0x6B;
constexpr uint8_t REG_WHO_AM_I = 0x75;

uint8_t mpuAddress = 0;
bool mpuReady = false;
uint32_t nextSampleUs = 0, lastProbeUs = 0, previousSampleUs = 0;
uint32_t measuredIntervalUs = 0, windowStartUs = 0, totalSamples = 0;
size_t windowCount = 0;
float axWindow[WINDOW_SAMPLES], ayWindow[WINDOW_SAMPLES], azWindow[WINDOW_SAMPLES];
float vibrationRmsG = NAN, vibrationP2PG[3] = {NAN, NAN, NAN};
float measuredSampleRateHz = NAN;
bool vibrationWindowReady = false;

bool addressAcknowledges(uint8_t address) {
  Wire.beginTransmission(address);
  return Wire.endTransmission() == 0;
}

bool writeRegister(uint8_t reg, uint8_t value) {
  Wire.beginTransmission(mpuAddress);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

bool readRegister(uint8_t reg, uint8_t &value) {
  Wire.beginTransmission(mpuAddress);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return false;
  const uint8_t received = Wire.requestFrom(mpuAddress, static_cast<uint8_t>(1), static_cast<uint8_t>(true));
  if (received != 1 || Wire.available() < 1) return false;
  value = static_cast<uint8_t>(Wire.read());
  return true;
}

bool readRawMotion(int16_t &ax, int16_t &ay, int16_t &az,
                   int16_t &gx, int16_t &gy, int16_t &gz) {
  Wire.beginTransmission(mpuAddress);
  Wire.write(REG_ACCEL_XOUT_H);
  if (Wire.endTransmission(false) != 0) return false;
  const uint8_t expected = 14;
  const uint8_t received = Wire.requestFrom(mpuAddress, expected, static_cast<uint8_t>(true));
  if (received != expected || Wire.available() < expected) {
    while (Wire.available()) Wire.read();
    return false;
  }
  auto readSignedWord = []() -> int16_t {
    const uint8_t high = static_cast<uint8_t>(Wire.read());
    const uint8_t low = static_cast<uint8_t>(Wire.read());
    return static_cast<int16_t>((static_cast<uint16_t>(high) << 8) | low);
  };
  ax = readSignedWord(); ay = readSignedWord(); az = readSignedWord();
  (void)readSignedWord(); // Temperature registers are between accel and gyro.
  gx = readSignedWord(); gy = readSignedWord(); gz = readSignedWord();
  return true;
}

bool findAndInitializeSensor() {
  uint8_t found = 0;
  if (addressAcknowledges(0x68)) found = 0x68;
  else if (addressAcknowledges(0x69)) found = 0x69;
  if (found == 0) return false;
  mpuAddress = found;
  uint8_t identity = 0;
  if (!readRegister(REG_WHO_AM_I, identity) || identity != 0x68) return false;
  // Wake the chip; select gyro-X as clock. Set 1000 Hz base / (1 + 9) = 100 Hz.
  if (!writeRegister(REG_PWR_MGMT_1, 0x01) ||
      !writeRegister(REG_CONFIG, 0x04) ||          // DLPF setting: approximately 21 Hz.
      !writeRegister(REG_SMPLRT_DIV, 0x09) ||
      !writeRegister(REG_GYRO_CONFIG, 0x08) ||     // +/-500 degrees/second.
      !writeRegister(REG_ACCEL_CONFIG, 0x10)) {    // +/-8 g.
    return false;
  }
  delay(10);
  windowCount = 0;
  vibrationWindowReady = false;
  return true;
}

void printUnavailable(const char *status) {
  Serial.print("{\"status\":\""); Serial.print(status);
  Serial.println("\",\"address\":null,\"accel_g\":null,\"gyro_dps\":null,\"accel_magnitude_g\":null,\"vibration_rms_g\":null,\"vibration_p2p_g\":null}");
}

void finishVibrationWindow(uint32_t nowUs) {
  if (windowCount != WINDOW_SAMPLES) return;
  float mean[3] = {0, 0, 0};
  float minimum[3] = {INFINITY, INFINITY, INFINITY};
  float maximum[3] = {-INFINITY, -INFINITY, -INFINITY};
  for (size_t i = 0; i < WINDOW_SAMPLES; ++i) {
    mean[0] += axWindow[i]; mean[1] += ayWindow[i]; mean[2] += azWindow[i];
  }
  for (uint8_t axis = 0; axis < 3; ++axis) mean[axis] /= WINDOW_SAMPLES;
  float sumSquaresVector = 0;
  for (size_t i = 0; i < WINDOW_SAMPLES; ++i) {
    const float dynamic[3] = {axWindow[i] - mean[0], ayWindow[i] - mean[1], azWindow[i] - mean[2]};
    for (uint8_t axis = 0; axis < 3; ++axis) {
      if (dynamic[axis] < minimum[axis]) minimum[axis] = dynamic[axis];
      if (dynamic[axis] > maximum[axis]) maximum[axis] = dynamic[axis];
      sumSquaresVector += dynamic[axis] * dynamic[axis];
    }
  }
  vibrationRmsG = sqrtf(sumSquaresVector / WINDOW_SAMPLES);
  for (uint8_t axis = 0; axis < 3; ++axis) vibrationP2PG[axis] = maximum[axis] - minimum[axis];
  const uint32_t elapsedUs = nowUs - windowStartUs;
  measuredSampleRateHz = elapsedUs > 0 ? (WINDOW_SAMPLES - 1) * 1000000.0f / elapsedUs : NAN;
  vibrationWindowReady = true;
  windowCount = 0;
}

void printSample(float ax, float ay, float az, float gx, float gy, float gz, uint32_t nowUs) {
  const float magnitude = sqrtf(ax * ax + ay * ay + az * az);
  if (windowCount == 0) windowStartUs = nowUs;
  axWindow[windowCount] = ax; ayWindow[windowCount] = ay; azWindow[windowCount] = az;
  ++windowCount;
  ++totalSamples;
  finishVibrationWindow(nowUs);
  if (totalSamples % 10 != 0) return; // Keep JSON serial output to 10 lines/second.

  Serial.print("{\"status\":\"ok\",\"address\":\"0x"); Serial.print(mpuAddress, HEX);
  Serial.print("\",\"sample_rate_hz\":");
  if (isfinite(measuredSampleRateHz)) Serial.print(measuredSampleRateHz, 2); else Serial.print("null");
  Serial.print(",\"sample_interval_ms\":"); Serial.print(measuredIntervalUs / 1000.0f, 3);
  Serial.print(",\"accel_g\":{\"x\":"); Serial.print(ax, 5); Serial.print(",\"y\":"); Serial.print(ay, 5); Serial.print(",\"z\":"); Serial.print(az, 5); Serial.print("}");
  Serial.print(",\"gyro_dps\":{\"x\":"); Serial.print(gx, 3); Serial.print(",\"y\":"); Serial.print(gy, 3); Serial.print(",\"z\":"); Serial.print(gz, 3); Serial.print("}");
  Serial.print(",\"accel_magnitude_g\":"); Serial.print(magnitude, 5);
  Serial.print(",\"vibration_window_samples\":"); Serial.print(WINDOW_SAMPLES);
  Serial.print(",\"vibration_rms_g\":");
  if (vibrationWindowReady && isfinite(vibrationRmsG)) Serial.print(vibrationRmsG, 6); else Serial.print("null");
  Serial.print(",\"vibration_p2p_g\":");
  if (vibrationWindowReady) {
    Serial.print("{\"x\":"); Serial.print(vibrationP2PG[0], 6); Serial.print(",\"y\":"); Serial.print(vibrationP2PG[1], 6); Serial.print(",\"z\":"); Serial.print(vibrationP2PG[2], 6); Serial.print("}");
  } else Serial.print("null");
  Serial.println("}");
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN);
  Wire.setClock(400000);
  mpuReady = findAndInitializeSensor();
  if (mpuReady) {
    nextSampleUs = micros(); lastProbeUs = nextSampleUs;
    Serial.print("{\"status\":\"initialized\",\"address\":\"0x"); Serial.print(mpuAddress, HEX);
    Serial.println("\",\"sda\":21,\"scl\":22,\"requested_sample_rate_hz\":100,\"serial_output_rate_hz\":10,\"window_samples\":100,\"accel_range_g\":8,\"gyro_range_dps\":500,\"filter_bandwidth_hz\":21}");
  } else {
    printUnavailable("sensor_not_found_identity_or_init_failed");
  }
}

void loop() {
  uint32_t now = micros();
  if (!mpuReady) {
    static uint32_t lastRetryMs = 0;
    if (millis() - lastRetryMs >= 1000) {
      lastRetryMs = millis();
      mpuReady = findAndInitializeSensor();
      if (!mpuReady) printUnavailable("sensor_disconnected_or_not_found");
      else { nextSampleUs = micros(); lastProbeUs = nextSampleUs; Serial.println("{\"status\":\"sensor_reconnected\"}"); }
    }
    return;
  }
  if (now - lastProbeUs >= 500000) {
    lastProbeUs = now;
    if (!addressAcknowledges(mpuAddress)) {
      mpuReady = false; windowCount = 0;
      vibrationWindowReady = false;
      printUnavailable("sensor_disconnected");
      return;
    }
  }
  if (static_cast<int32_t>(now - nextSampleUs) < 0) return;
  nextSampleUs += SAMPLE_PERIOD_US;
  if (previousSampleUs != 0) measuredIntervalUs = now - previousSampleUs;
  previousSampleUs = now;
  if (static_cast<int32_t>(now - nextSampleUs) > static_cast<int32_t>(SAMPLE_PERIOD_US)) nextSampleUs = now + SAMPLE_PERIOD_US;

  int16_t rawAx, rawAy, rawAz, rawGx, rawGy, rawGz;
  if (!readRawMotion(rawAx, rawAy, rawAz, rawGx, rawGy, rawGz)) {
    windowCount = 0;
    vibrationWindowReady = false;
    printUnavailable("i2c_read_failed");
    return;
  }
  const float ax = rawAx / ACCEL_LSB_PER_G, ay = rawAy / ACCEL_LSB_PER_G, az = rawAz / ACCEL_LSB_PER_G;
  const float gx = rawGx / GYRO_LSB_PER_DPS, gy = rawGy / GYRO_LSB_PER_DPS, gz = rawGz / GYRO_LSB_PER_DPS;
  printSample(ax, ay, az, gx, gy, gz, now);
}
