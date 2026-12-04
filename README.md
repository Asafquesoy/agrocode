# Agrocode

Aplicación de escritorio (Tauri + React + TypeScript) para programar dispositivos ESP32 agrícolas
sin saber programar: el agricultor registra su cultivo, sus sensores y sus equipos, arma las reglas de
riego y monitoreo con un asistente y ajusta cada condición con su control. En **Cómo conectar** ve en una
placa en 3D dónde va cada cable, o marca dónde ya los tiene si su placa está armada. La app genera el código
C++ (`.ino`), lo compila, lo sube al ESP32 por USB y guarda sola cada dispositivo. No usa internet ni Wi-Fi
para operar.

## Cómo se usa

Cada dispositivo se arma en cuatro pasos, que la barra lateral numera y marca con palomita al terminarlos:

1. **Sensores y equipos:** el cultivo y lo que se mide y se enciende.
2. **Cómo conectar:** dónde va cada cable en la placa (o marcar dónde ya está).
3. **Reglas y código:** cuándo encender o apagar cada equipo, con un asistente.
4. **Subir a la placa:** por el cable USB.

Al abrir la app, **Inicio** lleva directo al dispositivo que quedó a medias y dice si la placa está conectada;
la primera vez explica los pasos y qué piezas hacen falta. **Mis dispositivos** muestra cuánto lleva cada uno.
Todo se guarda solo.

En "Reglas y código", el panel del código sale plegado (se abre con **Ver el código**) y al agricultor solo le
muestra el C++ que va a la placa. Para el docente o el equipo, el interruptor **Ver cómo funciona por dentro**
(abajo en la barra lateral) agrega las fases del compilador: lenguaje, análisis de tipos, código intermedio y
la pestaña Escribir.

Los cambios de pantalla, abrir y cerrar ventanas o paneles y quitar cosas van animados. Si en Windows están
apagados los **Efectos de animación** (Configuración › Accesibilidad › Efectos visuales), la app cambia al
instante.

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

## Programar el ESP32

1. La primera vez, abrir un dispositivo con al menos una regla y elegir **Descargar herramientas** en el pie de
   "Reglas y código" (el paso 4 de la barra lateral lleva ahí). Baja `arduino-cli` y el soporte de ESP32 (unos 2 GB de descarga y 6 GB en disco, con internet);
   quedan en `%APPDATA%\com.omara.agrocode-app\arduino`.
2. Terminar **Cómo conectar** (entre "Sensores y equipos" y "Reglas y código"): elegir la placa (30 o 38
   pines) y seguir los pasos. Mientras falte alguno, la app no compila ni sube.
3. Conectar la placa con un cable USB **de datos**. Si la app no la detecta, instalar el controlador de su chip
   USB (por ejemplo, CP210x de Silicon Labs).
4. Mantener presionado **BOOT** en la placa, elegir **Subir al ESP32** y soltarlo cuando la app lo avise.

La temperatura y la humedad del aire se leen de un sensor AHT20 por I2C (por omisión SDA 21 y SCL 22; con la
placa ya armada se usan los pines que marque el agricultor). Para los sensores de suelo y de lluvia, el
agricultor elige con dibujos cuál se parece al suyo y la app usa sus valores típicos en seco y en mojado: son
una estimación. Calibrarlos midiendo con la placa está en pausa; ver `MEJORAS.md` antes de usarlos en un
cultivo real.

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
- `npm test` — corre las pruebas del compilador y de las reglas.
- `npm run analyze -- examples/` — corre el analizador semántico por consola.
- `npm run tauri build` — genera el instalador/ejecutable de producción.

## Estructura del proyecto

- `src/` — código del frontend (React + TypeScript). El núcleo del compilador (AST, análisis de
  tipos, generación de C++) vive en `src/compiler/`, independiente de la UI. La interfaz
  vive en `src/recipe/` y `src/components/`, y el guardado en `src/storage/`. Las pruebas (`*.test.ts`) están
  junto al código. Los modelos 3D de las placas de "Cómo conectar" están en `src/assets/boards/` y se dibujan
  con three.js (incluido en el proyecto, sin internet).
- `scripts/` — revisión del entorno (`doctor.mjs`, `tauri.mjs`), preparación de la PC (`preparar.ps1`) y el
  CLI del analizador (`analyze.ts`).
- `src-tauri/` — backend nativo en Rust: ventana, plugins y compilar/subir con `arduino-cli`
  (`src-tauri/src/compilador.rs`).
- `examples/` — programas `.agro` de ejemplo para el analizador.
- `public/` — archivos estáticos.
- `dist/` — salida del build del frontend (generada, no versionar).

Ver `ROADMAP.md` para las fases de desarrollo, `MEJORAS.md` para las mejoras (hechas, pendientes y en pausa) y `CLAUDE.md` para una
descripción más detallada de la arquitectura.

## Demostrar el analizador semántico

El analizador semántico (`src/compiler/typeChecker.ts` + `src/compiler/symbolTable.ts`) se puede
recorrer de dos formas, ambas usando el mismo código:

1. **Desde la interfaz**: prender **Ver cómo funciona por dentro** (abajo en la barra lateral, debajo de
   Apariencia). En "Reglas y código" el panel del código muestra entonces, además del C++, el Lenguaje, el
   Análisis de tipos, el Código intermedio y la pestaña **Escribir**, que permite pegar texto del lenguaje a
   mano y ver el análisis (`parseProgram` + `checkProgram`). Apagado, el agricultor solo ve el C++.
2. **Desde la consola**, con el CLI:
   ```bash
   npm run analyze -- examples/
   ```
   Analiza los `.agro` de `examples/` y compara el resultado
   contra la cabecera `// ESPERADO: VALIDO|RECHAZADO` de cada archivo.

## Notas

- El identificador de la app es `com.omara.agrocode-app`.
- Si `npm run tauri dev` dice que falta algo, ejecutar `Preparar.bat` (ver arriba).
