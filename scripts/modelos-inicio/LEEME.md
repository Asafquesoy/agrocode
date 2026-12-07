# Fotos 3D de "Lo que vas a necesitar"

Inicio, la primera vez que se abre la app, muestra cinco tarjetas con lo que hace falta: placa ESP32, cable
USB de datos, sensores, relevador y bomba. Sus imágenes (`src/assets/necesitas/*.webp`, 720 × 450) son
fotos fijas de modelos 3D, sacadas con las mismas luces que la placa de "Cómo conectar". En la app no se
carga nada en 3D: solo esas cinco imágenes (≈ 260 KB entre todas).

## De dónde sale cada modelo

Los originales los consiguió el equipo y están en `documentos/modelos 3d/` (carpeta fuera de git). Ninguno
trae licencia escrita: para uso de la escuela está bien; si la app se distribuye fuera, hay que revisarla
con cada autor.

| Tarjeta | Archivo | Formato | Cómo se convierte |
|---|---|---|---|
| Placa ESP32 | `src/assets/boards/placa38.bin` | el de "Cómo conectar" | ya convertido (ver `../maquetas-como-conectar/LEEME.md`) |
| Cable USB | `usb-type-micro-b-1.snapshot.2.zip` → `usb.SLDPRT` | SolidWorks (antes de 2015) | `sldprt-a-obj.py` |
| Sensores | `capacitive-soil-moisture-sensor-v1-2-2.snapshot.4.zip` → `Moisture Sensor - 3D.step` | STEP | `step-a-obj.py` con FreeCAD |
| | `RainSen.SLDPRT` (placa del sensor de lluvia) | SolidWorks | `sldprt-a-obj.py` |
| | `4566-AHT20-Sensor.stl` (Adafruit) | STL con color por cara | `stl-a-obj.py` |
| Relevador | `Rele_1_und.skp` | SketchUp 2021 | no se puede leer sin SketchUp (ver abajo) |
| Bomba | `5v-submersible-pump-1.snapshot.2.zip` → `bơm chìm 5v.SLDPRT` | SolidWorks | `sldprt-a-obj.py` |

**El relevador** viene en el formato nuevo de SketchUp, que es cerrado: solo se pudo sacar de él la etiqueta
de la tapa (`materials/Relay/rele.jpg`, dentro del `.skp`, que es un ZIP con 65 bytes de cabecera). El
relevador se arma en `estudio.ts` con las medidas del módulo de un canal con el SRD-05VDC-SL-C y esa
etiqueta encima. Si se consigue en STEP, STL o SLDPRT, se convierte igual que los demás.

## La paleta

La bomba y el relevador van en azul porque así se reconocen en la tienda. Las tarjetas de los sensores, que
se venden de cualquier color, van en el verde bosque de la barra de la app (`#2c553b`) con pistas doradas
(`#d8b25a`), conectores blancos y chips negros. La placa ESP32 conserva sus colores, los mismos de
"Cómo conectar". El cable es gris carbón con el conector plateado. Todo está en `C` al inicio de `estudio.ts`.

## Cómo regenerarlas

1. Sacar los archivos de los ZIP y convertir a OBJ en `documentos/modelos 3d/convertidos/` (en metros):
   ```
   python scripts/modelos-inicio/sldprt-a-obj.py "<RainSen.SLDPRT>" "documentos/modelos 3d/convertidos/lluvia.obj"
   python scripts/modelos-inicio/sldprt-a-obj.py "<bơm chìm 5v.SLDPRT>" "documentos/modelos 3d/convertidos/bomba.obj"
   python scripts/modelos-inicio/sldprt-a-obj.py "<usb.SLDPRT>" "documentos/modelos 3d/convertidos/usb.obj"
   python scripts/modelos-inicio/stl-a-obj.py "<4566-AHT20-Sensor.stl>" "documentos/modelos 3d/convertidos/aht20.obj"
   "C:\Program Files\FreeCAD 1.0\bin\freecadcmd.exe" scripts/modelos-inicio/step-a-obj.py "<Moisture Sensor - 3D.step>" "<ruta completa>\convertidos\suelo.obj"
   ```
   y copiar la etiqueta del relevador a `convertidos/rele-etiqueta.jpg`. Los nombres de salida
   (`lluvia`, `bomba`, `usb`, `aht20`, `suelo`) son los que busca `estudio.ts`.
2. Con `npm run dev` corriendo, abrir `http://localhost:5173/scripts/modelos-inicio/estudio.html`: muestra
   las cinco fotos. `?ver=bomba` (o `placa`, `cable`, `sensores`, `relevador`, `suelo`, `lluvia`, `aht20`)
   enseña una sola en grande para girarla con el mouse; en las escenas cambian `giro` y `altura`.
3. Para guardarlas: `node scripts/modelos-inicio/guardar.mjs` (escucha en el puerto 5199 y se cierra solo)
   y abrir `estudio.html?guardar`. Escribe `src/assets/necesitas/<nombre>.webp`.

Los `.SLDPRT` no los abre FreeCAD, pero SolidWorks guarda dentro la malla con que dibuja la pieza en
pantalla; `sldprt-a-obj.py` explica al inicio cómo la encuentra. Cada cara sale como un grupo del OBJ, y
`estudio.ts` las pinta por su posición (por ejemplo, en la placa de lluvia lo que sobresale 0.2 mm de la
tarjeta son las pistas).
