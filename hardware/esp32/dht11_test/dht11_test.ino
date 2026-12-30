#include <Arduino.h>
#include <DHT.h>
#include <math.h>

// DHT11 returns ambient air temperature and relative humidity, not motor case temperature.
constexpr uint8_t DHT_DATA_PIN = 4;
constexpr uint8_t DHT_SENSOR_TYPE = DHT11;
constexpr uint32_t DHT_SAMPLE_INTERVAL_MS = 2000;
constexpr char DEVICE_ID[] = "esp32_motor_01";

DHT dht(DHT_DATA_PIN, DHT_SENSOR_TYPE);
uint32_t previousReadMs = 0;

void setup() {
  Serial.begin(115200);
  delay(300);
  dht.begin();
  previousReadMs = millis();
  Serial.println("{\"status\":\"initialized\",\"sensor\":\"DHT11\",\"data_pin\":4,\"sample_interval_ms\":2000,\"measurement\":\"ambient_air_only\"}");
}

void loop() {
  const uint32_t nowMs = millis();
  if (nowMs - previousReadMs < DHT_SAMPLE_INTERVAL_MS) return;
  previousReadMs = nowMs;

  const float temperatureC = dht.readTemperature();
  const float humidityPercent = dht.readHumidity();
  const bool temperatureValid = isfinite(temperatureC);
  const bool humidityValid = isfinite(humidityPercent);
  const char *status = temperatureValid && humidityValid
      ? "sampled_ambient_air"
      : "read_failed_or_sensor_disconnected";

  Serial.print("{\"device_id\":\""); Serial.print(DEVICE_ID);
  Serial.print("\",\"timestamp_ms\":"); Serial.print(nowMs);
  Serial.print(",\"temperature_c\":");
  if (temperatureValid) Serial.print(temperatureC, 1); else Serial.print("null");
  Serial.print(",\"humidity_percent\":");
  if (humidityValid) Serial.print(humidityPercent, 1); else Serial.print("null");
  Serial.print(",\"status\":\""); Serial.print(status); Serial.println("\"}");
}
