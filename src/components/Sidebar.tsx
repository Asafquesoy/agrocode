import type { LucideIcon } from "lucide-react";
import { DevicesIcon, FlowIcon, HomeIcon, MoonIcon, RulesIcon, SunIcon } from "./Icons";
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
        <p className="sidebar__appearance-label" id="sidebar-appearance">
          Apariencia
        </p>
        <div className="sidebar__themes" role="group" aria-labelledby="sidebar-appearance">
          <button
            className="sidebar__theme"
            aria-label="Tema claro"
            title="Tema claro"
            aria-pressed={theme === "light"}
            onClick={() => setTheme("light")}
          >
            <SunIcon filled={theme === "light"} />
          </button>
          <button
            className="sidebar__theme"
            aria-label="Tema oscuro"
            title="Tema oscuro"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            <MoonIcon filled={theme === "dark"} />
          </button>
        </div>
      </div>
    </aside>
  );
}

export type DeviceView = "SETUP" | "RULES";

// Grupo "Dispositivo abierto": el nombre y el cultivo del dispositivo y sus dos
// pantallas. Lo pinta RecipeEditor (con un portal) porque es quien conoce el
// dispositivo en vivo y decide si se puede pasar a las reglas.
export function SidebarDevice({
  name,
  crop,
  view,
  onSelect,
}: {
  name: string;
  crop: string;
  view: DeviceView;
  onSelect: (view: DeviceView) => void;
}) {
  const items: { id: DeviceView; label: string; Icon: LucideIcon }[] = [
    { id: "SETUP", label: "Sensores y equipos", Icon: FlowIcon },
    { id: "RULES", label: "Reglas y código", Icon: RulesIcon },
  ];
  return (
    <nav className="sidebar__nav sidebar__device" aria-label="Dispositivo abierto">
      <p className="sidebar__label sidebar__label--group">Dispositivo abierto</p>
      <div className="sidebar__device-card">
        <span className="sidebar__device-name">{name.trim() || "Mi dispositivo"}</span>
        <span className="sidebar__device-crop">{crop.trim() || "Sin cultivo todavía"}</span>
      </div>
      {items.map(({ id, label, Icon }) => (
        <button
          key={id}
          className="sidebar__item"
          aria-current={view === id ? "page" : undefined}
          onClick={() => onSelect(id)}
        >
          <Icon size={18} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
