import { useMemo, useState, type ReactNode } from "react";
import type { BoardModel, Device, I2cPins, WiringMode } from "../compiler/device";
import {
  BOARDS,
  BOARD_MODELS,
  completeStep,
  isBootPin,
  pinKey,
  pinLabel,
  powerPin,
  reopenStep,
  setBoard,
  setWiringMode,
  stepPins,
  takenPins,
  whyNotPin,
  wiringStatus,
  type BoardPin,
  type ConnectStep,
} from "../compiler/wiring";
import { ArrowIcon, CheckIcon, ConnectIcon, PlugIcon, WarningIcon } from "../components/Icons";
import type { SaveStatus } from "./useAutosave";
import { Breadcrumb, SaveBadge } from "./PageHeader";
import { BoardViewer } from "./BoardViewer";
import { ConnectArt } from "./ConnectArt";
import type { BoardMark, BoardPick } from "./boardScene";
import "./ConnectGuide.css";

type Screen = "board" | "mode" | "step" | "done";

// Color de cada aparato (cable, dibujo y número), en orden.
const STEP_COLORS = ["--cg-c1", "--cg-c2", "--cg-c3", "--cg-c4", "--cg-c5"];
const colorVar = (i: number) => STEP_COLORS[i % STEP_COLORS.length];

// Pines que va eligiendo el agricultor en el paso actual (placa ya armada).
interface Picked {
  signal?: number;
  sda?: number;
  scl?: number;
}

// Nombre corto para la etiqueta del cable en el modelo.
function short(name: string): string {
  return name.length > 18 ? `${name.slice(0, 17)}…` : name;
}

function noteFor(step: ConnectStep): string {
  if (step.art === "PADDLE") return "Mete la paleta en la tierra hasta la raya blanca; la parte de arriba, con los pines, debe quedar fuera.";
  if (step.art === "MODULE") {
    if (step.variant === "PUNTAS") {
      return "Entierra las dos puntas. Van unidas con dos cables a un módulo pequeño: los pines que se conectan a la placa son los del módulo. DO no se usa.";
    }
    if (step.variant === "PLACA") {
      return "La placa con líneas va unida con dos cables a un módulo pequeño: los pines que se conectan a la placa son los del módulo. DO no se usa.";
    }
    return "Casi todos estos sensores traen un módulo pequeño con cuatro pines: conecta los del módulo. Si el tuyo dice AOUT en vez de AO, es lo mismo. DO no se usa.";
  }
  if (step.art === "AHT20") return "Este sensor mide la temperatura y la humedad del aire con los mismos cuatro cables.";
  return `${step.name} no va directo a la placa: se conecta a los tornillos COM y NO del relevador. La placa solo le da la orden.`;
}

function initialScreen(device: Device): Screen {
  const status = wiringStatus(device);
  if (!device.wiring) return "board";
  if (status.steps.length > 0 && status.complete) return "done";
  return status.done.size === 0 ? "mode" : "step";
}

