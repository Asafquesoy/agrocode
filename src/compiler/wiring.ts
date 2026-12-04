// "Cómo conectar": la placa del agricultor (30 o 38 pines), los pasos para
// conectar cada aparato y qué pines sirven para cada uno. Es código puro: la
// pantalla vive en src/recipe/ConnectGuide.tsx.
//
// La app no puede descubrir qué hay conectado (los sensores de suelo y de lluvia
// solo mandan un voltaje), así que se le enseña dónde va cada cable (GUIDE) o
// se le pregunta dónde está (WIRED). Mientras falte algún paso no se compila.
import { findActuatorKind, findSensorKind, findSensorVariant, kindHasVariants, type SensorVariantId } from "./catalog.ts";
import type { BoardModel, Device, I2cPins, Wiring, WiringMode } from "./device.ts";
import {
  BOOT_PINS,
  I2C_STEP_ID,
  WIRED_ANALOG_PINS,
  WIRED_OUTPUT_PINS,
  i2cPins,
  resolvePinConflicts,
  sensorStepId,
} from "./pins.ts";

export { I2C_STEP_ID } from "./pins.ts";

// --- Las dos placas ---

export type PowerKind = "3v3" | "5v" | "gnd" | "en";

export interface BoardPin {
  label: string; // como viene impreso en la placa
  gpio?: number;
  power?: PowerKind;
  side: "L" | "R";
  index: number; // de la antena (arriba) hacia el USB
}

export interface BoardInfo {
  model: BoardModel;
  name: string;
  description: string;
  pins: BoardPin[];
}

type RawPin = [label: string, gpio: number] | [label: string, power: PowerKind];

function side(list: RawPin[], s: "L" | "R"): BoardPin[] {
  return list.map(([label, what], index) =>
    typeof what === "number" ? { label, gpio: what, side: s, index } : { label, power: what, side: s, index }
  );
}

// Pines con la antena hacia arriba y el USB hacia abajo, con el nombre impreso.
// La de 30 es la DevKit V1 (en ella GPIO16/17 se llaman D16/D17); la de 38 sigue
// el diagrama de Espressif (ESP32-DevKitC) con los nombres de su modelo 3D.
export const BOARDS: Record<BoardModel, BoardInfo> = {
  30: {
    model: 30,
    name: "30 pines",
    description: "15 pines de cada lado. Es la más común.",
    pins: [
      ...side(
        [["EN", "en"], ["VP", 36], ["VN", 39], ["D34", 34], ["D35", 35], ["D32", 32], ["D33", 33], ["D25", 25], ["D26", 26],
          ["D27", 27], ["D14", 14], ["D12", 12], ["D13", 13], ["GND", "gnd"], ["VIN", "5v"]],
        "L"
      ),
      ...side(
        [["D23", 23], ["D22", 22], ["TX0", 1], ["RX0", 3], ["D21", 21], ["D19", 19], ["D18", 18], ["D5", 5], ["D17", 17],
          ["D16", 16], ["D4", 4], ["D2", 2], ["D15", 15], ["GND", "gnd"], ["3V3", "3v3"]],
        "R"
      ),
    ],
  },
  38: {
    model: 38,
    name: "38 pines",
    description: "19 pines de cada lado.",
    pins: [
      ...side(
        [["3V3", "3v3"], ["EN", "en"], ["SP", 36], ["SN", 39], ["S34", 34], ["S35", 35], ["S32", 32], ["S33", 33], ["S25", 25],
          ["S26", 26], ["S27", 27], ["S14", 14], ["S12", 12], ["GND", "gnd"], ["S13", 13], ["SD2", 9], ["SD3", 10], ["CMD", 11],
          ["5V", "5v"]],
        "L"
      ),
      ...side(
        [["GND", "gnd"], ["G23", 23], ["G22", 22], ["TXD", 1], ["RXD", 3], ["G21", 21], ["GND", "gnd"], ["G19", 19], ["G18", 18],
          ["G5", 5], ["G17", 17], ["G16", 16], ["G4", 4], ["G0", 0], ["G2", 2], ["G15", 15], ["SD1", 8], ["SD0", 7], ["CLK", 6]],
        "R"
      ),
    ],
  },
};

export const BOARD_MODELS: BoardModel[] = [30, 38];

// Clave única de un pin de la placa (los de corriente se repiten: GND, GND…).
export function pinKey(pin: BoardPin): string {
  return pin.gpio !== undefined ? `g${pin.gpio}` : `p${pin.side}${pin.index}`;
}

export function pinLabel(model: BoardModel, gpio: number): string {
  return BOARDS[model].pins.find((p) => p.gpio === gpio)?.label ?? `GPIO ${gpio}`;
}

// Pin de corriente o tierra que se enseña; si se puede, del lado indicado.
export function powerPin(model: BoardModel, kind: "3v3" | "5v" | "gnd", nearSide?: "L" | "R"): BoardPin {
  const pins = BOARDS[model].pins.filter((p) => p.power === kind);
  return pins.find((p) => p.side === nearSide) ?? pins[0];
}

