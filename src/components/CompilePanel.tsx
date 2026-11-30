import { useEffect, useRef, useState } from "react";
import {
  compilar,
  compilerAvailable,
  detectarPlacas,
  escucharCompilacion,
  prepararEntorno,
  subir,
  verificarEntorno,
  type Etapa,
  type Placa,
  type Progreso,
  type ResultadoCompilacion,
} from "./compileEngine";
import { VerifiedIcon, WarningIcon } from "./Icons";
import "./CompilePanel.css";

const MAX_LOG_LINES = 400;
const BOARD_POLL_MS = 3000;

type Status =
  | { kind: "idle" }
  | { kind: "working"; uploading: boolean }
  | { kind: "uploaded" }
  | { kind: "done"; result: ResultadoCompilacion }
  | { kind: "error"; message: string };

function stageText(stage: Etapa | null, progress: Progreso | null): string {
  switch (stage) {
    case "descargando": {
      const pct = progress && progress.total > 0 ? ` ${Math.round((progress.hecho / progress.total) * 100)}%` : "";
      return `Descargando herramientas…${pct}`;
    }
    case "instalando":
      return "Instalando el soporte para ESP32… (puede tardar varios minutos)";
    default:
      return "Compilando…";
  }
}

function kb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Resumen corto de cuánto del ESP32 usa el programa: la memoria donde se guarda
// el programa y la RAM (memoria de trabajo). Los KB van en `detail`, que se ve
// como texto emergente.
function sizeSummary(result: ResultadoCompilacion): { text: string; detail: string } {
  const parts: string[] = [];
  const details: string[] = [];
  if (result.porcentaje !== null) parts.push(`${result.porcentaje}% de la memoria del ESP32`);
  if (result.bytes !== null) details.push(`Programa: ${kb(result.bytes)}`);
  if (result.ram_porcentaje !== null) parts.push(`${result.ram_porcentaje}% de la RAM`);
  if (result.ram_bytes !== null) details.push(`RAM: ${kb(result.ram_bytes)}`);
  return {
    text: parts.length > 0 ? `Listo · el programa usa ${parts.join(" y ")}` : "Listo · el programa compila sin errores",
    detail: details.join(" · "),
  };
}

// Qué hacer cuando falla la subida, según lo que reporta esptool.
function uploadErrorText(message: string): string {
  if (/wrong boot mode|failed to connect|no serial data received|timed out waiting for packet/i.test(message)) {
    return "No se pudo conectar con la placa. Mantén presionado BOOT y vuelve a elegir «Subir al ESP32».";
  }
  if (/could not open|port is busy|access is denied|permissionerror/i.test(message)) {
    return "No se pudo usar la placa. Revisa el cable y cierra otros programas que la estén usando.";
  }
  return "No se pudo subir al ESP32.";
}

