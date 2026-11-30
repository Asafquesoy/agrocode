# Agrocode

Aplicación de escritorio (Tauri + React + TypeScript) para programar dispositivos ESP32 agrícolas
sin saber programar: el agricultor registra su cultivo, sus sensores y sus equipos, arma las reglas de
riego y monitoreo con un asistente y ajusta los umbrales con sliders. La app genera el código C++ (`.ino`)
para el ESP32 y guarda sola cada dispositivo.

## Preparar una PC (Windows)

1. Clonar el repositorio con git (o hacer `git pull` si ya se tiene).
2. Doble clic en **`Preparar.bat`**. Instala con `winget` solo lo que falte (Node, Rust, C++ Build Tools de
   Microsoft, WebView2 y las dependencias del proyecto) y termina con una compilación de prueba. La primera vez
   descarga varios GB y pide permiso de administrador. Se puede repetir cuando haga falta.
3. Cuando diga "Listo", abrir una terminal **nueva** en la carpeta del proyecto.

Si la compilación de prueba falla, el detalle queda en `preparar.log`: compartir ese archivo con el equipo.

Versiones: Node 22.12 o más nuevo (`engines` en `package.json`) y Rust 1.95.0 (`rust-toolchain.toml`).

## Correr en modo desarrollador

```bash
npm run tauri dev
```

Antes de abrir la ventana revisa el entorno: si falta algo dice cómo resolverlo, y si las dependencias cambiaron
(por ejemplo, después de un `git pull`) las instala solo. Para hacer únicamente la revisión: `npm run doctor`.

| Si la revisión dice… | Qué hacer |
|---|---|
| Falta Node, Rust, C++ Build Tools o WebView2 | Ejecutar `Preparar.bat` |
| Está instalado, pero la terminal no lo encuentra | Cerrar y abrir la terminal y VS Code; si sigue igual, reiniciar |
| Puerto 5173 ocupado | Cerrar la otra terminal donde corre Agrocode |
| Smart App Control activo | Es solo un aviso; revisarlo si Windows bloquea la compilación |

## Compilar el ejecutable (build de producción)

```bash
npm run tauri build
```

El instalador/ejecutable final queda en `src-tauri/target/release/bundle/`.

## Scripts disponibles

- `npm run dev` — solo el frontend (Vite), sin la ventana nativa.
- `npm run build` — compila el frontend (TypeScript + Vite).
- `npm run doctor` — revisa que la PC tenga todo lo necesario, sin abrir la app.
- `npm run tauri dev` — corre la app completa en modo desarrollo.
- `npm run tauri build` — genera el instalador/ejecutable de producción.

## Estructura del proyecto

- `src/` — código del frontend (React + TypeScript). El núcleo del compilador (AST, análisis de
  tipos, generación de C++) vive en `src/compiler/`, independiente de la UI. La interfaz
  vive en `src/recipe/` y `src/components/`.
- `scripts/` — revisión del entorno (`doctor.mjs`, `tauri.mjs`), preparación de la PC (`preparar.ps1`) y el
  CLI del analizador (`analyze.ts`).
- `src-tauri/` — backend nativo en Rust (ventana, plugins, configuración de Tauri).
- `public/` — archivos estáticos.
- `dist/` — salida del build del frontend (generada, no versionar).

Ver `ROADMAP.md` para las fases de desarrollo (compilación/flasheo real vía `arduino-cli`, detección de
puerto serial, etc.) y `CLAUDE.md` para una
descripción más detallada de la arquitectura.

## Demostrar el analizador semántico

El analizador semántico (`src/compiler/typeChecker.ts` + `src/compiler/symbolTable.ts`) se puede
recorrer de dos formas, ambas usando el mismo código:

1. **Desde la interfaz**: la pestaña **Escribir** del panel de salida permite pegar texto del
   lenguaje a mano y ver el análisis (`parseProgram` + `checkProgram`).
2. **Desde la consola**, con el CLI:
   ```bash
   npm run analyze -- examples/
   ```
   Analiza los `.agro` de `examples/` y compara el resultado
   contra la cabecera `// ESPERADO: VALIDO|RECHAZADO` de cada archivo.

## Notas

- El identificador de la app es `com.omara.agrocode-app`.
- Si `npm run tauri dev` dice que falta algo, ejecutar `Preparar.bat` (ver arriba). jajaja pau
