// Revisa que esta PC pueda correr Agrocode en modo desarrollador (npm run doctor).
// Lo usa también scripts/tauri.mjs antes de abrir la app. No importa nada de
// node_modules: tiene que funcionar aunque las dependencias no estén instaladas.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEV_PORT = 5173;
const RUST_VERSION = "1.95.0"; // la misma de rust-toolchain.toml
const PREPARE = "ejecuta Preparar.bat";
const REOPEN = "cierra y vuelve a abrir la terminal (y VS Code); si sigue igual, reinicia la PC";

export function isNodeSupported(version) {
  const match = /^v?(\d+)\.(\d+)\./.exec(version);
  if (!match) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major > 22 || (major === 22 && minor >= 12);
}

export function isMsvcHost(rustcVerbose) {
  return /^host: .*-windows-msvc\s*$/m.test(rustcVerbose);
}

/** Paquetes del package-lock.json que faltan o tienen otra versión en node_modules. */
export function outdatedPackages(lock, installed, exists) {
  const outdated = [];
  for (const [location, expected] of Object.entries(lock.packages)) {
    if (location === "") continue;
    const current = installed.packages?.[location];
    const name = location.split("node_modules/").pop();
    if (!current) {
      if (!expected.optional) outdated.push(name);
    } else if (current.version !== expected.version || !exists(location)) {
      outdated.push(name);
    }
  }
  return outdated;
}

function canConnect(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const finish = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(1000, () => finish(false));
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function listenError(port, host) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (error) => resolve(error.code));
    server.listen(port, host, () => server.close(() => resolve(null)));
  });
}

/** "reserved": Windows (p. ej. Hyper-V) apartó el puerto aunque nadie lo esté usando. */
export async function probePort(port) {
  for (const host of ["127.0.0.1", "::1"]) {
    if (await canConnect(port, host)) return "busy";
  }
  const error = await listenError(port, "localhost");
  if (error === "EADDRINUSE") return "busy";
  return error === "EACCES" ? "reserved" : "free";
}

function run(command, args, stderr = "ignore") {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", stderr],
  });
  return { ok: result.status === 0, missing: result.error?.code === "ENOENT", out: result.stdout ?? "" };
}

const ok = (name, detail = "") => ({ status: "ok", name, detail });
const warn = (name, detail, fix) => ({ status: "warn", name, detail, fix });
const fail = (name, detail, fix = PREPARE) => ({ status: "fail", name, detail, fix });

function checkNode() {
  const version = process.versions.node;
  return isNodeSupported(version)
    ? ok("Node", version)
    : fail("Node", `tienes ${version} y se necesita 22.12 o más nuevo`, `${PREPARE}; si usas nvm, corre: nvm install 24`);
}

function checkRust() {
  // stderr a la vista: si falta la versión fijada, rustup la descarga aquí y conviene ver el avance.
  const rustc = run("rustc", ["-vV"], "inherit");
  if (rustc.missing) {
    const inHome = existsSync(path.join(os.homedir(), ".cargo", "bin", "rustc.exe"));
    return inHome ? fail("Rust", "está instalado, pero esta terminal no lo encuentra", REOPEN) : fail("Rust", "no está instalado");
  }
  const reinstall = `revisa tu internet y corre: rustup toolchain install ${RUST_VERSION}`;
  if (!rustc.ok) return fail("Rust", "está instalado, pero no responde (el motivo sale arriba)", reinstall);
  if (!run("cargo", ["-V"], "inherit").ok) return fail("Rust", "falta cargo", reinstall);
  if (process.platform === "win32" && !isMsvcHost(rustc.out)) {
    return fail("Rust", "es la variante GNU y Tauri necesita la de Microsoft (MSVC)", "corre: rustup set default-host x86_64-pc-windows-msvc");
  }
  const version = /^release: (\S+)/m.exec(rustc.out)?.[1] ?? "?";
  return version === RUST_VERSION
    ? ok("Rust", version)
    : warn("Rust", `tienes ${version}; el equipo usa ${RUST_VERSION}`, "si no compila, instala rustup desde https://rustup.rs");
}

function checkCpp() {
  const programs = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
  const vswhere = path.join(programs, "Microsoft Visual Studio", "Installer", "vswhere.exe");
  const found = run(vswhere, [
    "-products", "*", "-prerelease", "-latest",
    "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64",
    "-property", "displayName", "-utf8",
  ]);
  const name = found.out.trim();
  if (!found.ok || !name) return fail("C++ Build Tools", "no están instaladas");
  const sdk = path.join(programs, "Windows Kits", "10", "Lib");
  const hasSdk = existsSync(sdk) && readdirSync(sdk).some((v) => existsSync(path.join(sdk, v, "um", "x64", "kernel32.lib")));
  return hasSdk ? ok("C++ Build Tools", name) : fail("C++ Build Tools", `${name} no trae el SDK de Windows`);
}

