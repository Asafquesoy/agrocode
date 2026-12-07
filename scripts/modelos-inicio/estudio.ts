// Mesa de fotos de "Lo que vas a necesitar" (Inicio, primera vez).
//
// Arma cada escena con los modelos 3D convertidos (ver LEEME.md), les pone la
// paleta común y saca una foto fija de cada una con las mismas luces que la
// placa de "Cómo conectar". Se abre con el servidor de Vite:
//
//   http://localhost:5173/scripts/modelos-inicio/estudio.html          → las 5 fotos en una hoja
//   …/estudio.html?ver=bomba                                           → una sola, para moverla con el mouse
//   …/estudio.html?guardar                                             → además las manda a guardar.mjs
//
// Ninguna de estas piezas va dentro de la app: solo las imágenes que salen.
import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import placas from "../../src/assets/boards/placas.json";
import placa38Url from "../../src/assets/boards/placa38.bin?url";

const CONVERTIDOS = "/documentos/modelos%203d/convertidos/";
// Tamaño de cada foto: el doble de lo más grande que se pinta en pantalla
// (≈ 320 × 200 px CSS con --ui-zoom 1.25), para que se vea nítida.
const ANCHO = 720;
const ALTO = 450;

// --- Paleta común ---------------------------------------------------------
// La bomba y el relevador van en azul porque así se reconocen; las tarjetas de
// los sensores, que en la tienda vienen de cualquier color, van en el verde
// bosque de la barra de la app, con pistas doradas y piezas blancas o negras.
const C = {
  tarjeta: "#2c553b",
  tarjetaOrilla: "#1f3d2b",
  serigrafia: "#eef3ea",
  dorado: "#d8b25a",
  plata: "#c4cac6",
  cobre: "#c98a4a",
  blanco: "#eceee6",
  negro: "#1c211e",
  grisOscuro: "#3a423d",
  pasivo: "#b59b70",
  azul: "#2f78c4",
  azulOscuro: "#215b9c",
  azulClaro: "#4b93d6",
  rojo: "#c8463a",
  verdeLed: "#84c642",
};

type Acabado = "plastico" | "metal" | "dorado" | "brillo";

function material(color: string, acabado: Acabado = "plastico") {
  switch (acabado) {
    case "metal":
      return new THREE.MeshStandardMaterial({ color, metalness: 0.75, roughness: 0.32 });
    case "dorado":
      return new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.3 });
    case "brillo":
      return new THREE.MeshStandardMaterial({ color, metalness: 0.05, roughness: 0.35 });
    default:
      return new THREE.MeshStandardMaterial({ color, metalness: 0.08, roughness: 0.6 });
  }
}

// --- Lectura de los modelos ----------------------------------------------

type Grupo = { mesh: THREE.Mesh; caja: THREE.Box3; nombre: string };

// Lee un OBJ en metros y lo deja en milímetros; cada grupo del OBJ es una pieza
// (o una cara, en los que salen de SolidWorks) que `pintar` decide de qué color va.
async function leerObj(nombre: string, pintar: (g: Grupo) => THREE.Material): Promise<THREE.Group> {
  const obj = await new OBJLoader().loadAsync(CONVERTIDOS + nombre + ".obj");
  const grupo = new THREE.Group();
  for (const hijo of [...obj.children]) {
    const mesh = hijo as THREE.Mesh;
    let g = mesh.geometry as THREE.BufferGeometry;
    g.scale(1000, 1000, 1000);
    // Los de FreeCAD y el STL no traen normales: se suavizan las caras que
    // doblan menos de 30° y las demás quedan con arista.
    if (nombre === "suelo" || nombre === "aht20") g = toCreased(g, Math.PI / 6);
    g.computeBoundingBox();
    const m = new THREE.Mesh(g);
    m.material = pintar({ mesh: m, caja: g.boundingBox!.clone(), nombre: mesh.name });
    grupo.add(m);
  }
  return grupo;
}

