import { describe, expect, it } from "vitest";
import { comparison, stateAction, type Rule } from "./ast";
import { generateCpp } from "./cppGenerator";
import { addActuator, addSensor, deviceRegistry, deviceToProgram, emptyDevice, removeActuator, type Device } from "./device";
import { parseStoredDevice, serializeDevice } from "./deviceFile";
import { I2C_PIN, I2C_SCL_PIN, resolvePinConflicts } from "./pins";
import {
  BOARDS,
  I2C_STEP_ID,
  completeStep,
  connectSteps,
  pinKey,
  reopenStep,
  setBoard,
  setWiringMode,
  takenPins,
  whyNotPin,
  wiringBlocked,
  wiringStatus,
} from "./wiring";

const must = (d: Device | null): Device => {
  if (!d) throw new Error("No se pudo registrar el aparato");
  return d;
};

// Suelo, lluvia, temperatura, humedad del aire, bomba y válvula.
function parcela(): Device {
  let d = { ...emptyDevice("Parcela"), crop: "Caña" };
  d = must(addSensor(d, "SOIL_MOISTURE", "Suelo"));
  d = must(addSensor(d, "RAIN", "Lluvia"));
  d = must(addSensor(d, "TEMPERATURE", "Temperatura"));
  d = must(addSensor(d, "AIR_HUMIDITY", "Humedad del aire"));
  d = must(addActuator(d, "PUMP", "Bomba"));
  return must(addActuator(d, "VALVE", "Válvula"));
}

const pinOf = (d: Device, id: string) => [...d.sensors, ...d.actuators].find((x) => x.id === id)!.pin;
const allSteps = (d: Device) => connectSteps(d).map((s) => s.id);
function finishGuide(d: Device): Device {
  return allSteps(d).reduce((acc, id) => completeStep(acc, id), d);
}

describe("pasos de «Cómo conectar»", () => {
  it("un paso por aparato y uno solo para el AHT20 (temperatura y humedad del aire)", () => {
    const steps = connectSteps(parcela());
    expect(steps.map((s) => s.id)).toEqual(["SUELO", "LLUVIA", I2C_STEP_ID, "BOMBA", "VALVULA"]);
    const aht = steps.find((s) => s.id === I2C_STEP_ID)!;
    expect(aht.name).toBe("Temperatura y Humedad del aire");
    expect(aht.role).toBe("i2c");
    expect(steps.find((s) => s.id === "BOMBA")!.art).toBe("RELAY");
  });

  it("dibuja la paleta solo si el agricultor dijo que su sensor es una paleta", () => {
    let d = parcela();
    expect(connectSteps(d)[0].art).toBe("MODULE");
    d = { ...d, sensors: d.sensors.map((s) => (s.id === "SUELO" ? { ...s, variant: "PALETA" as const } : s)) };
    expect(connectSteps(d)[0].art).toBe("PADDLE");
    expect(connectSteps(d)[0].legs.map((l) => l.leg)).toEqual(["AOUT", "VCC", "GND"]);
  });

  it("las dos placas tienen 15 y 19 pines por lado y los pines que elige la app", () => {
    for (const [model, perSide] of [[30, 15], [38, 19]] as const) {
      const pins = BOARDS[model].pins;
      expect(pins.filter((p) => p.side === "L")).toHaveLength(perSide);
      expect(pins.filter((p) => p.side === "R")).toHaveLength(perSide);
      for (const gpio of [34, 35, 32, 33, 36, 39, 26, 27, 14, 25, 13, 23, 19, 18, 17, 16, I2C_PIN, I2C_SCL_PIN]) {
        expect(pins.some((p) => p.gpio === gpio)).toBe(true);
      }
      expect(new Set(pins.map(pinKey)).size).toBe(pins.length);
    }
  });
});

describe("no se compila mientras falte conectar", () => {
  it("un dispositivo sin placa elegida está bloqueado; uno sin aparatos no", () => {
    expect(wiringBlocked(parcela())).toMatch(/cómo es tu placa/);
    expect(wiringBlocked(emptyDevice())).toBeNull();
  });

  it("con la guía, cada «Ya lo conecté» deja listo su paso hasta desbloquear", () => {
    let d = setBoard(parcela(), 30);
    expect(wiringBlocked(d)).toMatch(/Falta conectar: Suelo, Lluvia/);
    d = finishGuide(d);
    expect(wiringStatus(d).complete).toBe(true);
    expect(wiringBlocked(d)).toBeNull();
  });

  it("un aparato nuevo, cambiar de placa o «Cambiar» vuelven a bloquear", () => {
    const done = finishGuide(setBoard(parcela(), 30));
    expect(wiringBlocked(must(addActuator(done, "ALARM", "Alarma")))).toMatch(/Alarma/);
    expect(wiringBlocked(setBoard(done, 38))).toMatch(/Suelo/);
    expect(wiringBlocked(reopenStep(done, "BOMBA"))).toMatch(/Bomba/);
  });

  it("quitar un aparato no deja pasos fantasma", () => {
    const done = finishGuide(setBoard(parcela(), 30));
    const without = resolvePinConflicts(removeActuator(done, "VALVULA"));
    expect(without.wiring!.confirmed).not.toContain("VALVULA");
    expect(wiringBlocked(without)).toBeNull();
  });
});

