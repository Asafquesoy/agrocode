# Mejoras por implementar — Agrocode

Lista de mejoras acordadas que todavía no se implementan. Las fases del proyecto están en `ROADMAP.md`;
aquí va lo que se irá agregando después. Cuando una mejora se termine, se marca y se quita de esta lista.

## 1. Saber qué sensor de suelo o de lluvia tiene el agricultor

**Estado:** Parte A hecha (2026-12-01); Parte B **en pausa** (2026-12-03: se decidió no hacerla por ahora; el
análisis y las opciones quedaron abajo para retomarla).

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

**En pausa (2026-12-03).** Se analizó y no se programó nada. Lo encontrado:
- Hoy la app solo compila y sube (`compilador.rs`: `detectar_placas`, `subir`); no escucha a la placa. La
  lectura se puede hacer con el mismo `arduino-cli` (`monitor`), sin agregar el crate `serialport` a Rust.
  Ojo: abrir el puerto mueve DTR/RTS y puede reiniciar la placa; revisar las opciones `dtr`/`rts` del monitor.
- La placa de prueba necesita BOOT pulsado en cada subida, así que importa cuántas subidas pide calibrar.
- El kit de prueba no tiene sensor de suelo ni de lluvia (AHT20, BMP280 y LED). Se puede probar el camino
  completo leyendo un pin analógico libre (números al azar, pero prueba que la lectura llega); la exactitud
  solo se comprueba con un sensor real.

Opciones de dónde quedan los valores medidos:
1. **Programa aparte para medir:** la app sube uno que solo mide, toma seco y mojado, y luego se sube el
   programa de verdad. Lo más simple, pero son dos subidas con BOOT cada vez que se calibra.
2. **El programa de siempre también contesta "¿cuánto lees?"** (por serial, con la lectura cruda y el pin de
   cada sensor): se calibra con el programa que ya está puesto, la app guarda seco/mojado en el dispositivo
   (archivo versión 4) y se vuelve a subir. Una subida menos y los valores quedan a la vista en el C++.
   **Era la recomendada.**
3. **La placa guarda los valores** en su memoria (Preferences/NVS) al recibirlos por USB, sin volver a
   compilar ni subir: se podría calibrar con el sensor ya enterrado. Lo más cómodo y lo más trabajo; los
   valores vivirían en la placa además del archivo.

Pregunta abierta para cuando se retome: ¿el agricultor calibra en la mesa, antes de instalar, o en el campo
con el sensor ya enterrado? Si es en el campo, la opción 3 gana peso.

**Archivos que toca:** `catalog.ts` (variantes de sensor y sus valores), `device.ts` y `deviceFile.ts` (guardar
la elección, con migración de versión), `cppGenerator.ts` (lectura según seco/mojado) y `DeviceSetup.tsx`
(la pregunta). La Parte B tocaría además `compilador.rs`/`lib.rs` (leer por serial), `cppGenerator.ts` (con las
opciones 2 o 3) y una pantalla "Medir" junto a `SensorVariantPicker.tsx`.

## 2. Cómo conectar: enseñar dónde va cada cable o marcar dónde ya está

**Estado:** **programada en la rama `mejoras`** (2026-12-02) con la propuesta 3D, que eligió el equipo.
Antes de elegir, la placa de 30 se rehízo para que se vea como la de 38 (la que más le gusta al equipo):
mismos colores pieza por pieza y la misma serigrafía (ver el `LEEME.md` de las maquetas). Probada con
pruebas automáticas y en el navegador (`npm run dev`); **falta probarla en la app nativa** (`npm run tauri
dev`) y con el ESP32 real: subir un programa con pines marcados por el agricultor (p. ej. un sensor en ADC2
o el AHT20 en otros pines).

**Problema.** La app asigna sola el pin de cada sensor y equipo, pero ninguna pantalla dice dónde conectar
cada cable: el pin solo aparece en el C++. Y si alguien ya armó la placa, habría que mover los cables para
que coincidan con lo que eligió la app.

