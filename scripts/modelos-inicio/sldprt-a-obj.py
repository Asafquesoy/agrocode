"""Saca la malla de un archivo de pieza de SolidWorks (.SLDPRT) y la guarda como OBJ.

FreeCAD no abre .SLDPRT. Pero SolidWorks guarda dentro del archivo, además del
sólido, la malla con que lo dibuja en pantalla ("DisplayLists"): eso es lo que se
lee aquí. Sirve para los dos formatos que hay:

- 2015 en adelante: secciones seguidas, cada una con la marca 14 00 06 00 08 00,
  su nombre con las mitades de cada byte intercambiadas y el contenido en deflate.
- Antes de 2015: un contenedor OLE (como los .doc viejos) con el flujo
  "DisplayLists__ZLB" comprimido con zlib.

Dentro, cada cara trae un arreglo de puntos y otro igual de normales, ambos con la
cabecera (12, 100, 2, n) y n tripletas float32 en metros, y justo antes un arreglo
de enteros (4, 8, 2, k) con el largo de cada tira de triángulos. Cada cara sale
como un grupo del OBJ ("g<i>_<posición>"), en metros.

Uso: python sldprt-a-obj.py entrada.SLDPRT salida.obj
"""
import re
import struct
import sys
import zlib

import numpy as np

# --- Contenedores -----------------------------------------------------------


def _nibbles(b: bytes) -> bytes:
    return bytes(((x << 4) | (x >> 4)) & 0xFF for x in b)


def secciones_nuevas(d: bytes) -> dict[str, list[bytes]]:
    marca = b"\x14\x00\x06\x00\x08\x00"
    out: dict[str, list[bytes]] = {}
    i = d.find(marca)
    while i != -1:
        comp, _sin, largo = struct.unpack_from("<III", d, i + 14)
        nombre = _nibbles(d[i + 26 : i + 26 + largo]).decode("latin1")
        ini = i + 26 + largo
        try:
            out.setdefault(nombre, []).append(zlib.decompress(d[ini : ini + comp], -15))
        except zlib.error:
            pass  # marcas dentro de otros datos: no son secciones
        i = d.find(marca, ini + 1)
    return out