// --- Pasos ---

export type StepRole = "analog" | "output" | "i2c";
// Cómo se dibuja: sensor con módulo de 4 pines, paleta, AHT20 o relevador.
export type StepArt = "MODULE" | "PADDLE" | "AHT20" | "RELAY";
export type LegTarget = "signal" | "sda" | "scl" | "3v3" | "5v" | "gnd" | "off";

export interface Leg {
  leg: string; // nombre impreso junto al pin del aparato
  to: LegTarget;
}

export interface ConnectStep {
  id: string; // id del aparato, o I2C_STEP_ID
  name: string; // nombre que puso el agricultor
  what: string; // qué es, en corto
  role: StepRole;
  art: StepArt;
  legs: Leg[];
  variant?: SensorVariantId; // suelo o lluvia
  sensorKind?: string;
}

export const LEGS: Record<StepArt, Leg[]> = {
  PADDLE: [{ leg: "AOUT", to: "signal" }, { leg: "VCC", to: "3v3" }, { leg: "GND", to: "gnd" }],
  MODULE: [{ leg: "AO", to: "signal" }, { leg: "VCC", to: "3v3" }, { leg: "GND", to: "gnd" }, { leg: "DO", to: "off" }],
  AHT20: [{ leg: "VIN", to: "3v3" }, { leg: "GND", to: "gnd" }, { leg: "SCL", to: "scl" }, { leg: "SDA", to: "sda" }],
  RELAY: [{ leg: "IN", to: "signal" }, { leg: "VCC", to: "5v" }, { leg: "GND", to: "gnd" }],
};

// Un paso por aparato, en el orden en que se registraron; los sensores I2C
// (temperatura y humedad del aire) son un solo AHT20 y van en un solo paso.
export function connectSteps(device: Device): ConnectStep[] {
  const steps: ConnectStep[] = [];
  const i2c = device.sensors.filter((s) => sensorStepId(s) === I2C_STEP_ID);
  for (const s of device.sensors) {
    if (sensorStepId(s) === I2C_STEP_ID) {
      if (s !== i2c[0]) continue;
      const names = i2c.map((x) => x.name);
      steps.push({
        id: I2C_STEP_ID,
        name: names.length > 1 ? names.join(" y ") : names[0],
        what:
          names.length > 1
            ? "Un solo sensor (AHT20) mide las dos cosas"
            : `Sensor de ${findSensorKind(s.kind)?.label.toLowerCase() ?? "aire"} (AHT20)`,
        role: "i2c",
        art: "AHT20",
        legs: LEGS.AHT20,
        sensorKind: s.kind,
      });
      continue;
    }
    const kind = findSensorKind(s.kind);
    const variant = kindHasVariants(s.kind) ? (s.variant ?? "NO_SE") : undefined;
    const art: StepArt = variant === "PALETA" ? "PADDLE" : "MODULE";
    const variantLabel = variant ? findSensorVariant(variant)?.label.toLowerCase() : undefined;
    const kindText = s.kind === "SOIL_MOISTURE" ? "Sensor de suelo" : s.kind === "RAIN" ? "Sensor de lluvia" : (kind?.label ?? "Sensor");
    steps.push({
      id: s.id,
      name: s.name,
      what: variant && variant !== "NO_SE" ? `${kindText} · ${variantLabel}` : kindText,
      role: "analog",
      art,
      legs: LEGS[art],
      variant,
      sensorKind: s.kind,
    });
  }
  for (const a of device.actuators) {
    steps.push({
      id: a.id,
      name: a.name,
      what: `${findActuatorKind(a.kind)?.label ?? "Equipo"} · se conecta con un relevador`,
      role: "output",
      art: "RELAY",
      legs: LEGS.RELAY,
    });
  }
  return steps;
}

// Pin de señal del paso, o los dos del bus I2C.
export function stepPins(device: Device, step: ConnectStep): number | I2cPins {
  if (step.role === "i2c") return i2cPins(device);
  const pin = device.sensors.find((s) => s.id === step.id)?.pin ?? device.actuators.find((a) => a.id === step.id)?.pin;
  return pin ?? -1;
}

// Pines ocupados por los demás pasos (gpio → quién lo usa). Con la placa ya
// armada solo cuentan los pasos que el agricultor ya marcó: los demás todavía
// no se sabe dónde están y se acomodan solos.
export function takenPins(device: Device, exceptStep: string): Map<number, string> {
  const wired = device.wiring?.mode === "WIRED";
  const confirmed = new Set(device.wiring?.confirmed ?? []);
  const taken = new Map<number, string>();
  for (const step of connectSteps(device)) {
    if (step.id === exceptStep || (wired && !confirmed.has(step.id))) continue;
    const pins = stepPins(device, step);
    if (typeof pins === "number") taken.set(pins, step.name);
    else {
      taken.set(pins.sda, `${step.name} (SDA)`);
      taken.set(pins.scl, `${step.name} (SCL)`);
    }
  }
  return taken;
}

