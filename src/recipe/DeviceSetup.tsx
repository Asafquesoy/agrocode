import { useEffect, useRef, useState, type RefObject } from "react";
import { ACTUATOR_KINDS, SENSOR_KINDS, findSensorKind, kindHasVariants, type SensorVariantId } from "../compiler/catalog";
import {
  addActuator,
  addSensor,
  removeActuator,
  removeSensor,
  renameActuator,
  renameSensor,
  rulesUsing,
  setSensorVariant,
  suggestedName,
  type Device,
} from "../compiler/device";
import { canRegister, resolvePinConflicts } from "../compiler/pins";
import {
  ACTUATOR_KIND_ICONS,
  ArrowIcon,
  ConnectIcon,
  CropIcon,
  PlusIcon,
  RemoveIcon,
  RulesIcon,
  SENSOR_KIND_ICONS,
} from "../components/Icons";
import type { DeviceView } from "../components/Sidebar";
import type { SaveStatus } from "./useAutosave";
import { Breadcrumb, SaveBadge } from "./PageHeader";
import { SensorVariantPicker } from "./SensorVariantPicker";
import { useExit } from "../components/motion";
import "./DeviceSetup.css";

type Role = "SENSOR" | "ACTUADOR";

// Qué hace cada tipo de aparato (catalog.ts), en palabras del agricultor.
const KIND_DESCRIPTIONS: Record<string, string> = {
  SOIL_MOISTURE: "Mide la humedad de la tierra y ayuda a determinar si es necesario regar.",
  RAIN: "Detecta la presencia de lluvia para usarla en tus reglas de automatización.",
  TEMPERATURE: "Registra la temperatura del entorno o del área supervisada.",
  AIR_HUMIDITY: "Mide la humedad ambiental del cultivo o del espacio supervisado.",
  PUMP: "Suministra agua al cultivo cuando lo necesita.",
  VALVE: "Controla el paso de agua u otro fluido.",
  ALARM: "Te avisa cuando se cumplen determinadas condiciones.",
  OTHER: "Agrega dispositivos no incluidos en las opciones anteriores.",
};

interface KindOption {
  id: string;
  label: string;
  available: boolean;
  add: () => void;
}

interface AddedItem {
  id: string;
  name: string;
  kind: string;
  variant?: SensorVariantId; // solo sensores de suelo y de lluvia
}

// "1 agregado", "2 agregados".
function addedLabel(n: number): string {
  return `${n} ${n === 1 ? "agregado" : "agregados"}`;
}

