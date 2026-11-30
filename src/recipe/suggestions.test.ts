import { describe, expect, it } from "vitest";
import { comparison, stateAction, type Rule } from "../compiler/ast";
import { deviceRegistry, deviceToProgram, emptyDevice, type Device } from "../compiler/device";
import { generateCpp } from "../compiler/cppGenerator";
import { ruleToText } from "../compiler/printer";
import { blockingErrors, checkProgram } from "../compiler/typeChecker";
import { canEditInWizard } from "./RuleWizard";
import { neverTurnedOff } from "./ruleControls";
import { pendingSuggestions, suggestedRules, withSuggestion } from "./suggestions";

const base: Device = {
  ...emptyDevice("Prueba"),
  crop: "Caña",
  sensors: [{ id: "SUELO", name: "Suelo", kind: "SOIL_MOISTURE", pin: 34 }],
  actuators: [{ id: "BOMBA", name: "Bomba", kind: "PUMP", pin: 26 }],
};
const withRain: Device = {
  ...base,
  sensors: [...base.sensors, { id: "LLUVIA", name: "Lluvia", kind: "RAIN", pin: 35 }],
};
const texts = (rules: Rule[]) => rules.map((r) => ruleToText(r).replace(/\s+/g, " "));

describe("reglas sugeridas", () => {
  it("sin sensor de lluvia, riega solo por humedad", () => {
    expect(texts(suggestedRules(base))).toEqual(["SI SUELO < 30 ENCENDER BOMBA;", "SI SUELO > 80 APAGAR BOMBA;"]);
  });

  it("con sensor de lluvia, ninguna regla enciende el riego sin revisar la lluvia", () => {
    const turnOn = suggestedRules(withRain).filter((r) => r.actions.some((a) => a.kind === "StateAction" && a.action === "ENCENDER"));
    expect(texts(turnOn)).toEqual(["SI (SUELO < 30) Y (LLUVIA = 0) ENCENDER BOMBA;"]);
  });

  it("con sensor de lluvia, apaga el riego cuando empieza a llover", () => {
    expect(texts(suggestedRules(withRain))).toContain("SI LLUVIA = 1 APAGAR BOMBA;");
  });

  it("ninguna sugerencia promete un horario que la placa todavía no cumple", () => {
    expect(suggestedRules(withRain).every((r) => r.timeWindow === undefined)).toBe(true);
  });

  it("todas son válidas, editables en el asistente y generan C++", () => {
    const full: Device = {
      ...withRain,
      sensors: [...withRain.sensors, { id: "TEMP", name: "Temp", kind: "TEMPERATURE", pin: 21 }],
      actuators: [...withRain.actuators, { id: "ALARMA", name: "Alarma", kind: "ALARM", pin: 27 }],
    };
    const device = { ...full, rules: suggestedRules(full) };
    const registry = deviceRegistry(device);
    const program = deviceToProgram(device);
    expect(blockingErrors(checkProgram(program, registry))).toEqual([]);
    expect(device.rules.every((r) => canEditInWizard(r, registry))).toBe(true);
    expect(neverTurnedOff(device.rules)).toEqual([]);
    expect(generateCpp(program, registry)).toContain("bool lectura_LLUVIA");
  });
});

describe("agregar sugerencias a un dispositivo", () => {
  it("una sugerencia agregada deja de ofrecerse", () => {
    const [first] = pendingSuggestions(base);
    const device = withSuggestion(base, first);
    expect(device.rules).toEqual([first]);
    expect(pendingSuggestions(device).map((r) => r.id)).not.toContain(first.id);
  });

  it("si después se registra lluvia, ofrece completar la regla de riego sin perder su umbral", () => {
    const [dry] = suggestedRules(base);
    const device: Device = { ...withRain, rules: [{ ...dry, condition: comparison("SUELO", "<", 45) }] };
    const improved = pendingSuggestions(device).find((r) => r.id === dry.id);
    expect(improved && texts([improved])).toEqual(["SI (SUELO < 45) Y (LLUVIA = 0) ENCENDER BOMBA;"]);
    const after = withSuggestion(device, improved!);
    expect(after.rules).toHaveLength(1);
    expect(pendingSuggestions(after).map((r) => r.id)).not.toContain(dry.id);
  });

  it("no toca una regla del agricultor que ya revisa la lluvia", () => {
    const [dry] = suggestedRules(withRain);
    expect(pendingSuggestions({ ...withRain, rules: [dry] }).map((r) => r.id)).not.toContain(dry.id);
  });

  it("no ofrece cambiar una regla que el agricultor convirtió en otra cosa", () => {
    const [dry] = suggestedRules(base);
    const edited: Rule = { ...dry, actions: [stateAction("APAGAR", "BOMBA")] };
    expect(pendingSuggestions({ ...withRain, rules: [edited] }).map((r) => r.id)).not.toContain(dry.id);
  });
});