**Límite.** La app no puede descubrir qué hay conectado: los sensores de suelo y de lluvia solo mandan un
voltaje y a una salida no se le puede preguntar qué tiene. Solo el sensor I2C (AHT20) contesta. Por eso se le
enseña o se le pregunta al agricultor.

**La pantalla "Cómo conectar".**
- Es un paso del dispositivo abierto, entre "Sensores y equipos" y "Reglas y código" (también en la barra
  lateral). Se puede dejar para después con "Lo haré después".
- Primero se elige la placa: "¿Cuál se parece a la tuya?", con el dibujo de la de **30 pines** y la de
  **38**. Cada una con sus pines en su orden y con el nombre impreso en la placa (D34, VP… en la de 30;
  S34, SP, G22, TXD… en la de 38, como vienen en sus modelos).
- Luego dos opciones grandes: **"Todavía no conecto nada — enséñame dónde va cada cable"** y **"Mi placa ya
  está armada — yo te digo dónde está cada cosa"**.
- En las dos: el dibujo grande del ESP32 a la izquierda, la lista de sus sensores y equipos a la derecha, y se
  avanza **uno por uno** ("Paso 1 de 4 · Humedad del suelo") con una palomita en cada uno terminado.
- Junto a cada paso se dibuja **el sensor o equipo con sus pines** (las puntas, la paleta o la placa de la
  mejora 1; el AHT20; el relevador de los equipos) y se marca cuál de sus pines va a cuál pin de la placa.
- Se dice **pines** (no "patitas"), en la placa y en los sensores: es el nombre que traen las hojas de datos,
  los tutoriales y las tiendas, así que el agricultor lo va a reconocer cuando busque o compre (2026-12-02).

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
(30 pines, DevKit V1 con USB-C) y el STEP de 38 pines dentro del ZIP de GrabCAD. Se convirtieron con
FreeCAD a un formato compacto por color (ver el `LEEME.md` de las maquetas). Se comprobó el orden de pines:
el de 38 contra el diagrama oficial de Espressif (`espressif/kicad-libraries`, ESP32-DevKitC) y el de 30
contra los nombres de pieza del propio modelo; en la de 30, GPIO17/16 se llaman D17/D16 (no TX2/RX2). En el
modelo de 38, junto a 5V dice "GND" donde la placa oficial dice CMD (en la maqueta se dejó CMD). Ninguno de
los dos archivos indica licencia: bien para uso interno; revisarla si la app se distribuye fuera.

**Cómo quedó (2026-12-02).** El equipo eligió la **3D**. Lo puro está en `src/compiler/wiring.ts` (placas,
pasos, qué pines sirven, bloqueo) y `pins.ts` (pines marcados por el agricultor: lo confirmado nunca se
mueve; lo pendiente se acomoda solo); el archivo pasa a la versión 3 (`wiring`); el C++ usa el bus I2C
marcado en `Wire.begin`. La pantalla es `src/recipe/ConnectGuide.tsx` con el visor `BoardViewer.tsx` /
`boardScene.ts` (three.js 0.187 por npm, sin internet, cargado aparte) y los dibujos `ConnectArt.tsx`; los
modelos se copiaron a `src/assets/boards/`. Diferencias con la maqueta: con la placa armada solo cuentan
como ocupados los pines ya marcados; sin cables la cámara se acerca más para que la placa se vea grande. (En
la barra lateral el estado de "Cómo conectar" era un punto de color; desde la mejora 3 es el paso 2 numerado,
con palomita cuando está listo.)

**Al retomar.**
1. Probar en la app nativa y subir al ESP32 real un dispositivo con pines marcados (ver Estado).
2. Si los modelos de las placas cambian: regenerarlos con `../maquetas-como-conectar/` y copiar
   `placa30.bin`, `placa38.bin`, `placas.json` (solo min, scale, chunks, pins, pcb, silk, shield) y las vistas
   planas a `src/assets/boards/`.

