// Pines del ESP32 de cada aparato. Por omisión los asigna la app: al registrar
// un aparato se le da el siguiente libre de su grupo y cualquier conflicto se
// corrige solo. Si el agricultor dice que su placa ya está armada ("Cómo
// conectar", wiring.ts), él marca dónde está cada cable: esos pines se
// respetan y la app solo mueve los de aparatos que todavía no marcó.
import { findSensorKind, type SensorKindId } from "./catalog.ts";
import type { Device, I2cPins } from "./device.ts";

// Grupos que usa la app cuando elige ella. Analógicos: solo ADC1, que siguen
// leyendo aunque algún día se usara el Wi-Fi. Salidas: sin pines de arranque
// (0, 2, 5, 12, 15) ni de la memoria.
export const ANALOG_PINS = [34, 35, 32, 33, 36, 39];
export const OUTPUT_PINS = [26, 27, 14, 25, 13, 23, 19, 18, 17, 16];
// Bus I2C por omisión: datos SDA (21) y reloj SCL (22). Lo comparten todos los
// sensores I2C (un solo AHT20 por placa).
export const I2C_PIN = 21;
export const I2C_SCL_PIN = 22;
export const DEFAULT_I2C: I2cPins = { sda: I2C_PIN, scl: I2C_SCL_PIN };

// Pines que se aceptan cuando los marca el agricultor (placa ya armada). Los
// ADC2 también leen bien porque la app no usa Wi-Fi. Los de arranque se
// aceptan con un aviso. 34, 35, 36 y 39 solo leen: no sirven para equipos ni
// para el I2C, que necesita mandar y recibir.
export const WIRED_ANALOG_PINS = [36, 39, 34, 35, 32, 33, 25, 26, 27, 14, 12, 13, 4, 2, 15];
export const WIRED_OUTPUT_PINS = [23, 22, 21, 19, 18, 5, 17, 16, 4, 2, 15, 25, 26, 27, 14, 12, 13, 32, 33];
export const BOOT_PINS = [2, 5, 12, 15];

// Paso de "Cómo conectar" del sensor I2C: temperatura y humedad del aire son
// un mismo AHT20 y se conectan juntas. En minúsculas para que nunca choque con
// el id de un aparato (los ids del lenguaje van en mayúsculas).
export const I2C_STEP_ID = "aht20";

export type PinTarget = { role: "SENSOR"; kind: SensorKindId } | { role: "ACTUADOR" };

function isI2c(kind: SensorKindId): boolean {
  return findSensorKind(kind)?.mode === "I2C";
}

export function hasI2cSensor(device: Device): boolean {
  return device.sensors.some((s) => isI2c(s.kind));
}

export function i2cPins(device: Device): I2cPins {
  return device.wiring?.i2c ?? DEFAULT_I2C;
}

function isWired(device: Device): boolean {
  return device.wiring?.mode === "WIRED";
}

// Pines ocupados por algún aparato, incluido el bus I2C si hay un sensor I2C.
function pinsInUse(device: Device): Set<number> {
  const used = new Set<number>();
  if (hasI2cSensor(device)) {
    const { sda, scl } = i2cPins(device);
    used.add(sda).add(scl);
  }
  for (const s of device.sensors) if (!isI2c(s.kind)) used.add(s.pin);
  for (const a of device.actuators) used.add(a.pin);
  return used;
}

// Siguiente pin libre para un aparato nuevo, o null si ya no queda espacio.
// Primero los del grupo de la app; con la placa ya armada, también los demás
// que sirven (el aparato nuevo queda sin marcar y el agricultor dirá dónde está).
export function nextFreePin(device: Device, target: PinTarget): number | null {
  if (target.role === "SENSOR" && isI2c(target.kind)) {
    // Un AHT20 por placa: dos sensores del mismo tipo I2C leerían el mismo valor.
    return device.sensors.some((s) => s.kind === target.kind) ? null : i2cPins(device).sda;
  }
  const analog = target.role === "SENSOR";
  const pools = [analog ? ANALOG_PINS : OUTPUT_PINS];
  if (isWired(device)) pools.push(analog ? WIRED_ANALOG_PINS : WIRED_OUTPUT_PINS);
  const used = pinsInUse(device);
  for (const pool of pools) {
    const free = pool.find((p) => !used.has(p));
    if (free !== undefined) return free;
  }
  return null;
}

export function canRegister(device: Device, target: PinTarget): boolean {
  return nextFreePin(device, target) !== null;
}

// Id del paso de "Cómo conectar" al que pertenece un sensor.
export function sensorStepId(sensor: { id: string; kind: SensorKindId }): string {
  return isI2c(sensor.kind) ? I2C_STEP_ID : sensor.id;
}

interface Claim {
  step: string;
  pins: number[]; // uno, o [sda, scl] para el I2C
  pool: number[]; // pines válidos para este aparato
  confirmed: boolean;
  ok: boolean;
}

