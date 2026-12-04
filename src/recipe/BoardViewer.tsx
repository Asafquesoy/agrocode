import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BoardModel } from "../compiler/device";
import { BOARDS, type BoardPin } from "../compiler/wiring";
import type { BoardMark, BoardPick, BoardScene, CameraView } from "./boardScene";
import placa30Png from "../assets/boards/placa30.png";
import placa38Png from "../assets/boards/placa38.png";
import "./BoardViewer.css";

const FLAT: Record<BoardModel, string> = { 30: placa30Png, 38: placa38Png };

const CAMERAS: { id: CameraView; label: string }[] = [
  { id: "front", label: "De frente" },
  { id: "top", label: "Desde arriba" },
  { id: "zoom", label: "Acercar al paso" },
];

// La placa en 3D: se gira, se acerca y, con la placa ya armada, se tocan sus
// pines. Si la computadora no puede dibujar 3D se muestra la vista desde arriba
// y los pines se eligen con la lista que ofrece ConnectGuide.
export function BoardViewer({
  model,
  marks,
  pick,
  onPick,
  caption,
}: {
  model: BoardModel;
  marks: BoardMark[];
  pick: BoardPick | null;
  onPick: (pin: BoardPin) => void;
  caption?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [camera, setCamera] = useState<CameraView>("front");
  // La escena guarda su propio aviso al tocar un pin; así siempre llama al último.
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  const fail = () => {
    scene.current?.dispose();
    scene.current = null;
    setFailed(true);
  };

  // three.js (≈600 KB) se carga aparte, solo cuando se abre esta pantalla.
  useEffect(() => {
    let cancelled = false;
    import("./boardScene")
      .then(({ BoardScene }) => {
        if (cancelled || !host.current) return;
        scene.current = new BoardScene(host.current, (pin) => pickRef.current(pin));
        setReady(true);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    if (ready) scene.current?.setModel(model).catch(fail);
  }, [ready, model]);

  useEffect(() => {
    if (ready) scene.current?.setState(marks, pick);
  }, [ready, marks, pick]);

  function moveCamera(view: CameraView) {
    setCamera(view);
    scene.current?.setCam(view);
  }

  return (
    <figure className="board-viewer">
      {failed ? (
        <div className="board-viewer__flat">
          <img src={FLAT[model]} alt={`Placa ESP32 de ${BOARDS[model].name}, vista desde arriba`} />
          <p>Esta computadora no puede mostrar la placa en 3D. Usa la lista de pines de la derecha.</p>
        </div>
      ) : (
        <div className="board-viewer__stage" ref={host}>
          <div className="board-viewer__bar">
            {CAMERAS.map((c) => (
              <button key={c.id} aria-pressed={camera === c.id} onClick={() => moveCamera(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <p className="board-viewer__hint">Arrastra para girar · rueda para acercar</p>
        </div>
      )}
      {caption && <figcaption className="board-viewer__caption">{caption}</figcaption>}
    </figure>
  );
}