function checkWebView2() {
  const client = "Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
  for (const key of [`HKLM\\SOFTWARE\\WOW6432Node\\${client}`, `HKLM\\SOFTWARE\\${client}`, `HKCU\\Software\\${client}`]) {
    const version = /pv\s+REG_SZ\s+(\d\S*)/.exec(run("reg", ["query", key, "/v", "pv"]).out)?.[1];
    if (version && version !== "0.0.0.0") return ok("WebView2", version);
  }
  return fail("WebView2", "no está instalado");
}

function checkSmartAppControl() {
  const { out } = run("reg", ["query", "HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy", "/v", "VerifiedAndReputablePolicyState"]);
  return /REG_DWORD\s+0x1\b/.test(out)
    ? warn("Smart App Control", "está activo y puede bloquear lo que compila Rust", "si la compilación se bloquea, revísalo en Seguridad de Windows > Control de aplicaciones y navegador")
    : ok("Smart App Control", "no bloquea");
}

function checkDependencies() {
  const read = (file) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
  let lock;
  try {
    lock = read("package-lock.json");
  } catch {
    return fail("Dependencias", "package-lock.json falta o está dañado (¿un conflicto de git sin resolver?)", "recupéralo con git antes de seguir");
  }
  let installed;
  try {
    installed = read("node_modules/.package-lock.json");
  } catch {
    return { status: "stale", name: "Dependencias", detail: "no están instaladas" };
  }
  const outdated = outdatedPackages(lock, installed, (location) => existsSync(path.join(ROOT, location, "package.json")));
  if (outdated.length === 0) return ok("Dependencias", "al día");
  const sample = outdated.slice(0, 3).join(", ") + (outdated.length > 3 ? "…" : "");
  return { status: "stale", name: "Dependencias", detail: `${outdated.length} sin actualizar (${sample})` };
}

async function checkPort() {
  const state = await probePort(DEV_PORT);
  if (state === "free") return ok(`Puerto ${DEV_PORT}`, "libre");
  if (state === "reserved") return fail(`Puerto ${DEV_PORT}`, "Windows lo tiene reservado", "reinicia la PC");
  const owner = new RegExp(`TCP\\s+\\S+:${DEV_PORT}\\s+\\S+:0\\s+\\S+\\s+(\\d+)`).exec(run("netstat", ["-ano"]).out)?.[1];
  const detail = owner ? `lo usa el proceso ${owner}` : "está ocupado";
  return fail(`Puerto ${DEV_PORT}`, detail, "cierra la otra terminal donde corre Agrocode (npm run dev o tauri dev)");
}

function print(check) {
  const mark = { ok: "✔", warn: "!", stale: "!", fail: "✘" }[check.status];
  console.log(`  ${mark} ${check.name}${check.detail ? `: ${check.detail}` : ""}`);
  if (check.fix) console.log(`      → ${check.fix}`);
}

function installDependencies() {
  console.log("\nInstalando las dependencias que cambiaron (npm ci)...\n");
  const result = spawnSync("npm ci", { cwd: ROOT, stdio: "inherit", shell: true });
  if (result.status === 0) return true;
  console.log("\n✘ No se pudieron instalar las dependencias.");
  console.log("  → cierra VS Code y otras terminales del proyecto, revisa tu internet y corre: npm install");
  return false;
}

/** Revisiones de herramientas, sin ejecutarlas. */
function toolChecks() {
  const windows = [checkCpp, checkWebView2, checkSmartAppControl];
  return [checkNode, checkRust, ...(process.platform === "win32" ? windows : [])];
}

/** Imprime la revisión, instala dependencias si hace falta y dice si se puede seguir. */
export async function ensureEnvironment({ port }) {
  console.log("Revisando el entorno de Agrocode...");
  const checks = [];
  const add = (check) => {
    checks.push(check);
    print(check);
  };
  for (const check of toolChecks()) add(check());
  const dependencies = checkDependencies();
  add(dependencies);
  // npm ci borra node_modules: no se hace con Vite corriendo, aunque no se haya pedido revisar el puerto.
  if (port || dependencies.status === "stale") add(await checkPort());

  const failed = checks.filter((check) => check.status === "fail").length;
  if (failed > 0) {
    console.log(`\n✘ ${failed === 1 ? "Hay 1 problema" : `Hay ${failed} problemas`} por resolver (arriba dice cómo).\n`);
    return false;
  }
  if (dependencies.status === "stale" && !installDependencies()) return false;
  console.log("\n✔ Todo listo.\n");
  return true;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  if (process.argv.includes("--missing")) {
    // Para preparar.ps1: solo los nombres de las herramientas que faltan, uno por línea.
    for (const check of toolChecks()) {
      const { status, name } = check();
      if (status === "fail") console.log(name);
    }
  } else {
    process.exitCode = (await ensureEnvironment({ port: true })) ? 0 : 1;
  }
}
