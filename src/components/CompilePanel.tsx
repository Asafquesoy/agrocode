import { useEffect, useRef } from "react";
import { compilar, prepararEntorno, type ResultadoCompilacion } from "./compileEngine";
import { stageText, useCompileOperation, useToolsReady } from "./useCompileOperation";
import { VerifiedIcon, WarningIcon } from "./Icons";
import "./CompilePanel.css";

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

// Pestaña C++: comprobar que el programa compila. Subirlo a la placa está en el
// pie de la pantalla de reglas (UploadBar.tsx).
export function CompilePanel({ code }: { code: string }) {
  const { available, ready, setReady } = useToolsReady();
  const { status, stage, progress, log, working, stale, start } = useCompileOperation<ResultadoCompilacion>(code);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest" });
  }, [log]);

  const run = () =>
    start(ready ? "compilando" : "descargando", async () => {
      if (!ready) {
        await prepararEntorno();
        setReady(true);
      }
      return compilar(code);
    });

  const hasLog = log.length > 0;

  return (
    <div className="compile-panel">
      <div className="compile-panel__bar">
        <button className="compile-panel__button" onClick={run} disabled={!available || working || !code}>
          {ready === false ? "Descargar y compilar" : stale ? "Volver a compilar" : "Compilar para ESP32"}
        </button>

        {!available && <span className="compile-panel__hint">Disponible en la app de escritorio.</span>}
        {available && ready === false && status.kind === "idle" && (
          <span className="compile-panel__hint">
            La primera vez hay que descargar las herramientas del ESP32 (unos 2 GB y 6 GB en disco; puede tardar bastante).
          </span>
        )}
        {working && (
          <span className="compile-panel__hint" role="status">
            {stageText(stage, progress)}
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
        {!stale && status.kind === "error" && (
          <span className="compile-panel__error" role="status">
            <WarningIcon size={16} /> No se pudo compilar.
          </span>
        )}
      </div>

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
