import { useCallback, useEffect, useRef, useState } from "react";
import { newStoredDevice, type StoredDevice } from "../compiler/deviceFile";
import { deleteDevice, listDevices, saveDevice, type StoredEntry } from "../storage/deviceStore";
import { ArrowIcon, ConnectIcon, CropIcon, FlowIcon, PlusIcon, RemoveIcon, RulesIcon, UploadIcon, WarningIcon } from "../components/Icons";
import { Sidebar, type Section } from "../components/Sidebar";
import { RecipeEditor } from "./RecipeEditor";
import { deviceProgress, progressLabel } from "./progress";
// Foto de Marc Pell en Unsplash (licencia Unsplash: uso libre, sin atribución obligatoria).
import fieldPhoto from "../assets/inicio-campo.jpg";
import "./DeviceHome.css";

// Los mismos cuatro pasos, con los mismos nombres, que la barra lateral de un dispositivo abierto.
const STEPS = [
  {
    Icon: FlowIcon,
    title: "Sensores y equipos",
    text: "Dinos qué cultivas y agrega los sensores que miden y los equipos que se encienden.",
    example: "Por ejemplo: tomate, humedad del suelo y bomba",
  },
  {
    Icon: ConnectIcon,
    title: "Cómo conectar",
    text: "Te enseñamos, cable por cable, dónde va cada sensor y equipo en tu placa.",
    example: "Por ejemplo: AO del sensor al pin D34",
  },
  {
    Icon: RulesIcon,
    title: "Reglas y código",
    text: "Di cuándo regar, encender un equipo o dar un aviso, con un asistente paso a paso.",
    example: "Si baja la humedad, enciende la bomba",
  },
  {
    Icon: UploadIcon,
    title: "Subir a la placa",
    text: "Conecta la placa con el cable USB y pásale el programa. Después trabaja sola.",
    example: "Sin internet: todo va por el cable",
  },
];

// "1 equipo", "2 equipos": la cantidad con la palabra en singular o plural.
function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then) || then <= 0) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "Editado hace un momento";
  if (minutes < 60) return `Editado hace ${count(minutes, "minuto", "minutos")}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Editado hace ${count(hours, "hora", "horas")}`;
  const days = Math.round(hours / 24);
  if (days < 30) return `Editado hace ${count(days, "día", "días")}`;
  return `Editado el ${new Date(then).toLocaleDateString("es-MX")}`;
}

// Qué se pierde al borrar un dispositivo, dicho en la confirmación.
function deleteMessage(name: string, rules: number): string {
  const what = rules === 0 ? "" : rules === 1 ? " y su regla" : ` y sus ${rules} reglas`;
  return `Se borrará "${name}"${what}. No se puede deshacer.`;
}

