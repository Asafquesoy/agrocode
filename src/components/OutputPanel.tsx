import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Program, Rule } from "../compiler/ast";
import { isBlocking } from "../compiler/errors";
import { blockingErrors, checkProgram, type RuleCheckResult } from "../compiler/typeChecker";
import { programToText, ruleToText } from "../compiler/printer";
import { parseProgram } from "../compiler/parser";
import { generateCpp } from "../compiler/cppGenerator";
import { cell, generateIntermediateCode, type IRProgram } from "../compiler/intermediateCode";
import type { DeviceRegistry } from "../compiler/device";
import { inferSensorTypes } from "../compiler/inferTypes";
import { CopyIcon, HidePanelIcon, SaveIcon, VerifiedIcon, WarningIcon } from "./Icons";
import { CppLine, LanguageLine } from "./CodeHighlight";
import { copySketch, saveSketch } from "./exportSketch";
import { CompilePanel } from "./CompilePanel";
import { useInsideView } from "./useInsideView";
import "./OutputPanel.css";

type Tab = "language" | "types" | "ir" | "cpp" | "write";

// Nombre con mayúscula inicial (los automáticos empiezan en minúscula); solo
// para mostrarlo.
function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const DECLARATIONS_ID = "(declaraciones)";

// Título de cada resultado del analizador: "Regla 1 · nombre". `describe`
// decide qué va después del número (el nombre de la regla, o su condición en
// la pestaña Escribir, donde las reglas no tienen nombre propio).
function diagnosticTitles(rules: Rule[], describe: (rule: Rule) => string): Map<string, string> {
  const titles = new Map<string, string>([[DECLARATIONS_ID, "Declaraciones"]]);
  rules.forEach((rule, i) => titles.set(rule.id, `Regla ${i + 1} · ${describe(rule)}`));
  return titles;
}

// La condición de una regla tal como se escribe ("HUMEDAD_DEL_SUELO < 30").
function conditionText(rule: Rule): string {
  return ruleToText(rule).split("\n")[0].replace(/^SI\s+/, "");
}

