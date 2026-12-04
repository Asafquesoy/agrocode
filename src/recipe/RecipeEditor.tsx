import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { Rule } from "../compiler/ast";
import { generateCpp } from "../compiler/cppGenerator";
import { deviceRegistry, deviceToProgram, sensorsMissingVariant, type Device } from "../compiler/device";
import type { StoredDevice } from "../compiler/deviceFile";
import { blockingErrors, checkProgram } from "../compiler/typeChecker";
import { wiringBlocked } from "../compiler/wiring";
import { ConnectGuide } from "./ConnectGuide";
import { pendingSuggestions, withSuggestion } from "./suggestions";
import { conditionList, neverTurnedOff, withThreshold } from "./ruleControls";
import { ConditionControl } from "./ConditionControl";
import { useAutosave } from "./useAutosave";
import { RuleWizard, canEditInWizard } from "./RuleWizard";
import { DeviceSetup } from "./DeviceSetup";
import { Breadcrumb, SaveBadge } from "./PageHeader";
import { OutputPanel } from "../components/OutputPanel";
import { UploadBar } from "../components/UploadBar";
import { useInsideView } from "../components/useInsideView";
import { motionMs, useExit, useFlip, usePresence } from "../components/motion";
import { SidebarDevice, type DeviceStepTarget, type DeviceView, type StepsDone } from "../components/Sidebar";
import { deviceProgress } from "./progress";
import { CodeIcon, EditIcon, FlowIcon, PlusIcon, RemoveIcon, WarningIcon } from "../components/Icons";
import "./RecipeEditor.css";

type View = DeviceView;

// El panel del código (C++, y con "Ver cómo funciona por dentro" también
// Lenguaje, Análisis…) sale plegado por omisión para que el agricultor vea solo
// sus reglas; si lo abre o lo pliega, la elección se recuerda en esta computadora.
const CODE_PANEL_KEY = "agrocode-code-panel";

// Duración de las salidas (iguales a las de RecipeEditor.css y RuleWizard.css).
const CODE_OUT_MS = 200;
const RULE_OUT_MS = 220;
const WIZARD_OUT_MS = 180;

function readCodeShown(): boolean {
  try {
    return localStorage.getItem(CODE_PANEL_KEY) === "shown";
  } catch {
    return false;
  }
}

function useCodePanel(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(readCodeShown);
  const update = useCallback((next: boolean) => {
    setShown(next);
    try {
      localStorage.setItem(CODE_PANEL_KEY, next ? "shown" : "hidden");
    } catch {
      // Sin almacenamiento solo se pierde el recuerdo de la elección.
    }
  }, []);
  return [shown, update];
}

