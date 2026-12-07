// Código intermedio (cuádruplos) -> sketch .ino para ESP32 (Arduino framework).
// El generador no lee el AST: solo traduce la lista de cuádruplos que produce
// intermediateCode.ts, que ya pasó por el gate semántico. Pines, nombres y
// unidades salen del registro del dispositivo (device.ts).
import type { Program } from "./ast.ts";
import { findSensorVariant } from "./catalog.ts";
import type { DeviceRegistry, RegistrySensor } from "./device.ts";
import type { SensorValueType } from "./inferTypes.ts";
import { generateIntermediateCode, type IRProgram, type IRRuleBlock, type Quadruple } from "./intermediateCode.ts";
import { DEFAULT_I2C } from "./pins.ts";

// Los nombres los escribe el agricultor: nunca pueden romper una línea de comentario.
function commentSafe(text: string): string {
  return text.replace(/[\r\n]+/g, " ");
}

function cppOperator(op: string): string {
  return op === "=" ? "==" : op;
}

// Ids de los sensores I2C: sus comparaciones solo valen si el AHT20 respondió.
function i2cSensorIds(registry: DeviceRegistry): Set<string> {
  return new Set(registry.sensors.filter((s) => s.mode === "I2C").map((s) => s.id));
}

// Equipos que encienden las reglas que dependen de un sensor I2C: son los que
// hay que apagar si ese sensor deja de responder.
function actuatorsToStop(ir: IRProgram, i2cIds: Set<string>): string[] {
  const ids = new Set<string>();
  for (const block of ir.rules) {
    const quadruples = ir.quadruples.slice(block.from, block.to + 1);
    if (!quadruples.some((q) => q.arg1 !== null && i2cIds.has(q.arg1))) continue;
    for (const q of quadruples) if (q.op === "ENCENDER" && q.arg1) ids.add(q.arg1);
  }
  return [...ids];
}

function quadrupleToCpp(q: Quadruple, i2cIds: Set<string>): string {
  switch (q.op) {
    case "<":
    case ">":
    case "=":
    case "<=":
    case ">=": {
      const guard = q.arg1 !== null && i2cIds.has(q.arg1) ? "aht20_ok && " : "";
      return `  bool ${q.result} = ${guard}lectura_${q.arg1} ${cppOperator(q.op)} ${q.arg2};`;
    }
    case "Y":
      return `  bool ${q.result} = ${q.arg1} && ${q.arg2};`;
    case "O":
      return `  bool ${q.result} = ${q.arg1} || ${q.arg2};`;
    case "SALTARF":
      // Cada regla es un único SALTARF/ETIQUETA bien anidado: se emite como if.
      return `  if (${q.arg1}) {`;
    case "ENCENDER":
      return `    digitalWrite(PIN_${q.arg1}, ENCENDIDO);`;
    case "APAGAR":
      return `    digitalWrite(PIN_${q.arg1}, APAGADO);`;
    case "ESPERAR":
      return `    delay(${Number(q.arg1) * 1000}); // ESPERAR ${q.arg1} s`;
    case "ETIQUETA":
      return `  }`;
    case "LEER":
      throw new Error("LEER solo aparece antes de la primera regla.");
  }
}

function ruleToCpp(ir: IRProgram, block: IRRuleBlock, i2cIds: Set<string>): string {
  const windowComment = block.timeWindow
    ? ` // válida entre ${block.timeWindow.from} y ${block.timeWindow.to}`
    : "";
  const body = ir.quadruples
    .slice(block.from, block.to + 1)
    .map((q) => quadrupleToCpp(q, i2cIds))
    .join("\n");
  return `  // Regla: ${commentSafe(block.name)}${windowComment}\n${body}`;
}

// Lectura de un sensor de suelo o de lluvia: la lectura cruda va de "seco" a
// "mojado" según el sensor que dijo tener el agricultor (catalog.ts), casi
// siempre de mayor a menor, y se pasa a min..max sin salirse del rango. Se lee
// una sola vez en `crudo_` porque constrain() es una macro que repite su argumento.
//   ENTERO   -> int   + constrain(map(crudo, seco, mojado, min, max))
//   DECIMAL  -> float + constrain(min + (crudo - seco) * (max - min) / (mojado - seco))
//   BOOLEANO -> bool  + mojado o lloviendo si pasa de la mitad del camino
function calibratedReadingToCpp(sensor: RegistrySensor, type: SensorValueType, raw: { dry: number; wet: number }): string {
  const { id, min, max } = sensor;
  const unit = sensor.unit || "%";
  const lines = [`  int crudo_${id} = analogRead(PIN_${id}); // seco ≈ ${raw.dry}, mojado ≈ ${raw.wet}`];
  if (type === "BOOLEANO") {
    lines.push(`  bool lectura_${id} = map(crudo_${id}, ${raw.dry}, ${raw.wet}, 0, 100) >= 50; // 1 = mojado o lloviendo`);
  } else if (type === "DECIMAL") {
    const span = max - min;
    const scaled =
      raw.dry >= raw.wet
        ? `(${raw.dry} - crudo_${id}) * ${span} / ${raw.dry - raw.wet}.0`
        : `(crudo_${id} - ${raw.dry}) * ${span} / ${raw.wet - raw.dry}.0`;
    lines.push(`  float lectura_${id} = constrain(${min} + ${scaled}, ${min}, ${max}); // en ${unit}`);
  } else {
    lines.push(`  int lectura_${id} = constrain(map(crudo_${id}, ${raw.dry}, ${raw.wet}, ${min}, ${max}), ${min}, ${max}); // en ${unit}`);
  }
  return lines.join("\n");
}

