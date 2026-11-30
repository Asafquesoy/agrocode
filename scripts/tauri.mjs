// `npm run tauri ...`: revisa el entorno antes de `dev` y `build` y luego llama al CLI de Tauri.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { ensureEnvironment, ROOT } from "./doctor.mjs";

const args = process.argv.slice(2);
const command = args[0];

if (command === "dev" || command === "build") {
  if (!(await ensureEnvironment({ port: command === "dev" }))) process.exit(1);
}

const cli = path.join(ROOT, "node_modules", "@tauri-apps", "cli", "tauri.js");
if (!existsSync(cli)) {
  console.error("✘ Faltan las dependencias. Ejecuta Preparar.bat o corre: npm ci");
  process.exit(1);
}

const child = spawn(process.execPath, [cli, ...args], { stdio: "inherit" });
// Ctrl+C le llega también a Tauri; aquí solo se espera a que termine de cerrar.
process.on("SIGINT", () => {});
child.on("exit", (code) => process.exit(code ?? 1));
