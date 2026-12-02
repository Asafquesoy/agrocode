# Mejoras por implementar — Agrocode

Lista de mejoras acordadas que todavía no se implementan. Las fases del proyecto están en `ROADMAP.md`;
aquí va lo que se irá agregando después. Cuando una mejora se termine, se marca y se quita de esta lista.

## 1. Saber qué sensor de suelo o de lluvia tiene el agricultor

**Estado:** Parte A hecha (2026-12-01); Parte B pendiente.

**Problema.** Cada agricultor trae su propio sensor. El C++ generado supone que una lectura alta significa
tierra mojada o lluvia, y que el sensor usa todo el rango (0 a 4095). Muchos sensores comunes hacen lo
contrario (seco = lectura alta) y usan solo una parte del rango. Con uno de esos, la bomba regaría con la
tierra mojada y el porcentaje no sería real.

**Límite.** No se puede detectar el modelo de forma automática: estos sensores solo mandan un voltaje y no se
identifican.

**Parte A — Preguntarle al agricultor con dibujos (primero).** ✅ Hecha.
- Al agregar un sensor de suelo o de lluvia, elige el que se parece al suyo: dos puntas de metal, paleta
  plana o placa con líneas.
- Cada opción trae sus valores típicos en seco y en mojado, y con eso se calcula el porcentaje.
- "No sé cuál es" usa el caso más común (seco = lectura alta) y avisa que puede no ser exacto.
- Los dispositivos guardados antes de esta mejora deben seguir abriendo; se les pregunta qué sensor tienen.
- No necesita la placa para desarrollarse.

Cómo quedó: `SENSOR_VARIANTS` en `catalog.ts` (seco/mojado en lectura cruda del ESP32: dos puntas y placa
4095/1500, paleta 3000/1200, "No sé" = los de las puntas); el sensor guarda `variant` y el archivo pasó a la
versión 2 (los de la versión 1 abren sin variante). `SensorVariantPicker.tsx` hace la pregunta debajo del
sensor y "Reglas y código" avisa si falta. El C++ pasa la lectura cruda de seco a mojado con `map`/`constrain`
y "Llueve" (`= 1`) ahora es lectura mojada en vez de `digitalRead` en alto. Los valores típicos son una
estimación: conviene revisarlos con un sensor real (de eso se encarga la Parte B).

**Parte B — Calibración guiada (después).**
- La app pide "deja el sensor seco y elige Medir" y luego "mételo en tierra mojada y elige Medir", guarda las
  dos lecturas y calcula el porcentaje con ellas. Sirve para cualquier modelo.
- Necesita la placa conectada y que la app lea datos por USB, que hoy no hace. `ROADMAP.md` deja fuera de
  alcance el monitor en vivo por serial: habría que aceptar esta lectura puntual como excepción.
- Necesita un sensor real para probarse.

**Archivos que toca:** `catalog.ts` (variantes de sensor y sus valores), `device.ts` y `deviceFile.ts` (guardar
la elección, con migración de versión), `cppGenerator.ts` (lectura según seco/mojado) y `DeviceSetup.tsx`
(la pregunta).

## Otras mejoras

Por definir.
