import type { Comparison } from "../compiler/ast";
import type { LogicalOperator } from "../compiler/catalog";
import type { DeviceRegistry } from "../compiler/device";
import { describeComparison, isRainComparison, operatorText } from "./ruleControls";

// Una condición dentro de la tarjeta de su regla: qué mide y el control para
// ajustarla (deslizante, o "llueve / no llueve"). Si se compara con otra
// medición o un equipo no hay número que ajustar: solo se dice.
export function ConditionControl({
  comparison,
  join,
  registry,
  onChange,
}: {
  comparison: Comparison;
  join?: LogicalOperator;
  registry: DeviceRegistry;
  onChange: (value: number) => void;
}) {
  const sensor = registry.sensors.find((s) => s.id === comparison.left.sensor);
  const name = sensor?.label ?? comparison.left.sensor;
  const prefix = join ? (join === "Y" ? "y " : "o ") : "";
  const right = comparison.right;

  if (right.kind !== "Literal") {
    return <span className="recipe-editor__condition-label">{prefix + describeComparison(comparison, registry)}</span>;
  }

  if (isRainComparison(comparison, registry)) {
    return (
      <div>
        <span className="recipe-editor__condition-label" title={name}>
          {prefix + name}
        </span>
        <div className="recipe-editor__rule-body">
          <div className="recipe-editor__toggle" role="group" aria-label={name}>
            {[1, 0].map((value) => (
              <button
                key={value}
                className={right.value === value ? "selected" : ""}
                aria-pressed={right.value === value}
                onClick={() => onChange(value)}
              >
                {value === 1 ? "Llueve" : "No llueve"}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const min = sensor?.min ?? 0;
  const max = sensor?.max ?? 100;
  const value = Math.min(max, Math.max(min, right.value));
  const fill = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const label = `${name} ${operatorText(comparison.operator)}`;

  return (
    <div>
      <span className="recipe-editor__condition-label" title={label}>
        {prefix + label}
      </span>
      <div className="recipe-editor__rule-body">
        <input
          type="range"
          min={min}
          max={max}
          step={right.type === "DECIMAL" ? 0.1 : 1}
          value={value}
          aria-label={label}
          className="recipe-editor__slider"
          style={{ "--fill": `${fill}%` } as React.CSSProperties}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className="recipe-editor__value">
          {value}
          {sensor?.unit ? ` ${sensor.unit}` : ""}
        </span>
      </div>
    </div>
  );
}
