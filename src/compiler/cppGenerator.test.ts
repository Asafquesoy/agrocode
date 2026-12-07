import { describe, expect, it } from "vitest";
import { comparison, logical, stateAction, waitAction, type Rule } from "./ast";
import { generateCpp } from "./cppGenerator";
import { deviceRegistry, deviceToProgram, emptyDevice, type Device } from "./device";

const device = (rules: Rule[]): Device => ({
  ...emptyDevice("Prueba"),
  crop: "Caña",
  sensors: [
    { id: "SUELO", name: "Suelo", kind: "SOIL_MOISTURE", pin: 34 },
    { id: "TEMP", name: "Temp", kind: "TEMPERATURE", pin: 21 },
    { id: "AIRE", name: "Aire", kind: "AIR_HUMIDITY", pin: 21 },
    { id: "LLUVIA", name: "Lluvia", kind: "RAIN", pin: 35 },
  ],
  actuators: [
    { id: "BOMBA", name: "Bomba", kind: "PUMP", pin: 26 },
    { id: "ALARMA", name: "Alarma", kind: "ALARM", pin: 27 },
  ],
  rules,
});
const cpp = (...rules: Rule[]) => generateCpp(deviceToProgram(device(rules)), deviceRegistry(device(rules)));
const rule = (id: string, condition: Rule["condition"], ...actions: Rule["actions"]): Rule => ({ id, name: id, condition, actions });

const on = stateAction("ENCENDER", "BOMBA");
const off = stateAction("APAGAR", "BOMBA");
// Lo que se apaga dentro del bloque "ya no es una falla momentánea".
const stopped = (code: string) =>
  [...(code.match(/aht20_fallos == 3[\s\S]*?\n {4}}/)?.[0] ?? "").matchAll(/digitalWrite\(PIN_(\w+), APAGADO\)/g)].map((m) => m[1]);

