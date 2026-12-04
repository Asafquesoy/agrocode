// Visor 3D de la placa ESP32 para "Cómo conectar" (three.js, sin internet: va
// empaquetado con la app). Los modelos son los STEP que eligió el equipo,
// convertidos con FreeCAD a piezas agrupadas por color (posiciones en enteros
// de 16 bits y normales en 8 bits); ver maquetas-como-conectar/LEEME.md.
// Aquí solo vive lo imperativo de three.js: qué pines brillan, los cables y
// qué se puede tocar lo decide ConnectGuide.tsx.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BoardModel } from "../compiler/device";
import { BOARDS, pinKey, type BoardPin } from "../compiler/wiring";
import placasMeta from "../assets/boards/placas.json";
import placa30Url from "../assets/boards/placa30.bin?url";
import placa38Url from "../assets/boards/placa38.bin?url";

interface Chunk {
  color: string;
  v: number;
  n: number;
  i: number;
  vc: number;
  ic: number;
}
interface ModelMeta {
  min: number[];
  scale: number[];
  chunks: Chunk[];
  pins: { x: number; z: number; yTop: number; yBottom: number; name: string | null }[];
  pcb: { w: number; l: number; top: number };
  silk?: { k: string; box: number[] }[];
  shield?: number[];
}

const MODELS = placasMeta as unknown as Record<string, ModelMeta>;
const URLS: Record<BoardModel, string> = { 30: placa30Url, 38: placa38Url };

// Un cable marcado en la placa. `color` es un color de CSS o el nombre de una
// variable (--cg-c1…), que se lee del tema en curso.
export interface BoardMark {
  key: string; // pinKey del pin de la placa
  color: string;
  text: string;
  strong: boolean; // el del paso actual: más grueso y con el anillo latiendo
}

// Qué se puede tocar ahora (placa ya armada). null = nada.
export interface BoardPick {
  canPick: (pin: BoardPin) => boolean;
  tip: (pin: BoardPin) => string; // texto al pasar el mouse
  selectedKey?: string;
}

export type CameraView = "front" | "top" | "zoom";

interface PinRecord {
  pin: BoardPin;
  x: number;
  z: number;
  ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
}

const geometryCache = new Map<BoardModel, Promise<{ color: string; geometry: THREE.BufferGeometry }[]>>();

// Escala CSS que le toca a un elemento (--ui-zoom de base.css); 1 si el
// navegador no la informa.
function cssZoom(el: HTMLElement): number {
  return (el as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
}

function loadModel(model: BoardModel) {
  let parts = geometryCache.get(model);
  if (!parts) {
    const meta = MODELS[model];
    parts = fetch(URLS[model])
      .then((r) => {
        if (!r.ok) throw new Error(`No se pudo leer el modelo de la placa (${r.status}).`);
        return r.arrayBuffer();
      })
      .then((buf) =>
        meta.chunks.map((c) => {
          const q = new Uint16Array(buf, c.v, c.vc * 3);
          const pos = new Float32Array(c.vc * 3);
          for (let i = 0; i < q.length; i++) pos[i] = meta.min[i % 3] + q[i] * meta.scale[i % 3];
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
          g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, c.n, c.vc * 3), 3, true));
          g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, c.i, c.ic), 1));
          return { color: c.color, geometry: g };
        })
      );
    geometryCache.set(model, parts);
    parts.catch(() => geometryCache.delete(model));
  }
  return parts;
}

const METAL = new Set(["#a0a0a0", "#908e8b"]);
const GOLD = new Set(["#e8ad23", "#f4e5a7", "#99825e"]);
function partMaterial(hex: string) {
  if (GOLD.has(hex)) return new THREE.MeshStandardMaterial({ color: hex, metalness: 0.8, roughness: 0.3 });
  if (METAL.has(hex)) return new THREE.MeshStandardMaterial({ color: hex, metalness: 0.7, roughness: 0.32 });
  return new THREE.MeshStandardMaterial({ color: hex, metalness: 0.1, roughness: 0.62 });
}

