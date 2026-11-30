// Reglas sugeridas según lo que el agricultor registró (reemplaza a las recetas
// pre-armadas por cultivo). Cada sugerencia usa solo aparatos que existen en el
// dispositivo y tiene un id estable, para poder ocultarla cuando ya se agregó.
import type { Rule } from "../compiler/ast";
import { comparison, logical, stateAction } from "../compiler/ast";
import type { Device } from "../compiler/device";

const MIN_MOISTURE = 30;
const MAX_MOISTURE = 80;
const HIGH_TEMPERATURE = 35;
const NORMAL_TEMPERATURE = 33;

const DRY_AND_NO_RAIN = "Regar cuando la tierra está seca y no llueve";

const dryRuleId = (soil: string, irrigation: string) => `sug-riego-bajo-${soil}-${irrigation}`;

function irrigationParts(device: Device) {
  return {
    soil: device.sensors.find((s) => s.kind === "SOIL_MOISTURE"),
    rain: device.sensors.find((s) => s.kind === "RAIN"),
    // Para regar se prefiere una bomba; si no hay, una válvula.
    irrigation: device.actuators.find((a) => a.kind === "PUMP") ?? device.actuators.find((a) => a.kind === "VALVE"),
  };
}

export function suggestedRules(device: Device): Rule[] {
  const { soil, rain, irrigation } = irrigationParts(device);
  const temperature = device.sensors.find((s) => s.kind === "TEMPERATURE");
  const alarm = device.actuators.find((a) => a.kind === "ALARM");

  const rules: Rule[] = [];

  if (soil && irrigation) {
    // La lluvia va en la misma regla que enciende: en otra aparte no evitaría el riego.
    const dry = comparison(soil.id, "<", MIN_MOISTURE);
    rules.push({
      id: dryRuleId(soil.id, irrigation.id),
      name: rain ? DRY_AND_NO_RAIN : "Regar cuando la tierra está seca",
      condition: rain ? logical("Y", dry, comparison(rain.id, "=", 0)) : dry,
      actions: [stateAction("ENCENDER", irrigation.id)],
    });
    rules.push({
      id: `sug-riego-alto-${soil.id}-${irrigation.id}`,
      name: "Cortar el riego cuando la tierra está encharcada",
      condition: comparison(soil.id, ">", MAX_MOISTURE),
      actions: [stateAction("APAGAR", irrigation.id)],
    });
    if (rain) {
      rules.push({
        id: `sug-lluvia-apaga-${rain.id}-${irrigation.id}`,
        name: "Cortar el riego cuando empieza a llover",
        condition: comparison(rain.id, "=", 1),
        actions: [stateAction("APAGAR", irrigation.id)],
      });
    }
  }

  if (temperature && alarm) {
    rules.push({
      id: `sug-calor-${temperature.id}-${alarm.id}`,
      name: "Avisar cuando hace demasiado calor",
      condition: comparison(temperature.id, ">", HIGH_TEMPERATURE),
      actions: [stateAction("ENCENDER", alarm.id)],
    });
    rules.push({
      id: `sug-calor-fin-${temperature.id}-${alarm.id}`,
      name: "Quitar el aviso cuando baja el calor",
      condition: comparison(temperature.id, "<", NORMAL_TEMPERATURE),
      actions: [stateAction("APAGAR", alarm.id)],
    });
  }

  return rules;
}

// Si la regla de riego se agregó antes de registrar el sensor de lluvia, la
// misma regla (con su umbral) más la condición de lluvia. null si no aplica o
// si el agricultor ya la convirtió en otra cosa.
function completedWithRain(device: Device): Rule | null {
  const { soil, rain, irrigation } = irrigationParts(device);
  if (!soil || !rain || !irrigation) return null;
  const rule = device.rules.find((r) => r.id === dryRuleId(soil.id, irrigation.id));
  if (!rule || rule.condition.kind !== "Comparison" || rule.condition.left.sensor !== soil.id) return null;
  const turnsOn = rule.actions.some((a) => a.kind === "StateAction" && a.action === "ENCENDER" && a.actuator === irrigation.id);
  if (!turnsOn) return null;
  return { ...rule, name: DRY_AND_NO_RAIN, condition: logical("Y", rule.condition, comparison(rain.id, "=", 0)) };
}

// Las que todavía no están en el dispositivo, más la de riego por completar.
export function pendingSuggestions(device: Device): Rule[] {
  const existing = new Set(device.rules.map((r) => r.id));
  const completed = completedWithRain(device);
  const pending = suggestedRules(device).filter((r) => !existing.has(r.id));
  return completed ? [completed, ...pending] : pending;
}

// Agrega la sugerencia, o reemplaza la regla que completa (mismo id).
export function withSuggestion(device: Device, rule: Rule): Device {
  const exists = device.rules.some((r) => r.id === rule.id);
  return { ...device, rules: exists ? device.rules.map((r) => (r.id === rule.id ? rule : r)) : [...device.rules, rule] };
}
