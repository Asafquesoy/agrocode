// Una operación del motor (compilar o subir) vista desde un panel: escucha su
// avance, guarda el resultado y recuerda con qué código se hizo, para avisar
// cuando el programa cambió después.
import { useEffect, useState } from "react";
import { compilerAvailable, escucharCompilacion, verificarEntorno, type Etapa, type Progreso } from "./compileEngine";

const MAX_LOG_LINES = 400;

export type OperationStatus<T> =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "done"; result: T }
  | { kind: "error"; message: string };

export function useCompileOperation<T>(code: string) {
  const [status, setStatus] = useState<OperationStatus<T>>({ kind: "idle" });
  const [usedCode, setUsedCode] = useState<string | null>(null);
  const [stage, setStage] = useState<Etapa | null>(null);
  const [progress, setProgress] = useState<Progreso | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const start = async (firstStage: Etapa, operation: () => Promise<T>) => {
    setUsedCode(code);
    setStatus({ kind: "working" });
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
      setStatus({ kind: "done", result: await operation() });
    } catch (e) {
      setStatus({ kind: "error", message: typeof e === "string" ? e : ((e as Error).message ?? String(e)) });
    } finally {
      stop?.();
    }
  };

  const working = status.kind === "working";
  // Hay un resultado, pero de un programa distinto al de ahora (también cubre
  // cambios hechos mientras trabajaba).
  const stale = (status.kind === "done" || status.kind === "error") && usedCode !== code;

  return { status, stage, progress, log, working, stale, start };
}

// ¿Ya están descargadas las herramientas? null = todavía no se sabe.
export function useToolsReady() {
  const available = compilerAvailable();
  const [ready, setReady] = useState<boolean | null>(null);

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

  return { available, ready, setReady };
}

// Texto de las etapas comunes a compilar y a preparar las herramientas.
export function stageText(stage: Etapa | null, progress: Progreso | null): string {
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
