import { useState } from "react";
import { SENSOR_VARIANTS, findSensorVariant, type SensorVariantId } from "../compiler/catalog";
import { SENSOR_VARIANT_ICONS, UnknownSensorIcon } from "../components/Icons";
import "./SensorVariantPicker.css";

// "¿Cuál se parece a tu sensor?" para un sensor de suelo o de lluvia: estos
// sensores no dicen qué modelo son, así que el agricultor elige por el dibujo.
// Sin respuesta (sensor recién agregado o guardado antes de esta pregunta) se
// muestran las opciones; con respuesta, solo la elegida y "Cambiar".
export function SensorVariantPicker({
  sensorName,
  kind,
  value,
  onChange,
}: {
  sensorName: string;
  kind: string; // tipo de sensor (catalog.ts): cambia la explicación
  value: SensorVariantId | undefined;
  onChange: (variant: SensorVariantId) => void;
}) {
  const [changing, setChanging] = useState(false);
  const chosen = value ? findSensorVariant(value) : undefined;

  if (chosen && !changing) {
    const Drawing = SENSOR_VARIANT_ICONS[chosen.id] ?? UnknownSensorIcon;
    return (
      <div className="variant-picker variant-picker--chosen">
        <span className="variant-picker__thumb">
          <Drawing size={28} />
        </span>
        <span className="variant-picker__chosen-text">
          <span className="variant-picker__chosen-label">Tu sensor</span>
          <strong>{chosen.label}</strong>
        </span>
        <button className="variant-picker__change" onClick={() => setChanging(true)} aria-label={`Cambiar el sensor de ${sensorName}`}>
          Cambiar
        </button>
        {chosen.approximate && <p className="variant-picker__note">{chosen.description}</p>}
      </div>
    );
  }

  return (
    <fieldset className={`variant-picker${chosen ? "" : " variant-picker--missing"}`}>
      <legend>¿Cuál se parece a tu sensor?</legend>
      {!chosen && (
        <p className="variant-picker__why">
          {kind === "RAIN" ? "Así sabremos cuándo está lloviendo." : "Así sabremos cuándo la tierra está seca o mojada."}
        </p>
      )}
      <div className="variant-picker__options">
        {SENSOR_VARIANTS.map((variant) => {
          const Drawing = SENSOR_VARIANT_ICONS[variant.id] ?? UnknownSensorIcon;
          return (
            <button
              key={variant.id}
              type="button"
              className="variant-picker__option"
              aria-pressed={variant.id === value}
              title={variant.description}
              onClick={() => {
                onChange(variant.id);
                setChanging(false);
              }}
            >
              <Drawing size={36} />
              <span>{variant.label}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