// Normales con arista: separa los vértices donde las caras doblan más de `angulo`.
function toCreased(g: THREE.BufferGeometry, angulo: number): THREE.BufferGeometry {
  const plano = g.index ? g.toNonIndexed() : g;
  const pos = plano.getAttribute("position");
  const n = pos.count;
  const caras: THREE.Vector3[] = [];
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    caras.push(new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize());
  }
  const clave = (i: number) => `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
  const porPunto = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = clave(i);
    const l = porPunto.get(k);
    if (l) l.push(i);
    else porPunto.set(k, [i]);
  }
  const normales = new Float32Array(n * 3);
  const cos = Math.cos(angulo);
  for (let i = 0; i < n; i++) {
    const fi = caras[Math.floor(i / 3)];
    const suma = new THREE.Vector3();
    for (const j of porPunto.get(clave(i))!) {
      const fj = caras[Math.floor(j / 3)];
      if (fi.dot(fj) >= cos) suma.add(fj);
    }
    suma.normalize();
    normales.set([suma.x, suma.y, suma.z], i * 3);
  }
  plano.setAttribute("normal", new THREE.BufferAttribute(normales, 3));
  return plano;
}

// La placa de 38 pines, igual que en "Cómo conectar" (boardScene.ts).
async function placaEsp32(): Promise<THREE.Group> {
  const meta = placas["38"];
  const buf = await (await fetch(placa38Url)).arrayBuffer();
  const grupo = new THREE.Group();
  const DORADOS = new Set(["#e8ad23", "#f4e5a7", "#99825e"]);
  const METALES = new Set(["#a0a0a0", "#908e8b"]);
  for (const c of meta.chunks) {
    const q = new Uint16Array(buf, c.v, c.vc * 3);
    const pos = new Float32Array(c.vc * 3);
    for (let i = 0; i < q.length; i++) pos[i] = meta.min[i % 3] + q[i] * meta.scale[i % 3];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, c.n, c.vc * 3), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, c.i, c.ic), 1));
    const acabado: Acabado = DORADOS.has(c.color) ? "dorado" : METALES.has(c.color) ? "metal" : "plastico";
    grupo.add(new THREE.Mesh(g, material(c.color, acabado)));
  }
  return grupo;
}

// Letras blancas sobre la tarjeta, como la serigrafía de verdad.
function serigrafia(lineas: string[], ancho: number, alto: number, tam: number, raya?: number): THREE.Mesh {
  const px = 24; // px por mm
  const cv = document.createElement("canvas");
  cv.width = ancho * px;
  cv.height = alto * px;
  const g = cv.getContext("2d")!;
  g.fillStyle = C.serigrafia;
  g.font = `600 ${tam * px}px "Segoe UI", system-ui, sans-serif`;
  g.textBaseline = "middle";
  lineas.forEach((l, i) => g.fillText(l, 1.2 * px, (alto / 2 + (i - (lineas.length - 1) / 2) * tam * 1.45) * px));
  if (raya !== undefined) g.fillRect(raya * px, 0.8 * px, 0.35 * px, (alto - 1.6) * px);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(ancho, alto),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 })
  );
}

// --- Las escenas -------------------------------------------------------------

type Escena = {
  nombre: string;
  armar: () => Promise<THREE.Object3D>;
  // Dirección desde donde mira la cámara (grados): giro alrededor del eje vertical y altura.
  giro: number;
  altura: number;
};

async function cableUsb(): Promise<THREE.Object3D> {
  const usb = await leerObj("usb", ({ caja }) => (caja.min.y >= -0.05 ? material(C.plata, "metal") : material(C.grisOscuro, "brillo")));
  // El modelo trae el conector y el alivio del cable; el cable se dibuja aquí.
  const curva = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -25.5, 0.25),
    new THREE.Vector3(0, -34, 0.25),
    new THREE.Vector3(-6, -44, 0.25),
    new THREE.Vector3(-16, -46, 0.25),
    new THREE.Vector3(-24, -38, 0.25),
    new THREE.Vector3(-26, -26, 0.25),
  ]);
  usb.add(new THREE.Mesh(new THREE.TubeGeometry(curva, 120, 1.05, 24), material(C.grisOscuro, "brillo")));
  const tapa = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 12), material(C.grisOscuro, "brillo"));
  tapa.position.copy(curva.getPoint(1));
  usb.add(tapa);
  // Acostado, con el conector hacia la derecha.
  usb.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
  return envolver(usb);
}

async function sensorSuelo(): Promise<THREE.Object3D> {
  let chip = 0;
  const suelo = await leerObj("suelo", ({ caja, nombre }) => {
    const s = caja.getSize(new THREE.Vector3());
    if (s.z > 50) return material(C.tarjeta); // la tarjeta
    if (nombre.includes("JST")) return material(C.blanco);
    chip++;
    if (s.x > 3 || s.z > 4) return material(C.negro, "brillo"); // el integrado
    return chip % 3 === 0 ? material(C.pasivo) : material(C.negro);
  });
  // Tarjeta: x 23 mm de ancho, z 98 mm de largo, componentes hacia +y.
  const caja = new THREE.Box3().setFromObject(suelo);
  const tarjeta = suelo.children.find((m) => new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).z > 50)!;
  const tb = new THREE.Box3().setFromObject(tarjeta);
  const texto = serigrafia(["Capacitive Soil", "Moisture Sensor v1.2"], 62, 15, 3.1, 60.6);
  texto.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  texto.position.set((tb.min.x + tb.max.x) / 2, tb.max.y + 0.02, tb.min.z + 14 + 31);
  // La punta está del lado de z mínima si el conector queda del otro lado.
  const conector = suelo.children.find((m) => m.name.includes("JST") || (m as THREE.Mesh).geometry.boundingBox!.max.y > tb.max.y + 4);
  const conectorZ = conector ? new THREE.Box3().setFromObject(conector).getCenter(new THREE.Vector3()).z : caja.max.z;
  if (conectorZ < (caja.min.z + caja.max.z) / 2) {
    texto.rotation.z = -Math.PI / 2;
    texto.position.z = tb.max.z - 14 - 31;
  }
  texto.rotation.z += Math.PI; // se lee de la punta hacia el conector
  suelo.add(texto);
  return envolver(suelo);
}

async function sensorLluvia(): Promise<THREE.Object3D> {
  const lluvia = await leerObj("lluvia", ({ caja }) => {
    const s = caja.getSize(new THREE.Vector3());
    const fuera = caja.max.z > 51.7 || caja.min.z < 50.3; // los pines y su base de plástico
    if (fuera) return s.x > 1.5 && s.y > 1.5 ? material(C.negro) : material(C.dorado, "dorado");
    if (caja.min.z >= 51.39 && !(s.x > 35 && s.y > 45)) return material(C.dorado, "dorado"); // pistas
    return material(C.tarjeta);
  });
  lluvia.rotation.x = -Math.PI / 2; // la placa acostada, pistas hacia arriba
  return envolver(lluvia);
}

async function sensorAht20(): Promise<THREE.Object3D> {
  const aht = await leerObj("aht20", ({ nombre, caja }) => {
    const hex = "#" + nombre.replace(/^color_/, "").slice(0, 6);
    const s = caja.getSize(new THREE.Vector3());
    if (s.x > 20 && s.y > 15) return material(C.tarjeta); // la tarjeta
    const col = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    if (hsl.s > 0.4 && hsl.l > 0.3) return material(C.dorado, "dorado");
    return material(hex, hsl.l > 0.55 ? "plastico" : "brillo");
  });
  aht.rotation.x = -Math.PI / 2;
  return envolver(aht);
}

const SUELO_GIRO = Number(new URLSearchParams(location.search).get("g") ?? -0.67);

async function sensores(): Promise<THREE.Object3D> {
  const grupo = new THREE.Group();
  // Lluvia a la izquierda, el de suelo al centro con la punta hacia quien mira y el AHT20 a la derecha.
  const lluvia = await sensorLluvia();
  lluvia.position.set(-46, 0, -8);
  lluvia.rotation.y = 0.3;
  const suelo = await sensorSuelo();
  suelo.rotation.y = SUELO_GIRO;
  suelo.position.set(0, 0, 0);
  const aht = await sensorAht20();
  aht.position.set(30, 0, 8);
  aht.rotation.y = -0.2;
  grupo.add(lluvia, suelo, aht);
  return grupo;
}

async function bomba(): Promise<THREE.Object3D> {
  const b = await leerObj("bomba", ({ caja, nombre }) => {
    const i = Number(nombre.split("_")[0].slice(1));
    if (i >= 59 && i <= 64) return material(C.cobre, "metal"); // puntas de los cables
    if (i === 53) return material(C.rojo, "brillo");
    if (caja.max.y < -0.7) return material(C.negro, "brillo"); // cable y su pasacables
    if (caja.min.y >= 43) return material(C.azulClaro); // salida de agua
    if (caja.max.y <= 0.05) return material(C.azulOscuro); // tapa de atrás
    return material(C.azul);
  });
  b.rotation.x = -Math.PI / 2; // la base hacia abajo
  return envolver(b);
}

// Relevador de un canal con el SRD-05VDC-SL-C. El modelo que llegó está en el
// formato nuevo de SketchUp, que no se puede leer sin SketchUp: se arma aquí con
// sus medidas y con la etiqueta que traía ese archivo.
async function relevador(): Promise<THREE.Object3D> {
  const g = new THREE.Group();
  const caja = (x: number, y: number, z: number, mat: THREE.Material, px: number, py: number, pz: number, r = 0) => {
    const m = new THREE.Mesh(r ? redondeada(x, y, z, r) : new THREE.BoxGeometry(x, y, z), mat);
    m.position.set(px, py + y / 2, pz);
    g.add(m);
    return m;
  };
  const tarjeta = material(C.azulOscuro);
  caja(26, 1.6, 44, tarjeta, 0, 0, 0, 0.6);
  // El relevador, con la etiqueta encima.
  const etiqueta = await new THREE.TextureLoader().loadAsync(CONVERTIDOS + "rele-etiqueta.jpg");
  etiqueta.colorSpace = THREE.SRGBColorSpace;
  etiqueta.anisotropy = 8;
  const cuerpo = material(C.azul, "brillo");
  const rel = caja(15.5, 15.3, 19, cuerpo, 2.5, 1.6, -3, 0.5);
  const tapa = new THREE.Mesh(new THREE.PlaneGeometry(15.1, 18.6), new THREE.MeshStandardMaterial({ map: etiqueta, roughness: 0.4 }));
  tapa.rotation.x = -Math.PI / 2;
  tapa.position.set(rel.position.x, 1.6 + 15.3 + 0.02, rel.position.z);
  g.add(tapa);
  // Bornera de 3 tornillos al frente.
  const bornera = material(C.azulClaro, "brillo");
  caja(15.4, 10, 7.6, bornera, 2.5, 1.6, 16.5, 0.4);
  for (let i = -1; i <= 1; i++) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.8, 28), material(C.plata, "metal"));
    t.position.set(2.5 + i * 5.08, 1.6 + 10.1, 15.6);
    g.add(t);
    const ranura = new THREE.Mesh(new THREE.BoxGeometry(3, 0.5, 0.55), material(C.grisOscuro));
    ranura.position.set(t.position.x, t.position.y + 0.3, t.position.z);
    ranura.rotation.y = 0.5;
    g.add(ranura);
    const boca = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.2, 0.3), material(C.negro));
    boca.position.set(t.position.x, 1.6 + 4, 16.5 + 3.81);
    g.add(boca);
  }
  // Pines de entrada (atrás), con su tira negra.
  caja(8, 2.5, 2.5, material(C.negro), -6.5, 1.6, -18.5);
  for (let i = -1; i <= 1; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.64, 8.5, 0.64), material(C.dorado, "dorado"));
    p.position.set(-6.5 + i * 2.54, 1.6 + 2.5 + 1.5, -18.5);
    g.add(p);
  }
  // Leds, transistor y diodo.
  const led = (col: string, x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 2.2), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.3 }));
    m.position.set(x, 1.6 + 0.4, z);
    g.add(m);
  };
  led(C.rojo, -10.5, -15);
  led(C.verdeLed, -10.5, 9);
  caja(2.9, 1.1, 1.6, material(C.negro), -9.5, 1.6, -6);
  caja(3.6, 1.8, 1.6, material(C.negro), -10, 1.6, 2);
  caja(1.6, 0.6, 3.2, material(C.pasivo), -10, 1.6, -10);
  return envolver(g);
}

function redondeada(x: number, y: number, z: number, r: number): THREE.BufferGeometry {
  const forma = new THREE.Shape();
  const w = x / 2 - r,
    h = z / 2 - r;
  forma.moveTo(-w, -z / 2);
  forma.lineTo(w, -z / 2);
  forma.quadraticCurveTo(x / 2, -z / 2, x / 2, -h);
  forma.lineTo(x / 2, h);
  forma.quadraticCurveTo(x / 2, z / 2, w, z / 2);
  forma.lineTo(-w, z / 2);
  forma.quadraticCurveTo(-x / 2, z / 2, -x / 2, h);
  forma.lineTo(-x / 2, -h);
  forma.quadraticCurveTo(-x / 2, -z / 2, -w, -z / 2);
  const geo = new THREE.ExtrudeGeometry(forma, { depth: y, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, y / 2, 0);
  return geo;
}

async function placa(): Promise<THREE.Object3D> {
  return envolver(await placaEsp32());
}

// Centra la pieza en x/z y la apoya en y = 0.
function envolver(obj: THREE.Object3D): THREE.Object3D {
  const g = new THREE.Group();
  g.add(obj);
  const caja = new THREE.Box3().setFromObject(g);
  const c = caja.getCenter(new THREE.Vector3());
  obj.position.x -= c.x;
  obj.position.z -= c.z;
  obj.position.y -= caja.min.y;
  return g;
}

const ESCENAS: Escena[] = [
  { nombre: "placa", armar: placa, giro: -38, altura: 38 },
  { nombre: "cable", armar: cableUsb, giro: -30, altura: 42 },
  { nombre: "sensores", armar: sensores, giro: -22, altura: 40 },
  { nombre: "relevador", armar: relevador, giro: -40, altura: 32 },
  { nombre: "bomba", armar: bomba, giro: -50, altura: 22 },
];

// --- Foto ---------------------------------------------------------------------

function sombra(caja: THREE.Box3): THREE.Mesh {
  const sc = document.createElement("canvas");
  sc.width = sc.height = 128;
  const sg = sc.getContext("2d")!;
  const grad = sg.createRadialGradient(64, 64, 6, 64, 64, 64);
  grad.addColorStop(0, "rgba(20,33,26,.24)");
  grad.addColorStop(1, "rgba(20,33,26,0)");
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 128, 128);
  const s = caja.getSize(new THREE.Vector3());
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(s.x * 1.35, s.z * 1.35),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set((caja.min.x + caja.max.x) / 2, caja.min.y - 0.05, (caja.min.z + caja.max.z) / 2);
  return m;
}

function escenario(renderer: THREE.WebGLRenderer): THREE.Scene {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6570, 0.7 * Math.PI));
  const sol = new THREE.DirectionalLight(0xffffff, 0.8 * Math.PI);
  sol.position.set(30, 80, 40);
  scene.add(sol);
  const contra = new THREE.DirectionalLight(0xffffff, 0.3 * Math.PI);
  contra.position.set(-40, 30, -60);
  scene.add(contra);
  return scene;
}

// Encuadra la caja: busca la distancia y el centro con que ocupa el 88 % del cuadro.
function encuadrar(camara: THREE.PerspectiveCamera, caja: THREE.Box3, giro: number, altura: number) {
  const dir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - altura), THREE.MathUtils.degToRad(giro));
  const centro = caja.getCenter(new THREE.Vector3());
  let dist = caja.getSize(new THREE.Vector3()).length() * 2;
  const esquinas: THREE.Vector3[] = [];
  for (const x of [caja.min.x, caja.max.x]) for (const y of [caja.min.y, caja.max.y]) for (const z of [caja.min.z, caja.max.z]) esquinas.push(new THREE.Vector3(x, y, z));
  for (let paso = 0; paso < 8; paso++) {
    camara.position.copy(centro).addScaledVector(dir, dist);
    camara.lookAt(centro);
    camara.updateMatrixWorld();
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const e of esquinas) {
      const p = e.clone().project(camara);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    // Mueve el centro hacia el centro de lo que se ve y ajusta la distancia.
    const mitad = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, new THREE.Vector3().copy(centro).project(camara).z).unproject(camara);
    centro.copy(mitad);
    const lleno = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    dist *= lleno / 0.88;
  }
  camara.position.copy(centro).addScaledVector(dir, dist);
  camara.lookAt(centro);
}

async function foto(escena: Escena, interactiva: boolean): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(interactiva ? devicePixelRatio : 1);
  renderer.setSize(ANCHO, ALTO, false);
  renderer.setClearColor(0x000000, 0);
  const scene = escenario(renderer);
  const obj = await escena.armar();
  scene.add(obj);
  const caja = new THREE.Box3().setFromObject(obj);
  scene.add(sombra(caja));
  const camara = new THREE.PerspectiveCamera(20, ANCHO / ALTO, 1, 5000);
  encuadrar(camara, caja, escena.giro, escena.altura);
  if (interactiva) {
    const controles = new OrbitControls(camara, canvas);
    controles.target.copy(caja.getCenter(new THREE.Vector3()));
    renderer.setAnimationLoop(() => {
      controles.update();
      renderer.render(scene, camara);
    });
  } else {
    renderer.render(scene, camara);
  }
  return canvas;
}

async function guardar(nombre: string, canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), "image/webp", 0.9));
  const r = await fetch(`http://localhost:5199/guardar?nombre=${nombre}`, { method: "POST", body: blob });
  if (!r.ok) throw new Error(await r.text());
  return blob.size;
}

