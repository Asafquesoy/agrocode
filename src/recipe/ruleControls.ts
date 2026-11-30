// Lo que la pantalla de reglas necesita saber de cada regla: sus condiciones
// (para dar un control a cada una) y qué equipos se quedarían encendidos.
import type { Comparison, Expr, Rule } from "../compiler/ast";
import type { LogicalOperator, RelationalOperator } from "../compiler/catalog";
import type { DeviceRegistry } from "../compiler/device";

export interface ConditionItem {
  comparison: Comparison;
  join?: LogicalOperator; // cómo se une con la anterior
}

// Todas las condiciones de la regla, en el orden en que se leen.
export function conditionList(expr: Expr): ConditionItem[] {
  if (expr.kind === "Comparison") return [{ comparison: expr }];
  const [first, ...rest] = conditionList(expr.right);
  return [...conditionList(expr.left), { ...first, join: expr.operator }, ...rest];
}

// La misma expresión con otro número en la condición `index` (el orden de
// `conditionList`). Las que no se comparan con un número no cambian.
export function withComparisonValue(expr: Expr, index: number, value: number): Expr {
  if (expr.kind === "Comparison") {
    if (index !== 0 || expr.right.kind !== "Literal") return expr;
    return { ...expr, right: { ...expr.right, value } };
  }
  const leftCount = conditionList(expr.left).length;
  return index < leftCount
    ? { ...expr, left: withComparisonValue(expr.left, index, value) }
    : { ...expr, right: withComparisonValue(expr.right, index - leftCount, value) };
}

// ¿Es "llueve" (= 1) o "no llueve" (= 0)?
export function isRainComparison(c: Comparison, registry: DeviceRegistry): boolean {
  return (
    registry.sensors.some((s) => s.id === c.left.sensor && s.kind === "RAIN") &&
    c.operator === "=" &&
    c.right.kind === "Literal" &&
    (c.right.value === 0 || c.right.value === 1)
  );
}

export function operatorText(op: RelationalOperator): string {
  switch (op) {
    case "<":
      return "baja de";
    case ">":
      return "sube de";
    case "<=":
      return "es menor o igual a";
    case ">=":
      return "es mayor o igual a";
    case "=":
      return "es igual a";
  }
}

export function rainText(value: number): string {
  return value === 1 ? "detecta lluvia" : "no detecta lluvia";
}

// La condición en palabras del agricultor: "humedad del suelo baja de 30%".
export function describeComparison(c: Comparison, registry: DeviceRegistry): string {
  const sensor = registry.sensors.find((s) => s.id === c.left.sensor);
  const name = sensor?.label.toLowerCase() ?? c.left.sensor;
  const right = c.right;
  if (right.kind === "Literal") {
    if (isRainComparison(c, registry)) return `${name} ${rainText(right.value)}`;
    return `${name} ${operatorText(c.operator)} ${right.value}${sensor?.unit ?? ""}`;
  }
  const id = right.kind === "SensorRef" ? right.sensor : right.actuator;
  const other = [...registry.sensors, ...registry.actuators].find((x) => x.id === id);
  return `${name} ${operatorText(c.operator)} ${other?.label.toLowerCase() ?? id}`;
}

export function describeExpr(expr: Expr, registry: DeviceRegistry): string {
  return conditionList(expr)
    .map(({ comparison, join }) => `${join ? (join === "Y" ? " y " : " o ") : ""}${describeComparison(comparison, registry)}`)
    .join("");
}

// La regla con otro número en una condición. Si su nombre era la descripción de
// la regla (así la nombra el asistente), se actualiza para no contradecirla.
export function withThreshold(rule: Rule, index: number, value: number, registry: DeviceRegistry): Rule {
  const condition = withComparisonValue(rule.condition, index, value);
  const autoNamed = rule.name === describeExpr(rule.condition, registry);
  return { ...rule, condition, name: autoNamed ? describeExpr(condition, registry) : rule.name };
}

// Equipos que alguna regla enciende y ninguna apaga: una vez encendidos se
// quedarían así. Una regla apaga un equipo si eso es lo último que le hace.
export function neverTurnedOff(rules: Rule[]): string[] {
  const turnedOn = new Set<string>();
  const turnedOff = new Set<string>();
  for (const rule of rules) {
    const last = new Map<string, "ENCENDER" | "APAGAR">();
    for (const a of rule.actions) {
      if (a.kind !== "StateAction") continue;
      if (a.action === "ENCENDER") turnedOn.add(a.actuator);
      last.set(a.actuator, a.action);
    }
    for (const [id, action] of last) if (action === "APAGAR") turnedOff.add(id);
  }
  return [...turnedOn].filter((id) => !turnedOff.has(id));
}
