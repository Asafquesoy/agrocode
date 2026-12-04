import { useEffect, useState, type ReactNode } from "react";
import type { Device } from "../compiler/device";
import type { StoredDevice } from "../compiler/deviceFile";
import { wiringStatus } from "../compiler/wiring";
import { detectarPlacas, type Placa } from "../components/compileEngine";
import { useToolsReady } from "../components/useCompileOperation";
import { ArrowIcon, CheckIcon, CropIcon, PlugIcon, PlusIcon } from "../components/Icons";
import type { StoredEntry } from "../storage/deviceStore";
import { deviceProgress, progressLabel, type DeviceProgress } from "./progress";
import { count, timeAgo } from "./format";
import "./HomeWelcome.css";

const BOARD_POLL_MS = 3000;

// Los mismos cuatro pasos, con los mismos nombres, que la barra lateral de un dispositivo abierto.
const STEP_NAMES = ["Sensores y equipos", "Cómo conectar", "Reglas y código", "Subir a la placa"];

function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

// "A, B y C".
function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

// Qué le falta al dispositivo, dicho en concreto, y el botón que lo resuelve.
function nextAction(device: Device, p: DeviceProgress): { title: string; button: string } {
  if (!p.setup) {
    if (device.crop.trim() === "") return { title: "Falta decirnos qué cultivas", button: "Continuar: Sensores y equipos" };
    return { title: "Agrega al menos un sensor y un equipo", button: "Continuar: Sensores y equipos" };
  }
  if (!p.connect) {
    const st = wiringStatus(device);
    if (st.board === null) return { title: "Falta decirnos cómo es tu placa", button: "Continuar: Cómo conectar" };
    const missing = st.steps.filter((s) => !st.done.has(s.id)).map((s) => s.name);
    const verb = device.wiring?.mode === "WIRED" ? "marcar dónde está" : "conectar";
    return { title: `Te falta ${verb}: ${joinNames(missing)}`, button: "Continuar: Cómo conectar" };
  }
  if (!p.rules) {
    if (device.rules.length === 0) return { title: "Todavía no tiene reglas", button: "Continuar: Reglas y código" };
    return { title: "Una regla tiene un problema", button: "Revisar mis reglas" };
  }
  return { title: "Todo listo para subir el programa a tu placa", button: "Abrir y subir" };
}

function stepsOf(p: DeviceProgress): boolean[] {
  return [p.setup, p.connect, p.rules, p.ready];
}

// ¿Hay un ESP32 conectado por USB? Usa la misma detección que el pie de subir
// (solo existe en la app de escritorio y una vez descargadas las herramientas).
function useConnectedBoards(): { state: "unavailable" | "checking" | "no-tools" | "ok"; boards: Placa[] } {
  const { available, ready } = useToolsReady();
  const [boards, setBoards] = useState<Placa[]>([]);
  useEffect(() => {
    if (!available || !ready) return;
    let cancelled = false;
    const poll = () =>
      detectarPlacas()
        .then((found) => !cancelled && setBoards((prev) => (JSON.stringify(prev) === JSON.stringify(found) ? prev : found)))
        .catch(() => !cancelled && setBoards([]));
    poll();
    const timer = setInterval(poll, BOARD_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [available, ready]);
  if (!available) return { state: "unavailable", boards };
  if (ready === null) return { state: "checking", boards };
  if (!ready) return { state: "no-tools", boards };
  return { state: "ok", boards };
}

function BoardCard() {
  const { state, boards } = useConnectedBoards();
  let tone: "ok" | "warn" | "idle" = "idle";
  let title: string;
  let text: string;
  if (state === "unavailable") {
    title = "Solo en la app de escritorio";
    text = "Ahí te diremos si tu ESP32 está conectado por el cable USB.";
  } else if (state === "checking") {
    title = "Buscando tu placa…";
    text = "Un momento.";
  } else if (state === "no-tools") {
    title = "Sin revisar todavía";
    text = "La primera vez que subas un programa se descargan las herramientas; desde entonces aquí verás si tu placa está conectada.";
  } else if (boards.length === 0) {
    title = "No hay placa conectada";
    text = "Conecta el ESP32 con el cable USB cuando quieras subirle un programa.";
  } else if (boards.length === 1) {
    tone = "ok";
    title = "ESP32 conectado";
    text = "Por el cable USB. Ya puedes subirle un programa.";
  } else {
    tone = "warn";
    title = `Hay ${boards.length} placas conectadas`;
    text = "Deja conectada solo la que quieres programar.";
  }
  return (
    <section className="home-welcome__card" aria-labelledby="home-welcome-board">
      <h2 id="home-welcome-board">Tu placa</h2>
      <div className={`home-welcome__board home-welcome__board--${tone}`} role="status">
        <span className="home-welcome__board-icon" aria-hidden="true">
          <ChipDrawing />
        </span>
        <div>
          <p className="home-welcome__board-title">
            {tone !== "idle" && <span className="home-welcome__dot" />}
            {title}
          </p>
          <p className="home-welcome__board-text">{text}</p>
        </div>
      </div>
    </section>
  );
}

function ChipDrawing() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect width="16" height="16" x="4" y="4" rx="2" />
      <rect width="6" height="6" x="9" y="9" rx="1" />
      <path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2" />
    </svg>
  );
}