// Línea de lectura de un sensor según su modo y el tipo inferido de sus reglas.
// Suelo y lluvia van por calibratedReadingToCpp; un analógico sin calibrar:
//   ENTERO   -> int   + map(analogRead, 0, 4095, min, max)
//   DECIMAL  -> float + min + analogRead * (max - min) / 4095.0
//   BOOLEANO -> bool  + digitalRead
function readingToCpp(sensor: RegistrySensor, type: SensorValueType): string {
  const name = commentSafe(sensor.label);
  if (sensor.mode === "I2C") {
    // El AHT20 siempre da un número (nunca 0/1): "= 0" o "= 1" se comparan como entero.
    const raw = sensor.kind === "AIR_HUMIDITY" ? "aht20_humedad" : "aht20_temperatura";
    const value = type === "DECIMAL" ? `float lectura_${sensor.id} = ${raw}` : `int lectura_${sensor.id} = (int)round(${raw})`;
    return `  ${value}; // ${name} en ${sensor.unit}`;
  }
  if (sensor.raw) {
    const variant = sensor.raw.variant === null ? undefined : findSensorVariant(sensor.raw.variant);
    const which =
      variant === undefined
        ? "sensor sin elegir: valores comunes, pueden no ser exactos"
        : variant.approximate
          ? "sensor desconocido: valores comunes, pueden no ser exactos"
          : `sensor: ${variant.label}`;
    return `  // ${name} (${which})\n${calibratedReadingToCpp(sensor, type, sensor.raw)}`;
  }
  const unit = sensor.unit || "%";
  if (type === "BOOLEANO") {
    return `  bool lectura_${sensor.id} = digitalRead(PIN_${sensor.id}) == HIGH; // ${name}`;
  }
  if (type === "DECIMAL") {
    const span = sensor.max - sensor.min;
    return `  float lectura_${sensor.id} = ${sensor.min} + analogRead(PIN_${sensor.id}) * ${span} / 4095.0; // ${name} en ${unit}`;
  }
  return `  int lectura_${sensor.id} = map(analogRead(PIN_${sensor.id}), 0, 4095, ${sensor.min}, ${sensor.max}); // ${name} en ${unit}`;
}

// Los módulos de relevador comunes se activan con LOW: el pin en LOW cierra el
// relevador y en HIGH lo suelta. Con un módulo de 5 V hace falta un LED en
// serie entre el pin e IN para que los 3.3 V del ESP32 alcancen a soltarlo.
const ACTIVE_LEVEL_CODE = `// Relevador que se activa con LOW (módulo común de 5 V)
#define ENCENDIDO LOW
#define APAGADO HIGH`;

// Lecturas fallidas seguidas antes de apagar los equipos que dependen del sensor.
const MAX_FAILED_READINGS = 3;

// Lectura directa del AHT20 (temperatura y humedad del aire) por I2C: sin
// librerías que descargar y sin esperas infinitas si el sensor se desconecta.
const AHT20_CODE = `
#define AHT20_DIRECCION 0x38 // sensor de temperatura y humedad del aire
float aht20_temperatura = 0;
float aht20_humedad = 0;
int aht20_fallos = 0; // lecturas fallidas seguidas

void aht20_enviar(uint8_t a, uint8_t b, uint8_t c) {
  Wire.beginTransmission(AHT20_DIRECCION);
  Wire.write(a);
  Wire.write(b);
  Wire.write(c);
  Wire.endTransmission();
}

// Devuelve false si el sensor no responde o su medición no está lista.
bool aht20_leer() {
  aht20_enviar(0xAC, 0x33, 0x00); // pide una medición
  delay(80);
  uint8_t d[6];
  if (Wire.requestFrom(AHT20_DIRECCION, 6) != 6) return false;
  for (int i = 0; i < 6; i++) d[i] = Wire.read();
  if (d[0] & 0x80) return false; // sigue midiendo
  if (!(d[0] & 0x08)) { // falta calibrarlo: queda listo para el siguiente ciclo
    aht20_enviar(0xBE, 0x08, 0x00);
    return false;
  }
  uint32_t h = ((uint32_t)d[1] << 12) | ((uint32_t)d[2] << 4) | (d[3] >> 4);
  uint32_t t = (((uint32_t)d[3] & 0x0F) << 16) | ((uint32_t)d[4] << 8) | d[5];
  aht20_humedad = h * 100.0 / 1048576.0;
  aht20_temperatura = t * 200.0 / 1048576.0 - 50.0;
  return true;
}
`;

