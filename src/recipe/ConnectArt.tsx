import type { ReactNode } from "react";
import type { ConnectStep, Leg, LegTarget } from "../compiler/wiring";

// Dibujo del aparato de cada paso de "Cómo conectar" con sus pines: el de
// señal (o las de datos del AHT20) en el color del aparato, corriente en rojo,
// tierra en gris oscuro y la que no se usa punteada.

function legColor(to: LegTarget, color: string): string {
  if (to === "3v3" || to === "5v") return "var(--cg-wire-power)";
  if (to === "gnd") return "var(--cg-wire-ground)";
  if (to === "off") return "var(--cg-wire-off)";
  return color;
}

function Legs({ legs, xs, top, end, color, strong }: { legs: Leg[]; xs: number[]; top: number; end: number; color: string; strong: (l: Leg) => boolean }) {
  return (
    <>
      {legs.map((l, i) => {
        const c = legColor(l.to, color);
        const hl = strong(l);
        return (
          <g key={l.leg}>
            <line
              x1={xs[i]}
              y1={top}
              x2={xs[i]}
              y2={end}
              stroke={c}
              strokeWidth={hl ? 5 : 3.5}
              strokeLinecap="round"
              strokeDasharray={l.to === "off" ? "3 4" : undefined}
            />
            <circle cx={xs[i]} cy={end} r={hl ? 5 : 4} fill={c} />
            <text x={xs[i]} y={end + 18} textAnchor="middle" className={`connect-art__leg${hl ? " connect-art__leg--strong" : ""}`}>
              {l.leg}
            </text>
          </g>
        );
      })}
    </>
  );
}

// Módulo pequeño de 4 pines (sensor de puntas o de placa con líneas).
function Module({ x, legs, color, strong }: { x: number; legs: Leg[]; color: string; strong: (l: Leg) => boolean }) {
  // En el módulo real los pines van VCC, GND, DO, AO.
  const order = ["VCC", "GND", "DO", "AO"].map((n) => legs.find((l) => l.leg === n)!);
  return (
    <>
      <rect x={x} y={40} width={112} height={64} rx={6} fill="var(--cg-pcb)" />
      <rect x={x + 14} y={54} width={26} height={18} rx={2} fill="var(--cg-metal)" />
      <circle cx={x + 80} cy={62} r={10} fill="#2e6bb0" stroke="var(--cg-metal)" strokeWidth={2} />
      <path d={`M${x + 75} 62h10`} stroke="#fff" strokeWidth={2} />
      <text x={x + 56} y={94} textAnchor="middle" className="connect-art__label">
        módulo
      </text>
      <Legs legs={order} xs={[x + 16, x + 42, x + 68, x + 94]} top={104} end={138} color={color} strong={strong} />
    </>
  );
}

export function ConnectArt({ step, color, highlight }: { step: ConnectStep; color: string; highlight?: "sda" | "scl" }) {
  // Qué pin se resalta: el de señal, o los de datos del AHT20 (uno solo si se está marcando).
  const strong = (l: Leg) => (step.role === "i2c" ? (highlight ? l.to === highlight : l.to === "sda" || l.to === "scl") : l.to === "signal");
  let art: ReactNode;
  if (step.art === "PADDLE") {
    const xs = [132, 150, 168];
    art = (
      <>
        <path d="M120 52h60v86l-30 26-30-26z" fill="var(--cg-pcb)" />
        <rect x={134} y={62} width={32} height={22} rx={2} fill="var(--cg-metal)" />
        <path d="M124 118h52" stroke="#e9eef0" strokeWidth={2} strokeDasharray="4 3" />
        <text x={188} y={116} className="connect-art__label connect-art__label--muted">
          <tspan x={188}>raya: hasta aquí</tspan>
          <tspan x={188} dy={13}>
            en la tierra
          </tspan>
        </text>
        {step.legs.map((l, i) => {
          const c = legColor(l.to, color);
          const hl = strong(l);
          return (
            <g key={l.leg}>
              <line x1={xs[i]} y1={52} x2={xs[i]} y2={22} stroke={c} strokeWidth={hl ? 5 : 3.5} strokeLinecap="round" />
              <circle cx={xs[i]} cy={22} r={hl ? 5 : 4} fill={c} />
              <text x={xs[i]} y={12} textAnchor="middle" transform={`rotate(-35 ${xs[i]} 12)`} className={`connect-art__leg${hl ? " connect-art__leg--strong" : ""}`}>
                {l.leg}
              </text>
            </g>
          );
        })}
      </>
    );
  } else if (step.art === "MODULE") {
    const probe =
      step.variant === "PUNTAS" ? (
        // Dos puntas de metal que se entierran.
        <>
          <rect x={22} y={30} width={86} height={22} rx={4} fill="var(--cg-pcb)" />
          <path d="M40 52v66l6 10 6-10V52M78 52v66l6 10 6-10V52" fill="var(--cg-hole)" />
        </>
      ) : (
        // Placa con líneas (o "no sé cuál es": la más común con módulo).
        <>
          <rect x={14} y={30} width={96} height={84} rx={4} fill="var(--cg-pcb)" />
          <path d="M24 40v64M24 40h70M24 61h70M24 82h70M24 104h70" stroke="var(--cg-hole)" strokeWidth={2.5} fill="none" />
          <path d="M100 50v44M100 50H34M100 72H34M100 94H34" stroke="var(--cg-hole)" strokeWidth={2.5} fill="none" />
        </>
      );
    art = (
      <>
        {probe}
        <path d="M110 44c20 0 20 14 40 14M110 50c20 0 20 22 40 22" stroke="var(--cg-wire-off)" strokeWidth={2.5} fill="none" />
        <Module x={150} legs={step.legs} color={color} strong={strong} />
      </>
    );
  } else if (step.art === "AHT20") {
    art = (
      <>
        <rect x={90} y={30} width={120} height={78} rx={6} fill="var(--cg-pcb)" />
        <rect x={134} y={48} width={32} height={32} rx={3} fill="var(--cg-metal)" />
        <circle cx={150} cy={64} r={6} fill="var(--cg-pcb)" />
        <text x={150} y={98} textAnchor="middle" className="connect-art__label">
          AHT20
        </text>
        <Legs legs={step.legs} xs={[108, 136, 164, 192]} top={108} end={142} color={color} strong={strong} />
      </>
    );
  } else {
    art = (
      <>
        <rect x={40} y={34} width={190} height={80} rx={6} fill="var(--cg-pcb)" />
        <rect x={112} y={44} width={86} height={58} rx={3} fill="#2e6bb0" />
        <text x={155} y={78} textAnchor="middle" className="connect-art__label connect-art__label--light">
          relevador
        </text>
        <rect x={232} y={44} width={40} height={58} rx={3} fill="#2f8a56" />
        {[56, 73, 90].map((y) => (
          <circle key={y} cx={252} cy={y} r={5} fill="var(--cg-metal)" />
        ))}
        <text x={278} y={59} className="connect-art__terminal">
          NO
        </text>
        <text x={278} y={76} className="connect-art__terminal">
          COM
        </text>
        <Legs legs={step.legs} xs={[60, 82, 104]} top={114} end={146} color={color} strong={strong} />
      </>
    );
  }
  return (
    <svg className="connect-art" viewBox="0 0 310 180" role="img" aria-label={`Dibujo de ${step.name} con sus pines`}>
      {art}
    </svg>
  );
}