const TIPS: { icon: ReactNode; text: ReactNode }[] = [
  {
    icon: <PlugIcon size={16} />,
    text: (
      <>
        Usa un cable USB <strong>de datos</strong>: uno que solo carga no deja subir el programa.
      </>
    ),
  },
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    ),
    text: (
      <>
        Ubica el botón <strong>BOOT</strong> de la placa: a veces hay que dejarlo presionado al subir.
      </>
    ),
  },
  {
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <rect width="20" height="12" x="2" y="6" rx="6" />
        <circle cx="16" cy="12" r="2" />
      </svg>
    ),
    text: (
      <>
        La bomba y la válvula van al <strong>relevador</strong>, nunca directo a la placa.
      </>
    ),
  },
];

function TipsCard() {
  return (
    <section className="home-welcome__card" aria-labelledby="home-welcome-tips">
      <h2 id="home-welcome-tips">Antes de subir el programa</h2>
      <ul className="home-welcome__tips">
        {TIPS.map((tip, i) => (
          <li key={i}>
            <span className="home-welcome__tip-icon" aria-hidden="true">
              {tip.icon}
            </span>
            <span>{tip.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProgressTrack({ steps, small = false }: { steps: boolean[]; small?: boolean }) {
  const next = steps.findIndex((done) => !done);
  return (
    <span className={`home-welcome__track${small ? " home-welcome__track--small" : ""}`} aria-hidden="true">
      {steps.map((done, i) => (
        <span key={i} className={done ? "done" : i === next ? "next" : ""} />
      ))}
    </span>
  );
}

// --- De regreso: "Continúa donde te quedaste" ---

function Returning({
  entries,
  onOpen,
  onCreate,
  onShowAll,
}: {
  entries: StoredEntry[];
  onOpen: (stored: StoredDevice) => void;
  onCreate: () => void;
  onShowAll: () => void;
}) {
  // La lista llega ordenada por la última edición: el primero sano es "donde te quedaste".
  const ok = entries.flatMap((e) => (e.ok ? [e.stored] : []));
  const recent = ok[0];
  const others = ok.slice(1, 3);
  const total = entries.length;

  return (
    <div className="home-welcome">
      <div className="home-welcome__top">
        <div className="home-welcome__heading">
          <h1>{greeting()}</h1>
          <p>
            Tienes {count(total, "dispositivo", "dispositivos")}.{recent && " El de arriba es el último que tocaste."}
          </p>
        </div>
        <button className="device-home__secondary device-home__new--compact" onClick={onCreate}>
          <PlusIcon size={16} /> Nuevo dispositivo
        </button>
      </div>

      <div className="home-welcome__grid">
        <div className="home-welcome__main">
          {recent && <ContinueCard stored={recent} onOpen={onOpen} />}

          <section className="home-welcome__others" aria-labelledby="home-welcome-others">
            <div className="home-welcome__others-head">
              <h2 id="home-welcome-others">{recent ? "Tus otros dispositivos" : "Tus dispositivos"}</h2>
              <button className="home-welcome__link" onClick={onShowAll}>
                Ver todos
              </button>
            </div>
            <ul className="home-welcome__mini-list">
              {others.map((stored) => {
                const p = deviceProgress(stored.device);
                return (
                  <li key={stored.id}>
                    <button className="home-welcome__mini" onClick={() => onOpen(stored)}>
                      <span className="home-welcome__mini-name">{stored.device.name.trim() || "Mi dispositivo"}</span>
                      <span className="home-welcome__mini-crop">{stored.device.crop.trim() || "Sin cultivo todavía"}</span>
                      <span className="home-welcome__mini-foot">
                        <ProgressTrack steps={stepsOf(p)} small />
                        <span className={`home-welcome__chip home-welcome__chip--${p.ready ? "ready" : "pending"}`}>{progressLabel(p)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
              <li>
                <button className="home-welcome__mini home-welcome__mini--add" onClick={onCreate}>
                  <PlusIcon size={20} />
                  Nuevo dispositivo
                </button>
              </li>
            </ul>
          </section>
        </div>

        <div className="home-welcome__side">
          <BoardCard />
          <TipsCard />
        </div>
      </div>
    </div>
  );
}

function ContinueCard({ stored, onOpen }: { stored: StoredDevice; onOpen: (stored: StoredDevice) => void }) {
  const { device } = stored;
  const p = deviceProgress(device);
  const steps = stepsOf(p);
  const next = steps.findIndex((done) => !done);
  const action = nextAction(device, p);
  return (
    <section className="home-welcome__continue" aria-labelledby="home-welcome-continue">
      <div className="home-welcome__continue-head">
        <span className="home-welcome__badge" aria-hidden="true">
          <CropIcon size={24} />
        </span>
        <div className="home-welcome__continue-titles">
          <p className="home-welcome__eyebrow">Continúa donde te quedaste</p>
          <h2 id="home-welcome-continue">
            {device.name.trim() || "Mi dispositivo"}
            {device.crop.trim() && <span className="home-welcome__crop"> · {device.crop.trim()}</span>}
          </h2>
        </div>
        <span className="home-welcome__ago">{timeAgo(stored.updatedAt)}</span>
      </div>

      <ol className="home-welcome__steps">
        {STEP_NAMES.map((name, i) => {
          const state = steps[i] ? "done" : i === next ? "next" : "todo";
          return (
            <li key={name} className={`home-welcome__step home-welcome__step--${state}`}>
              <span className="home-welcome__step-bar" />
              <span className="home-welcome__step-label">
                <span className="home-welcome__step-badge" aria-hidden="true">
                  {steps[i] && i < 3 ? <CheckIcon size={12} /> : i + 1}
                </span>
                {name}
                <span className="home-welcome__sr">{steps[i] ? " (listo)" : i === next ? " (sigue)" : ""}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="home-welcome__next">
        <div className="home-welcome__next-text">
          <p className="home-welcome__next-title">{action.title}</p>
          <p className="home-welcome__next-sub">
            {count(device.sensors.length, "sensor", "sensores")} · {count(device.actuators.length, "equipo", "equipos")} ·{" "}
            {count(device.rules.length, "regla", "reglas")}
          </p>
        </div>
        <button className="device-home__new home-welcome__cta" onClick={() => onOpen(stored)}>
          {action.button} <ArrowIcon size={18} />
        </button>
      </div>
    </section>
  );
}

// --- Primera vez: sin dispositivos ---

const NEEDS: { name: string; text: string; art: ReactNode }[] = [
  {
    name: "Placa ESP32",
    text: "De 30 o de 38 pines.",
    art: (
      <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
        <rect x="14" y="6" width="60" height="52" rx="4" fill="#1d2a33" />
        <rect x="30" y="10" width="28" height="22" rx="2" fill="#d9dee0" />
        <rect x="38" y="50" width="12" height="10" rx="2" fill="#c7ccd0" />
        <g fill="#c9a54a">
          {[14, 20, 26, 32, 38, 44].map((y) => (
            <circle key={`l${y}`} cx="19" cy={y} r="1.6" />
          ))}
          {[14, 20, 26, 32, 38, 44].map((y) => (
            <circle key={`r${y}`} cx="69" cy={y} r="1.6" />
          ))}
        </g>
      </svg>
    ),
  },
  {
    name: "Cable USB de datos",
    text: "No uno que solo carga.",
    art: (
      <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
        <path d="M20 32c0-14 16-14 24 0s24 14 24 0" stroke="#3b463f" strokeWidth="4" strokeLinecap="round" />
        <rect x="6" y="26" width="16" height="12" rx="2" fill="#66736b" />
        <rect x="66" y="26" width="16" height="12" rx="2" fill="#66736b" />
        <rect x="2" y="29" width="5" height="6" rx="1" fill="#b9c1bb" />
        <rect x="81" y="29" width="5" height="6" rx="1" fill="#b9c1bb" />
      </svg>
    ),
  },
  {
    name: "Tus sensores",
    text: "Suelo, lluvia o temperatura.",
    art: (
      <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
        <path d="M24 6h16v34l-8 12-8-12z" fill="#1d2a33" />
        <rect x="28" y="10" width="8" height="6" rx="1" fill="#d9dee0" />
        <path d="M26 30h12" stroke="#ffffff" strokeWidth="1.2" strokeDasharray="2 2" />
        <rect x="50" y="18" width="30" height="20" rx="3" fill="#2f6fb5" />
        <path d="M54 24h22M54 30h22" stroke="#c9a54a" strokeWidth="1.6" />
      </svg>
    ),
  },
  {
    name: "Relevador",
    text: "Para encender la bomba o la válvula.",
    art: (
      <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
        <rect x="10" y="14" width="52" height="36" rx="3" fill="#1d2a33" />
        <rect x="20" y="20" width="26" height="24" rx="2" fill="#2f6fb5" />
        <rect x="62" y="20" width="16" height="24" rx="2" fill="#2e8b57" />
        <circle cx="70" cy="26" r="2.5" fill="#b9c1bb" />
        <circle cx="70" cy="32" r="2.5" fill="#b9c1bb" />
        <circle cx="70" cy="38" r="2.5" fill="#b9c1bb" />
        <path d="M18 50v8M26 50v8M34 50v8" stroke="#c9a54a" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Bomba o válvula",
    text: "Lo que la placa va a encender.",
    art: (
      <svg width="88" height="64" viewBox="0 0 88 64" fill="none" aria-hidden="true">
        <rect x="12" y="22" width="34" height="28" rx="6" fill="#66736b" />
        <circle cx="29" cy="36" r="8" fill="#b9c1bb" />
        <path d="M46 30h24v-10" stroke="#3b463f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M70 30c0 6 0 10-2 14M76 34c-1 5-1 9-3 12" stroke="#2f6fb5" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
];

const FIRST_STEPS = [
  { title: "Sensores y equipos", text: "Qué cultivas, qué mides y qué se enciende." },
  { title: "Cómo conectar", text: "Cable por cable, con la placa en 3D." },
  { title: "Reglas y código", text: "«Si la tierra está seca, enciende la bomba»." },
  { title: "Subir a la placa", text: "Por el cable USB. Después trabaja sola, sin internet." },
];

function FirstTime({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="home-welcome">
      <section className="home-welcome__intro" aria-labelledby="home-welcome-intro">
        <div className="home-welcome__intro-top">
          <div className="home-welcome__intro-text">
            <p className="home-welcome__intro-eyebrow">Bienvenido a Agrocode</p>
            <h1 id="home-welcome-intro">
              Tu placa riega sola.
              <br />
              Tú solo le dices cuándo.
            </h1>
            <p>
              Sin escribir código: eliges tus sensores, te enseñamos a conectarlos y armas reglas con un asistente. Todo se
              guarda solo, puedes dejarlo a medias.
            </p>
          </div>
          <button className="device-home__new home-welcome__intro-cta" onClick={onCreate}>
            <PlusIcon size={18} /> Crear mi primer dispositivo
          </button>
        </div>
        <ol className="home-welcome__timeline">
          {FIRST_STEPS.map((step, i) => (
            <li key={step.title}>
              <span className="home-welcome__timeline-top">
                <span className={`home-welcome__timeline-num${i === 0 ? " home-welcome__timeline-num--first" : ""}`}>{i + 1}</span>
                {i < FIRST_STEPS.length - 1 && <span className="home-welcome__timeline-line" />}
              </span>
              <strong>{step.title}</strong>
              <span>{step.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="home-welcome__needs" aria-labelledby="home-welcome-needs">
        <div className="home-welcome__others-head">
          <h2 id="home-welcome-needs">Lo que vas a necesitar</h2>
          <p>¿Te falta algo? Puedes empezar igual y conectar después.</p>
        </div>
        <ul className="home-welcome__needs-list">
          {NEEDS.map((need) => (
            <li key={need.name}>
              <span className="home-welcome__need-art">{need.art}</span>
              <span className="home-welcome__need-name">{need.name}</span>
              <span className="home-welcome__need-text">{need.text}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// Inicio: la primera vez (sin dispositivos) explica los pasos y qué piezas
// hacen falta; de regreso, lleva directo al dispositivo que quedó a medias,
// dice si la placa está conectada y recuerda lo básico antes de subir.
export function HomeWelcome({
  entries,
  onOpen,
  onCreate,
  onShowAll,
}: {
  entries: StoredEntry[];
  onOpen: (stored: StoredDevice) => void;
  onCreate: () => void;
  onShowAll: () => void;
}) {
  if (entries.length === 0) return <FirstTime onCreate={onCreate} />;
  return <Returning entries={entries} onOpen={onOpen} onCreate={onCreate} onShowAll={onShowAll} />;
}
