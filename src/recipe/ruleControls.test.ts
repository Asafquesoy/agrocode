import { describe, expect, it } from "vitest";
import { comparison, comparisonWith, logical, sensorRef, stateAction, waitAction, type Rule } from "../compiler/ast";
import { deviceRegistry, emptyDevice } from "../compiler/device";
import { ruleToText } from "../compiler/printer";
import { conditionList, describeExpr, isRainComparison, neverTurnedOff, withComparisonValue, withThreshold } from "./ruleControls";

const registry = deviceRegistry({
  ...emptyDevice(),
  sensors: [
    { id: "SUELO", name: "Suelo", kind: "SOIL_MOISTURE", pin: 34 },
    { id: "TEMP", name: "Temp", kind: "TEMPERATURE", pin: 21 },
    { id: "LLUVIA", name: "Lluvia", kind: "RAIN", pin: 35 },
  ],
});
const on = stateAction("ENCENDER", "BOMBA");
const off = stateAction("APAGAR", "BOMBA");
const rule = (condition: Rule["condition"], ...actions: Rule["actions"]): Rule => ({ id: "r", name: "r", condition, actions });
const text = (condition: Rule["condition"]) => ruleToText(rule(condition, on)).split("\n")[0];

const three = logical("O", logical("Y", comparison("SUELO", "<", 30), comparison("TEMP", ">", 35)), comparison("LLUVIA", "=", 0));

describe("controles de una regla", () => {
  it("encuentra todas las condiciones, en el orden en que se leen", () => {
    expect(conditionList(three).map((c) => [c.join, c.comparison.left.sensor])).toEqual([[undefined, "SUELO"], ["Y", "TEMP"], ["O", "LLUVIA"]]);
  });

  it("cambia solo la condición indicada y no modifica la regla original", () => {
    expect(text(withComparisonValue(three, 0, 45))).toBe("SI ((SUELO < 45) Y (TEMP > 35)) O (LLUVIA = 0)");
    expect(text(withComparisonValue(three, 1, 28))).toBe("SI ((SUELO < 30) Y (TEMP > 28)) O (LLUVIA = 0)");
    expect(text(withComparisonValue(three, 2, 1))).toBe("SI ((SUELO < 30) Y (TEMP > 35)) O (LLUVIA = 1)");
    expect(text(three)).toBe("SI ((SUELO < 30) Y (TEMP > 35)) O (LLUVIA = 0)");
  });

  it("conserva el tipo decimal y no toca comparaciones que no son con un número", () => {
    expect(withComparisonValue(comparison("TEMP", ">", 35.5, "DECIMAL"), 0, 36)).toMatchObject({ right: { value: 36, type: "DECIMAL" } });
    const withSensor = comparisonWith("SUELO", "<", sensorRef("TEMP"));
    expect(withComparisonValue(withSensor, 0, 5)).toEqual(withSensor);
  });

  it("reconoce llueve / no llueve solo en un sensor de lluvia comparado con 0 o 1", () => {
    expect(isRainComparison(comparison("LLUVIA", "=", 1), registry)).toBe(true);
    expect(isRainComparison(comparison("LLUVIA", "=", 0), registry)).toBe(true);
    expect(isRainComparison(comparison("LLUVIA", ">", 30), registry)).toBe(false);
    expect(isRainComparison(comparison("LLUVIA", "=", 30), registry)).toBe(false);
    expect(isRainComparison(comparison("SUELO", "=", 1), registry)).toBe(false);
  });
});

describe("descripción de una regla", () => {
  it("la dice en palabras del agricultor", () => {
    expect(describeExpr(three, registry)).toBe("suelo baja de 30% y temp sube de 35°C o lluvia no detecta lluvia");
    expect(describeExpr(comparisonWith("SUELO", "<", sensorRef("TEMP")), registry)).toBe("suelo baja de temp");
  });

  it("al mover un control, actualiza el nombre automático pero respeta uno propio", () => {
    const auto = { ...rule(comparison("SUELO", "<", 30), on), name: "suelo baja de 30%" };
    expect(withThreshold(auto, 0, 45, registry).name).toBe("suelo baja de 45%");
    expect(withThreshold({ ...auto, name: "Regar" }, 0, 45, registry).name).toBe("Regar");
  });
});

describe("equipos que ninguna regla apaga", () => {
  it("avisa del equipo que solo se enciende", () => {
    expect(neverTurnedOff([rule(comparison("SUELO", "<", 30), on)])).toEqual(["BOMBA"]);
  });

  it("no avisa si otra regla, o la misma, lo apaga", () => {
    expect(neverTurnedOff([rule(comparison("SUELO", "<", 30), on), rule(comparison("SUELO", ">", 80), off)])).toEqual([]);
    expect(neverTurnedOff([rule(comparison("SUELO", "<", 30), on, waitAction(5), off)])).toEqual([]);
  });

  it("no avisa de equipos que solo se apagan o esperan", () => {
    expect(neverTurnedOff([rule(comparison("SUELO", ">", 80), off), rule(comparison("SUELO", ">", 80), waitAction(5))])).toEqual([]);
  });

  it("si la misma regla lo apaga y al final lo vuelve a encender, sí avisa", () => {
    expect(neverTurnedOff([rule(comparison("SUELO", "<", 30), off, waitAction(5), on)])).toEqual(["BOMBA"]);
  });
});
