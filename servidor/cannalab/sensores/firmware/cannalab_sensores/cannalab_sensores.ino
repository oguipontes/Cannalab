/*
  Cannalab — sketch de sensores para Arduino (Uno, Nano, Mega) e ESP32 / ESP8266.

  O QUE FAZ
    A cada INTERVALO_MS lê os sensores ligados e envia UMA linha JSON, por exemplo:
      {"placa":"estufa-1","t":24.6,"ur":58.2,"co2":812,"solo":43,"lux":18250}
    - pela USB (sempre): o Cannalab lê a porta serial (aba Sensores > Nova placa > USB);
    - pela rede (só ESP32/ESP8266, se USAR_WIFI = 1): POST http://<computador>:<porta>/leituras

  COMO USAR
    1. Ajuste a seção CONFIGURAÇÃO abaixo (sensores ligados, pinos, Wi-Fi).
    2. Instale as bibliotecas dos sensores que você ativar (Arduino IDE > Ferramentas >
       Gerenciar bibliotecas):
         DHT22/DHT11 ........ "DHT sensor library" (Adafruit) + "Adafruit Unified Sensor"
         SHT31 .............. "Adafruit SHT31 Library"
         BME280 ............. "Adafruit BME280 Library"
         MH-Z19 (CO2) ....... "MH-Z19" (Jonathan Dempsey)
         SCD30 / SCD40 (CO2)  "SparkFun SCD30 Arduino Library" / "Sensirion I2C SCD4x"
         BH1750 (luz) ....... "BH1750" (Christopher Laws)
       ESP32/ESP8266: as bibliotecas de Wi-Fi e HTTP já vêm com a placa.
    3. Grave na placa. Abra o Monitor Serial a 9600 baud para conferir as linhas.
    4. No Cannalab, aba Sensores: crie a placa (USB: escolha a porta; rede: use o mesmo
       PLACA_ID e a CHAVE mostrada no app), depois ligue cada canal a um espaço.

  NOMES DAS CHAVES (o app reconhece sozinho; você pode trocar a métrica no app):
    t / ur = temperatura e umidade do ar · co2 · solo = umidade do substrato (%)
    lux = luz (o app converte para PPFD com fator 0,0185 — calibre se tiver um medidor PAR)
    tsol = temperatura da solução · ph · ec
  Cada chave pode ter um número no fim para vários sensores iguais: t1, t2, solo1, solo2...
*/

// ============================ CONFIGURAÇÃO ===================================
#define PLACA_ID        "estufa-1"     // nome desta placa (igual ao do app, para a rede)
#define INTERVALO_MS    5000           // a cada quantos milissegundos enviar

// --- Sensores ligados (1 = sim, 0 = não) ---
#define USAR_DHT        1              // DHT22 ou DHT11: temperatura e umidade
#define DHT_PINO        2
#define DHT_TIPO        DHT22          // ou DHT11
#define USAR_SHT31      0              // SHT31 (I2C): temperatura e umidade mais precisas
#define USAR_BME280     0              // BME280 (I2C): temperatura e umidade
#define USAR_MHZ19      0              // MH-Z19B (serial): CO2
#define MHZ19_RX        10             // pino que recebe do TX do sensor (Uno: SoftwareSerial)
#define MHZ19_TX        11
#define USAR_SCD30      0              // SCD30 (I2C): CO2, temperatura e umidade
#define USAR_SOLO       1              // sensor capacitivo de umidade do substrato (analógico)
#define SOLO_PINO       A0
#define SOLO_SECO       520            // leitura com o sensor no ar (calibre o seu!)
#define SOLO_MOLHADO    260            // leitura com o sensor na água
#define USAR_BH1750     0              // BH1750 (I2C): luz em lux
#define USAR_DS18B20    0              // DS18B20 (1-Wire): temperatura da solução
#define DS18B20_PINO    4

// --- Rede (só ESP32/ESP8266) ---
#define USAR_WIFI       0              // 1 = também envia pela rede
#define WIFI_NOME       "minha-rede"
#define WIFI_SENHA      "minha-senha"
#define CANNALAB_IP     "192.168.0.10" // IP do computador (aparece na aba Sensores do app)
#define CANNALAB_PORTA  8777
#define CANNALAB_CHAVE  "cole-a-chave-do-app"
// =============================================================================

#if USAR_DHT
  #include <DHT.h>
  DHT dht(DHT_PINO, DHT_TIPO);
#endif
#if USAR_SHT31 || USAR_BME280 || USAR_SCD30 || USAR_BH1750
  #include <Wire.h>
#endif
#if USAR_SHT31
  #include <Adafruit_SHT31.h>
  Adafruit_SHT31 sht31;
#endif
#if USAR_BME280
  #include <Adafruit_BME280.h>
  Adafruit_BME280 bme;
#endif
#if USAR_MHZ19
  #include <MHZ19.h>
  #if defined(ESP32)
    HardwareSerial serialCO2(2);
  #else
    #include <SoftwareSerial.h>
    SoftwareSerial serialCO2(MHZ19_RX, MHZ19_TX);
  #endif
  MHZ19 mhz19;
