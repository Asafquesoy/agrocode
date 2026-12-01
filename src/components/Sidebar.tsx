import type { LucideIcon } from "lucide-react";
import { DevicesIcon, HomeIcon, MoonIcon, SunIcon } from "./Icons";
import { useTheme } from "./useTheme";
import "./Sidebar.css";

export type Section = "home" | "devices";

const GENERAL: { id: Section; label: string; Icon: LucideIcon }[] = [
  { id: "home", label: "Inicio", Icon: HomeIcon },
  { id: "devices", label: "Mis dispositivos", Icon: DevicesIcon },
];

// Barra lateral oscura de la app (componente "Lateral" de Figma): la marca,
// las secciones y, abajo, el selector de apariencia. Es igual en los dos temas.
export function Sidebar({ section, onNavigate }: { section: Section; onNavigate: (section: Section) => void }) {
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