describe("placa ya armada: el agricultor marca dónde está cada cable", () => {
  const wired = () => setWiringMode(setBoard(parcela(), 38), "WIRED");

  it("respeta el pin que marca, aunque la app no lo hubiera elegido", () => {
    const d = completeStep(wired(), "SUELO", 25); // ADC2: sirve porque no se usa Wi-Fi
    expect(pinOf(d, "SUELO")).toBe(25);
    expect(d.wiring!.confirmed).toContain("SUELO");
  });

  it("si marca un pin que tenía otro aparato todavía sin marcar, ese se mueve solo", () => {
    let d = wired();
    const valvePin = pinOf(d, "VALVULA");
    d = completeStep(d, "BOMBA", valvePin);
    expect(pinOf(d, "BOMBA")).toBe(valvePin);
    expect(pinOf(d, "VALVULA")).not.toBe(valvePin);
    // Lo ya marcado nunca se mueve por culpa de otro.
    d = completeStep(d, "VALVULA", 4);
    expect(pinOf(d, "BOMBA")).toBe(valvePin);
  });

  it("el AHT20 se marca con dos pines y el C++ los usa", () => {
    let d = completeStep(wired(), I2C_STEP_ID, { sda: 18, scl: 19 });
    d = { ...d, rules: [rule(comparison("TEMPERATURA", ">", 35), stateAction("ENCENDER", "BOMBA"))] };
    expect(d.wiring!.i2c).toEqual({ sda: 18, scl: 19 });
    expect(generateCpp(deviceToProgram(d), deviceRegistry(d))).toContain("Wire.begin(18, 19);");
  });

  it("en el selector solo cuentan como ocupados los pines ya marcados", () => {
    let d = wired();
    expect(takenPins(d, "SUELO").size).toBe(0);
    d = completeStep(d, "BOMBA", 23);
    expect(takenPins(d, "SUELO").get(23)).toBe("Bomba");
  });

  it("explica por qué un pin no sirve", () => {
    const pin = (label: string) => BOARDS[38].pins.find((p) => p.label === label)!;
    expect(whyNotPin(pin("S34"), "output")).toMatch(/solo sirve para leer/);
    expect(whyNotPin(pin("S34"), "analog")).toBeNull();
    expect(whyNotPin(pin("TXD"), "analog")).toMatch(/computadora/);
    expect(whyNotPin(pin("CLK"), "output")).toMatch(/memoria/);
    expect(whyNotPin(pin("5V"), "output")).toMatch(/corriente o tierra/);
    expect(whyNotPin(pin("G0"), "output")).toMatch(/BOOT/);
    expect(whyNotPin(pin("G21"), "i2c")).toBeNull();
  });

  it("volver a «enséñame» devuelve los pines de la app y el I2C a 21/22", () => {
    let d = completeStep(wired(), "SUELO", 25);
    d = completeStep(d, I2C_STEP_ID, { sda: 18, scl: 19 });
    d = setWiringMode(d, "GUIDE");
    expect([34, 35, 32, 33, 36, 39]).toContain(pinOf(d, "SUELO"));
    expect(d.wiring!.i2c).toBeUndefined();
    expect(d.wiring!.confirmed).toEqual([]);
  });
});

describe("archivo versión 3", () => {
  it("guarda y vuelve a leer la placa, el modo, lo conectado y el I2C", () => {
    let d = setWiringMode(setBoard(parcela(), 38), "WIRED");
    d = completeStep(d, I2C_STEP_ID, { sda: 18, scl: 19 });
    d = completeStep(d, "SUELO", 25);
    const stored = { version: 3, id: "x", updatedAt: "2026-12-02T00:00:00.000Z", device: d };
    expect(parseStoredDevice(serializeDevice(stored), "x").device).toEqual(d);
  });

  it("un archivo de antes abre sin placa elegida y bloqueado", () => {
    const old = { version: 2, id: "x", updatedAt: "2026-12-01T00:00:00.000Z", device: { ...parcela(), wiring: undefined } };
    const read = parseStoredDevice(JSON.stringify(old), "x").device;
    expect(read.wiring).toBeUndefined();
    expect(wiringBlocked(read)).not.toBeNull();
  });

  it("si dos pasos listos chocan, el segundo se mueve y deja de estar listo", () => {
    const d = finishGuide(setWiringMode(setBoard(parcela(), 30), "WIRED"));
    const clash = { ...d, actuators: d.actuators.map((a) => ({ ...a, pin: 23 })) };
    const read = parseStoredDevice(JSON.stringify({ version: 3, id: "x", updatedAt: "", device: clash }), "x").device;
    expect(pinOf(read, "BOMBA")).toBe(23);
    expect(pinOf(read, "VALVULA")).not.toBe(23);
    expect(read.wiring!.confirmed).toContain("BOMBA");
    expect(read.wiring!.confirmed).not.toContain("VALVULA");
  });
});

function rule(condition: Rule["condition"], ...actions: Rule["actions"]): Rule {
  return { id: "r1", name: "r1", condition, actions };
}
