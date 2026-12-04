import { describe, expect, it } from "vitest";
import { comparison, stateAction } from "../compiler/ast";
import { addActuator, addSensor, emptyDevice, type Device } from "../compiler/device";
import { completeStep, connectSteps, setBoard } from "../compiler/wiring";
import { pendingSuggestions, withSuggestion } from "./suggestions";
import { deviceProgress, progressLabel } from "./progress";

function riego(): Device {
  let d = { ...emptyDevice("Riego"), crop: "Tomate" };
  d = addSensor(d, "SOIL_MOISTURE", "Suelo")!;
  return addActuator(d, "PUMP", "Bomba")!;
}

const connected = (d: Device) => connectSteps(d).reduce((acc, s) => completeStep(acc, s.id), setBoard(d, 30));

describe("avance de un dispositivo", () => {
  it("uno nuevo empieza en Sensores y equipos", () => {
    const p = deviceProgress(emptyDevice());
    expect(p).toMatchObject({ setup: false, connect: false, rules: false, ready: false, next: "SETUP" });
    expect(progressLabel(p)).toBe("Faltan sensores y equipos");
  });

  it("sin cultivo todavía no termina el primer paso", () => {
    expect(deviceProgress({ ...riego(), crop: " " }).setup).toBe(false);
  });

  it("con sensores y equipos pero sin conectar, sigue «Cómo conectar»", () => {
    const p = deviceProgress(riego());
    expect(p).toMatchObject({ setup: true, connect: false, next: "CONNECT" });
    expect(progressLabel(p)).toBe("Falta conectar");
  });

  it("conectado y sin reglas, siguen las reglas", () => {
    const p = deviceProgress(connected(riego()));
    expect(p).toMatchObject({ setup: true, connect: true, rules: false, next: "RULES" });
    expect(progressLabel(p)).toBe("Faltan reglas");
  });

  it("con una regla sin errores ya está listo para subir", () => {
    const d = connected(riego());
    const p = deviceProgress(withSuggestion(d, pendingSuggestions(d)[0]));
    expect(p.ready).toBe(true);
    expect(progressLabel(p)).toBe("Listo para subir");
  });

  it("una regla con error no cuenta como paso terminado", () => {
    const d = connected(riego());
    // Encender un sensor: error a propósito que el asistente permite guardar.
    const bad = { id: "R1", name: "mala", condition: comparison("SUELO", "<", 30), actions: [stateAction("ENCENDER", "SUELO")] };
    expect(deviceProgress({ ...d, rules: [bad] }).rules).toBe(false);
  });
});