// Sensores y equipos (Figma N04): el agricultor da nombre al dispositivo, dice
// qué cultiva y da de alta sus sensores y equipos eligiendo de qué tipo son; lo
// que agrega aparece dentro de su tipo para renombrarlo o quitarlo. Aquí no ve
// ni elige pines: los asigna pins.ts y se enseñan (o se marcan, si la placa ya
// está armada) en "Cómo conectar", que es a donde lleva "Continuar" si falta.
export function DeviceSetup({
  device,
  creating,
  connected,
  saveStatus,
  onChange,
  onBack,
  onDone,
  continueRef,
}: {
  device: Device;
  creating: boolean;
  connected: boolean; // "Cómo conectar" ya está listo
  saveStatus: SaveStatus;
  onChange: (device: Device) => void;
  onBack: () => void;
  // Sin destino: el siguiente paso (conectar si falta; si no, las reglas).
  onDone: (target?: DeviceView) => void;
  // Para que la barra lateral pase a otra pantalla con la misma revisión que "Continuar".
  continueRef?: RefObject<((target?: DeviceView) => void) | null>;
}) {
  // Quitar un aparato que usan reglas pide confirmación en línea (sin diálogos
  // del navegador) porque también se borran esas reglas.
  const [pendingRemoval, setPendingRemoval] = useState<{ role: Role; id: string } | null>(null);
  // "Continuar" no se deshabilita: si falta el cultivo, lo pide en su campo.
  const [cropMissing, setCropMissing] = useState(false);
  const cropInput = useRef<HTMLInputElement>(null);
  const [leavingItems, exitItem] = useExit<string>(200);
  const latestDevice = useRef(device);
  latestDevice.current = device;

  // Cualquier cambio pasa por resolvePinConflicts como resguardo.
  const update = (next: Device | null) => {
    if (next) onChange(resolvePinConflicts(next));
  };

  function requestRemoval(role: Role, id: string) {
    if (rulesUsing(device, id).length === 0) {
      confirmRemoval(role, id);
    } else {
      setPendingRemoval({ role, id });
    }
  }

  // El aparato se encoge y se va antes de quitarlo del registro.
  function confirmRemoval(role: Role, id: string) {
    setPendingRemoval(null);
    exitItem(id, () => {
      // Al terminar la animación se parte del dispositivo más reciente (pudo cambiar mientras).
      const latest = latestDevice.current;
      update(role === "SENSOR" ? removeSensor(latest, id) : removeActuator(latest, id));
    });
  }

  function rename(role: Role, id: string, name: string) {
    onChange(role === "SENSOR" ? renameSensor(device, id, name) : renameActuator(device, id, name));
  }

  function continueToRules(target?: DeviceView) {
    if (device.crop.trim() === "") {
      setCropMissing(true);
      cropInput.current?.focus();
      return;
    }
    onDone(target);
  }

  useEffect(() => {
    if (!continueRef) return;
    continueRef.current = continueToRules;
    return () => {
      continueRef.current = null;
    };
  });

  const showCropError = cropMissing && device.crop.trim() === "";

  const sensorKinds: KindOption[] = SENSOR_KINDS.map((k) => ({
    id: k.id,
    label: k.label,
    available: canRegister(device, { role: "SENSOR", kind: k.id }),
    add: () => update(addSensor(device, k.id, suggestedName(device, "SENSOR", k.id))),
  }));

  const actuatorKinds: KindOption[] = ACTUATOR_KINDS.map((k) => ({
    id: k.id,
    label: k.label,
    available: canRegister(device, { role: "ACTUADOR" }),
    add: () => update(addActuator(device, k.id, suggestedName(device, "ACTUADOR", k.id))),
  }));

  function apparatusCard(role: Role, title: string, hint: string, kinds: KindOption[], items: AddedItem[]) {
    const isSensor = role === "SENSOR";
    const icons = isSensor ? SENSOR_KIND_ICONS : ACTUATOR_KIND_ICONS;
    const full = (kindId: string) => {
      if (!isSensor) return "Este dispositivo ya no tiene espacio para otro equipo.";
      return findSensorKind(kindId)?.mode === "I2C"
        ? "Cada dispositivo puede tener un solo sensor de este tipo."
        : "Este dispositivo ya no tiene espacio para otro sensor de este tipo.";
    };
    const headingId = `device-setup-${isSensor ? "sensors" : "actuators"}`;

    return (
      <section className="device-setup__card" aria-labelledby={headingId}>
        <div className="device-setup__card-head">
          <h2 id={headingId}>{title}</h2>
          <p className="device-setup__card-hint">{hint}</p>
        </div>

        <ul className="device-setup__kinds">
          {kinds.map((k) => {
            const Icon = icons[k.id] ?? CropIcon;
            const added = items.filter((item) => item.kind === k.id);
            return (
              <li key={k.id} className={`device-setup__kind${added.length > 0 ? " device-setup__kind--added" : ""}`}>
                <div className="device-setup__kind-row">
                  <span className="device-setup__kind-icon">
                    <Icon size={16} />
                  </span>
                  <span className="device-setup__kind-label" title={KIND_DESCRIPTIONS[k.id]}>
                    {k.label}
                  </span>
                  {added.length > 0 && <span className="device-setup__kind-count">{addedLabel(added.length)}</span>}
                  <button
                    className="device-setup__add"
                    disabled={!k.available}
                    title={k.available ? `Agregar ${k.label.toLowerCase()}` : full(k.id)}
                    aria-label={`Agregar ${k.label.toLowerCase()}`}
                    onClick={k.add}
                  >
                    <PlusIcon size={15} />
                    <span>Agregar</span>
                  </button>
                </div>

                {added.length > 0 && (
                  <ul className="device-setup__items">
                    {added.map((item) => {
                      const used = rulesUsing(device, item.id).length;
                      return (
                        <li
                          key={item.id}
                          className={`device-setup__item${leavingItems.has(item.id) ? " device-setup__item--leaving" : ""}`}
                        >
                          <input
                            type="text"
                            value={item.name}
                            aria-label={`Nombre del ${isSensor ? "sensor" : "equipo"} (${k.label})`}
                            onChange={(e) => rename(role, item.id, e.target.value)}
                            onBlur={(e) => {
                              if (e.target.value.trim() === "") rename(role, item.id, suggestedName(device, role, item.kind));
                            }}
                          />
                          <button
                            className="device-setup__remove"
                            onClick={() => requestRemoval(role, item.id)}
                            aria-label={`Quitar ${item.name}`}
                            title="Quitar"
                          >
                            <RemoveIcon size={16} />
                          </button>
                          {isSensor && kindHasVariants(item.kind) && (
                            <SensorVariantPicker
                              sensorName={item.name}
                              kind={item.kind}
                              value={item.variant}
                              onChange={(variant) => onChange(setSensorVariant(device, item.id, variant))}
                            />
                          )}
                          {pendingRemoval?.id === item.id && (
                            <div className="device-setup__confirm" role="alert">
                              <p>
                                También se {used === 1 ? "borrará 1 regla que lo usa" : `borrarán ${used} reglas que lo usan`}.
                              </p>
                              <div className="device-setup__confirm-actions">
                                <button className="device-setup__confirm-remove" onClick={() => confirmRemoval(role, item.id)}>
                                  Quitar de todos modos
                                </button>
                                <button onClick={() => setPendingRemoval(null)}>Cancelar</button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <div className="device-setup">
      <div className="device-setup__scroll">
        <div className="device-setup__top">
          <div className="device-setup__titles">
            <Breadcrumb current={creating ? "Crear dispositivo" : device.name.trim() || "Mi dispositivo"} onBack={onBack} />
            <div className="page-heading">
              {/* El mismo nombre que en la barra lateral, para que el agricultor sepa dónde está. */}
              <h1>Sensores y equipos</h1>
              <p>Cuéntanos qué deseas controlar y agrega los sensores y equipos que cuidarán de tu cultivo.</p>
            </div>
          </div>
          <SaveBadge status={saveStatus} />
        </div>

        <section className="device-setup__card device-setup__data" aria-labelledby="device-setup-data">
          <h2 id="device-setup-data">Datos del dispositivo</h2>
          <div className="device-setup__fields">
            <div className="device-setup__field">
              <label htmlFor="device-setup-name">Nombre del dispositivo</label>
              <input
                id="device-setup-name"
                type="text"
                value={device.name}
                placeholder="Mi dispositivo"
                aria-describedby="device-setup-name-help"
                onChange={(e) => onChange({ ...device, name: e.target.value })}
              />
              <span id="device-setup-name-help" className="device-setup__help">
                Así lo verás en tu lista de dispositivos.
              </span>
            </div>
            <div className="device-setup__field">
              <label htmlFor="device-setup-crop">Cultivo o proceso que se desea controlar</label>
              <input
                id="device-setup-crop"
                ref={cropInput}
                type="text"
                value={device.crop}
                placeholder="Escribe tu cultivo o proceso agrícola"
                aria-describedby="device-setup-crop-help"
                aria-invalid={showCropError}
                onChange={(e) => onChange({ ...device, crop: e.target.value })}
              />
              <span
                id="device-setup-crop-help"
                className={`device-setup__help${showCropError ? " device-setup__help--error" : ""}`}
              >
                {showCropError
                  ? "Escribe tu cultivo o proceso para continuar a tus reglas."
                  : "Ejemplos: caña de azúcar o invernadero de chile."}
              </span>
            </div>
          </div>
        </section>

        <div className="device-setup__columns">
          {apparatusCard("SENSOR", "Mis sensores", "Agrega lo que necesitas medir en tu cultivo.", sensorKinds, device.sensors)}
          {apparatusCard(
            "ACTUADOR",
            "Mis equipos",
            "Agrega los equipos que deseas activar o controlar.",
            actuatorKinds,
            device.actuators
          )}
        </div>
      </div>

      <footer className="device-setup__footer">
        <span className="device-setup__next-icon">{connected ? <RulesIcon size={20} /> : <ConnectIcon size={20} />}</span>
        <div className="device-setup__next-text">
          <strong>{connected ? "Después, dale vida a tu automatización" : "Después, conecta tu placa"}</strong>
          <span>
            {connected
              ? "Define condiciones para regar, activar equipos o recibir avisos."
              : "Te enseñamos dónde va cada cable de tus sensores y equipos."}
          </span>
        </div>
        <button className="device-setup__done" onClick={() => continueToRules()}>
          {connected ? "Continuar a mis reglas" : "Continuar a cómo conectar"} <ArrowIcon size={16} />
        </button>
      </footer>
    </div>
  );
}