describe("generador de C++", () => {
  it("lee suelo y lluvia de seco a mojado según el tipo inferido, sin salirse del rango", () => {
    const entero = cpp(rule("a", comparison("SUELO", "<", 30), on));
    expect(entero).toContain("int crudo_SUELO = analogRead(PIN_SUELO);");
    expect(entero).toContain("int lectura_SUELO = constrain(map(crudo_SUELO, 4095, 1500, 0, 100), 0, 100);");
    expect(cpp(rule("a", comparison("SUELO", "<", 30.5, "DECIMAL"), on))).toContain(
      "float lectura_SUELO = constrain(0 + (4095 - crudo_SUELO) * 100 / 2595.0, 0, 100);"
    );
    // "Llueve" (= 1) es la lectura mojada, no un HIGH del pin.
    const lluvia = cpp(rule("a", comparison("LLUVIA", "=", 0), on));
    expect(lluvia).toContain("bool lectura_LLUVIA = map(crudo_LLUVIA, 4095, 1500, 0, 100) >= 50;");
    expect(lluvia).not.toContain("digitalRead");
  });

  it("usa los valores del sensor que eligió el agricultor", () => {
    const withVariant = (variant: "PALETA" | "NO_SE" | undefined) => {
      const d = device([rule("a", comparison("SUELO", "<", 30), on)]);
      d.sensors[0] = { ...d.sensors[0], variant };
      return generateCpp(deviceToProgram(d), deviceRegistry(d));
    };
    const paleta = withVariant("PALETA");
    expect(paleta).toContain("map(crudo_SUELO, 3000, 1200, 0, 100)");
    expect(paleta).toContain("// Suelo (sensor: Paleta plana)");
    expect(withVariant("NO_SE")).toContain("sensor desconocido: valores comunes, pueden no ser exactos");
    expect(withVariant(undefined)).toContain("sensor sin elegir: valores comunes, pueden no ser exactos");
  });

  it("sin sensores I2C no incluye nada del AHT20", () => {
    const code = cpp(rule("a", comparison("SUELO", "<", 30), on));
    expect(code).not.toContain("Wire");
    expect(code).not.toContain("aht20");
  });

  it("lee temperatura y humedad del aire del AHT20, sin librerías externas", () => {
    const code = cpp(rule("a", logical("Y", comparison("TEMP", ">", 35), comparison("AIRE", "<", 40.5, "DECIMAL")), on));
    expect(code.match(/#include .*/g)).toEqual(["#include <Wire.h>"]);
    expect(code).toContain("Wire.begin(21, 22);");
    expect(code).toContain("int lectura_TEMP = (int)round(aht20_temperatura);");
    expect(code).toContain("float lectura_AIRE = aht20_humedad;");
    expect(code).not.toContain("PIN_TEMP");
    expect(code).not.toMatch(/leer_TEMP/);
  });

  it("compara la temperatura como número aunque la regla diga = 0 o = 1", () => {
    expect(cpp(rule("a", comparison("TEMP", "=", 1), on))).toContain("int lectura_TEMP");
  });

  it("si el AHT20 no responde, sus condiciones no se cumplen y las demás siguen", () => {
    const code = cpp(rule("a", logical("O", comparison("TEMP", ">", 35), comparison("SUELO", "<", 30)), on));
    expect(code).toContain("bool t1 = aht20_ok && lectura_TEMP > 35;");
    expect(code).toContain("bool t2 = lectura_SUELO < 30;");
  });

  it("si el AHT20 falla, apaga solo los equipos que encienden sus reglas", () => {
    const code = cpp(
      rule("a", comparison("TEMP", ">", 35), stateAction("ENCENDER", "ALARMA")),
      rule("b", comparison("SUELO", "<", 30), on),
      rule("c", comparison("AIRE", ">", 80), off)
    );
    expect(stopped(code)).toEqual(["ALARMA"]);
  });

  it("si ninguna regla del AHT20 enciende algo, no hay nada que apagar", () => {
    expect(stopped(cpp(rule("a", comparison("TEMP", "<", 10), off)))).toEqual([]);
  });

  it("enciende con LOW y apaga con HIGH (relevador común) y arranca con todo apagado", () => {
    const code = cpp(rule("a", comparison("SUELO", "<", 30), on), rule("b", comparison("SUELO", ">", 80), off));
    expect(code).toContain("#define ENCENDIDO LOW");
    expect(code).toContain("#define APAGADO HIGH");
    expect(code).toContain("digitalWrite(PIN_BOMBA, ENCENDIDO);");
    expect(code).toContain("digitalWrite(PIN_BOMBA, APAGADO);");
    expect(code).not.toMatch(/digitalWrite\(PIN_\w+, (HIGH|LOW)\)/);
    // El nivel se fija antes de pinMode para que no prenda ni un instante al arrancar.
    expect(code).toContain("  digitalWrite(PIN_BOMBA, APAGADO);\n  pinMode(PIN_BOMBA, OUTPUT);");
  });

  it("traduce ESPERAR a milisegundos y solo declara los pines que se usan", () => {
    const code = cpp(rule("a", comparison("SUELO", "<", 30), on, waitAction(5), off));
    expect(code).toContain("delay(5000);");
    expect(code).toContain("#define PIN_BOMBA 26");
    expect(code).not.toContain("PIN_ALARMA");
    expect(code).not.toContain("PIN_LLUVIA");
  });

  it("un nombre con salto de línea no rompe el comentario", () => {
    const code = cpp({ ...rule("a", comparison("SUELO", "<", 30), on), name: "Regar\n}; malo" });
    expect(code).toContain("// Regla: Regar }; malo");
  });

  it("nunca genera C++ de un programa inválido", () => {
    expect(() => cpp(rule("a", comparison("SUELO", "<", 30), stateAction("ENCENDER", "NO_EXISTE")))).toThrow("errores de tipos");
  });
});
