import type { LucideIcon } from "lucide-react";
import { CheckIcon, DevicesIcon, HomeIcon, MoonIcon, SunIcon } from "./Icons";
import { useInsideView } from "./useInsideView";
import { useTheme } from "./useTheme";
import "./Sidebar.css";

export type Section = "home" | "devices";

const GENERAL: { id: Section; label: string; Icon: LucideIcon }[] = [
  { id: "home", label: "Inicio", Icon: HomeIcon },
  { id: "devices", label: "Mis dispositivos", Icon: DevicesIcon },
];

// Barra lateral oscura de la app (componente "Lateral" de Figma): la marca,
// las secciones y, abajo, el selector de apariencia. Es igual en los dos temas.
// Con un dispositivo abierto ninguna sección general queda marcada (`section`
// null) y el editor pinta su grupo "Dispositivo abierto" en `deviceSlot`.
export function Sidebar({
  section,
  onNavigate,
  deviceSlot,
}: {
  section: Section | null;
  onNavigate: (section: Section) => void;
  deviceSlot?: (el: HTMLDivElement | null) => void;
}) {
  const [theme, setTheme] = useTheme();
  const [inside, setInside] = useInsideView();

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">
        <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="sidebar__logo" />
        <span className="sidebar__wordmark">Agrocode</span>
      </div>

      <nav className="sidebar__nav" aria-label="Secciones">
        <p className="sidebar__label">General</p>
        {GENERAL.map(({ id, label, Icon }) => (
          <button
            key={id}
            className="sidebar__item"
            aria-current={section === id ? "page" : undefined}
            onClick={() => onNavigate(id)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div ref={deviceSlot} />

      <div className="sidebar__appearance">
        <p className="sidebar__label" id="sidebar-appearance">
          Apariencia
        </p>
        {/* Interruptor tipo píldora: la perilla lima se desliza hacia el tema elegido. */}
        <div className="sidebar__themes" data-active={theme} role="group" aria-labelledby="sidebar-appearance">
          <span className="sidebar__theme-thumb" aria-hidden="true" />
          <button
            className="sidebar__theme sidebar__theme--light"
            title="Tema claro"
            aria-pressed={theme === "light"}
            onClick={() => setTheme("light")}
          >
            <SunIcon filled={theme === "light"} />
            <span>Claro</span>
          </button>
          <button
            className="sidebar__theme sidebar__theme--dark"
            title="Tema oscuro"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            <MoonIcon filled={theme === "dark"} />
            <span>Oscuro</span>
          </button>
        </div>
        {/* Para el docente o el equipo: muestra las fases del compilador en el panel del código. */}
        <button
          className="sidebar__inside"
          role="switch"
          aria-checked={inside}
          title="Muestra el lenguaje, el análisis de tipos, el código intermedio y «Escribir» junto al C++"
          onClick={() => setInside(!inside)}
        >
          <span className="sidebar__inside-text">Ver cómo funciona por dentro</span>
          <span className="sidebar__inside-track" aria-hidden="true">
            <span className="sidebar__inside-knob" />
          </span>
        </button>
      </div>
    </aside>
  );
}

export type DeviceView = "SETUP" | "CONNECT" | "RULES";

// Pasos del grupo "Dispositivo abierto". "Subir a la placa" no es otra
// pantalla: lleva a las reglas y señala el pie donde está el botón de subir.
export type DeviceStepTarget = DeviceView | "UPLOAD";

export interface StepsDone {
  SETUP: boolean;
  CONNECT: boolean;
  RULES: boolean;
  UPLOAD: boolean; // ya se puede subir (no sabemos si ya se subió)
}

// Grupo "Dispositivo abierto": el nombre y el cultivo del dispositivo y sus
// pasos numerados, con palomita los terminados, para que el agricultor sepa
// dónde va y qué sigue. Lo pinta RecipeEditor (con un portal) porque es quien
// conoce el dispositivo en vivo y decide si se puede salir de "Sensores y equipos".
export function SidebarDevice({
  name,
  crop,
  view,
  done,
  onSelect,
}: {
  name: string;
  crop: string;
  view: DeviceView;
  done: StepsDone;
  onSelect: (target: DeviceStepTarget) => void;
}) {
  const items: { id: DeviceStepTarget; label: string; pending: string }[] = [
    { id: "SETUP", label: "Sensores y equipos", pending: "Falta tu cultivo, un sensor y un equipo" },
    { id: "CONNECT", label: "Cómo conectar", pending: "Falta conectar" },
    { id: "RULES", label: "Reglas y código", pending: "Falta al menos una regla sin errores" },
    { id: "UPLOAD", label: "Subir a la placa", pending: "Termina los pasos anteriores" },
  ];
  // El primer paso sin terminar es "el que sigue".
  const next = items.find((item) => !done[item.id])?.id;
  return (
    <nav className="sidebar__nav sidebar__device" aria-label="Dispositivo abierto">
      <p className="sidebar__label sidebar__label--group">Dispositivo abierto</p>
      <div className="sidebar__device-card">
        <span className="sidebar__device-name">{name.trim() || "Mi dispositivo"}</span>
        <span className="sidebar__device-crop">{crop.trim() || "Sin cultivo todavía"}</span>
      </div>
      <ol className="sidebar__steps">
        {items.map(({ id, label, pending }, i) => {
          const isDone = done[id];
          const state = isDone ? "done" : id === next ? "next" : "todo";
          const hint = id === "UPLOAD" && isDone ? "Ya puedes subir el programa" : isDone ? "Listo" : pending;
          return (
            <li key={id}>
              <button
                className={`sidebar__item sidebar__step sidebar__step--${state}${id === "UPLOAD" ? " sidebar__step--upload" : ""}`}
                aria-current={view === id ? "page" : undefined}
                title={hint}
                onClick={() => onSelect(id)}
              >
                <span className="sidebar__step-badge" aria-hidden="true">
                  {isDone && id !== "UPLOAD" ? <CheckIcon size={13} /> : i + 1}
                </span>
                <span>{label}</span>
                <span className="sidebar__sr">{`, paso ${i + 1}: ${hint}`}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
