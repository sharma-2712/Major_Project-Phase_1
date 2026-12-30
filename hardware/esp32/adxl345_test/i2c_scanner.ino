#include <Arduino.h>
#include <Wire.h>

constexpr uint8_t SDA_PIN = 21;
constexpr uint8_t SCL_PIN = 22;
constexpr uint8_t ADXL345_ADDRESS = 0x53;

void setup() {
  Serial.begin(115200);
  Wire.begin(SDA_PIN, SCL_PIN);
  delay(1000);
  Serial.println("ESP32 I2C Scanner");
}

void loop() {
  uint8_t count = 0;
  bool adxl345Found = false;
  for (uint8_t address = 0x03; address <= 0x77; ++address) {
    Wire.beginTransmission(address);
    const uint8_t error = Wire.endTransmission();
    if (error == 0) {
      Serial.print("I2C device found at 0x");
      if (address < 0x10) Serial.print('0');
      Serial.println(address, HEX);
      ++count;
      if (address == ADXL345_ADDRESS) adxl345Found = true;
    }
  }
  if (count == 0) Serial.println("No I2C devices found.");
  Serial.print("ADXL345 address 0x53: ");
  Serial.println(adxl345Found ? "DETECTED" : "NOT DETECTED");
  delay(3000);
}