function uniqueName(existing: string[]): string {
  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  const base = "Mi dispositivo";
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// Marco de la app: barra lateral + la sección abierta. Al abrir la app sale
// Inicio (la bienvenida); desde ahí o desde la barra lateral se pasa a la lista
// de dispositivos guardados (sin ninguno, solo trae la tarjeta para crear uno).
// Elegir uno (o crear uno nuevo) abre su editor; al volver, la lista se recarga
// con lo último guardado.
export function DeviceHome() {
  const [entries, setEntries] = useState<StoredEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<StoredDevice | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [section, setSection] = useState<Section>("home");
  // Guardado pendiente del editor abierto (lo registra RecipeEditor).
  const flushEditor = useRef<(() => Promise<void>) | null>(null);
  // Lugar de la barra lateral donde el editor pinta "Dispositivo abierto".
  const [deviceSlot, setDeviceSlot] = useState<HTMLDivElement | null>(null);

  const reload = useCallback(async () => {
    try {
      const list = await listDevices();
      list.sort((a, b) => {
        const ta = a.ok ? a.stored.updatedAt : "";
        const tb = b.ok ? b.stored.updatedAt : "";
        return tb.localeCompare(ta);
      });
      setEntries(list);
      setLoadError(null);
    } catch (e) {
      setEntries([]);
      setLoadError(`No se pudieron cargar tus dispositivos: ${(e as Error).message ?? e}`);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function createDevice() {
    const names = (entries ?? []).flatMap((e) => (e.ok ? [e.stored.device.name] : []));
    const stored = newStoredDevice(uniqueName(names));
    try {
      // Se guarda al crearlo para que ya aparezca en la lista aunque se cierre sin tocar nada.
      await saveDevice(stored);
      setNotice(null);
    } catch (e) {
      setNotice(`No se pudo guardar el dispositivo nuevo: ${(e as Error).message ?? e}`);
    }
    // Al volver del editor se llega a la lista, no otra vez a la bienvenida.
    setSection("devices");
    setOpen(stored);
  }

  async function confirmDelete(id: string) {
    try {
      await deleteDevice(id);
      setNotice(null);
    } catch (e) {
      setNotice(`No se pudo eliminar: ${(e as Error).message ?? e}`);
    }
    setPendingDelete(null);
    await reload();
  }

  function backToList() {
    setOpen(null);
    setEntries(null);
    void reload();
  }

  // Desde la barra lateral: con un dispositivo abierto se sale como con su ruta
  // "Mis dispositivos / …", esperando antes el guardado pendiente.
  async function navigate(target: Section) {
    if (open) {
      await flushEditor.current?.();
      backToList();
    }
    setSection(target);
  }

  const showWelcome = entries !== null && !loadError && section === "home";
  const total = entries?.length ?? 0;
  const activeSection: Section | null = open ? null : section;

  // Un archivo dañado sale como tarjeta aparte, sin tumbar la lista.
  function brokenCard(id: string, error: string) {
    return (
      <li key={id} className="device-home__card device-home__card--broken">
        <div className="device-home__open">
          <span className="device-home__badge">
            <WarningIcon size={20} />
          </span>
          <span className="device-home__texts">
            <span className="device-home__name">No se pudo abrir un dispositivo</span>
            <span className="device-home__error">{error}</span>
          </span>
        </div>
        <button
          className="device-home__remove"
          aria-label="Eliminar este archivo"
          title="Eliminar este archivo"
          onClick={() => setPendingDelete(id)}
        >
          <RemoveIcon size={16} />
        </button>
        {pendingDelete === id && (
          <div className="device-home__confirm" role="alert">
            <p>Se eliminará este archivo dañado. No se puede deshacer.</p>
            <div className="device-home__confirm-actions">
              <button className="device-home__confirm-delete" onClick={() => void confirmDelete(id)}>
                Eliminar
              </button>
              <button onClick={() => setPendingDelete(null)}>Cancelar</button>
            </div>
          </div>
        )}
      </li>
    );
  }

  // Inicio (bienvenida) o la lista de dispositivos guardados.
  function renderHome() {
    return (
      <div className="device-home">
        {!showWelcome && (
          <div className="device-home__top">
            <div className="device-home__heading">
              <h1>Mis dispositivos</h1>
              <p>Un lugar para conectar tu cultivo, monitorear su entorno y automatizar su cuidado.</p>
            </div>
            {entries && (
              <button className="device-home__new device-home__new--compact" onClick={() => void createDevice()}>
                <PlusIcon size={16} /> Nuevo dispositivo
              </button>
            )}
          </div>
        )}

        {notice && (
          <p className="device-home__notice">
            <WarningIcon size={16} /> {notice}
          </p>
        )}
        {loadError && (
          <p className="device-home__notice">
            <WarningIcon size={16} /> {loadError}
          </p>
        )}

        {entries === null && <p className="device-home__empty">Cargando…</p>}

        {showWelcome && (
          <>
            <section className="device-home__hero" aria-labelledby="device-home-welcome">
              <div className="device-home__hero-text">
                <p className="device-home__eyebrow">Tu campo, más conectado</p>
                {total === 0 ? (
                  <>
                    <h2 id="device-home-welcome">Aún no tienes dispositivos</h2>
                    <p className="device-home__lead">
                      Crea tu primer dispositivo para registrar tu cultivo, conectar sensores y equipos, y empezar a cuidar
                      de tu campo desde un solo lugar.
                    </p>
                    <button className="device-home__new" onClick={() => void createDevice()}>
                      <PlusIcon size={16} /> Crear mi primer dispositivo
                    </button>
                  </>
                ) : (
                  <>
                    <h2 id="device-home-welcome">Qué gusto verte de nuevo</h2>
                    <p className="device-home__lead">
                      Tienes {count(total, "dispositivo guardado", "dispositivos guardados")}. Entra para revisar
                      tu cultivo, tus sensores y tus reglas, o crea uno nuevo.
                    </p>
                    <div className="device-home__actions">
                      <button className="device-home__new" onClick={() => setSection("devices")}>
                        Ver mis dispositivos <ArrowIcon size={16} />
                      </button>
                      <button className="device-home__secondary" onClick={() => void createDevice()}>
                        <PlusIcon size={16} /> Nuevo dispositivo
                      </button>
                    </div>
                  </>
                )}
              </div>
              <img className="device-home__photo" src={fieldPhoto} alt="" />
            </section>

            <section className="device-home__guide" aria-labelledby="device-home-steps">
              <div className="device-home__guide-head">
                <h2 id="device-home-steps">De tu cultivo a la automatización</h2>
                <p>Cuatro pasos, a tu ritmo. La app te guarda todo sola.</p>
              </div>
              <ol className="device-home__steps">
                {STEPS.map(({ Icon, title, text, example }, i) => (
                  <li key={title}>
                    <div className="device-home__step-top">
                      <span className="device-home__step-icon">
                        <Icon size={18} />
                      </span>
                      <span className="device-home__step-number">Paso {i + 1}</span>
                    </div>
                    <h3>{title}</h3>
                    <p>{text}</p>
                    <p className="device-home__step-example">{example}</p>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}

        {!showWelcome && entries && (
          <ul className="device-home__list">
            {entries.map((entry) => {
              if (!entry.ok) return brokenCard(entry.id, entry.error);
              const progress = deviceProgress(entry.stored.device);
              const steps = [progress.setup, progress.connect, progress.rules, progress.ready];
              return (
                <li key={entry.stored.id} className="device-home__card">
                  <button className="device-home__open" onClick={() => setOpen(entry.stored)}>
                    <span className="device-home__badge">
                      <CropIcon size={20} />
                    </span>
                    <span className="device-home__texts">
                      <span className="device-home__name">{entry.stored.device.name.trim() || "Mi dispositivo"}</span>
                      <span className="device-home__crop">{entry.stored.device.crop.trim() || "Sin cultivo todavía"}</span>
                    </span>
                    {/* Cuánto lleva (los 4 pasos de la barra lateral) y qué le falta; al abrirlo se llega ahí. */}
                    <span className="device-home__progress">
                      <span className="device-home__track" aria-hidden="true">
                        {steps.map((done, i) => (
                          <span key={i} className={done ? "done" : ""} />
                        ))}
                      </span>
                      <span className={`device-home__status device-home__status--${progress.ready ? "ready" : "pending"}`}>
                        {progressLabel(progress)}
                      </span>
                    </span>
                    <span className="device-home__foot">
                      <span className="device-home__summary">
                        {count(entry.stored.device.sensors.length, "sensor", "sensores")} ·{" "}
                        {count(entry.stored.device.actuators.length, "equipo", "equipos")} ·{" "}
                        {count(entry.stored.device.rules.length, "regla", "reglas")}
                      </span>
                      <span className="device-home__meta">{timeAgo(entry.stored.updatedAt)}</span>
                    </span>
                  </button>
                  <button
                    className="device-home__remove"
                    aria-label={`Eliminar ${entry.stored.device.name}`}
                    title="Eliminar dispositivo"
                    onClick={() => setPendingDelete(entry.stored.id)}
                  >
                    <RemoveIcon size={16} />
                  </button>
                  {pendingDelete === entry.stored.id && (
                    <div className="device-home__confirm" role="alert">
                      <p>{deleteMessage(entry.stored.device.name.trim() || "Mi dispositivo", entry.stored.device.rules.length)}</p>
                      <div className="device-home__confirm-actions">
                        <button className="device-home__confirm-delete" onClick={() => void confirmDelete(entry.stored.id)}>
                          Eliminar
                        </button>
                        <button onClick={() => setPendingDelete(null)}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            <li className="device-home__add">
              <button onClick={() => void createDevice()}>
                <span className="device-home__add-icon">
                  <PlusIcon size={20} />
                </span>
                <span className="device-home__add-title">Nuevo dispositivo</span>
                <span className="device-home__add-text">Empieza con tu cultivo, sensores y equipos.</span>
              </button>
            </li>
          </ul>
        )}
      </div>
    );
  }

  return (
    <>
      <Sidebar section={activeSection} onNavigate={(target) => void navigate(target)} deviceSlot={setDeviceSlot} />
      <section className="app__content">
        {open ? (
          <RecipeEditor key={open.id} stored={open} onBack={backToList} flushRef={flushEditor} sidebarSlot={deviceSlot} />
        ) : (
          renderHome()
        )}
      </section>
    </>
  );
}