// Serigrafía y etiqueta del módulo de la placa de 30. El modelo de 38 ya las
// trae; aquí se dibujan con su mismo estilo (letra blanca a lo largo de la
// orilla, contorno blanco en cada componente, letras negras en la tapa del
// módulo) y una ranura entre cada pin en la tira dorada, como la de 38.
function addSilk30(group: THREE.Group, meta: ModelMeta, anisotropy: number) {
  const PX = 40;
  const { w, l, top } = meta.pcb;
  const INK = "#f6f6f3";
  const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';
  const decal = (canvas: HTMLCanvasElement, wMm: number, lMm: number, x: number, y: number, z: number) => {
    const t = new THREE.CanvasTexture(canvas);
    t.anisotropy = anisotropy;
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(wMm, lMm),
      new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.62, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    group.add(m);
  };
  const say = (g: CanvasRenderingContext2D, text: string, x: number, y: number, sizeMm: number, rot: number, maxMm?: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.font = `700 ${sizeMm * PX}px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 0, 0, maxMm ? maxMm * PX : undefined);
    g.restore();
  };

  const c = document.createElement("canvas");
  c.width = Math.round(w * PX);
  c.height = Math.round(l * PX);
  const g = c.getContext("2d")!;
  const X = (x: number) => (x + w / 2) * PX;
  const Z = (z: number) => (z + l / 2) * PX;
  g.fillStyle = INK;
  g.strokeStyle = INK;
  g.lineWidth = 0.14 * PX;
  for (const p of meta.pins) {
    if (!p.name) continue;
    const left = p.x < 0;
    // Como en la de 38: a la izquierda se lee de abajo hacia arriba y a la derecha al revés.
    say(g, p.name, X(p.x + (left ? 2.05 : -2.05)), Z(p.z), 1.05, left ? -Math.PI / 2 : Math.PI / 2, 2.3);
  }
  for (const { k, box } of meta.silk ?? []) {
    if (k === "usb") continue;
    const m = 0.3;
    const [x0, z0, x1, z1] = box;
    g.strokeRect(X(x0 - m), Z(z0 - m), (x1 - x0 + 2 * m) * PX, (z1 - z0 + 2 * m) * PX);
    if (k === "ic") {
      g.beginPath();
      g.arc(X(x0 + 0.9), Z(z0 + 0.9), 0.3 * PX, 0, 2 * Math.PI);
      g.fill();
    }
    if (k === "EN" || k === "BOOT") say(g, k, X((x0 + x1) / 2), Z(z0 - m - 0.85), 1.0, 0);
  }
  decal(c, w, l, 0, top + 0.02, 0);

  const groove = new THREE.MeshStandardMaterial({ color: "#3d2c06", roughness: 0.6 });
  const grooveGeo = new THREE.BoxGeometry(2.58, 2.58, 0.18);
  for (const sideOf of [(x: number) => x < 0, (x: number) => x > 0]) {
    const row = meta.pins.filter((p) => sideOf(p.x)).sort((a, b) => a.z - b.z);
    for (let i = 0; i + 1 < row.length; i++) {
      const gr = new THREE.Mesh(grooveGeo, groove);
      gr.position.set(row[i].x, -1.27, (row[i].z + row[i + 1].z) / 2);
      group.add(gr);
    }
  }

  if (!meta.shield) return;
  const [sx0, sz0, sx1, sz1, sy] = meta.shield;
  const sw = sx1 - sx0;
  const sl = sz1 - sz0;
  const e = document.createElement("canvas");
  e.width = Math.round(sw * PX);
  e.height = Math.round(sl * PX);
  const h = e.getContext("2d")!;
  h.fillStyle = "#1c1c1c";
  say(h, "ESP32-WROOM-32", e.width / 2, sl * 0.3 * PX, 1.5, 0, sw - 2);
  say(h, "Wi-Fi · Bluetooth", e.width / 2, sl * 0.3 * PX + 2.1 * PX, 0.95, 0, sw - 3);
  h.beginPath();
  h.arc(1.6 * PX, (sl - 1.6) * PX, 0.45 * PX, 0, 2 * Math.PI);
  h.fill();
  decal(e, sw, sl, (sx0 + sx1) / 2, sy + 0.01, (sz0 + sz1) / 2);
}

// Pastilla de texto de un cable.
function pillTexture(text: string, bg: string, fg: string) {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 104;
  const g = c.getContext("2d")!;
  g.font = `700 44px "Inter Variable", "Segoe UI", sans-serif`;
  const w = Math.min(372, g.measureText(text).width + 56);
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect((384 - w) / 2, 8, w, 88, 44);
  g.fill();
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 192, 54, 340);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class BoardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(32, 1, 1, 1000);
  private controls: OrbitControls;
  private group: THREE.Group | null = null;
  private marksGroup: THREE.Group | null = null;
  private pins = new Map<string, PinRecord>();
  private hits: THREE.Mesh[] = [];
  private pulse: THREE.Mesh[] = [];
  private model: BoardModel | null = null;
  private loading: BoardModel | null = null;
  private marks: BoardMark[] = [];
  private pick: BoardPick | null = null;
  private pcbTop = 1.5;
  private pinBottom = -8;
  private boardLength = 52;
  private focusZ = 0;
  private userMoved = false;
  private lastCam: CameraView = "front";
  private anim: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t: number } | null = null;
  private frame = 0;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private themeObserver: MutationObserver;
  private tip: HTMLDivElement;
  private reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Lanza error si la computadora no puede dibujar 3D (sin WebGL).
  constructor(
    private host: HTMLElement,
    private onPick: (pin: BoardPin) => void
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.className = "board-viewer__canvas";
    canvas.setAttribute("aria-label", "Modelo 3D de la placa ESP32. Arrastra para girarla y usa la rueda para acercarte.");
    this.tip = document.createElement("div");
    this.tip.className = "board-viewer__tip";
    this.tip.hidden = true;
    host.append(canvas, this.tip);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 25;
    this.controls.maxDistance = 190;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.addEventListener("start", () => {
      this.userMoved = true;
    });

    // Las luces de three.js ya son físicas: las intensidades de la maqueta (r128) van por π.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6570, 0.95 * Math.PI));
    const sun = new THREE.DirectionalLight(0xffffff, 0.85 * Math.PI);
    sun.position.set(30, 80, 40);
    this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xffffff, 0.3 * Math.PI);
    rim.position.set(-40, 30, -60);
    this.scene.add(rim);

    this.bindPointer(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    // Los colores de los cables vienen del tema: al cambiarlo se repintan.
    this.themeObserver = new MutationObserver(() => this.drawMarks());
    this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.fonts?.ready.then(() => this.drawMarks());
    this.loop(performance.now());
  }

  async setModel(model: BoardModel): Promise<void> {
    if (this.model === model || this.loading === model) return;
    this.loading = model;
    const parts = await loadModel(model);
    if (this.disposed || this.loading !== model) return;
    this.loading = null;
    this.build(model, parts);
  }

  setState(marks: BoardMark[], pick: BoardPick | null) {
    const refit = (marks.length > 0) !== (this.marks.length > 0);
    this.marks = marks;
    this.pick = pick;
    this.drawMarks();
    // Con cables hace falta espacio a los lados para sus etiquetas, y sin ellos no.
    if (refit && !this.userMoved) this.setCam(this.lastCam);
  }

  setCam(kind: CameraView, instant = false) {
    if (!this.model) return;
    this.lastCam = kind;
    this.userMoved = false;
    const target = new THREE.Vector3(0, 0, kind === "zoom" ? this.focusZ : 0);
    const d = this.fitDistance();
    const pos =
      kind === "top"
        ? new THREE.Vector3(0, d * 1.02, 0.1)
        : kind === "zoom"
          ? new THREE.Vector3(0, d * 0.5, this.focusZ + d * 0.32)
          : new THREE.Vector3(0, d * 0.74, d * 0.67);
    const t = instant || this.reduced ? 1 : 0;
    this.anim = { from: this.camera.position.clone(), to: pos, tFrom: this.controls.target.clone(), tTo: target, t };
    if (t === 1) {
      this.camera.position.copy(pos);
      this.controls.target.copy(target);
      this.controls.update();
    }
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.themeObserver.disconnect();
    this.controls.dispose();
    this.clearMarks();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.tip.remove();
  }

  // --- Armado ---

  private build(model: BoardModel, parts: { color: string; geometry: THREE.BufferGeometry }[]) {
    if (this.group) this.scene.remove(this.group);
    const meta = MODELS[model];
    this.model = model;
    this.pcbTop = meta.pcb.top;
    this.boardLength = meta.pcb.l;
    this.pinBottom = Math.min(...meta.pins.map((p) => p.yBottom));
    const group = new THREE.Group();
    for (const part of parts) group.add(new THREE.Mesh(part.geometry, partMaterial(part.color)));
    if (model === 30) addSilk30(group, meta, this.renderer.capabilities.getMaxAnisotropy());

    // Pines del modelo por lado, de la antena (arriba, z negativa) al USB, en el
    // mismo orden que la lista de la placa.
    const bySide = (left: boolean) => meta.pins.filter((p) => (left ? p.x < 0 : p.x > 0)).sort((a, b) => a.z - b.z);
    const sides = { L: bySide(true), R: bySide(false) };
    this.pins = new Map();
    this.hits = [];
    const hitGeo = new THREE.CylinderGeometry(1.15, 1.15, this.pcbTop + 3 - this.pinBottom, 10);
    const ringGeo = new THREE.TorusGeometry(1.02, 0.16, 8, 28);
    for (const pin of BOARDS[model].pins) {
      const mp = sides[pin.side][pin.index];
      if (!mp) continue;
      const hit = new THREE.Mesh(hitGeo, new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(mp.x, (this.pcbTop + 3 + this.pinBottom) / 2, mp.z);
      hit.userData.key = pinKey(pin);
      group.add(hit);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x84c642, transparent: true }));
      ring.rotation.x = Math.PI / 2;
      ring.position.set(mp.x, this.pcbTop + 0.08, mp.z);
      ring.visible = false;
      group.add(ring);
      this.hits.push(hit);
      this.pins.set(pinKey(pin), { pin, x: mp.x, z: mp.z, ring });
    }

    // Sombra suave bajo la placa (textura radial, sin calcular sombras).
    const sc = document.createElement("canvas");
    sc.width = sc.height = 128;
    const sg = sc.getContext("2d")!;
    const grad = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(meta.pcb.w * 2.2, meta.pcb.l * 1.6),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = this.pinBottom - 8;
    group.add(shadow);

    this.marksGroup = new THREE.Group();
    group.add(this.marksGroup);
    this.group = group;
    this.scene.add(group);
    this.drawMarks();
    this.resize(true);
    this.setCam(this.lastCam, true);
  }

  // --- Cables y anillos ---

  private color(value: string): string {
    return value.startsWith("--") ? getComputedStyle(this.host).getPropertyValue(value).trim() || "#888" : value;
  }

  private clearMarks() {
    if (!this.marksGroup) return;
    for (const o of [...this.marksGroup.children]) {
      const mesh = o as THREE.Mesh | THREE.Sprite;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material & { map?: THREE.Texture | null };
      mat.map?.dispose();
      mat.dispose();
      this.marksGroup.remove(o);
    }
  }

  private drawMarks() {
    if (!this.marksGroup || this.disposed) return;
    this.clearMarks();
    this.pulse = [];
    const pick = this.pick;
    const lime = this.color("--lime");
    for (const rec of this.pins.values()) {
      rec.ring.visible = false;
      rec.ring.scale.setScalar(1);
      if (pick && pick.canPick(rec.pin)) {
        rec.ring.visible = true;
        rec.ring.material.color.set(lime);
        rec.ring.material.opacity = 0.85;
      }
      if (pick?.selectedKey === pinKey(rec.pin)) {
        rec.ring.visible = true;
        rec.ring.material.opacity = 1;
        this.pulse.push(rec.ring);
      }
    }
    // Acomodo de etiquetas por lado, de la más lejana a la más cercana: con la
    // cámara de frente una etiqueta sube 0.74 por mm hacia atrás y 0.67 por mm
    // de altura. Si una quedaría encima de la anterior, se baja.
    const lifts = new Map<string, number>();
    for (const side of ["L", "R"]) {
      const list = this.marks
        .map((mk) => ({ mk, rec: this.pins.get(mk.key) }))
        .filter((x): x is { mk: BoardMark; rec: PinRecord } => !!x.rec && x.rec.pin.side === side)
        .sort((a, b) => a.rec.z - b.rec.z);
      let prev = Infinity;
      for (const { mk, rec } of list) {
        const base = -rec.z * 0.74;
        const lift = Math.min(0, (prev - 3.1 - base) / 0.67);
        lifts.set(mk.key, lift);
        prev = base + lift * 0.67;
      }
    }
    const surface = this.color("--color-surface");
    const onColor = this.color("--cg-on-c");
    for (const mk of this.marks) {
      const rec = this.pins.get(mk.key);
      if (!rec) continue;
      const css = this.color(mk.color);
      this.addWire(rec, css, mk.text, mk.strong, lifts.get(mk.key) ?? 0, surface, onColor);
      if (mk.strong && !pick) {
        rec.ring.visible = true;
        rec.ring.material.color.set(css);
        rec.ring.material.opacity = 1;
        this.pulse.push(rec.ring);
      }
    }
    // Dónde enfocar con "Acercar al paso".
    const strong = this.marks.filter((m) => m.strong).map((m) => this.pins.get(m.key)).filter((r): r is PinRecord => !!r);
    this.focusZ = strong.length ? strong.reduce((a, r) => a + r.z, 0) / strong.length : 0;
  }

  // Cable de puente: su conector entra por la punta de abajo del pin (como en la
  // placa real), el cable sale hacia un lado y sube hasta su etiqueta.
  private addWire(rec: PinRecord, css: string, text: string, strong: boolean, lift: number, surface: string, onColor: string) {
    const group = this.marksGroup!;
    const s = rec.pin.side === "L" ? -1 : 1;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 7, 2.4), new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.7 }));
    const hs = Math.min(1, (-2.4 - this.pinBottom + 1) / 7);
    housing.position.set(rec.x, this.pinBottom - 0.4, rec.z);
    housing.scale.y = hs;
    group.add(housing);
    const y0 = this.pinBottom;
    const pts = [
      new THREE.Vector3(rec.x, y0 - 0.4 - 3.5 * hs, rec.z),
      new THREE.Vector3(rec.x, y0 - 6.5, rec.z),
      new THREE.Vector3(rec.x + s * 3.8, y0 - 4.5, rec.z),
      new THREE.Vector3(rec.x + s * 5.8, -2 + lift, rec.z),
      new THREE.Vector3(rec.x + s * 6, this.pcbTop + 3 + lift, rec.z),
    ];
    const col = new THREE.Color(css);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, strong ? 0.55 : 0.42, 10),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.45, emissive: col.clone().multiplyScalar(strong ? 0.25 : 0.08) })
    );
    group.add(tube);
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: pillTexture(text, strong ? css : surface, strong ? onColor : css), depthTest: false })
    );
    sprite.scale.set(10, 2.7, 1);
    const end = pts[pts.length - 1];
    sprite.position.set(end.x + s * 4.4, end.y + 1.4, rec.z);
    sprite.renderOrder = 5;
    group.add(sprite);
  }

  // --- Cámara y tamaño ---

  // Distancia para que quepan la placa y su largo y, si hay cables, sus
  // etiquetas a los lados (unos 62 mm de ancho; sin cables basta la placa).
  private fitDistance() {
    const t = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const halfWidth = this.marks.length > 0 ? 31 : 19;
    return Math.max((this.boardLength * 0.6) / t, halfWidth / (t * this.camera.aspect));
  }

  private resize(force = false) {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    const canvas = this.renderer.domElement;
    // Con la interfaz agrandada (--ui-zoom) el lienzo se estira: se dibuja con
    // más pixeles para que la placa no se vea borrosa.
    const wanted = Math.min(2.5, (devicePixelRatio || 1) * cssZoom(this.host));
    if (Math.abs(wanted - this.renderer.getPixelRatio()) > 0.01) {
      this.renderer.setPixelRatio(wanted);
      force = true;
    }
    const ratio = this.renderer.getPixelRatio();
    if (force || canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      this.renderer.setSize(w, h, true);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (!this.userMoved && this.model) this.setCam(this.lastCam, true);
    }
  }

  // --- Tocar y pasar el mouse por los pines ---

  private bindPointer(canvas: HTMLCanvasElement) {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hitAt = (ev: PointerEvent): PinRecord | null => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.hits, false)[0];
      return hit ? (this.pins.get(hit.object.userData.key as string) ?? null) : null;
    };
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener("pointerup", (e) => {
      // Un arrastre gira la placa; solo un toque elige el pin.
      const moved = !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6;
      down = null;
      if (moved || !this.pick) return;
      const rec = hitAt(e);
      if (!rec) return;
      // El globito decía si servía antes de elegirlo; ya no aplica.
      this.tip.hidden = true;
      this.onPick(rec.pin);
    });
    canvas.addEventListener("pointermove", (e) => {
      const rec = hitAt(e);
      if (!rec) {
        this.tip.hidden = true;
        canvas.style.cursor = "grab";
        return;
      }
      const pick = this.pick;
      this.tip.textContent = pick ? pick.tip(rec.pin) : rec.pin.label;
      canvas.style.cursor = pick ? (pick.canPick(rec.pin) ? "pointer" : "not-allowed") : "grab";
      // El rectángulo y el mouse vienen en pixeles de pantalla; left/top se
      // escriben sin la escala de la interfaz (--ui-zoom).
      const r = this.host.getBoundingClientRect();
      const z = cssZoom(this.host);
      this.tip.style.left = `${Math.min(r.width / z - 130, Math.max(130, (e.clientX - r.left) / z))}px`;
      this.tip.style.top = `${(e.clientY - r.top) / z}px`;
      this.tip.hidden = false;
    });
    canvas.addEventListener("pointerleave", () => {
      this.tip.hidden = true;
    });
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (document.hidden) return;
    if (this.anim && this.anim.t < 1) {
      this.anim.t = Math.min(1, this.anim.t + 0.036);
      const k = 1 - Math.pow(1 - this.anim.t, 3);
      this.camera.position.lerpVectors(this.anim.from, this.anim.to, k);
      this.controls.target.lerpVectors(this.anim.tFrom, this.anim.tTo, k);
    }
    if (!this.reduced) {
      const s = 1 + 0.18 * (0.5 + 0.5 * Math.sin(now / 260));
      for (const r of this.pulse) r.scale.setScalar(s);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}
