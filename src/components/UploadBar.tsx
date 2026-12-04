import { useEffect, useState, type ReactNode } from "react";
import { detectarPlacas, prepararEntorno, subir, type Placa } from "./compileEngine";
import { stageText, useCompileOperation, useToolsReady } from "./useCompileOperation";
import { UploadIcon, VerifiedIcon, WarningIcon } from "./Icons";
import "./UploadBar.css";

const BOARD_POLL_MS = 3000;

type Tone = "normal" | "ok" | "warning" | "error";

// Qué hacer cuando falla la subida, según lo que reporta esptool.
function uploadErrorText(message: string): string {
  if (/wrong boot mode|failed to connect|no serial data received|timed out waiting for packet/i.test(message)) {
    return "No se pudo conectar con la placa. Mantén presionado BOOT y vuelve a elegir «Subir al ESP32».";
  }
  if (/could not open|port is busy|access is denied|permissionerror/i.test(message)) {
    return "No se pudo usar la placa. Revisa el cable y cierra otros programas que la estén usando.";
  }
  return "No se pudo subir el programa. Revisa el cable e inténtalo otra vez.";
}

// Pie fijo de la pantalla de reglas: detecta la placa y le sube el programa. El
// agricultor no ve ni elige puertos. `blocked` dice por qué todavía no se puede
// subir (sin reglas, con errores o sin pasar por "Cómo conectar"); con
// `action`, el botón lleva a resolverlo en vez de "Subir al ESP32".
export function UploadBar({
  code,
  blocked,
  blockedTitle,
  action,
  attention = 0,
}: {
  code: string;
  blocked: string | null;
  blockedTitle?: string;
  action?: { label: string; onClick: () => void };
  // Cambia cada vez que el agricultor elige "Subir a la placa" en la barra
  // lateral: el pie se ilumina un momento para que vea dónde está.
  attention?: number;
}) {
  const { available, ready, setReady } = useToolsReady();
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (attention === 0) return;
    setFlash(true);
    const timer = setTimeout(() => setFlash(false), 1600);
    return () => clearTimeout(timer);
  }, [attention]);
  const { status, stage, progress, log, working, stale, start } = useCompileOperation<"prepared" | "uploaded">(code);
  // Placas ESP32 conectadas por USB (se revisan solas cada pocos segundos).
  const [boards, setBoards] = useState<Placa[]>([]);

  useEffect(() => {
    if (!available || !ready || working) return;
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
  }, [available, ready, working]);

  // Placa a la que se sube. Con más de una conectada no se adivina cuál es.
  const board = boards.length === 1 ? boards[0] : null;
  const preparing = stage === "descargando" || stage === "instalando";
  // Mientras conecta hay que mantener BOOT; al empezar a escribir ya se puede soltar.
  const writing = stage === "subiendo" && log.some((l) => l.includes("Writing at"));
  const uploaded = status.kind === "done" && status.result === "uploaded";

  const prepare = () =>
    start("descargando", async () => {
      await prepararEntorno();
      setReady(true);
      return "prepared";
    });

  const upload = () => {
    if (!board) return;
    return start("compilando", async () => {
      await subir(code, board);
      return "uploaded";
    });
  };

  function message(): { title: string; text: ReactNode; tone: Tone } {
    const idleTitle = "Paso 4: sube el programa a tu placa";
    if (!available) return { title: idleTitle, text: "Disponible en la app de escritorio.", tone: "normal" };
    if (working) {
      if (preparing) return { title: "Preparando las herramientas", text: stageText(stage, progress), tone: "normal" };
      if (writing) {
        return { title: "Subiendo el programa…", text: "Ya puedes soltar BOOT, pero no desconectes el cable.", tone: "normal" };
      }
      return {
        title: stage === "subiendo" ? "Conectando con la placa…" : "Preparando el programa…",
        text: "No sueltes el botón BOOT.",
        tone: "normal",
      };
    }
    if (status.kind === "error" && (!stale || preparing)) {
      const text = /operación en curso|compilación en curso/.test(status.message)
        ? "Hay otra operación en curso. Espera a que termine e inténtalo otra vez."
        : preparing
          ? "No se pudieron descargar las herramientas. Revisa tu conexión a internet e inténtalo otra vez."
          : stage === "subiendo"
            ? uploadErrorText(status.message)
            : "No se pudo preparar el programa. Revisa el detalle en la pestaña C++ con «Compilar para ESP32».";
      return { title: "Algo salió mal", text, tone: "error" };
    }
    if (blocked) return { title: blockedTitle ?? idleTitle, text: blocked, tone: action ? "warning" : "normal" };
    if (uploaded && !stale) {
      return { title: "Programa cargado en el ESP32", text: "Tu placa ya trabaja con estas reglas.", tone: "ok" };
    }
    if (ready === null) return { title: idleTitle, text: "Revisando las herramientas…", tone: "normal" };
    if (!ready) {
      return {
        title: "Falta un paso, solo la primera vez",
        text: "Descarga las herramientas del ESP32 (unos 2 GB y 6 GB en disco; puede tardar bastante).",
        tone: "normal",
      };
    }
    const changed = uploaded && stale;
    const changedTitle = "Hiciste cambios: vuelve a subir el programa";
    if (boards.length > 1) {
      return { title: "Hay más de una placa conectada", text: "Deja conectada solo la que quieres programar.", tone: "warning" };
    }
    if (!board) {
      return { title: changed ? changedTitle : idleTitle, text: "Conecta el ESP32 con el cable USB.", tone: changed ? "warning" : "normal" };
    }
    return {
      title: changed ? changedTitle : "ESP32 conectado",
      text: (
        <>
          Mantén presionado el botón <strong>BOOT</strong> de la placa, elige «Subir al ESP32» y suéltalo cuando te avisemos.
        </>
      ),
      tone: changed ? "warning" : "normal",
    };
  }

  const { title, text, tone } = message();
  const Icon = tone === "ok" ? VerifiedIcon : tone === "normal" ? UploadIcon : WarningIcon;

  return (
    <footer className={`upload-bar upload-bar--${tone}${flash ? " upload-bar--attention" : ""}`}>
      <div className="upload-bar__info" role="status">
        <span className="upload-bar__icon">
          <Icon key={tone} size={20} />
        </span>
        <div className="upload-bar__text" key={title}>
          <strong>{title}</strong>
          <span>{text}</span>
        </div>
      </div>
      {blocked && action && !working ? (
        <button className="upload-bar__button" onClick={action.onClick}>
          {action.label}
        </button>
      ) : available && ready === false ? (
        <button className="upload-bar__button" onClick={() => void prepare()} disabled={working}>
          Descargar herramientas
        </button>
      ) : (
        <button className="upload-bar__button" onClick={() => void upload()} disabled={working || blocked !== null || !board}>
          <UploadIcon size={16} /> Subir al ESP32
        </button>
      )}
    </footer>
  );
}