## 3. Guiar al agricultor paso a paso y aprovechar la pantalla

**Estado:** **hecha en la rama `mejoras`** (2026-12-04). Probada en el navegador (`npm run dev`) a 1024×700,
1280×800, 1366×768, 1920×1080 y 2560×1440, en tema claro y oscuro; **falta probarla en la app nativa** (ver
"Al retomar").

**Problema.** Se recorrió el flujo como lo haría un agricultor y se encontró: no se veía un paso a paso (Inicio
hablaba de tres pasos y eran cuatro), la misma pantalla tenía tres nombres, en "Reglas y código" el código
ocupaba más que las reglas, el asistente ofrecía las equivocaciones a propósito con el mismo peso que la
opción correcta, había palabras técnicas ("compilar", "error semántico"), la lista no decía cómo iba cada
dispositivo y en monitores de 1920 o más todo se veía chico y con mucho vacío.

**Cómo quedó.**
- **Pasos numerados** en la barra lateral (1 Sensores y equipos, 2 Cómo conectar, 3 Reglas y código, 4 Subir
  a la placa), con palomita los terminados y ámbar el que sigue; el 4 ilumina el pie de subir. El avance sale
  de `src/recipe/progress.ts` (`deviceProgress`, con pruebas) y cada pantalla se titula como su paso.
- **Inicio nuevo** (`HomeWelcome.tsx`): la primera vez, bienvenida con los 4 pasos y "Lo que vas a necesitar";
  de regreso, "Continúa donde te quedaste" con el último dispositivo y lo que le falta, si hay placa
  conectada por USB y recordatorios antes de subir. Se eligió entre tres maquetas (A y B; la C, un dibujo
  de la parcela con una regla de ejemplo que se mueve, quedó para después):
  https://claude.ai/artifact/UtriWXryorCkRouCTqtreY (privada). Después (2026-12-07) los dibujos planos de
  "Lo que vas a necesitar" se cambiaron por fotos fijas de modelos 3D que consiguió el equipo, con una
  paleta común (`scripts/modelos-inicio/LEEME.md`).
- **Mis dispositivos:** tarjetas más anchas con 4 segmentos de avance y lo que falta; al abrir uno se llega al
  paso pendiente.
- **Reglas y código:** las reglas son el área principal; el código va a un lado, plegado al principio. En el
  asistente, comparar con otra medición o con un equipo y encender un sensor quedan detrás de enlaces, y el
  resumen ya no muestra el tipo ni las reglas aplicadas.
- **El compilador, para quien lo necesite:** el agricultor solo ve la pestaña C++. Lenguaje, Análisis, Código
  intermedio y Escribir aparecen con el interruptor "Ver cómo funciona por dentro" de la barra lateral, para
  el docente, las demostraciones y los informes.
- **Cómo conectar:** se explica cómo contar los pines (15 de un lado → la de 30) y cambiar de modo ya no se
  lee como "ya terminé".
- **Pantallas grandes:** toda la interfaz se agranda un 10 % desde 1800×950 y un 25 % desde 2300×1250
  (`--ui-zoom`).

**Al retomar.**
1. Probar en `npm run tauri dev` en un monitor de 1920 o más: que la escala se vea bien y que tocar pines en
   el modelo 3D (placa ya armada) siga atinándole al pin.
2. Probar "Tu placa" de Inicio con el ESP32 conectado y desconectado (solo funciona en la app nativa y con
   las herramientas ya descargadas).
3. Pendiente chico: si el agricultor no dice qué sensor de suelo tiene ("No sé cuál es"), el dibujo de "Cómo
   conectar" lo muestra como placa con líneas; debería verse un sensor genérico.
4. Opcional: la propuesta C de Inicio (dibujo propio de la parcela).

## Otras mejoras

Por definir.
