// Iconografía de la app: capa fina sobre lucide-react, para que ningún
// componente dependa directamente de la librería de íconos.
import {
  Sprout,
  Droplets,
  CloudDrizzle,
  Thermometer,
  Gauge,
  Waves,
  SlidersHorizontal,
  Bell,
  Plug,
  Timer,
  Trash2,
  Upload,
  Pencil,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  CircleCheck,
  TriangleAlert,
  Plus,
  Check,
  Download,
  Copy,
  PanelsTopLeft,
  Cable,
  Workflow,
  House,
  X,
  type LucideIcon,
  type LucideProps,
} from "lucide-react";

// Trazo más fino que el default de lucide (2px) para una línea más ligera.
function withThinStroke(BaseIcon: LucideIcon): LucideIcon {
  function Icon(props: LucideProps) {
    return <BaseIcon strokeWidth={1.5} absoluteStrokeWidth {...props} />;
  }
  return Icon as LucideIcon;
}

// --- Cultivo (texto libre: un solo icono genérico) ---
export const CropIcon = withThinStroke(Sprout);

// --- Acciones / actuadores ---
export const DropIcon = withThinStroke(Droplets);
export const ValveIcon = withThinStroke(Gauge);
export const PumpIcon = withThinStroke(Waves);
export const FlowIcon = withThinStroke(SlidersHorizontal);
export const AlarmIcon = withThinStroke(Bell);
export const PlugIcon = withThinStroke(Plug);
export const TimerIcon = withThinStroke(Timer);

// --- Sensores ---
export const RainIcon = withThinStroke(CloudDrizzle);
export const TemperatureIcon = withThinStroke(Thermometer);

// --- Interfaz ---
export const RemoveIcon = withThinStroke(Trash2);
export const EditIcon = withThinStroke(Pencil);
export const ArrowIcon = withThinStroke(ArrowRight);
export const BackIcon = withThinStroke(ArrowLeft);
export const ChevronIcon = withThinStroke(ChevronDown);
export const VerifiedIcon = withThinStroke(CircleCheck);
export const WarningIcon = withThinStroke(TriangleAlert);
export const PlusIcon = withThinStroke(Plus);
export const CheckIcon = withThinStroke(Check);
export const SaveIcon = withThinStroke(Download);
export const UploadIcon = withThinStroke(Upload);
export const CopyIcon = withThinStroke(Copy);
export const DevicesIcon = withThinStroke(PanelsTopLeft);
export const ConnectIcon = withThinStroke(Cable);
export const RulesIcon = withThinStroke(Workflow);
export const HomeIcon = withThinStroke(House);
export const CloseIcon = withThinStroke(X);

// Sol y luna del selector "Apariencia": dibujo propio del diseño de Figma (no
// son de lucide). El centro del sol y la luna se rellenan cuando su tema está
// elegido; el color viene de `currentColor`.
export function SunIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg width="23.8" height="23.8" viewBox="0 0 23.8 23.8" fill="none" aria-hidden="true">
      <path
        d="M19.9 11.9H22.9M17.5569 17.5569L19.6782 19.6782M11.9 19.9V22.9M6.24315 17.5569L4.12183 19.6782M3.9 11.9H0.9M6.24315 6.24315L4.12183 4.12183M11.9 3.9V0.9M17.5569 6.24315L19.6782 4.12183"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="11.9" cy="11.9" r="4.1" stroke="currentColor" strokeWidth="1.8" />
      {filled && <circle cx="11.9" cy="11.9" r="5" fill="currentColor" />}
    </svg>
  );
}

const MOON_PATH =
  "M11.4119 0.900019C3.41191 1.90002 -0.588086 8.90002 1.41191 14.9C3.41191 21.9 13.4119 22.9 18.4119 14.9C10.4119 13.9 7.41191 7.90002 11.4119 0.900019Z";

export function MoonIcon({ filled = false }: { filled?: boolean }) {
  return (
    <svg width="19.3119" height="21.4313" viewBox="0 0 19.3119 21.4313" fill="none" aria-hidden="true">
      <path d={MOON_PATH} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill={filled ? "currentColor" : "none"} />
    </svg>
  );
}

// Iconos por *tipo* de aparato (catalog.ts), no por id: los aparatos los
// registra el agricultor con nombre libre. Los mismos del diseño del formulario
// de creación del dispositivo.
export const SENSOR_KIND_ICONS: Record<string, LucideIcon> = {
  SOIL_MOISTURE: CropIcon,
  RAIN: RainIcon,
  TEMPERATURE: TemperatureIcon,
  AIR_HUMIDITY: DropIcon,
};

export const ACTUATOR_KIND_ICONS: Record<string, LucideIcon> = {
  PUMP: PumpIcon,
  VALVE: FlowIcon,
  ALARM: AlarmIcon,
  OTHER: PlugIcon,
};