def flujos_ole(d: bytes) -> dict[str, list[bytes]]:
    ss = 1 << struct.unpack_from("<H", d, 0x1E)[0]
    mss = 1 << struct.unpack_from("<H", d, 0x20)[0]
    nfat = struct.unpack_from("<I", d, 0x2C)[0]
    dir_ini = struct.unpack_from("<I", d, 0x30)[0]
    corte = struct.unpack_from("<I", d, 0x38)[0]
    minifat_ini = struct.unpack_from("<I", d, 0x3C)[0]
    difat_ini, ndifat = struct.unpack_from("<II", d, 0x44)
    difat = list(struct.unpack_from("<109I", d, 0x4C))
    s = difat_ini
    while s < 0xFFFFFFFA and ndifat:
        vals = struct.unpack_from(f"<{ss // 4}I", d, 512 + s * ss)
        difat += vals[:-1]
        s = vals[-1]
        ndifat -= 1
    fat: list[int] = []
    for sec in difat[:nfat]:
        fat += struct.unpack_from(f"<{ss // 4}I", d, 512 + sec * ss)

    def leer(ini: int) -> bytes:
        partes, s = [], ini
        while s < 0xFFFFFFFA:
            partes.append(d[512 + s * ss : 512 + (s + 1) * ss])
            s = fat[s]
        return b"".join(partes)

    directorio = leer(dir_ini)
    entradas = []
    for k in range(len(directorio) // 128):
        e = directorio[k * 128 : (k + 1) * 128]
        nl = struct.unpack_from("<H", e, 64)[0]
        ini, tam = struct.unpack_from("<II", e, 116)
        entradas.append((e[: max(0, nl - 2)].decode("utf-16le", "replace"), e[66], ini, tam))
    mini = leer(entradas[0][2])
    mf = leer(minifat_ini) if minifat_ini < 0xFFFFFFFA else b""
    minifat = list(struct.unpack_from(f"<{len(mf) // 4}I", mf)) if mf else []

    def leer_mini(ini: int, tam: int) -> bytes:
        partes, s = [], ini
        while s < 0xFFFFFFFA:
            partes.append(mini[s * mss : (s + 1) * mss])
            s = minifat[s]
        return b"".join(partes)[:tam]

    out: dict[str, list[bytes]] = {}
    for nombre, tipo, ini, tam in entradas[1:]:
        if tipo == 2:
            out.setdefault(nombre, []).append(leer_mini(ini, tam) if tam < corte else leer(ini)[:tam])
    return out


def lista_de_dibujo(ruta: str) -> bytes:
    d = open(ruta, "rb").read()
    if d[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        flujo = flujos_ole(d)["DisplayLists__ZLB"][0]
        # Cabecera de 16 bytes (un GUID) y tamaños; luego zlib.
        for k in range(min(256, len(flujo))):
            try:
                return zlib.decompressobj().decompress(flujo[k:])
            except zlib.error:
                continue
        raise ValueError("No se encontró la lista de dibujo comprimida")
    listas = [b for b in secciones_nuevas(d).get("Contents/DisplayLists", []) if b]
    if not listas:
        raise ValueError("El archivo no trae lista de dibujo (Contents/DisplayLists)")
    return max(listas, key=len)


# --- Mallas -----------------------------------------------------------------

CABECERA = re.compile(rb"\x0c\x00\x00\x00\x64\x00\x00\x00\x02\x00\x00\x00(....)", re.S)


def _arreglos(d: bytes):
    out = []
    for m in CABECERA.finditer(d):
        n = struct.unpack("<I", m.group(1))[0]
        ini = m.end()
        if n == 0 or n > 500_000 or ini + 12 * n > len(d):
            continue
        a = np.frombuffer(d, dtype="<f4", count=3 * n, offset=ini).reshape(n, 3)
        if np.all(np.isfinite(a)) and np.abs(a).max() < 1e3:
            out.append((m.start(), ini + 12 * n, a))
    return out


def _largos_de_tiras(d: bytes, fin: int, total: int):
    for n in range(1, min(total, 4000) + 1):
        h = fin - 16 - 4 * n
        if h < 0:
            break
        if struct.unpack_from("<4I", d, h) == (4, 8, 2, n):
            largos = struct.unpack_from(f"<{n}I", d, h + 16)
            if sum(largos) == total:
                return list(largos)
    return None


def _triangulos(P, N, largos):
    tris, k = [], 0
    for L in largos:
        for j in range(L - 2):
            a, b, c = k + j, k + j + 1, k + j + 2
            tris.append((b, a, c) if j % 2 else (a, b, c))
        k += L
    t = np.array(tris, dtype=np.int64).reshape(-1, 3)
    if len(t):  # que cada triángulo mire hacia donde dicen sus normales
        p = P[t]
        cara = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        al_reves = (cara * N[t].sum(1)).sum(1) < 0
        t[al_reves] = t[al_reves][:, [0, 2, 1]]
    return t


def mallas(d: bytes):
    arr = _arreglos(d)
    res, i = [], 0
    while i < len(arr) - 1:
        o, e, P = arr[i]
        o2, _e2, N = arr[i + 1]
        if len(P) == len(N) and o2 == e and np.allclose(np.linalg.norm(N, axis=1), 1, atol=2e-2):
            largos = _largos_de_tiras(d, o, len(P))
            if largos is not None:
                res.append((o, P.copy(), N.copy(), _triangulos(P, N, largos)))
            elif len(P) % 3 == 0:
                res.append((o, P.copy(), N.copy(), np.arange(len(P)).reshape(-1, 3)))
            i += 2
        else:
            i += 1
    return res


def escribir_obj(res, ruta: str):
    with open(ruta, "w") as f:
        base = 1
        for k, (o, P, N, T) in enumerate(res):
            f.write(f"o g{k}_{o}\n")
            for p in P:
                f.write("v %.6f %.6f %.6f\n" % tuple(p))
            for n in N:
                f.write("vn %.5f %.5f %.5f\n" % tuple(n))
            for t in T + base:
                f.write("f %d//%d %d//%d %d//%d\n" % (t[0], t[0], t[1], t[1], t[2], t[2]))
            base += len(P)


if __name__ == "__main__":
    entrada, salida = sys.argv[1], sys.argv[2]
    res = mallas(lista_de_dibujo(entrada))
    if not res:
        sys.exit("No se encontraron caras en la lista de dibujo")
    puntos = np.concatenate([r[1] for r in res]) * 1000
    escribir_obj(res, salida)
    print(f"{len(res)} caras, {sum(len(r[3]) for r in res)} triángulos, "
          f"{np.ptp(puntos, axis=0).round(1)} mm")