const q = new URLSearchParams(location.search);
const hoja = document.getElementById("hoja") as HTMLElement;
const info = document.getElementById("info") as HTMLElement;
const ver = q.get("ver");
// Cada sensor por separado, solo para revisarlos con ?ver=.
const SUELTAS: Escena[] = [
  { nombre: "suelo", armar: sensorSuelo, giro: -30, altura: 40 },
  { nombre: "lluvia", armar: sensorLluvia, giro: -30, altura: 40 },
  { nombre: "aht20", armar: sensorAht20, giro: -30, altura: 40 },
];
const lista = ver ? [...ESCENAS, ...SUELTAS].filter((e) => e.nombre === ver) : ESCENAS;
const tamanos: string[] = [];
for (const escena of lista) {
  const canvas = await foto(escena, Boolean(ver));
  const figura = document.createElement("figure");
  figura.append(canvas, Object.assign(document.createElement("figcaption"), { textContent: escena.nombre }));
  hoja.append(figura);
  if (q.has("guardar")) tamanos.push(`${escena.nombre}: ${Math.round((await guardar(escena.nombre, canvas)) / 1024)} KB`);
}
info.textContent = q.has("guardar") ? "Guardadas · " + tamanos.join(" · ") : "Listo";
document.body.dataset.listo = "1";
