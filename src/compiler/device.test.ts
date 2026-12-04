import { describe, expect, it } from "vitest";
import { comparison, stateAction } from "./ast";
import {
  addActuator,
  addSensor,
  deviceRegistry,
  deviceToProgram,
  emptyDevice,
  removeSensor,
  renameSensor,
  sensorsMissingVariant,
  setSensorVariant,
  toIdentifier,
  type Device,
} from "./device";
import { DEVICE_FILE_VERSION, parseStoredDevice, serializeDevice } from "./deviceFile";
import { parseProgram } from "./parser";
import { ANALOG_PINS, OUTPUT_PINS, canRegister, resolvePinConflicts } from "./pins";
import { programToText } from "./printer";
import { blockingErrors, checkProgram } from "./typeChecker";

const must = (d: Device | null): Device => {
  if (!d) throw new Error("No se pudo registrar el aparato");
  return d;
};

describe("registro de aparatos y pines", () => {
  it("da pines distintos hasta llenar el dispositivo y después no deja registrar más", () => {
    let d = emptyDevice();
    for (const _ of ANALOG_PINS) d = must(addSensor(d, "SOIL_MOISTURE", ""));
    for (const _ of OUTPUT_PINS) d = must(addActuator(d, "PUMP", ""));
    const pins = [...d.sensors, ...d.actuators].map((x) => x.pin);
    expect(new Set(pins).size).toBe(pins.length);
    expect(addSensor(d, "RAIN", "")).toBeNull();
    expect(addActuator(d, "VALVE", "")).toBeNull();
  });

  it("permite un solo sensor de temperatura y uno de humedad del aire", () => {
    let d = must(addSensor(emptyDevice(), "TEMPERATURE", "Adentro"));
    expect(addSensor(d, "TEMPERATURE", "Afuera")).toBeNull();
    d = must(addSensor(d, "AIR_HUMIDITY", "Aire"));
    expect(addSensor(d, "AIR_HUMIDITY", "Aire 2")).toBeNull();
    d = removeSensor(d, "ADENTRO");
    expect(canRegister(d, { role: "SENSOR", kind: "TEMPERATURE" })).toBe(true);
  });

  it("conserva los dispositivos guardados antes con dos sensores de temperatura", () => {
    const old: Device = {
      ...emptyDevice(),
      sensors: [
        { id: "A", name: "A", kind: "TEMPERATURE", pin: 21 },
        { id: "B", name: "B", kind: "TEMPERATURE", pin: 21 },
      ],
    };
    expect(resolvePinConflicts(old).sensors).toHaveLength(2);
  });

  it("corrige pines repetidos sin mover el que ya era válido", () => {
    const d = resolvePinConflicts({
      ...emptyDevice(),
      actuators: [
        { id: "A", name: "A", kind: "PUMP", pin: 26 },
        { id: "B", name: "B", kind: "PUMP", pin: 26 },
        { id: "C", name: "C", kind: "PUMP", pin: 0 },
      ],
    });
    expect(d.actuators[0].pin).toBe(26);
    expect(new Set(d.actuators.map((a) => a.pin)).size).toBe(3);
    expect(d.actuators.every((a) => OUTPUT_PINS.includes(a.pin))).toBe(true);
  });

  it("convierte nombres libres en identificadores válidos y únicos", () => {
    expect(toIdentifier("Válvula del ñame")).toBe("VALVULA_DEL_NAME");
    expect(toIdentifier("2 bombas")).toBe("N_2_BOMBAS");
    expect(toIdentifier("Esperar")).toBe("ESPERAR_2");
    expect(toIdentifier("Bomba", ["BOMBA"])).toBe("BOMBA_2");
  });

  it("renombrar no cambia el id y quitar un sensor borra sus reglas", () => {
    let d = must(addSensor(emptyDevice(), "SOIL_MOISTURE", "Suelo"));
    d = must(addActuator(d, "PUMP", "Bomba"));
    d = { ...d, rules: [{ id: "r", name: "r", condition: comparison("SUELO", "<", 30), actions: [stateAction("ENCENDER", "BOMBA")] }] };
    expect(renameSensor(d, "SUELO", "Tierra").sensors[0]).toMatchObject({ id: "SUELO", name: "Tierra" });
    expect(removeSensor(d, "SUELO").rules).toEqual([]);
  });
});

