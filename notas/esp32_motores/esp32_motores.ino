// ESP32 + SparkFun TB6612FNG: dos motores girando desde el encendido + latido para la capa en vivo de RDOP.
//
// Al encender: activa el driver (STBY en alto) y pone los motores A y B a girar.
// Luego se conecta a la red abierta TECNOSPARK y cada 2 s envía:
//   POST {BACKEND}/api/devices/{DEVICE_ID}/heartbeat   {asset_id, rssi, uptime_s[, fault]}
// Si el backend deja de recibir latidos por 6 s, para el equipo ASSET_ID por "pérdida de comunicación".
// Botón BOOT (GPIO0): en el siguiente latido envía fault=true → parada por daño (se repara desde #/control).
// LED de la placa (GPIO2): encendido mientras el backend reporta el equipo parado.
//
// Conexiones TB6612FNG (SparkFun):
//   PWMA → GPIO21   AIN1 → GPIO18   AIN2 → GPIO19
//   PWMB → GPIO4    BIN1 → GPIO17   BIN2 → GPIO16
//   STBY → GPIO5
//   VCC  → 3V3 de la ESP32 (lógica)   VM → batería/fuente de los motores (hasta 15 V)
//   GND  → GND común: ESP32, driver y negativo de la fuente de motores
//   A01/A02 → motor A      B01/B02 → motor B
//
// Placa: "ESP32 Dev Module" (paquete esp32 de Espressif, 2.x o 3.x). Sin librerías extra.

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>

// ---------- Red y backend ----------
const char* WIFI_SSID = "TECNOSPARK";                  // red abierta, sin contraseña
// Backend en la laptop (misma red TECNOSPARK): "http://<IP de la laptop>:8000"  (ver con ipconfig)
// Backend en Render:                           "https://<tu-servicio>.onrender.com"
const char* BACKEND   = "http://192.168.1.10:8000";
const char* DEVICE_ID = "esp32-motores";               // [A-Za-z0-9_-]{1,32}
const char* ASSET_ID  = "ACT-007";                     // equipo que "vigila" la ESP32

// ---------- Pines TB6612FNG ----------
const int PWMA = 21, AIN1 = 18, AIN2 = 19;
const int PWMB = 4,  BIN1 = 17, BIN2 = 16;
const int STBY = 5;

const int SPEED_A = 200;   // velocidad 0–255
const int SPEED_B = 200;
// false: los motores giran siempre (lo pedido). true: se detienen cuando el backend marca el equipo parado.
const bool STOP_MOTORS_WHEN_STOPPED = false;

// ---------- Otros ----------
const int FAULT_PIN = 0;   // botón BOOT, activo en bajo
const int LED_PIN = 2;     // LED de la placa
const unsigned long BEAT_MS = 2000;

volatile bool faultPressed = false;
unsigned long lastBeat = 0;
bool motorsOn = false;

void IRAM_ATTR onFault() { faultPressed = true; }

// Motor: speed > 0 adelante, < 0 atrás, 0 freno
void motor(int in1, int in2, int pwm, int speed) {
  digitalWrite(in1, speed > 0 ? HIGH : LOW);
  digitalWrite(in2, speed < 0 ? HIGH : LOW);
  analogWrite(pwm, abs(speed));
}

void motorsRun(bool on) {
  if (on == motorsOn) return;
  motorsOn = on;
  digitalWrite(STBY, on ? HIGH : LOW);
  motor(AIN1, AIN2, PWMA, on ? SPEED_A : 0);
  motor(BIN1, BIN2, PWMB, on ? SPEED_B : 0);
  Serial.println(on ? "Motores girando" : "Motores detenidos");
}

void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.disconnect();
  WiFi.begin(WIFI_SSID);   // red abierta: sin contraseña
  unsigned long t = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t < 5000) delay(100);
  if (WiFi.status() == WL_CONNECTED) Serial.printf("Wi-Fi OK, IP %s\n", WiFi.localIP().toString().c_str());
  else Serial.println("Sin Wi-Fi, reintentando...");
}

void beat() {
  String body = String("{\"asset_id\":\"") + ASSET_ID + "\",\"rssi\":" + WiFi.RSSI() + ",\"uptime_s\":" + (millis() / 1000);
  if (faultPressed) body += ",\"fault\":true";
  body += "}";

  String url = String(BACKEND) + "/api/devices/" + DEVICE_ID + "/heartbeat";
  bool https = url.startsWith("https://");
  WiFiClient plain;
  WiFiClientSecure secure;
  HTTPClient http;
  if (https) {
    secure.setInsecure();     // demo: no valida el certificado de Render
    http.setTimeout(8000);    // Render tarda más (TLS y posible arranque en frío)
    http.begin(secure, url);
  } else {
    http.setTimeout(1500);
    http.begin(plain, url);
  }
  http.addHeader("Content-Type", "application/json");
  int code = http.POST(body);
  if (code == 200) {
    faultPressed = false;     // el backend ya registró la falla
    bool stopped = http.getString().indexOf("\"status\":\"stopped\"") >= 0;
    digitalWrite(LED_PIN, stopped ? HIGH : LOW);
    if (STOP_MOTORS_WHEN_STOPPED) motorsRun(!stopped);
  } else {
    Serial.printf("Latido falló: %d\n", code);
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(AIN1, OUTPUT); pinMode(AIN2, OUTPUT); pinMode(PWMA, OUTPUT);
  pinMode(BIN1, OUTPUT); pinMode(BIN2, OUTPUT); pinMode(PWMB, OUTPUT);
  pinMode(STBY, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  pinMode(FAULT_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(FAULT_PIN), onFault, FALLING);

  motorsRun(true);            // giran apenas enciende, antes de conectarse a la red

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