// Diagnóstico de cada regla en el formato que pide la Actividad 5, en una
// tarjeta (Figma N09): "Bien" con "Expresión válida. Tipos compatibles.
// Resultado: X. Regla aplicada: …" o "Error" con "[categoría] — mensaje
// (regla aplicada, línea)". Los avisos (no bloquean) van en ámbar.
function DiagnosticList({ results, titles }: { results: RuleCheckResult[]; titles: Map<string, string> }) {
  return (
    <ul className="output-panel__diags">
      {results.map((r) => {
        const errors = r.errors.filter(isBlocking);
        const warnings = r.errors.filter((e) => !isBlocking(e));
        const tone = errors.length ? "error" : warnings.length ? "warning" : "ok";
        return (
          <li key={r.ruleId} className={`output-panel__diag output-panel__diag--${tone}`}>
            <span className="output-panel__diag-label">{tone === "error" ? "Error" : tone === "warning" ? "Aviso" : "Bien"}</span>
            <div className="output-panel__diag-text">
              <strong>{titles.get(r.ruleId) ?? r.ruleId}</strong>
              {errors.length === 0 && r.ruleId !== DECLARATIONS_ID && (
                <span>
                  Expresión válida. Tipos compatibles.
                  {r.inferredType && <> Resultado: {r.inferredType}.</>}
                  {r.appliedRules.length > 0 && <> Regla aplicada: {r.appliedRules.join(", ")}.</>}
                </span>
              )}
              {errors.map((err, i) => (
                <span key={i} className="output-panel__diag-error">
                  [{err.category}] — {err.message} (regla {err.rule}
                  {err.line ? `, línea ${err.line}` : ""})
                </span>
              ))}
              {warnings.map((warning, i) => (
                <span key={`w${i}`} className="output-panel__diag-warning">
                  AVISO — {warning.message} (regla {warning.rule})
                </span>
              ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CodeBlock({ lines, highlight }: { lines: string[]; highlight: (text: string) => ReactNode }) {
  return (
    <pre className="output-panel__code">
      {lines.map((line, i) => (
        <span key={i} className="output-panel__line">
          <span className="output-panel__num">{i + 1}</span>
          <span className="output-panel__text">{highlight(line) || " "}</span>
        </span>
      ))}
    </pre>
  );
}

// Pestaña "Escribir": recibe texto suelto del lenguaje intermedio (tecleado a
// mano) y lo pasa por parser + analizador, igual que scripts/analyze.ts.
// Texto de ejemplo armado con lo que el agricultor registró, para que arranque
// válido contra su dispositivo.
function sampleText(registry: DeviceRegistry): string {
  const sensor = registry.sensors[0];
  const actuator = registry.actuators[0];
  if (!sensor || !actuator) return `CULTIVO ${registry.cropId};\n`;
  return `CULTIVO ${registry.cropId};\nSENSOR ${sensor.id};\nACTUADOR ${actuator.id};\n\nSI ${sensor.id} < 30\n  ENCENDER ${actuator.id};`;
}

// Editor del lenguaje: un textarea transparente encima del mismo texto ya
// coloreado (LanguageLine), con los números de línea a la izquierda. Los tres
// se desplazan juntos.
function CodeEditor({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const highlight = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = value.split("\n");

  function syncScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (highlight.current) {
      highlight.current.scrollTop = scrollTop;
      highlight.current.scrollLeft = scrollLeft;
    }
    if (gutter.current) gutter.current.scrollTop = scrollTop;
  }

  return (
    <div className="output-panel__editor">
      <div className="output-panel__editor-gutter" ref={gutter} aria-hidden="true">
        {lines.map((_, i) => (
          <span key={i}>{i + 1}</span>
        ))}
      </div>
      <div className="output-panel__editor-area">
        <pre className="output-panel__editor-highlight" ref={highlight} aria-hidden="true">
          {lines.map((line, i) => (
            <span key={i}>
              <LanguageLine text={line} />
              {"\n"}
            </span>
          ))}
          {" "}
        </pre>
        <textarea
          className="output-panel__editor-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={syncScroll}
          spellCheck={false}
          wrap="off"
          aria-label="Texto del lenguaje"
        />
      </div>
    </div>
  );
}

function WriteTab({ registry }: { registry: DeviceRegistry }) {
  const [text, setText] = useState(() => sampleText(registry));

  const result = useMemo(() => {
    try {
      const parsed = parseProgram(text);
      return {
        ok: true as const,
        results: checkProgram(parsed, registry),
        titles: diagnosticTitles(parsed.rules, conditionText),
      };
    } catch (e) {
      return { ok: false as const, message: (e as Error).message };
    }
  }, [text, registry]);

  return (
    <div className="output-panel__write">
      <CodeEditor value={text} onChange={setText} />
      <p className="output-panel__label">Resultado del análisis</p>
      {result.ok ? (
        <DiagnosticList results={result.results} titles={result.titles} />
      ) : (
        <div className="output-panel__diag output-panel__diag--error" role="alert">
          <span className="output-panel__diag-label">Error</span>
          <div className="output-panel__diag-text">
            <strong>No se pudo leer el texto</strong>
            <span className="output-panel__diag-error">{result.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// Cuádruplos agrupados por regla: una fila separadora con el nombre de la
// regla y debajo sus instrucciones (op, arg1, arg2, resultado).
function QuadrupleTable({ ir }: { ir: IRProgram }) {
  const firstRuleStart = ir.rules.length > 0 ? ir.rules[0].from : ir.quadruples.length;
  const row = (i: number) => {
    const q = ir.quadruples[i];
    return (
      <tr key={i}>
        <td className="output-panel__ir-index">{q.index}</td>
        <td className="output-panel__ir-op">{q.op}</td>
        <td>{cell(q.arg1)}</td>
        <td>{cell(q.arg2)}</td>
        <td>{cell(q.result)}</td>
      </tr>
    );
  };
  const rows = [];
  for (let i = 0; i < firstRuleStart; i++) rows.push(row(i));
  for (const block of ir.rules) {
    const window = block.timeWindow ? ` (${block.timeWindow.from}–${block.timeWindow.to})` : "";
    rows.push(
      <tr key={`rule-${block.id}`} className="output-panel__ir-rule">
        <td colSpan={5}>
          Regla: {capitalize(block.name)}
          {window}
        </td>
      </tr>
    );
    for (let i = block.from; i <= block.to; i++) rows.push(row(i));
  }
  return (
    <div className="output-panel__ir-scroll">
      <table className="output-panel__ir">
        <colgroup>
          <col style={{ width: 48 }} />
          <col style={{ width: 116 }} />
          <col />
          <col style={{ width: 84 }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th>#</th>
            <th>Operación</th>
            <th>Arg1</th>
            <th>Arg2</th>
            <th>Resultado</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}

// `short`: el nombre que se usa cuando el panel es angosto (ver OutputPanel.css).
const TABS: { id: Tab; label: string; short?: string }[] = [
  { id: "language", label: "Lenguaje" },
  { id: "types", label: "Análisis" },
  { id: "ir", label: "Código intermedio" },
  { id: "cpp", label: "C++ (ESP32)", short: "C++" },
  { id: "write", label: "Escribir" },
];

// `cppBlocked`: el programa está bien pero todavía no se puede compilar (falta
// "Cómo conectar"); la pestaña C++ lo dice y lleva a resolverlo. El lenguaje,
// el análisis y el código intermedio se siguen viendo.
export function OutputPanel({
  program,
  registry,
  cppBlocked = null,
  onHide,
}: {
  program: Program | null;
  registry: DeviceRegistry;
  cppBlocked?: { text: string; action: { label: string; onClick: () => void } } | null;
  // Con `onHide`, la fila de pestañas trae un botón para plegar el panel.
  onHide?: () => void;
}) {
  const [chosenTab, setTab] = useState<Tab>("language");
  // Sin "Ver cómo funciona por dentro" solo queda la pestaña C++.
  const [inside] = useInsideView();
  const tabs = inside ? TABS : TABS.filter((t) => t.id === "cpp");
  const tab: Tab = inside ? chosenTab : "cpp";
  // Hacia dónde se movió la pestaña (el contenido entra de ese lado).
  const [tabDirection, setTabDirection] = useState<"next" | "back">("next");
  function chooseTab(next: Tab) {
    const order = (t: Tab) => TABS.findIndex((x) => x.id === t);
    setTabDirection(order(next) < order(tab) ? "back" : "next");
    setTab(next);
  }

  // Raya lima bajo la pestaña elegida: se desliza de una a otra. Se mide la
  // pestaña (en px de la app, sin la escala) y se vuelve a medir si el panel
  // cambia de ancho (las pestañas se compactan por container query).
  const tabsRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number; animate: boolean } | null>(null);
  useLayoutEffect(() => {
    const row = tabsRef.current;
    if (!row) return;
    const measure = () => {
      const active = row.querySelector<HTMLElement>("button.active");
      if (!active) return setIndicator(null);
      setIndicator((prev) => ({ left: active.offsetLeft, width: active.offsetWidth, animate: prev !== null }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [tab, inside, program]);
  const [exportNotice, setExportNotice] = useState<{ text: string; error: boolean } | null>(null);

  // Aviso breve que se borra solo a los ~2 s.
  useEffect(() => {
    if (!exportNotice) return;
    const timer = setTimeout(() => setExportNotice(null), 2000);
    return () => clearTimeout(timer);
  }, [exportNotice]);

  const results = useMemo(() => (program ? checkProgram(program, registry) : []), [program, registry]);
  // Tipo de dato de cada sensor, inferido de cómo lo usan las reglas.
  const inferredTypes = useMemo(
    () => (program ? inferSensorTypes(program) : new Map<string, string>()),
    [program]
  );
  // Solo los errores bloqueantes impiden generar C++; una ADVERTENCIA (p. ej.
  // un sensor declarado y nunca usado) se muestra pero no bloquea nada.
  const errorCount = blockingErrors(results).length;
  const hasErrors = errorCount > 0;

  const languageText = useMemo(() => (program ? programToText(program) : ""), [program]);

  const ir = useMemo(() => {
    if (!program || hasErrors) return null;
    try {
      return generateIntermediateCode(program, registry);
    } catch {
      return null;
    }
  }, [program, registry, hasErrors]);

  const cppText = useMemo(() => {
    if (!program || hasErrors) return "";
    try {
      return generateCpp(program, registry);
    } catch (e) {
      return `// ${(e as Error).message}`;
    }
  }, [program, registry, hasErrors]);

  const appliedRules = useMemo(() => [...new Set(results.flatMap((r) => r.appliedRules))], [results]);
  const titles = useMemo(
    () => diagnosticTitles(program?.rules ?? [], (rule) => capitalize(rule.name)),
    [program]
  );

  const handleSave = async () => {
    if (!program) return;
    try {
      const saved = await saveSketch(cppText, program.crop);
      if (saved) setExportNotice({ text: "Archivo guardado", error: false });
    } catch (e) {
      setExportNotice({ text: `No se pudo guardar: ${(e as Error).message ?? e}`, error: true });
    }
  };

  const handleCopy = async () => {
    try {
      await copySketch(cppText);
      setExportNotice({ text: "Copiado", error: false });
    } catch (e) {
      setExportNotice({ text: `No se pudo copiar: ${(e as Error).message ?? e}`, error: true });
    }
  };

  return (
    <div className="output-panel">
      <div className="output-panel__tabs" ref={tabsRef}>
        {indicator && (
          <span
            className={`output-panel__indicator${indicator.animate ? " output-panel__indicator--animate" : ""}`}
            style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }}
            aria-hidden="true"
          />
        )}
        {tabs.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? "active" : ""}
            onClick={() => chooseTab(t.id)}
            disabled={!program && t.id !== "write"}
          >
            {t.short && inside ? (
              <>
                <span className="output-panel__tab-long">{t.label}</span>
                <span className="output-panel__tab-short">{t.short}</span>
              </>
            ) : (
              t.label
            )}
            {t.id === "types" && program && (
              <span className={`output-panel__badge${hasErrors ? " output-panel__badge--error" : ""}`}>{errorCount}</span>
            )}
          </button>
        ))}
        {onHide && (
          <button className="output-panel__hide" onClick={onHide} title="Ocultar el código" aria-label="Ocultar el código">
            <HidePanelIcon size={18} />
          </button>
        )}
      </div>

      <div className={`output-panel__content output-panel__content--${tabDirection}`} key={tab}>
        {!program && tab !== "write" && (
          <p className="output-panel__empty">
            Todavía no hay reglas. Cuando agregues una, aquí verás el programa que se arma con ella.
          </p>
        )}

        {program && tab === "language" && (
          <CodeBlock lines={languageText.split("\n")} highlight={(t) => <LanguageLine text={t} />} />
        )}

        {program && tab === "types" && (
          <>
            {inferredTypes.size > 0 && (
              <div className="output-panel__inferred">
                <p className="output-panel__label">Tipo de dato de cada sensor (según sus reglas)</p>
                <ul>
                  {registry.sensors
                    .filter((s) => inferredTypes.has(s.id))
                    .map((s) => (
                      <li key={s.id}>
                        {s.label} <span className="output-panel__inferred-type">{inferredTypes.get(s.id)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            )}
            <DiagnosticList results={results} titles={titles} />
          </>
        )}

        {program && tab === "ir" &&
          (ir ? (
            <QuadrupleTable ir={ir} />
          ) : (
            <p className="output-panel__blocked">
              <WarningIcon size={16} /> Corrige los errores de tipos antes de generar el código intermedio.
            </p>
          ))}

        {program && tab === "cpp" &&
          (hasErrors ? (
            <p className="output-panel__blocked">
              <WarningIcon size={16} /> Hay una regla con problemas: corrígela antes de generar el código para el ESP32.
            </p>
          ) : cppBlocked ? (
            <div className="output-panel__blocked output-panel__blocked--connect" role="status">
              <WarningIcon size={16} />
              <div>
                <strong>Todavía no se puede compilar</strong>
                <span>{cppBlocked.text}</span>
                <button className="output-panel__primary" onClick={cppBlocked.action.onClick}>
                  {cppBlocked.action.label}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="output-panel__actions">
                <button className="output-panel__primary" onClick={handleSave}>
                  <SaveIcon size={16} /> Guardar .ino
                </button>
                <button className="output-panel__secondary" onClick={handleCopy}>
                  <CopyIcon size={16} /> Copiar
                </button>
                {exportNotice && (
                  <span
                    role="status"
                    className={`output-panel__notice ${exportNotice.error ? "output-panel__notice--error" : ""}`}
                  >
                    {exportNotice.text}
                  </span>
                )}
              </div>
              <CompilePanel code={cppText} />
              <CodeBlock lines={cppText.split("\n")} highlight={(t) => <CppLine text={t} />} />
            </>
          ))}

        {tab === "write" && <WriteTab registry={registry} />}
      </div>

      {program && (
        <div className={`output-panel__footer ${hasErrors ? "output-panel__footer--error" : ""}`}>
          {hasErrors ? <WarningIcon size={16} /> : <VerifiedIcon size={16} />}
          <span className="output-panel__footer-status">
            {hasErrors ? `${errorCount} error${errorCount === 1 ? "" : "es"}` : "Sin errores"}
          </span>
          {inside && appliedRules.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                reglas aplicadas: <span className="output-panel__footer-code">{appliedRules.join(" ")}</span>
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
