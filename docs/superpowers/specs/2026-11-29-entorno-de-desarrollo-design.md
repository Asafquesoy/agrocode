# Entorno de desarrollo listo para el equipo

Fecha: 2026-11-29. Tamaño: cambio pequeño.

## Intención

Que cualquier integrante pueda descargar el repo y correr Agrocode como app de escritorio en modo
desarrollador (`npm run tauri dev`), sabiendo de antemano si tiene todo instalado. Surge de que, en la PC
de un integrante, Tauri falló y no pudo abrir la aplicación de Windows. No se conoce el texto del error.

## Objetivos

- Un solo paso para preparar una PC nueva.
- Antes de abrir la app, decir en español qué falta y cómo se arregla.
- Que todos usen versiones compatibles de Node y la misma versión de Rust.

## Fuera de alcance

- Distribuir un instalador de la app, Docker, GitHub Actions, Mac y Linux.
- Las herramientas de ESP32 (`arduino-cli`), que no se usan en `main`.
- Las demás ramas: cada una recibe esto cuando se actualice con `main`.

## Qué no debe pasar

- Que el preparador diga "listo" sin haber compilado la app.
- Que la revisión bloquee a alguien por algo que no impide correr la app.

## Enfoques

- **A. Preparador + revisión automática (elegido por el usuario):** instala lo que falta y revisa en cada
  `tauri dev`. La primera vez descarga varios GB y pide administrador.
- **B. Solo revisión:** más chico, pero cada quien instala a mano y necesita Node para correrla.
- **C. Docker:** no prueba la app de Windows, que es lo que falló.

## Diseño

1. **`Preparar.bat`** (doble clic, llama a `scripts/preparar.ps1`). No necesita Node. Detecta Node, Rust,
   C++ Build Tools y WebView2; instala con `winget` solo lo que falte, instala las dependencias del repo y
   termina con una compilación de prueba de la app. Se puede repetir sin dañar nada.
2. **`scripts/doctor.mjs`** (`npm run doctor`), sin dependencias, para que funcione aun sin `node_modules`.
   Revisa Node, Rust (que sea MSVC), C++ Build Tools, WebView2, dependencias al día y puerto 5173.
   - Falta una herramienta o el puerto está ocupado: se detiene y dice cómo arreglarlo.
   - Dependencias atrasadas: las instala sola con `npm ci`, después de comprobar que el puerto está libre.
   - Smart App Control activo: solo avisa.
   - Herramienta instalada pero fuera del PATH: pide cerrar y abrir la terminal.
3. **`scripts/tauri.mjs`**: el script `tauri` de `package.json` pasa por aquí. Con `dev` hace la revisión
   completa, con `build` la hace sin el puerto y con lo demás no revisa. Los comandos no cambian.
4. **Versiones:** `engines.node` en `>=22.12.0`, `.nvmrc` y `rust-toolchain.toml` con Rust 1.95.0.
5. **Documentación:** README y la sección de comandos de `CLAUDE.md`.

## Decisiones propuestas (no las pidió el usuario)

- Solo Windows.
- Node 22.12 como mínimo: Vite acepta 20.19, pero `npm run analyze` usa una opción que no está en Node 20.
- Fijar Rust 1.95.0, la versión que hoy funciona. Cada quien la descarga una vez y recompila.

## Verificación

- En la PC actual: todo en verde y la app abre.
- Simular cada fallo: PATH sin Node ni Rust, dependencias atrasadas y puerto ocupado.
- Una instalación desde cero solo se puede confirmar en otra PC, idealmente la que falló.

## Límites

Sin administrador no se pueden instalar las Build Tools, y Smart App Control puede bloquear lo compilado. En
ambos casos se explica el problema, pero no se puede resolver desde el repo.

## A criterio de quien lo construya

Los mensajes exactos, la organización interna de los scripts y cómo se detecta cada herramienta.
