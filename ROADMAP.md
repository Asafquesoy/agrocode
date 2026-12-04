# Roadmap — Agrocode

Fuente de verdad de las fases de desarrollo, pensadas para implementarse por partes en sesiones
distintas. Lo que queda deliberadamente fuera de alcance está en «Decisiones fijas». Las mejoras acordadas
que no son una fase están en `MEJORAS.md`.

**Fase actual: 3 (completada) → Fase 8 en curso** (falta el instalador; la 6 va al final)

Decisiones fijas (no re-litigar):
- Stack: **Tauri 2 + React 19 + TypeScript**, no Flutter (el PDF fuente sugiere Flutter/Dart, pero se
  evaluó y se descartó — ver CLAUDE.md).
- Desde 2026-10-15 **hay un ESP32 físico** con un AHT20 para probar; no tiene reloj RTC (Fase 6).
- Propuestas alternativas de UI (Blockly, Tarjetas) fueron eliminadas — solo queda "Receta".
- A fecha 2026-09-09 se decidió reemplazar el catálogo fijo de cultivos/sensores/actuadores por
  registro libre del usuario y agregar persistencia de configuraciones de dispositivo. El descubrimiento
  automático de sensores por hardware y el monitor en vivo por serial quedan fuera de alcance. (La
  calibración de la mejora 1, Parte B, necesitaría una lectura puntual por serial como excepción; está en
  pausa desde 2026-12-03, ver `MEJORAS.md`.)
- A fecha 2026-10-18 se **descartó el control remoto** (antes Fase 7): no habrá Wi-Fi ni red local
  en el producto, porque el lugar de instalación no tendrá internet confiable.

## Fases

- [x] **Fase 0 — Dejar solo la Receta.** Dejar una sola interfaz, limpiar App.tsx/App.css,
      quitar dependencia `blockly` y scripts de Playwright muertos, actualizar README/CLAUDE.md.
- [x] **Fase 1 — Exportar el sketch a disco.** `tauri-plugin-fs` + `tauri-plugin-dialog`, botón
      "Guardar .ino" y "Copiar" en `OutputPanel.tsx`. No requiere ESP32.
- [x] **Fase 2 — Motor de compilación (`arduino-cli` en segundo plano).** `arduino-cli` se descarga
      solo la primera vez (no es sidecar: no infla el instalador ni git) a la carpeta de datos de la
      app (`arduino/`); comandos Rust `verificar_entorno`/`preparar_entorno`/`compilar`
      (`src-tauri/src/compilador.rs`), streaming por eventos `compilacion-*`, panel
      `CompilePanel.tsx` en la pestaña C++. Incluye la lectura real del AHT20 (temperatura y humedad
      del aire) en el C++ generado. No requiere ESP32 (`arduino-cli compile` sin placa).
- [x] **Fase 3 — Detección de puerto y flasheo.** Comandos `detectar_placas`/`subir` vía `arduino-cli`
      (sin crate `serialport`), botón "Subir al ESP32" en un pie fijo de la pantalla de reglas,
      indicador "ESP32 conectado" y guía del botón BOOT. El puerto es automático: el agricultor no lo ve
      ni lo elige. Probada con el ESP32 físico el 2026-11-29.
- [x] **Fase 4 — Registro dinámico de cultivo, sensores y actuadores.** Reemplazar los catálogos fijos
      `CROPS`/`SENSORS`/`ACTUATORS` de `catalog.ts` por entidades que el usuario crea, edita y
      elimina desde la UI: nombre libre de cultivo/proceso, alta de sensores y actuadores con sus
      propios parámetros (unidad, rango, modo). El **pin del ESP32 se asigna automáticamente** al
      registrar cada sensor/actuador — el agricultor no elige ni ve pines — y el sistema **detecta y
      resuelve solo** cualquier conflicto de pines. (Desde la mejora 2 "Cómo conectar", 2026-12-02, el
      pin sí se muestra con dibujos y el agricultor puede marcarlo si su placa ya está armada; la
      asignación sigue siendo automática por omisión.) El tipo de dato de cada sensor (`ENTERO`/
      `DECIMAL`/`BOOLEANO`) también se infiere automáticamente según cómo se usa en las reglas, sin
      pedírselo al usuario. Incluye editar/eliminar reglas ya creadas (no solo crearlas) y nombre
      identificador por dispositivo cuando hay más de uno. Impacta `catalog.ts`, `ast.ts`,
      `typeChecker.ts`, `cppGenerator.ts` y `src/recipe/` (ya no hay receta pre-armada
      por cultivo de catálogo; las reglas se arman a partir de lo que el usuario registró). No
      requiere ESP32.
- [x] **Fase 5 — Persistencia de configuraciones de dispositivo.** Guardar, abrir, editar y eliminar en
      disco (o storage local de la app) el registro completo de un dispositivo: cultivo/proceso,
      sensores, actuadores y reglas. Un mismo usuario puede tener registrado más de un dispositivo,
      cada uno identificado por su nombre. No requiere ESP32.
- [ ] **Fase 6 — Restricción horaria real.** Implementar de verdad la ventana horaria
      (`TimeWindow`) en el analizador de tipos y en el C++ generado (hoy solo se emite como
      comentario y las reglas sugeridas ya no lo llevan). Sin red, la hora debe salir de un reloj RTC
      (por ejemplo, un DS3231) conectado al ESP32. **Requiere ESP32 físico con RTC.**
- [~] **Fase 7 — Control remoto de dispositivos. DESCARTADA (2026-10-18).** Se quitó del proyecto:
      donde se piensa instalar el dispositivo no se espera una red Wi-Fi confiable, así que el
      control remoto no aporta. El dispositivo se configura y se carga por USB y opera solo con la
      configuración cargada. No hay Wi-Fi, red local ni MQTT/HTTP en el alcance.
- [ ] **Fase 8 — Pulido de interfaz y empaquetado.** Hecho: un control por cada condición de la regla
      (también con Y/O), "Llueve / No llueve" para la lluvia, aviso de equipos que ninguna regla apaga,
      ícono de la portada sin Wi-Fi, dependencias sin vulnerabilidades conocidas y, con la mejora 3 (2026-12-04), pasos numerados en la
      barra lateral, Inicio nuevo, avance de cada dispositivo y escala en pantallas grandes. Falta:
      `tauri.conf.json` de producción y el instalador, que se dejan para cuando terminen las mejoras de
      `MEJORAS.md` (en la rama `mejoras`: la 1 Parte A, la 2 y la 3 hechas; la 1 Parte B en pausa, así que
      no las detiene).
