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

## 2. Cómo conectar: enseñar dónde va cada cable o marcar dónde ya está

**Estado:** diseño acordado y dos maquetas listas (2026-12-02). **Falta que el equipo elija** entre la propuesta
plana y la 3D; después se programa en la rama `mejoras`.

**Problema.** La app asigna sola el pin de cada sensor y equipo, pero ninguna pantalla dice dónde conectar
cada cable: el pin solo aparece en el C++. Y si alguien ya armó la placa, habría que mover los cables para
que coincidan con lo que eligió la app.

**Límite.** La app no puede descubrir qué hay conectado: los sensores de suelo y de lluvia solo mandan un
voltaje y a una salida no se le puede preguntar qué tiene. Solo el sensor I2C (AHT20) contesta. Por eso se le
enseña o se le pregunta al agricultor.

**La pantalla "Cómo conectar".**
- Es un paso del dispositivo abierto, entre "Sensores y equipos" y "Reglas y código" (también en la barra
  lateral). Se puede dejar para después con "Lo haré después".
- Primero se elige la placa: "¿Cuál se parece a la tuya?", con el dibujo de la de **30 patitas** y la de
  **38**. Cada una con sus pines en su orden y con el nombre impreso en la placa (D34, VP… en la de 30;
  S34, SP, G22, TXD… en la de 38, como vienen en sus modelos).
- Luego dos opciones grandes: **"Todavía no conecto nada — enséñame dónde va cada cable"** y **"Mi placa ya
  está armada — yo te digo dónde está cada cosa"**.
- En las dos: el dibujo grande del ESP32 a la izquierda, la lista de sus sensores y equipos a la derecha, y se
  avanza **uno por uno** ("Paso 1 de 4 · Humedad del suelo") con una palomita en cada uno terminado.
- Junto a cada paso se dibuja **el sensor o equipo con sus patitas** (las puntas, la paleta o la placa de la
  mejora 1; el AHT20; el relevador de los equipos) y se marca cuál patita va a cuál pin de la placa.

**"Enséñame dónde va".** La app ya eligió los pines (como hoy). En cada paso brillan en la placa los pines
de ese aparato y se dice, por ejemplo, "AO → D34, VCC → 3V3, GND → GND". El agricultor confirma con "Ya lo
conecté" y pasa al siguiente. Los equipos se conectan a través de un relevador, nunca directo.

**"Mi placa ya está armada".**
- En cada paso: "¿Dónde está su cable?" y se toca el pin en el dibujo. Solo se pueden tocar los pines que
  sirven para ese aparato (los demás en gris) y los que ya usa otro aparato se ven con su nombre.
- Solo se marca el pin de **señal**: la corriente (3V3) y la tierra (GND) pueden ir en cualquiera de esos
  pines y no cambian el programa.
- El AHT20 (temperatura y humedad del aire) se pregunta una sola vez y marca dos pines: SDA y SCL.
- Se aceptan los pines de arranque (2, 5, 12, 15) con un aviso, y los analógicos ADC2 (no se usa Wi-Fi, así
  que leen bien).
- Al terminar: "¡Listo! Ya sabemos dónde está cada cosa", un resumen con "Cambiar" en cada aparato y
  "Continuar a mis reglas".

**Mientras no esté hecho no se compila.** Si falta algún aparato por conectar o marcar (dispositivo nuevo,
uno guardado antes de esta mejora o un aparato agregado después), no se puede compilar ni subir: el pie y la
pestaña C++ dicen que falta "Cómo conectar" y llevan ahí. El código del lenguaje y el análisis se siguen
viendo.

**Formato del archivo:** versión 3, con la placa (30 o 38), el modo (enseñar o ya armada) y qué aparatos ya
están confirmados. Los de antes abren en modo "enseñar" y sin confirmar.

**Cambio de regla.** Hasta ahora el pin nunca se mostraba ni se elegía. Con esta mejora la asignación sigue
siendo automática por omisión, pero el pin se muestra con dibujos y se puede marcar si la placa ya está
armada. Hay que actualizar esa parte de `CLAUDE.md`.

**Maquetas para elegir (2026-12-02).** Las dos hacen el mismo recorrido con un dispositivo de ejemplo y las
mismas placas; solo cambia cómo se ve la placa. Están en
`../maquetas-como-conectar/` (con su `LEEME.md`) y publicadas en privado (hay que compartirlas desde
"Compartir" para que el equipo las abra):
- **Plana:** https://claude.ai/artifact/D32aBcKXDRR6bRndYG8Awb — la vista desde arriba de cada modelo como
  imagen, con puntos verdes en los pines que sirven y etiquetas de cada cable a los lados. Ligera (≈290 KB).
- **3D:** https://claude.ai/artifact/AfEHVPs2XhrcswytjUMLd8 — el modelo se gira y se acerca ("De frente",
  "Desde arriba", "Acercar al paso"), los pines se tocan en el modelo y los cables se ven conectados por
  debajo. Usa three.js (≈600 KB) y los modelos pesan ≈2.2 MB.

**Modelos de las placas.** Los eligió el equipo y están en `../esp-32-3d/`: `ESP32 Development Board.step`
(30 patitas, DevKit V1 con USB-C) y el STEP de 38 patitas dentro del ZIP de GrabCAD. Se convirtieron con
FreeCAD a un formato compacto por color (ver el `LEEME.md` de las maquetas). Se comprobó el orden de pines:
el de 38 contra el diagrama oficial de Espressif (`espressif/kicad-libraries`, ESP32-DevKitC) y el de 30
contra los nombres de pieza del propio modelo; en la de 30, GPIO17/16 se llaman D17/D16 (no TX2/RX2). En el
modelo de 38, junto a 5V dice "GND" donde la placa oficial dice CMD (en la maqueta se dejó CMD). Ninguno de
los dos archivos indica licencia: bien para uso interno; revisarla si la app se distribuye fuera.

**Al retomar (siguiente sesión).**
1. Preguntar qué propuesta eligió el equipo (plana, 3D o una mezcla, p. ej. 3D para elegir la placa y plana
   para los pasos) y anotarlo aquí.
2. Programarla en `mejoras`: modelo y formato del archivo (versión 3) en `device.ts`/`deviceFile.ts`, pines
   elegidos por el agricultor en `pins.ts` (sin moverlos solos; los conflictos se marcan y bloquean), C++
   con esos pines (incluido `Wire.begin(SDA, SCL)`), la vista "Cómo conectar" en `src/recipe/` con su lugar
   en la barra lateral, y el bloqueo de compilar/subir mientras falte.
3. Llevar a la app los modelos convertidos de `../maquetas-como-conectar/modelos-convertidos/` (y three.js
   como dependencia si se elige la 3D).
4. Actualizar `CLAUDE.md` (cambio de regla de los pines) y verificar con Playwright a 1024, 1366 y 1920.

## Otras mejoras

Por definir.