// Por qué un pin no sirve para ese paso, en palabras del agricultor; null si sirve.
export function whyNotPin(pin: BoardPin, role: StepRole): string | null {
  if (pin.power === "en") return "Ese pin reinicia la placa; ahí no va ningún cable.";
  if (pin.power) return "Ese es de corriente o tierra: ahí va VCC o GND, no la señal.";
  const g = pin.gpio!;
  if (g === 1 || g === 3) return "Con ese pin la placa habla con la computadora; no se puede usar.";
  if (g >= 6 && g <= 11) return "Ese pin lo usa la memoria de la placa; no se puede usar.";
  if (g === 0) return "Ese es el pin del botón BOOT; no se puede usar.";
  if (role === "analog") {
    return WIRED_ANALOG_PINS.includes(g) ? null : "Ese pin no puede leer sensores como este. Usa uno de los que tienen anillo verde.";
  }
  if ([34, 35, 36, 39].includes(g)) return "Ese pin solo sirve para leer sensores; no puede dar órdenes ni llevar datos.";
  return WIRED_OUTPUT_PINS.includes(g) ? null : "Ese pin no sirve para esto. Usa uno de los que tienen anillo verde.";
}

export function isBootPin(gpio: number): boolean {
  return BOOT_PINS.includes(gpio);
}

// --- Cambios ---

function withWiring(device: Device, wiring: Wiring): Device {
  return resolvePinConflicts({ ...device, wiring });
}

// Elegir la placa. Si cambia, lo conectado o marcado era de otra placa: se
// vuelve a empezar (los pines se quedan).
export function setBoard(device: Device, board: BoardModel): Device {
  const w = device.wiring;
  if (w && w.board === board) return device;
  return withWiring(device, { board, mode: w?.mode ?? "GUIDE", confirmed: [], ...(w?.i2c ? { i2c: w.i2c } : {}) });
}

// Cambiar entre "enséñame" y "ya está armada" empieza de cero. Al volver a
// "enséñame" la app recupera sus propios pines (los que marcó el agricultor
// fuera de su grupo se mueven y el I2C vuelve a 21/22).
export function setWiringMode(device: Device, mode: WiringMode): Device {
  const w = device.wiring;
  if (!w) return device;
  return withWiring(device, { board: w.board, mode, confirmed: [], ...(mode === "WIRED" && w.i2c ? { i2c: w.i2c } : {}) });
}

// "Ya lo conecté" (GUIDE) o el pin marcado (WIRED): el paso queda listo.
export function completeStep(device: Device, stepId: string, pins?: number | I2cPins): Device {
  const w = device.wiring;
  if (!w) return device;
  let next: Device = device;
  if (pins !== undefined && w.mode === "WIRED") {
    if (typeof pins === "number") {
      next = {
        ...next,
        sensors: next.sensors.map((s) => (s.id === stepId ? { ...s, pin: pins } : s)),
        actuators: next.actuators.map((a) => (a.id === stepId ? { ...a, pin: pins } : a)),
      };
    } else if (stepId === I2C_STEP_ID) {
      next = {
        ...next,
        sensors: next.sensors.map((s) => (sensorStepId(s) === I2C_STEP_ID ? { ...s, pin: pins.sda } : s)),
      };
      return withWiring(next, { ...w, i2c: pins, confirmed: [...w.confirmed.filter((id) => id !== stepId), stepId] });
    }
  }
  return withWiring(next, { ...w, confirmed: [...w.confirmed.filter((id) => id !== stepId), stepId] });
}

// "Cambiar" en el resumen: el paso vuelve a quedar pendiente.
export function reopenStep(device: Device, stepId: string): Device {
  const w = device.wiring;
  if (!w) return device;
  return { ...device, wiring: { ...w, confirmed: w.confirmed.filter((id) => id !== stepId) } };
}

// --- Estado ---

export interface WiringStatus {
  board: BoardModel | null;
  steps: ConnectStep[];
  done: Set<string>;
  complete: boolean; // ya se puede compilar y subir
}

export function wiringStatus(device: Device): WiringStatus {
  const steps = connectSteps(device);
  const done = new Set((device.wiring?.confirmed ?? []).filter((id) => steps.some((s) => s.id === id)));
  const board = device.wiring?.board ?? null;
  // Sin aparatos no hay nada que conectar (y tampoco hay reglas que subir).
  const complete = steps.length === 0 || (board !== null && steps.every((s) => done.has(s.id)));
  return { board, steps, done, complete };
}

// Por qué todavía no se puede compilar ni subir por "Cómo conectar"; null si ya se puede.
export function wiringBlocked(device: Device): string | null {
  const status = wiringStatus(device);
  if (status.complete) return null;
  if (status.board === null) return "Antes de subir el programa, dinos cómo es tu placa y dónde va cada cable.";
  const missing = status.steps.filter((s) => !status.done.has(s.id)).map((s) => s.name);
  const verb = device.wiring?.mode === "WIRED" ? "decirnos dónde está" : "conectar";
  return `Falta ${verb}: ${missing.join(", ")}.`;
}
