// ESP32: latido para la capa en vivo de RDOP (SIMULACIÓN).
//
// Cada 2 s: POST {BACKEND}/api/devices/{DEVICE_ID}/heartbeat con {asset_id, rssi, uptime_s[, fault][, health]}.
// Si el backend deja de recibir latidos por 6 s, para el equipo ASSET_ID por "pérdida de comunicación"
// (no consume repuesto). Al volver: "reconectando" y, 4 s después, en marcha.
//
// Botón BOOT (GPIO0): en el siguiente latido envía fault=true → parada por daño (consume 1 unidad del
// repuesto y recalcula la acción). La reparación se hace desde el teléfono (#/control).
// LED (GPIO2): encendido mientras el equipo está parado, según la respuesta del backend.
//
// Red: la laptop con el backend y la ESP32 en el mismo hotspot del teléfono. BACKEND es la IP de la laptop
// en esa red (ipconfig) y el firewall de Windows debe permitir el puerto 8000.
// Placa: "ESP32 Dev Module" (paquete esp32 de Espressif). Sin librerías extra.

#include <WiFi.h>
#include <HTTPClient.h>

const char* WIFI_SSID = "MI_HOTSPOT";
const char* WIFI_PASS = "MI_CLAVE";
const char* BACKEND   = "http://192.168.43.10:8000";   // IP de la laptop en el hotspot
const char* DEVICE_ID = "esp32-demo";                  // [A-Za-z0-9_-]{1,32}
const char* ASSET_ID  = "ACT-007";                     // equipo que "vigila" la ESP32

const int FAULT_PIN = 0;     // botón BOOT, activo en bajo
const int LED_PIN = 2;       // LED de la placa
const int POT_PIN = -1;      // potenciómetro de salud (p. ej. 34); -1 = no se envía salud
const unsigned long BEAT_MS = 2000;

volatile bool faultPressed = false;
unsigned long lastBeat = 0;

void IRAM_ATTR onFault() { faultPressed = true; }

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  // El hotspot puede dormir la Wi-Fi: se reintenta en cada vuelta sin bloquear más de 5 s
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  unsigned long t = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t < 5000) delay(100);
  if (WiFi.status() == WL_CONNECTED) Serial.printf("Wi-Fi OK, IP %s\n", WiFi.localIP().toString().c_str());
}

void beat() {
  String body = String("{\"asset_id\":\"") + ASSET_ID + "\",\"rssi\":" + WiFi.RSSI() + ",\"uptime_s\":" + (millis() / 1000);
  if (faultPressed) { body += ",\"fault\":true"; }
  if (POT_PIN >= 0) {
    int health = map(analogRead(POT_PIN), 0, 4095, 0, 100);
    body += ",\"health\":" + String(health);
  }
  body += "}";

  HTTPClient http;
  http.setTimeout(1500);
  http.begin(String(BACKEND) + "/api/devices/" + DEVICE_ID + "/heartbeat");
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  if (code == 200) {
    faultPressed = false;   // el backend ya registró la falla
    String res = http.getString();
    digitalWrite(LED_PIN, res.indexOf("\"status\":\"stopped\"") >= 0 ? HIGH : LOW);
  } else {
    Serial.printf("Latido falló: %d\n", code);
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  pinMode(FAULT_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(FAULT_PIN), onFault, FALLING);
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  ensureWifi();
}

void loop() {
  ensureWifi();
  if (WiFi.status() == WL_CONNECTED && millis() - lastBeat >= BEAT_MS) {
    lastBeat = millis();
    beat();
  }
  delay(20);
}