#endif
#if USAR_SCD30
  #include <SparkFun_SCD30_Arduino_Library.h>
  SCD30 scd30;
#endif
#if USAR_BH1750
  #include <BH1750.h>
  BH1750 bh1750;
#endif
#if USAR_DS18B20
  #include <OneWire.h>
  #include <DallasTemperature.h>
  OneWire umFio(DS18B20_PINO);
  DallasTemperature ds18b20(&umFio);
#endif

#if USAR_WIFI
  #if defined(ESP32)
    #include <WiFi.h>
    #include <HTTPClient.h>
  #elif defined(ESP8266)
    #include <ESP8266WiFi.h>
    #include <ESP8266HTTPClient.h>
  #else
    #error "USAR_WIFI = 1 só funciona em ESP32 ou ESP8266. Num Arduino comum, use a USB (USAR_WIFI = 0)."
  #endif
#endif

// Monta a linha JSON aos poucos (sem String, para caber na memória do Uno)
char linha[200];
size_t tamanho = 0;

void comecar() {
  tamanho = snprintf(linha, sizeof(linha), "{\"placa\":\"%s\"", PLACA_ID);
}

void adicionar(const char* chave, float valor, int casas) {
  if (isnan(valor) || tamanho >= sizeof(linha) - 24) return;  // leitura falhou: não envia
  char numero[16];
  dtostrf(valor, 0, casas, numero);  // funciona no AVR e no ESP (o printf do Uno não faz float)
  tamanho += snprintf(linha + tamanho, sizeof(linha) - tamanho, ",\"%s\":%s", chave, numero);
}

void terminar() {
  if (tamanho < sizeof(linha) - 2) { linha[tamanho++] = '}'; linha[tamanho] = '\0'; }
}

#if USAR_WIFI
void conectarWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_NOME, WIFI_SENHA);
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) delay(250);
}

void enviarRede() {
  conectarWifi();
  if (WiFi.status() != WL_CONNECTED) return;
  WiFiClient cliente;
  HTTPClient http;
  String url = String("http://") + CANNALAB_IP + ":" + CANNALAB_PORTA + "/leituras";
  if (!http.begin(cliente, url)) return;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Cannalab-Chave", CANNALAB_CHAVE);
  http.setTimeout(3000);
  http.POST((uint8_t*)linha, tamanho);
  http.end();
}
#endif

void setup() {
  Serial.begin(9600);
#if USAR_SHT31 || USAR_BME280 || USAR_SCD30 || USAR_BH1750
  Wire.begin();
#endif
#if USAR_DHT
  dht.begin();
#endif
#if USAR_SHT31
  sht31.begin(0x44);
#endif
#if USAR_BME280
  bme.begin(0x76);
#endif
#if USAR_MHZ19
  #if defined(ESP32)
    serialCO2.begin(9600, SERIAL_8N1, MHZ19_RX, MHZ19_TX);
  #else
    serialCO2.begin(9600);
  #endif
  mhz19.begin(serialCO2);
  mhz19.autoCalibration(false);  // em estufa fechada a autocalibração erra: calibre ao ar livre
#endif
#if USAR_SCD30
  scd30.begin();
#endif
#if USAR_BH1750
  bh1750.begin();
#endif
#if USAR_DS18B20
  ds18b20.begin();
#endif
#if USAR_WIFI
  conectarWifi();
#endif
}

void loop() {
  comecar();
#if USAR_DHT
  adicionar("t", dht.readTemperature(), 1);
  adicionar("ur", dht.readHumidity(), 1);
#endif
#if USAR_SHT31
  adicionar("t2", sht31.readTemperature(), 1);
  adicionar("ur2", sht31.readHumidity(), 1);
#endif
#if USAR_BME280
  adicionar("t3", bme.readTemperature(), 1);
  adicionar("ur3", bme.readHumidity(), 1);
#endif
#if USAR_MHZ19
  int co2 = mhz19.getCO2();
  if (co2 > 0) adicionar("co2", co2, 0);
#endif
#if USAR_SCD30
  if (scd30.dataAvailable()) {
    adicionar("co2", scd30.getCO2(), 0);
    adicionar("t4", scd30.getTemperature(), 1);
    adicionar("ur4", scd30.getHumidity(), 1);
  }
#endif
#if USAR_SOLO
  long bruto = analogRead(SOLO_PINO);
  float solo = (float)(SOLO_SECO - bruto) * 100.0 / (SOLO_SECO - SOLO_MOLHADO);
  adicionar("solo", constrain(solo, 0, 100), 0);
#endif
#if USAR_BH1750
  adicionar("lux", bh1750.readLightLevel(), 0);
#endif
#if USAR_DS18B20
  ds18b20.requestTemperatures();
  float tsol = ds18b20.getTempCByIndex(0);
  if (tsol > -100) adicionar("tsol", tsol, 1);
#endif
  terminar();
  Serial.println(linha);
#if USAR_WIFI
  enviarRede();
#endif
  delay(INTERVALO_MS);
}