// Cómo conectar (mejora 2 de MEJORAS.md): el agricultor elige su placa (30 o 38
// pines) y luego, aparato por aparato, la app le enseña dónde va cada cable
// (GUIDE) o él toca en el modelo dónde ya está (WIRED). Mientras falte algún
// paso no se puede compilar ni subir.
export function ConnectGuide({
  device,
  saveStatus,
  onChange,
  onBack,
  onSetup,
  onLater,
  onDone,
}: {
  device: Device;
  saveStatus: SaveStatus;
  onChange: (device: Device) => void;
  onBack: () => void;
  onSetup: () => void;
  onLater: () => void;
  onDone: () => void;
}) {
  const status = wiringStatus(device);
  const { steps } = status;
  const [screen, setScreen] = useState<Screen>(() => initialScreen(device));
  const [preview, setPreview] = useState<BoardModel>(device.wiring?.board ?? 30);
  const [stepIndex, setStepIndex] = useState(() => Math.max(0, steps.findIndex((s) => !status.done.has(s.id))));
  const [sub, setSub] = useState<0 | 1>(0); // AHT20: 0 = SDA, 1 = SCL
  const [picked, setPicked] = useState<Picked>(() => pickedFor(device, steps[stepIndexOrZero(steps, status.done)]));
  const [msg, setMsg] = useState<string | null>(null);

  const model: BoardModel = screen === "board" ? preview : (device.wiring?.board ?? preview);
  const board = BOARDS[model];
  const wired = device.wiring?.mode === "WIRED";
  const current: ConnectStep | undefined = steps[Math.min(stepIndex, steps.length - 1)];
  const currentIndex = current ? steps.indexOf(current) : -1;

  const keyOfGpio = (gpio: number | undefined) => {
    const pin = gpio === undefined ? undefined : board.pins.find((p) => p.gpio === gpio);
    return pin ? pinKey(pin) : undefined;
  };
  const label = (gpio: number) => pinLabel(model, gpio);
  const signalText = (step: ConnectStep, d: Device = device) => {
    const pins = stepPins(d, step);
    return typeof pins === "number" ? label(pins) : `${label(pins.sda)} · ${label(pins.scl)}`;
  };

  // --- Navegación ---

  function goStep(i: number, d: Device = device) {
    setStepIndex(i);
    setSub(0);
    setMsg(null);
    setPicked(pickedFor(d, wiringStatus(d).steps[i]));
    setScreen("step");
  }

  // Al terminar un paso: el siguiente pendiente (o el primero que falte) o el resumen.
  function afterStep(next: Device) {
    const st = wiringStatus(next);
    if (st.complete) return setScreen("done");
    const after = st.steps.findIndex((s, i) => i > currentIndex && !st.done.has(s.id));
    goStep(after >= 0 ? after : st.steps.findIndex((s) => !st.done.has(s.id)), next);
  }

  function confirmBoard() {
    const next = setBoard(device, preview);
    onChange(next);
    const st = wiringStatus(next);
    if (next.wiring!.confirmed.length === 0) setScreen("mode");
    else if (st.complete) setScreen("done");
    else goStep(st.steps.findIndex((s) => !st.done.has(s.id)), next);
  }

  function chooseMode(mode: WiringMode) {
    const next = setWiringMode(device, mode);
    onChange(next);
    goStep(0, next);
  }

  function changeBoard() {
    setPreview(model);
    setScreen("board");
  }

  function back() {
    if (wired && current?.role === "i2c" && sub === 1) {
      setSub(0);
      setMsg(null);
    } else if (currentIndex > 0) goStep(currentIndex - 1);
    else setScreen("mode");
  }

  function next() {
    if (!current) return;
    if (!wired) {
      const d = completeStep(device, current.id);
      onChange(d);
      afterStep(d);
      return;
    }
    if (current.role === "i2c" && sub === 0) {
      setSub(1);
      setMsg(null);
      return;
    }
    const pins: number | I2cPins = current.role === "i2c" ? { sda: picked.sda!, scl: picked.scl! } : picked.signal!;
    const d = completeStep(device, current.id, pins);
    onChange(d);
    afterStep(d);
  }

  function editFromSummary(i: number) {
    const d = reopenStep(device, steps[i].id);
    onChange(d);
    goStep(i, d);
  }

  // --- Elegir pines (placa ya armada) ---

  const taken = useMemo(() => {
    if (!current) return new Map<number, string>();
    const map = takenPins(device, current.id);
    if (current.role === "i2c") {
      if (sub === 1 && picked.sda !== undefined) map.set(picked.sda, `${current.name} (SDA)`);
      if (sub === 0 && picked.scl !== undefined) map.set(picked.scl, `${current.name} (SCL)`);
    }
    return map;
  }, [device, current, sub, picked]);

  const selected = current?.role === "i2c" ? (sub === 0 ? picked.sda : picked.scl) : picked.signal;
  const choosing = screen === "step" && wired && !!current;

  const canPick = (pin: BoardPin) => !!current && !whyNotPin(pin, current.role) && !(pin.gpio !== undefined && taken.has(pin.gpio));

  function pickPin(pin: BoardPin) {
    if (!choosing || !current) return;
    const bad = whyNotPin(pin, current.role);
    if (bad) return setMsg(`${pin.label}: ${bad}`);
    const user = pin.gpio !== undefined ? taken.get(pin.gpio) : undefined;
    if (user) return setMsg(`${pin.label} ya lo usa ${user}. En cada pin solo puede ir una cosa.`);
    setMsg(null);
    if (current.role === "i2c") setPicked((p) => (sub === 0 ? { ...p, sda: pin.gpio } : { ...p, scl: pin.gpio }));
    else setPicked({ signal: pin.gpio });
  }

  const pick: BoardPick | null = useMemo(() => {
    if (!choosing || !current) return null;
    return {
      canPick,
      tip: (pin) => {
        const bad = whyNotPin(pin, current.role);
        const user = pin.gpio !== undefined ? taken.get(pin.gpio) : undefined;
        return `${pin.label} · ${bad ?? (user ? `ya lo usa ${user}` : "sirve: tócalo para elegirlo")}`;
      },
      selectedKey: keyOfGpio(selected),
    };
    // canPick y keyOfGpio salen de `current`, `taken` y `model`.
  }, [choosing, current, taken, selected, model]);

  // --- Cables dibujados en la placa ---

  const marks = useMemo(() => {
    const out: BoardMark[] = [];
    if (!device.wiring || screen === "board" || screen === "mode") return out;
    const add = (gpio: number | undefined, i: number, text: string, strong: boolean) => {
      const key = keyOfGpio(gpio);
      if (key) out.push({ key, color: colorVar(i), text, strong });
    };
    steps.forEach((step, i) => {
      const isCurrent = screen === "step" && i === currentIndex;
      if (!status.done.has(step.id) && !isCurrent) return;
      const name = short(step.name);
      if (step.role === "i2c") {
        const pins = wired && isCurrent ? picked : (stepPins(device, step) as I2cPins);
        add(pins.sda, i, "AHT20 SDA", isCurrent);
        add(pins.scl, i, "AHT20 SCL", isCurrent);
      } else {
        add(wired && isCurrent ? picked.signal : (stepPins(device, step) as number), i, name, isCurrent);
      }
    });
    if (!wired && screen === "step" && current) {
      const vcc = powerPin(model, current.legs.some((l) => l.to === "5v") ? "5v" : "3v3");
      const gnd = powerPin(model, "gnd", vcc.side);
      out.push({ key: pinKey(vcc), color: "--cg-wire-power", text: "VCC", strong: true });
      out.push({ key: pinKey(gnd), color: "--cg-wire-ground", text: "GND", strong: true });
    }
    return out;
    // keyOfGpio depende de `board`, que sale de `model`.
  }, [device, screen, steps, status, currentIndex, wired, picked, model, current]);

  // --- Pantallas ---

  const deviceName = device.name.trim() || "Mi dispositivo";
  const title = screen === "step" && wired ? "Dinos dónde está cada cosa" : "Cómo conectar";
  const lead =
    screen === "board"
      ? "Primero dinos cómo es tu placa, para mostrarla igual."
      : screen === "mode"
        ? "¿Ya conectaste tus sensores y equipos a la placa?"
        : screen === "done"
          ? "Todo listo. Ahora arma tus reglas y pasa el programa a tu placa."
          : wired
            ? "Toca en el modelo el pin donde está cada cable."
            : "Sigue los pasos con la placa desconectada de la corriente.";

  // Cambiar entre "te enseñamos" y "tú marcas": nunca debe leerse como "ya terminé".
  const switchModeLabel = wired ? "Mejor enséñame dónde va cada cable" : "Márcalos tú en la placa";

  const changeBoardLink = (
    <button className="connect-guide__link" onClick={changeBoard}>
      Cambiar placa
    </button>
  );
  const caption =
    screen === "board" ? (
      <>Así se ve la de {BOARDS[preview].name}. Gírala para compararla con la tuya.</>
    ) : (
      <>
        Placa de {board.name}, con el USB hacia abajo. · {changeBoardLink}
      </>
    );

  let side: ReactNode;
  if (steps.length === 0) {
    side = (
      <section className="connect-guide__panel">
        <h2>Todavía no hay nada que conectar</h2>
        <p className="connect-guide__sub">Primero agrega los sensores y equipos de tu dispositivo.</p>
        <div className="connect-guide__actions">
          <button className="connect-guide__primary" onClick={onSetup}>
            Ir a sensores y equipos <ArrowIcon size={16} />
          </button>
        </div>
      </section>
    );
  } else if (screen === "board") {
    side = (
      <section className="connect-guide__panel">
        <h2>¿Cuál se parece a tu placa?</h2>
        <p className="connect-guide__sub">
          Cuenta los pines de un lado de tu ESP32: si son 15, es la de 30 pines; si son 19, es la de 38. Al elegir una opción, el
          modelo cambia.
        </p>
        <div className="connect-guide__options">
          {BOARD_MODELS.map((m) => (
            <button key={m} className="connect-guide__choice" aria-pressed={preview === m} onClick={() => setPreview(m)}>
              <span className="connect-guide__count">{m}</span>
              <span>
                <strong>{BOARDS[m].name}</strong>
                <span>{BOARDS[m].description}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="connect-guide__actions">
          <button className="connect-guide__primary" onClick={confirmBoard}>
            Sí, la mía es así <ArrowIcon size={16} />
          </button>
        </div>
      </section>
    );
  } else if (screen === "mode") {
    side = (
      <section className="connect-guide__panel">
        <h2>¿Cómo está tu placa?</h2>
        <p className="connect-guide__sub">Puedes cambiar de opción después.</p>
        <div className="connect-guide__options">
          <button className="connect-guide__choice connect-guide__choice--big" onClick={() => chooseMode("GUIDE")}>
            <span className="connect-guide__big-icon">
              <ConnectIcon size={28} />
            </span>
            <span>
              <strong>Todavía no conecto nada</strong>
              <span>Te enseñamos dónde va cada cable, uno por uno.</span>
            </span>
          </button>
          <button className="connect-guide__choice connect-guide__choice--big" onClick={() => chooseMode("WIRED")}>
            <span className="connect-guide__big-icon">
              <PlugIcon size={28} />
            </span>
            <span>
              <strong>Mi placa ya está armada</strong>
              <span>Tocas en el modelo dónde está conectado cada sensor y equipo.</span>
            </span>
          </button>
        </div>
        <p className="connect-guide__meta">
          Tu placa: {board.name} · {changeBoardLink}
        </p>
      </section>
    );
  } else if (screen === "done") {
    side = (
      <section className="connect-guide__panel">
        <div className="connect-guide__done-head">
          <span className="connect-guide__done-check">
            <CheckIcon size={22} />
          </span>
          <div>
            <h2>{wired ? "¡Listo! Ya sabemos dónde está cada cosa" : "¡Listo! Ya conectaste todo"}</h2>
            <p className="connect-guide__sub">
              {wired
                ? "Los cables de corriente (VCC) y de tierra (GND) pueden ir en cualquier pin de corriente y de tierra."
                : "Los cables de corriente (VCC) y de tierra (GND) quedan como te enseñamos en cada paso."}
            </p>
          </div>
        </div>
        <ul className="connect-guide__summary">
          {steps.map((step, i) => {
            const pins = stepPins(device, step);
            const what =
              typeof pins === "number"
                ? `${step.legs.find((l) => l.to === "signal")!.leg} → ${label(pins)}`
                : `SDA → ${label(pins.sda)} · SCL → ${label(pins.scl)}`;
            return (
              <li key={step.id}>
                <span className="connect-guide__badge" style={{ background: `var(${colorVar(i)})` }}>
                  {i + 1}
                </span>
                <span className="connect-guide__name">{step.name}</span>
                <span className="connect-guide__pin">{what}</span>
                <button onClick={() => editFromSummary(i)}>Cambiar</button>
              </li>
            );
          })}
        </ul>
        <div className="connect-guide__actions">
          <button className="connect-guide__primary" onClick={onDone}>
            Continuar a mis reglas <ArrowIcon size={16} />
          </button>
        </div>
        <p className="connect-guide__meta">
          {wired ? "" : "¿Pusiste los cables en otros pines? "}
          <button className="connect-guide__link" onClick={() => chooseMode(wired ? "GUIDE" : "WIRED")}>
            {switchModeLabel}
          </button>
        </p>
      </section>
    );
  } else if (current) {
    const color = `var(${colorVar(currentIndex)})`;
    const signalLeg = current.role === "i2c" ? (sub === 0 ? "SDA" : "SCL") : current.legs.find((l) => l.to === "signal")!.leg;
    const ready = !wired || selected !== undefined;
    side = (
      <>
        {/* La `key` hace que cada paso (y SDA → SCL) entre de lado al avanzar. */}
        <section className="connect-guide__panel connect-guide__step" key={`${currentIndex}-${sub}`}>
          <div className="connect-guide__step-head">
            <span className="connect-guide__eyebrow">
              Paso {currentIndex + 1} de {steps.length}
            </span>
            <button className="connect-guide__link" onClick={() => chooseMode(wired ? "GUIDE" : "WIRED")}>
              {wired ? "Mejor enséñame dónde va" : "¿Ya estaban puestos? Márcalos tú"}
            </button>
          </div>
          <h2 className="connect-guide__step-title">{current.name}</h2>
          <p className="connect-guide__sub">{current.what}</p>
          <div className="connect-guide__art">
            <ConnectArt step={current} color={color} highlight={wired && current.role === "i2c" ? (sub === 0 ? "sda" : "scl") : undefined} />
          </div>

          {!wired ? (
            <>
              <p className="connect-guide__question">Conecta cada pin a su lugar en la placa:</p>
              <ul className="connect-guide__wires">
                {current.legs.map((l) => {
                  const pins = stepPins(device, current);
                  const vcc = powerPin(model, current.legs.some((x) => x.to === "5v") ? "5v" : "3v3");
                  const gnd = powerPin(model, "gnd", vcc.side);
                  let to = "";
                  let why = "";
                  if (l.to === "signal") [to, why] = [label(pins as number), "la señal"];
                  else if (l.to === "sda") [to, why] = [label((pins as I2cPins).sda), "datos"];
                  else if (l.to === "scl") [to, why] = [label((pins as I2cPins).scl), "reloj"];
                  else if (l.to === "3v3" || l.to === "5v") [to, why] = [vcc.label, "corriente"];
                  else if (l.to === "gnd") [to, why] = [gnd.label, "tierra"];
                  const dot =
                    l.to === "off" ? "var(--cg-wire-off)" : l.to === "gnd" ? "var(--cg-wire-ground)" : l.to === "3v3" || l.to === "5v" ? "var(--cg-wire-power)" : color;
                  return (
                    <li key={l.leg} className={`connect-guide__wire${l.to === "off" ? " connect-guide__wire--off" : ""}`}>
                      <span className="connect-guide__dot" style={{ background: dot }} />
                      <span className="connect-guide__leg">{l.leg}</span>
                      <span aria-hidden="true">{l.to === "off" ? "—" : "→"}</span>
                      <span className="connect-guide__to">
                        {l.to === "off" ? <span className="connect-guide__why">no se conecta</span> : (
                          <>
                            {to} <span className="connect-guide__why">· {why}</span>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p className="connect-guide__question">
                ¿En qué pin de la placa está el cable del pin{" "}
                <span className="connect-guide__leg" style={{ color }}>
                  {signalLeg}
                </span>
                ?
              </p>
              <p className="connect-guide__sub">
                Tócalo en el modelo de la placa. Los pines con anillo verde sirven para {current.role === "output" ? "este equipo" : "este sensor"}.
              </p>
              {current.role === "i2c" && (
                <p className="connect-guide__sub">Este sensor tiene dos cables de datos: primero SDA y luego SCL ({sub + 1} de 2).</p>
              )}
              <div className={`connect-guide__chosen${selected !== undefined ? " connect-guide__chosen--ok" : ""}`} role="status">
                {selected !== undefined ? (
                  <>
                    Elegiste el pin <strong>{label(selected)}</strong> para {signalLeg}. Si te equivocaste, toca otro.
                  </>
                ) : (
                  "Todavía no tocas ningún pin."
                )}
              </div>
              {selected !== undefined && isBootPin(selected) && (
                <p className="connect-guide__msg connect-guide__msg--warn">
                  <WarningIcon size={16} /> Ese pin a veces estorba cuando la placa enciende o cuando subes el programa. Si no se puede subir,
                  desconecta ese cable mientras sube.
                </p>
              )}
              {msg && (
                <p className="connect-guide__msg connect-guide__msg--error" role="alert">
                  <WarningIcon size={16} /> {msg}
                </p>
              )}
              <label className="connect-guide__fallback">
                ¿No lo encuentras en el modelo? Elígelo aquí:
                <select
                  value={keyOfGpio(selected) ?? ""}
                  onChange={(e) => {
                    const pin = board.pins.find((p) => pinKey(p) === e.target.value);
                    if (pin) pickPin(pin);
                  }}
                >
                  <option value="">Pin…</option>
                  {board.pins.filter(canPick).map((p) => (
                    <option key={pinKey(p)} value={pinKey(p)}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          <p className="connect-guide__note">
            {wired ? "VCC y GND pueden ir en cualquier pin de corriente y de tierra: no hace falta marcarlos." : noteFor(current)}
          </p>

          <div className="connect-guide__actions connect-guide__actions--sticky">
            <button onClick={back}>Atrás</button>
            <button className="connect-guide__primary" onClick={next} disabled={!ready}>
              {!wired ? "Ya lo conecté" : current.role === "i2c" && sub === 0 ? "Ahora SCL" : "Siguiente"} <ArrowIcon size={16} />
            </button>
          </div>
        </section>

        <aside className="connect-guide__panel connect-guide__list" aria-labelledby="connect-guide-list">
          <h3 id="connect-guide-list">Tus sensores y equipos</h3>
          <div className="connect-guide__progress" aria-hidden="true">
            <span style={{ width: `${Math.round((status.done.size / steps.length) * 100)}%` }} />
          </div>
          <p className="connect-guide__sub">
            {status.done.size} de {steps.length} {wired ? "marcados" : "conectados"}
          </p>
          <ol>
            {steps.map((step, i) => {
              const done = status.done.has(step.id);
              const isCurrent = i === currentIndex;
              return (
                <li key={step.id}>
                  <button className={`connect-guide__item${isCurrent ? " connect-guide__item--current" : ""}`} onClick={() => goStep(i)}>
                    <span
                      className={`connect-guide__badge${done || isCurrent ? "" : " connect-guide__badge--pending"}`}
                      style={done || isCurrent ? { background: `var(${colorVar(i)})` } : undefined}
                    >
                      {done ? <CheckIcon size={14} /> : i + 1}
                    </span>
                    <span className="connect-guide__name">{step.name}</span>
                    <span className="connect-guide__pin">{done ? signalText(step) : ""}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
      </>
    );
  }

  return (
    <div className="connect-guide">
      <div className="connect-guide__top">
        <div className="connect-guide__titles">
          <Breadcrumb current={deviceName} onBack={onBack} />
          <div className="page-heading">
            <h1>{title}</h1>
            <p>{lead}</p>
          </div>
        </div>
        <SaveBadge status={saveStatus} />
        {screen !== "done" && steps.length > 0 && (
          <button className="connect-guide__later" onClick={onLater}>
            Lo haré después
          </button>
        )}
      </div>

      <div className={`connect-guide__work connect-guide__work--${screen === "step" ? "step" : "single"}`}>
        <BoardViewer model={model} marks={marks} pick={pick} onPick={pickPin} caption={caption} />
        <div className="connect-guide__side">{side}</div>
      </div>
    </div>
  );
}

function stepIndexOrZero(steps: ConnectStep[], done: Set<string>): number {
  return Math.max(0, steps.findIndex((s) => !done.has(s.id)));
}

// Con la placa armada, un paso que ya estaba listo muestra su pin elegido; uno
// pendiente empieza sin elegir (la app no sabe dónde está el cable).
function pickedFor(device: Device, step: ConnectStep | undefined): Picked {
  if (!step || device.wiring?.mode !== "WIRED" || !device.wiring.confirmed.includes(step.id)) return {};
  const pins = stepPins(device, step);
  return typeof pins === "number" ? { signal: pins } : { sda: pins.sda, scl: pins.scl };
}