export function irToCpp(ir: IRProgram, registry: DeviceRegistry): string {
  // Sensores en uso (y su tipo inferido) salen de los LEER del IR; así no se
  // declaran pines que ninguna regla usa.
  const sensors: { def: RegistrySensor; type: SensorValueType }[] = [];
  for (const q of ir.quadruples) {
    if (q.op !== "LEER") continue;
    const def = registry.sensors.find((s) => s.id === q.arg1);
    if (def) sensors.push({ def, type: (q.arg2 as SensorValueType | null) ?? "ENTERO" });
  }

  const actuatorIds: string[] = [];
  for (const q of ir.quadruples) {
    if ((q.op === "ENCENDER" || q.op === "APAGAR") && q.arg1 && !actuatorIds.includes(q.arg1)) {
      actuatorIds.push(q.arg1);
    }
  }
  const actuators = actuatorIds
    .map((id) => registry.actuators.find((a) => a.id === id))
    .filter((a) => a !== undefined);

  const analogSensors = sensors.filter(({ def }) => def.mode === "ANALOG");
  const usesI2c = sensors.length > analogSensors.length;
  const i2c = registry.i2c ?? DEFAULT_I2C;
  const i2cIds = i2cSensorIds(registry);
  const toStop = actuatorsToStop(ir, i2cIds);

  const pinDefs = [
    ...(actuators.length > 0 ? [ACTIVE_LEVEL_CODE] : []),
    ...analogSensors.map(({ def }) => `#define PIN_${def.id} ${def.pin} // ${commentSafe(def.label)}`),
    ...actuators.map((a) => `#define PIN_${a.id} ${a.pin} // ${commentSafe(a.label)}`),
  ].join("\n");

  const setup = [
    "  Serial.begin(115200);",
    // Se fija el nivel antes de volver el pin salida: así el equipo nunca
    // arranca encendido, ni por un instante.
    ...actuators.flatMap((a) => [`  digitalWrite(PIN_${a.id}, APAGADO);`, `  pinMode(PIN_${a.id}, OUTPUT);`]),
    ...analogSensors.map(({ def }) => `  pinMode(PIN_${def.id}, INPUT);`),
    ...(usesI2c ? [`  Wire.begin(${i2c.sda}, ${i2c.scl}); // bus I2C: SDA, SCL`] : []),
  ].join("\n");

  const readings = [
    ...(usesI2c
      ? [
          "  // Si el sensor no responde, sus condiciones no se cumplen; las demás reglas siguen.",
          "  bool aht20_ok = aht20_leer();",
          "  if (aht20_ok) {",
          "    aht20_fallos = 0;",
          "  } else {",
          '    Serial.println("Sin respuesta del sensor de temperatura y humedad del aire");',
          "    aht20_fallos++;",
          ...(toStop.length > 0
            ? [
                `    if (aht20_fallos == ${MAX_FAILED_READINGS}) { // ya no es una falla momentánea: se apaga lo que dependía de él`,
                ...toStop.map((id) => `      digitalWrite(PIN_${id}, APAGADO);`),
                "    }",
              ]
            : []),
          "  }",
        ]
      : []),
    ...sensors.map(({ def, type }) => readingToCpp(def, type)),
  ].join("\n");

  const rules = ir.rules.map((b) => ruleToCpp(ir, b, i2cIds)).join("\n\n");

  return `// Generado por Agrocode a partir de las reglas del agricultor.
// Cultivo: ${commentSafe(registry.cropLabel)}
// NO editar a mano: los cambios se pierden al recompilar desde la app.
${usesI2c ? "\n#include <Wire.h>\n" : ""}
${pinDefs}
${usesI2c ? AHT20_CODE : ""}
void setup() {
${setup}
}

void loop() {
${readings}

${rules}

  delay(1000); // ciclo de evaluación
}
`;
}

// Lanza excepción si el programa tiene errores bloqueantes (el gate está en
// generateIntermediateCode): nunca se genera C++ de un programa inválido.
export function generateCpp(program: Program, registry: DeviceRegistry): string {
  return irToCpp(generateIntermediateCode(program, registry), registry);
}
