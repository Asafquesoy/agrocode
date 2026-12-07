// Recibe las fotos de estudio.html?guardar y las escribe en src/assets/necesitas/.
// Uso: node scripts/modelos-inicio/guardar.mjs   (se cierra solo al recibir las 5)
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const DESTINO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "src", "assets", "necesitas");
const ESPERADAS = new Set(["placa", "cable", "sensores", "relevador", "bomba"]);
mkdirSync(DESTINO, { recursive: true });

const recibidas = new Set();
const servidor = createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  const nombre = url.searchParams.get("nombre") ?? "";
  if (req.method !== "POST" || url.pathname !== "/guardar" || !ESPERADAS.has(nombre)) {
    res.writeHead(400).end("Nombre desconocido");
    return;
  }
  const partes = [];
  req.on("data", (p) => partes.push(p));
  req.on("end", () => {
    const archivo = join(DESTINO, `${nombre}.webp`);
    writeFileSync(archivo, Buffer.concat(partes));
    console.log("guardada", archivo);
    res.writeHead(200).end("ok");
    recibidas.add(nombre);
    if (recibidas.size === ESPERADAS.size) servidor.close();
  });
});
servidor.listen(5199, () => console.log("Esperando las fotos en http://localhost:5199 …"));