describe("guardar y volver a leer", () => {
  let d = must(addSensor({ ...emptyDevice("Invernadero"), crop: "Chile" }, "SOIL_MOISTURE", "Suelo"));
  d = must(addActuator(d, "PUMP", "Bomba"));
  d = { ...d, rules: [{ id: "r", name: "Regar", condition: comparison("SUELO", "<", 30), actions: [stateAction("ENCENDER", "BOMBA")] }] };

  it("el archivo del dispositivo se lee igual que se guardó", () => {
    const text = serializeDevice({ version: 1, id: "x", updatedAt: "2026-11-29T00:00:00.000Z", device: d });
    expect(parseStoredDevice(text, "x").device).toEqual(d);
  });

  it("guarda qué sensor de suelo tiene el agricultor", () => {
    const withVariant = setSensorVariant(d, "SUELO", "PALETA");
    expect(sensorsMissingVariant(d).map((s) => s.id)).toEqual(["SUELO"]);
    expect(sensorsMissingVariant(withVariant)).toEqual([]);
    const text = serializeDevice({ version: DEVICE_FILE_VERSION, id: "x", updatedAt: "2026-12-01T00:00:00.000Z", device: withVariant });
    expect(parseStoredDevice(text, "x").device.sensors[0].variant).toBe("PALETA");
  });

  it("un archivo de la versión 1 sigue abriendo y se le vuelve a preguntar el sensor", () => {
    const v1 = JSON.stringify({
      version: 1,
      id: "x",
      updatedAt: "2026-11-29T00:00:00.000Z",
      device: { name: "Viejo", crop: "Caña", sensors: [{ id: "SUELO", name: "Suelo", kind: "SOIL_MOISTURE", pin: 34 }], actuators: [], rules: [] },
    });
    const stored = parseStoredDevice(v1, "x");
    expect(stored.version).toBe(DEVICE_FILE_VERSION);
    expect(stored.device.sensors[0].variant).toBeUndefined();
    expect(sensorsMissingVariant(stored.device)).toHaveLength(1);
  });

  it("descarta variantes desconocidas o en sensores que no las usan", () => {
    const text = JSON.stringify({
      version: 2,
      id: "x",
      device: {
        sensors: [
          { id: "SUELO", name: "Suelo", kind: "SOIL_MOISTURE", pin: 34, variant: "INVENTADA" },
          { id: "TEMP", name: "Temp", kind: "TEMPERATURE", pin: 21, variant: "PALETA" },
        ],
      },
    });
    const sensors = parseStoredDevice(text, "x").device.sensors;
    expect(sensors.map((s) => s.variant)).toEqual([undefined, undefined]);
    expect(setSensorVariant({ ...d, sensors }, "TEMP", "PALETA").sensors[1].variant).toBeUndefined();
  });

  it("rechaza un archivo de una versión más nueva", () => {
    const text = JSON.stringify({ version: DEVICE_FILE_VERSION + 1, id: "x", device: {} });
    expect(() => parseStoredDevice(text, "x")).toThrow("versión más nueva");
  });

  it("un archivo dañado da un mensaje claro", () => {
    expect(() => parseStoredDevice("{", "x")).toThrow("dañado");
  });

  it("el texto del lenguaje se vuelve a leer sin errores", () => {
    const program = parseProgram(programToText(deviceToProgram(d)));
    expect(program.rules[0].condition).toEqual(d.rules[0].condition);
    expect(blockingErrors(checkProgram(program, deviceRegistry(d)))).toEqual([]);
  });
});
