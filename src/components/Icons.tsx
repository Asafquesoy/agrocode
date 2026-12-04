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
  CodeXml,
  PanelRightClose,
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
export const CodeIcon = withThinStroke(CodeXml);
export const HidePanelIcon = withThinStroke(PanelRightClose);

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

// Dibujos de las variantes de sensor de suelo y de lluvia (catalog.ts), para
// que el agricultor reconozca el suyo sin saber el modelo. Dibujo propio con
// `currentColor`, en el mismo trazo fino que los demás iconos.
function SensorDrawing({ size, children }: { size: number; children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// Dos puntas de metal: una plaquita con dos patas que se entierran.
export function ProbeSensorIcon({ size = 40 }: { size?: number }) {
  return (
    <SensorDrawing size={size}>
      <rect x="9" y="3" width="22" height="10" rx="2" />
      <path d="M15 6.5v3M20 6.5v3M25 6.5v3" />
      <path d="M12 13v17l2 5 2-5V13" />
      <path d="M24 13v17l2 5 2-5V13" />
    </SensorDrawing>
  );
}

// Paleta plana: una sola pieza lisa con la punta en bisel.
export function PaddleSensorIcon({ size = 40 }: { size?: number }) {
  return (
    <SensorDrawing size={size}>
      <path d="M13 3h14a2 2 0 0 1 2 2v26l-9 6-9-6V5a2 2 0 0 1 2-2z" />
      <rect x="16" y="7" width="8" height="6" rx="1" />
      <path d="M15 20h10" />
    </SensorDrawing>
  );
}

// Placa con líneas: muchas pistas de metal entrelazadas, como un peine.
export function PlateSensorIcon({ size = 40 }: { size?: number }) {
  return (
    <SensorDrawing size={size}>
      <rect x="4" y="6" width="32" height="28" rx="2" />
      <path d="M9 11v18M9 11h20M9 20h20M9 29h20" />
      <path d="M31 15.5v9M31 15.5H13M31 24.5H13" />
    </SensorDrawing>
  );
}

export function UnknownSensorIcon({ size = 40 }: { size?: number }) {
  return (
    <SensorDrawing size={size}>
      <circle cx="20" cy="20" r="15" />
      <path d="M15.5 15.5a4.5 4.5 0 1 1 6.3 4.1c-1.1.5-1.8 1.4-1.8 2.6V24" />
      <path d="M20 29h.01" strokeWidth="2.4" />
    </SensorDrawing>
  );
}

export const SENSOR_VARIANT_ICONS: Record<string, (props: { size?: number }) => React.ReactElement> = {
  PUNTAS: ProbeSensorIcon,
  PALETA: PaddleSensorIcon,
  PLACA: PlateSensorIcon,
  NO_SE: UnknownSensorIcon,
};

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