// Deja los pines sin duplicados y dentro de su grupo, de forma determinista:
//  1. Los aparatos ya confirmados en "Cómo conectar" reclaman sus pines primero:
//     lo que el agricultor marcó o conectó nunca se mueve por culpa de otro.
//  2. Después los demás, en orden de registro.
//  3. Los que quedaron sin pin válido toman uno libre (primero del grupo de la
//     app) y pierden su confirmación: hay que volver a conectarlos o marcarlos.
// Con la placa armada se aceptan los pines que puede marcar el agricultor; si
// no, solo los que elige la app y el I2C va en 21/22.
export function resolvePinConflicts(device: Device): Device {
  const wired = isWired(device);
  const confirmedIds = new Set(device.wiring?.confirmed ?? []);
  const analogPool = wired ? WIRED_ANALOG_PINS : ANALOG_PINS;
  const outputPool = wired ? WIRED_OUTPUT_PINS : OUTPUT_PINS;

  const claims: Claim[] = [];
  const hasI2c = hasI2cSensor(device);
  if (hasI2c) {
    const { sda, scl } = i2cPins(device);
    const valid = wired
      ? sda !== scl && WIRED_OUTPUT_PINS.includes(sda) && WIRED_OUTPUT_PINS.includes(scl)
      : sda === I2C_PIN && scl === I2C_SCL_PIN;
    claims.push({ step: I2C_STEP_ID, pins: [sda, scl], pool: WIRED_OUTPUT_PINS, confirmed: confirmedIds.has(I2C_STEP_ID), ok: valid });
  }
  for (const s of device.sensors) {
    if (isI2c(s.kind)) continue;
    claims.push({ step: s.id, pins: [s.pin], pool: analogPool, confirmed: confirmedIds.has(s.id), ok: analogPool.includes(s.pin) });
  }
  for (const a of device.actuators) {
    claims.push({ step: a.id, pins: [a.pin], pool: outputPool, confirmed: confirmedIds.has(a.id), ok: outputPool.includes(a.pin) });
  }

  const claimed = new Set<number>();
  for (const pass of [true, false]) {
    for (const c of claims) {
      if (c.confirmed !== pass || !c.ok) continue;
      if (c.pins.some((p) => claimed.has(p))) {
        c.ok = false;
        continue;
      }
      c.pins.forEach((p) => claimed.add(p));
    }
  }

  const unconfirm = new Set<string>();
  const firstFree = (pools: number[][]) => {
    for (const pool of pools) {
      const free = pool.find((p) => !claimed.has(p));
      if (free !== undefined) return free;
    }
    return undefined;
  };
  for (const c of claims) {
    if (c.ok) continue;
    if (c.step === I2C_STEP_ID) {
      // El bus vuelve a 21/22; si alguien marcó esos pines (placa armada), a otro par libre.
      let pair: number[] | undefined;
      if (!claimed.has(I2C_PIN) && !claimed.has(I2C_SCL_PIN)) pair = [I2C_PIN, I2C_SCL_PIN];
      else if (wired) {
        const free = WIRED_OUTPUT_PINS.filter((p) => !claimed.has(p));
        if (free.length >= 2) pair = free.slice(0, 2);
      }
      // Sin salida honesta (datos corruptos) se deja como estaba.
      if (pair) {
        c.pins = pair;
        pair.forEach((p) => claimed.add(p));
      }
    } else {
      const auto = c.pool === analogPool ? ANALOG_PINS : OUTPUT_PINS;
      const free = firstFree(wired ? [auto, c.pool] : [auto]);
      if (free !== undefined) {
        c.pins = [free];
        claimed.add(free);
      }
    }
    if (c.confirmed) unconfirm.add(c.step);
  }

  const pinOf = (step: string) => claims.find((c) => c.step === step)!.pins;
  const i2c = hasI2c ? { sda: pinOf(I2C_STEP_ID)[0], scl: pinOf(I2C_STEP_ID)[1] } : null;
  const sensors = device.sensors.map((s) => {
    const pin = isI2c(s.kind) ? i2c!.sda : pinOf(s.id)[0];
    return pin === s.pin ? s : { ...s, pin };
  });
  const actuators = device.actuators.map((a) => {
    const pin = pinOf(a.id)[0];
    return pin === a.pin ? a : { ...a, pin };
  });

  if (!device.wiring) return { ...device, sensors, actuators };
  // Solo quedan confirmados los pasos que siguen existiendo y no se movieron.
  const steps = new Set(claims.map((c) => c.step));
  const confirmed = device.wiring.confirmed.filter((id) => steps.has(id) && !unconfirm.has(id));
  const wiring = { ...device.wiring, confirmed };
  if (i2c && (i2c.sda !== I2C_PIN || i2c.scl !== I2C_SCL_PIN)) wiring.i2c = i2c;
  else delete wiring.i2c;
  return { ...device, sensors, actuators, wiring };
}