export function CompilePanel({ code }: { code: string }) {
  const available = compilerAvailable();
  // null = todavía no se sabe; false = falta descargar herramientas.
  const [ready, setReady] = useState<boolean | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // Código con el que se hizo la última compilación: si el agricultor cambia
  // algo después, el resultado ya no corresponde al programa actual.
  const [compiledCode, setCompiledCode] = useState<string | null>(null);
  const [stage, setStage] = useState<Etapa | null>(null);
  const [progress, setProgress] = useState<Progreso | null>(null);
  const [log, setLog] = useState<string[]>([]);
  // Placas ESP32 conectadas por USB (se revisa solo cada pocos segundos).
  const [boards, setBoards] = useState<Placa[]>([]);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    verificarEntorno()
      .then((env) => !cancelled && setReady(env.herramienta && env.esp32))
      .catch(() => !cancelled && setReady(false));
    return () => {
      cancelled = true;
    };
  }, [available]);

  const working = status.kind === "working";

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

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [log]);

  // Ya hay un resultado, pero de un programa distinto al de ahora (también
  // cubre cambios hechos mientras compilaba).
  const stale = (status.kind === "done" || status.kind === "uploaded" || status.kind === "error") && compiledCode !== code;

  // Placa a la que se sube. Con más de una conectada no se adivina cuál es.
  const board = boards.length === 1 ? boards[0] : null;
  const uploading = status.kind === "working" && status.uploading;
  // Mientras conecta hay que mantener BOOT; al empezar a escribir ya se puede soltar.
  const writing = stage === "subiendo" && log.some((l) => l.includes("Writing at"));

  // Prepara el panel, escucha el avance y guarda el resultado de `operation`.
  const operate = async (firstStage: Etapa, isUpload: boolean, operation: () => Promise<Status>) => {
    setCompiledCode(code);
    setStatus({ kind: "working", uploading: isUpload });
    setStage(firstStage);
    setProgress(null);
    setLog([]);
    let stop: (() => void) | null = null;
    try {
      stop = await escucharCompilacion({
        onEtapa: setStage,
        onProgreso: setProgress,
        onLinea: (line) => setLog((prev) => [...prev, line].slice(-MAX_LOG_LINES)),
      });
      setStatus(await operation());
    } catch (e) {
      setStatus({ kind: "error", message: typeof e === "string" ? e : ((e as Error).message ?? String(e)) });
    } finally {
      stop?.();
    }
  };

  const run = () =>
    operate(ready ? "compilando" : "descargando", false, async () => {
      if (!ready) {
        await prepararEntorno();
        setReady(true);
      }
      return { kind: "done", result: await compilar(code) };
    });

  const upload = () => {
    if (!board) return;
    return operate("compilando", true, async () => {
      await subir(code, board);
      return { kind: "uploaded" };
    });
  };

  const hasLog = log.length > 0;

  return (
    <div className="compile-panel">
      <div className="compile-panel__bar">
        <button
          className={`compile-panel__button${ready ? " compile-panel__button--secondary" : ""}`}
          onClick={run}
          disabled={!available || working || !code}
        >
          {ready === false ? "Descargar y compilar" : stale ? "Volver a compilar" : "Compilar para ESP32"}
        </button>

        {available && ready && (
          <button className="compile-panel__button" onClick={upload} disabled={working || !code || !board}>
            Subir al ESP32
          </button>
        )}

        {!available && <span className="compile-panel__hint">Disponible en la app de escritorio.</span>}
        {available && ready === false && status.kind === "idle" && (
          <span className="compile-panel__hint">
            La primera vez hay que descargar las herramientas del ESP32 (unos 2 GB y 6 GB en disco; puede tardar bastante).
          </span>
        )}
        {available && ready && !working && (
          <span className="compile-panel__hint" role="status">
            {board
              ? "ESP32 conectado"
              : boards.length > 1
                ? "Hay más de una placa conectada: deja solo la que quieres programar"
                : "Conecta el ESP32 con el cable USB"}
          </span>
        )}
        {working && (
          <span className="compile-panel__hint" role="status">
            {!uploading
              ? stageText(stage, progress)
              : writing
                ? "Subiendo el programa… ya puedes soltar BOOT, pero no desconectes el cable"
                : stage === "subiendo"
                  ? "Conectando con la placa… no sueltes BOOT"
                  : "Preparando el programa… no sueltes BOOT"}
          </span>
        )}
        {stale && (
          <span className="compile-panel__stale" role="status">
            <WarningIcon size={16} /> Hiciste cambios: hay que volver a compilar el programa.
          </span>
        )}
        {!stale && status.kind === "done" && (
          <span className="compile-panel__ok" role="status" title={sizeSummary(status.result).detail}>
            <VerifiedIcon size={16} /> {sizeSummary(status.result).text}
          </span>
        )}
        {!stale && status.kind === "uploaded" && (
          <span className="compile-panel__ok" role="status">
            <VerifiedIcon size={16} /> Programa cargado en el ESP32
          </span>
        )}
        {!stale && status.kind === "error" && (
          <span className="compile-panel__error" role="status">
            <WarningIcon size={16} /> {stage === "subiendo" ? uploadErrorText(status.message) : "No se pudo compilar."}
          </span>
        )}
      </div>

      {board && !working && status.kind !== "uploaded" && (
        <p className="compile-panel__boot">
          Para subir, mantén presionado el botón <strong>BOOT</strong> de la placa, elige «Subir al ESP32» y suéltalo cuando te avisemos.
        </p>
      )}

      {working && stage === "descargando" && progress && progress.total > 0 && (
        <progress className="compile-panel__progress" value={progress.hecho} max={progress.total} />
      )}

      {!stale && (hasLog || status.kind === "error") && (
        <details className="compile-panel__details" open={status.kind === "error"}>
          <summary>Ver detalles</summary>
          <pre className="compile-panel__log">
            {status.kind === "error" && !hasLog ? status.message.trim() : log.join("\n").trim()}
            <div ref={logEnd} />
          </pre>
        </details>
      )}
    </div>
  );
}
