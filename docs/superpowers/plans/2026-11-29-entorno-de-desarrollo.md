# Plan: entorno de desarrollo listo para el equipo

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** que cualquier integrante prepare su PC con `Preparar.bat` y que `npm run tauri dev` revise el entorno antes de abrir.

**Architecture:** `scripts/doctor.mjs` contiene las revisiones (funciones puras + sondas de Windows) y sirve de CLI. `scripts/tauri.mjs` envuelve al CLI de Tauri y las llama. `scripts/preparar.ps1` instala lo que falte, delega en el doctor y compila.

**Tech Stack:** Node sin dependencias, Windows PowerShell 5.1, winget, `node --test`.

**Spec:** `docs/superpowers/specs/2026-11-29-entorno-de-desarrollo-design.md`

## Global Constraints

- Solo Windows. Node `>=22.12.0`. Rust `1.95.0` con host MSVC. Puerto 5173.
- Mensajes en español y con la solución al lado. Smart App Control solo avisa.
- `doctor.mjs` y `tauri.mjs` no importan nada de `node_modules`.
- Los archivos de prueba no se llaman `*.test.*`: la rama `pruebas` usa vitest y los recogería.
- `preparar.ps1` en UTF-8 con BOM. Commits solo cuando el usuario los pida.

## Review Focus

- Rust instalado pero fuera del PATH: pide reabrir la terminal, no reinstalar.
- C++ Build Tools sin Windows SDK: se marca como faltante.
- Visual Studio presente sin C++: `preparar.ps1` lo modifica, porque `winget install` no agrega componentes.
- `node_modules` con lock correcto pero una carpeta borrada: se considera atrasado.
- Paquetes opcionales de otra plataforma ausentes: no cuentan como atraso.

### Task 1: Doctor

**Files:** Create `scripts/doctor.mjs`, `scripts/doctor.selftest.mjs`

**Interfaces (produce):**
- `isNodeSupported(version: string): boolean`
- `isMsvcHost(rustcVerbose: string): boolean`
- `outdatedPackages(lock, installed, exists: (path) => boolean): string[]`
- `probePort(port: number): Promise<"free" | "busy" | "reserved">`
- `ensureEnvironment({ port: boolean }): Promise<boolean>`: imprime, instala dependencias si hace falta y devuelve si se puede seguir.

- [ ] Pruebas: Node 22.11/20.19 no, 22.12/24/26 sí; host gnu no, msvc sí; paquete ausente, distinto, opcional ausente y carpeta borrada; puerto ocupado en IPv4 y en IPv6.
- [ ] `node --test scripts/doctor.selftest.mjs` falla (no existe el módulo).
- [ ] Implementar; repetir hasta que pase.

### Task 2: Envoltura de Tauri y versiones

**Files:** Create `scripts/tauri.mjs`, `.nvmrc` (`24`), `rust-toolchain.toml`; Modify `package.json`, `package-lock.json`

- [ ] `tauri` → `node scripts/tauri.mjs`; `doctor` → `node scripts/doctor.mjs`; `engines.node`.
- [ ] `dev` revisa todo, `build` sin puerto, lo demás pasa directo; conserva el código de salida y los argumentos.
- [ ] `npm run tauri -- --version` imprime `tauri-cli` sin revisar; con 5173 ocupado, `npm run tauri dev` sale con código 1.

### Task 3: Preparador

**Files:** Create `Preparar.bat`, `scripts/preparar.ps1`, `.gitattributes` (`*.bat` y `*.ps1` con CRLF)

- [ ] Parámetro `-SoloRevisar`: informa y no instala ni compila.
- [ ] Orden: winget → Node → C++ → WebView2 → Rust → doctor → `vite build` → `cargo build --no-default-features` (igual que `tauri dev`, deja la caché lista). Registro en `preparar.log`.
- [ ] Ejecutarlo completo en esta PC con Windows PowerShell 5.1.

### Task 4: Documentación y verificación

**Files:** Modify `README.md`, `CLAUDE.md`

- [ ] Documentar `Preparar.bat` y `npm run doctor`; corregir la versión de Node.
- [ ] Simular: PATH sin Rust, dependencias atrasadas, puerto ocupado.
- [ ] `npm run tauri dev` abre la ventana; cerrar y liberar 5173. `npm run build` y `npm run analyze -- examples/` sin errores.