export function RecipeEditor({
  stored,
  onBack,
  flushRef,
  sidebarSlot,
}: {
  stored: StoredDevice;
  onBack: () => void;
  // Para que la barra lateral pueda salir del editor esperando el guardado
  // pendiente, igual que la ruta "Mis dispositivos / …".
  flushRef?: RefObject<(() => Promise<void>) | null>;
  // Dónde pintar el grupo "Dispositivo abierto" de la barra lateral.
  sidebarSlot?: HTMLElement | null;
}) {
  const [device, setDevice] = useState<Device>(stored.device);
  // Se abre en el primer paso que falta (el mismo que dice su tarjeta en la
  // lista); uno nuevo, en Sensores y equipos, y uno ya listo, en sus reglas.
  const [view, setView] = useState<View>(() => deviceProgress(stored.device).next);
  // Mientras el dispositivo nuevo no pasa a sus reglas, Configurar es "Crear dispositivo"; después, "Editar".
  const [creating, setCreating] = useState(() => !stored.device.crop.trim());
  const { status, flush } = useAutosave(stored.id, device);
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, flush]);
  // "Continuar" de Configurar (pide el cultivo si falta); la barra lateral lo
  // usa para salir de ahí a "Cómo conectar" o a "Reglas y código" con la misma revisión.
  const continueToRules = useRef<((target?: View) => void) | null>(null);
  // null = asistente cerrado; { rule: undefined } = regla nueva; { rule } = editar.
  const [wizard, setWizard] = useState<{ rule?: Rule } | null>(null);
  const [codeShown, setCodeShown] = useCodePanel();
  // El panel se despliega como un cajón; al plegarlo sigue un momento en
  // pantalla (desvaneciéndose) mientras la columna se cierra.
  const code = usePresence(codeShown, CODE_OUT_MS);
  // Reglas que se están quitando (se encogen antes de desaparecer) y reacomodo
  // suave de las que quedan.
  const [leavingRules, exitRule] = useExit<string>(RULE_OUT_MS);
  const rulesRef = useRef<HTMLDivElement>(null);
  // El asistente se desvanece al cerrarse; mientras, no se puede volver a cerrar.
  const [wizardClosing, setWizardClosing] = useState(false);
  // Al prender "Ver cómo funciona por dentro" se abre el panel, para que se note el cambio.
  const [inside] = useInsideView();
  const insideBefore = useRef(inside);
  useEffect(() => {
    if (inside && !insideBefore.current) setCodeShown(true);
    insideBefore.current = inside;
  }, [inside, setCodeShown]);

  const registry = useMemo(() => deviceRegistry(device), [device]);
  const program = useMemo(() => deviceToProgram(device), [device]);
  const suggestions = useMemo(() => pendingSuggestions(device), [device]);
  // Reglas guardadas con un error semántico (el asistente permite guardarlas
  // a propósito); el detalle se ve en la pestaña "Análisis".
  const rulesWithErrors = useMemo(
    () =>
      new Set(
        checkProgram(program, registry)
          .filter((r) => blockingErrors([r]).length > 0)
          .map((r) => r.ruleId)
      ),
    [program, registry]
  );

  // "Cómo conectar": mientras falte algún paso no se compila ni se sube.
  const wiringMissing = useMemo(() => wiringBlocked(device), [device]);
  const connected = wiringMissing === null;
  const goConnect = { label: "Ir a «Cómo conectar»", onClick: () => setView("CONNECT") };

  // Por qué todavía no se puede subir (null = ya se puede) y el programa a subir.
  const uploadBlocked =
    device.rules.length === 0
      ? "Agrega al menos una regla para poder subir el programa."
      : rulesWithErrors.size > 0
        ? "Corrige las reglas marcadas antes de subir el programa."
        : wiringMissing;
  const cppCode = useMemo(() => (uploadBlocked ? "" : generateCpp(program, registry)), [uploadBlocked, program, registry]);

  // Equipos que se quedarían encendidos, con el nombre que ve el agricultor.
  const alwaysOn = neverTurnedOff(device.rules).flatMap((id) => device.actuators.filter((a) => a.id === id).map((a) => a.name));

  // Sensores de suelo o de lluvia sin decir cuál son (p. ej. guardados antes de
  // la pregunta): el programa usa valores comunes hasta que lo elija.
  const missingVariant = sensorsMissingVariant(device).map((s) => s.name);

  const canBuildRules = device.sensors.length > 0 && device.actuators.length > 0;

  function setRules(update: (rules: Rule[]) => Rule[]) {
    setDevice((prev) => ({ ...prev, rules: update(prev.rules) }));
  }

  function adjustThreshold(ruleId: string, index: number, value: number) {
    setRules((rules) => rules.map((r) => (r.id === ruleId ? withThreshold(r, index, value, registry) : r)));
  }

  function removeRule(ruleId: string) {
    exitRule(ruleId, () => setRules((rules) => rules.filter((r) => r.id !== ruleId)));
  }

  function closeWizard() {
    if (wizardClosing) return;
    setWizardClosing(true);
    window.setTimeout(() => {
      setWizard(null);
      setWizardClosing(false);
    }, motionMs(WIZARD_OUT_MS));
  }

  // La regla aparece en la lista mientras la ventana se desvanece encima.
  function saveRule(rule: Rule) {
    setRules((rules) => (rules.some((r) => r.id === rule.id) ? rules.map((r) => (r.id === rule.id ? rule : r)) : [...rules, rule]));
    closeWizard();
  }

  function addSuggestion(rule: Rule) {
    setDevice((prev) => withSuggestion(prev, rule));
  }

  // Se espera al guardado pendiente antes de volver, para que la lista ya
  // muestre lo último que el agricultor cambió.
  async function goBack() {
    await flush();
    onBack();
  }

  // Salir de Configurar pasa por su revisión (el cultivo); entre las otras dos se va directo.
  function selectView(next: View) {
    if (next === view) return;
    if (view === "SETUP") continueToRules.current?.(next);
    else setView(next);
  }

  // "Subir a la placa" (paso 4) lleva a las reglas e ilumina el pie de subir.
  const [uploadAttention, setUploadAttention] = useState(0);
  function selectStep(target: DeviceStepTarget) {
    if (target !== "UPLOAD") return selectView(target);
    selectView("RULES");
    setUploadAttention((n) => n + 1);
  }

  useFlip(rulesRef, device.rules.map((r) => r.id).join("|"));

  const progress = useMemo(() => deviceProgress(device), [device]);
  const stepsDone: StepsDone = { SETUP: progress.setup, CONNECT: progress.connect, RULES: progress.rules, UPLOAD: progress.ready };

  const deviceNav = sidebarSlot
    ? createPortal(
        <SidebarDevice name={device.name} crop={device.crop} view={view} done={stepsDone} onSelect={selectStep} />,
        sidebarSlot
      )
    : null;

  if (view === "SETUP") {
    return (
      <>
        {deviceNav}
        <DeviceSetup
          device={device}
          creating={creating}
          connected={connected}
          saveStatus={status}
          onChange={setDevice}
          onBack={() => void goBack()}
          onDone={(target) => {
            setCreating(false);
            setView(target ?? (connected ? "RULES" : "CONNECT"));
          }}
          continueRef={continueToRules}
        />
      </>
    );
  }

  if (view === "CONNECT") {
    return (
      <>
        {deviceNav}
        <ConnectGuide
          device={device}
          saveStatus={status}
          onChange={setDevice}
          onBack={() => void goBack()}
          onSetup={() => setView("SETUP")}
          onLater={() => setView("RULES")}
          onDone={() => setView("RULES")}
        />
      </>
    );
  }

  const deviceName = device.name.trim() || "Mi dispositivo";

  // Reglas y código (Figma N05): ruta, título (nombre · cultivo), guardado y
  // "Editar sensores y equipos"; debajo, "Mis reglas" en una columna a la
  // izquierda y las pestañas del compilador a la derecha, ambas a todo el alto.
  // Abajo, fijo, el pie para subir el programa a la placa.
  return (
    <>
      {deviceNav}
      <div className="recipe-editor">
        <div className="recipe-editor__main">
          <div className="recipe-editor__top">
            <div className="recipe-editor__titles">
              <Breadcrumb current={deviceName} onBack={() => void goBack()} />
              <div className="page-heading">
                <h1>Reglas y código</h1>
                <p>Dile a tu placa cuándo encender o apagar tus equipos en {device.crop.trim() || "tu cultivo"}.</p>
              </div>
            </div>
            <SaveBadge status={status} />
            <button className="recipe-editor__setup" onClick={() => setView("SETUP")}>
              <FlowIcon size={16} /> Editar sensores y equipos
            </button>
          </div>

          <div className={`recipe-editor__work${codeShown ? "" : " recipe-editor__work--code-hidden"}`}>
            <section className="recipe-editor__panel" aria-labelledby="recipe-editor-rules">
              <div className="recipe-editor__panel-head">
                <h2 id="recipe-editor-rules">Mis reglas</h2>
                <span className="recipe-editor__count">{device.rules.length}</span>
                <button className="recipe-editor__add" onClick={() => setWizard({})} disabled={!canBuildRules}>
                  <PlusIcon size={16} />
                  Nueva regla
                </button>
              </div>

              <div className="recipe-editor__panel-body">
                {missingVariant.length > 0 && (
                  <div className="recipe-editor__notice" role="status">
                    <WarningIcon size={16} />
                    <span>
                      Falta decirnos qué sensor tienes en <strong>{missingVariant.join(", ")}</strong>. Mientras tanto usamos
                      los valores más comunes y la lectura puede no ser exacta.
                      <button className="recipe-editor__notice-action" onClick={() => setView("SETUP")}>
                        Elegir mi sensor
                      </button>
                    </span>
                  </div>
                )}
                {device.rules.length === 0 && (
                  <p className="recipe-editor__hint">Aún no hay reglas. Crea una con «Nueva regla» o agrega una de las sugerencias.</p>
                )}
                {!canBuildRules && (
                  <p className="recipe-editor__hint">Registra al menos un sensor y un equipo para armar reglas.</p>
                )}

                {device.rules.length > 0 && (
                <div className="recipe-editor__rules" ref={rulesRef}>
                {device.rules.map((rule, i) => {
                  const editable = canEditInWizard(rule, registry);
                  const hasError = rulesWithErrors.has(rule.id);
                  const leaving = leavingRules.has(rule.id);
                  return (
                    <div
                      key={rule.id}
                      data-flip={rule.id}
                      className={`recipe-editor__rule${hasError ? " recipe-editor__rule--error" : ""}${leaving ? " recipe-editor__rule--leaving" : ""}`}
                      style={{ "--i": i } as React.CSSProperties}
                      aria-hidden={leaving || undefined}
                    >
                      <div className="recipe-editor__rule-header">
                        <span className="recipe-editor__rule-number">{String(i + 1).padStart(2, "0")}</span>
                        <span className="recipe-editor__rule-name">{rule.name}</span>
                        <button
                          onClick={() => setWizard({ rule })}
                          disabled={!editable}
                          title={editable ? "Editar esta regla" : "Esta regla es muy elaborada para el asistente; puedes quitarla y armarla de nuevo."}
                          aria-label="Editar esta regla"
                          className="recipe-editor__edit"
                        >
                          <EditIcon size={16} />
                        </button>
                        <button
                          onClick={() => removeRule(rule.id)}
                          aria-label="Quitar esta regla"
                          title="Quitar esta regla"
                          className="recipe-editor__remove"
                        >
                          <RemoveIcon size={16} />
                        </button>
                      </div>
                      {conditionList(rule.condition).map(({ comparison, join }, index) => (
                        <ConditionControl
                          key={index}
                          comparison={comparison}
                          join={join}
                          registry={registry}
                          onChange={(value) => adjustThreshold(rule.id, index, value)}
                        />
                      ))}
                      {hasError && (
                        <p className="recipe-editor__rule-error">
                          <WarningIcon size={14} /> Esta regla tiene un problema: edítala o quítala para poder subir el programa.
                        </p>
                      )}
                    </div>
                  );
                })}
                </div>
                )}

                {alwaysOn.length > 0 && (
                  <p className="recipe-editor__notice" role="status">
                    <WarningIcon size={16} />
                    <span>
                      Ninguna regla apaga: <strong>{alwaysOn.join(", ")}</strong>. Cuando se encienda, se quedará así. Agrega una regla que lo apague.
                    </span>
                  </p>
                )}

                {suggestions.length > 0 && (
                  <>
                    <p className="recipe-editor__subhead">Sugerencias para tu dispositivo</p>
                    <div className="recipe-editor__suggestions">
                      {suggestions.map((rule) => (
                        <button key={rule.id} className="recipe-editor__suggestion" onClick={() => addSuggestion(rule)}>
                          <PlusIcon size={16} />
                          <span>{rule.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {wizard && (
                <RuleWizard
                  key={wizard.rule?.id ?? "new"}
                  registry={registry}
                  initialRule={wizard.rule}
                  closing={wizardClosing}
                  onComplete={saveRule}
                  onCancel={closeWizard}
                />
              )}
            </section>

            <div className={`recipe-editor__code${code.leaving ? " recipe-editor__code--leaving" : ""}`}>
              {code.mounted ? (
                <OutputPanel
                  program={device.rules.length > 0 ? program : null}
                  registry={registry}
                  cppBlocked={wiringMissing ? { text: wiringMissing, action: goConnect } : null}
                  onHide={() => setCodeShown(false)}
                />
              ) : (
                <button className="recipe-editor__show-code" onClick={() => setCodeShown(true)} title="Ver el programa que se arma con tus reglas">
                  <CodeIcon size={18} />
                  <span>Ver el código</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <UploadBar
          code={cppCode}
          blocked={uploadBlocked}
          blockedTitle={uploadBlocked && uploadBlocked === wiringMissing ? "Falta «Cómo conectar»" : undefined}
          action={uploadBlocked && uploadBlocked === wiringMissing ? goConnect : undefined}
          attention={uploadAttention}
        />
      </div>
    </>
  );
}
