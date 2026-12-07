"""STL binario con color por cara (formato Materialise, "COLOR=" en la cabecera) -> OBJ.
Cada color queda como un grupo, y el OBJ va en metros como los demás.
Uso: python stl-a-obj.py entrada.stl salida.obj"""
import struct, sys
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
d = open(src, "rb").read()
n = struct.unpack_from("<I", d, 80)[0]
t = np.frombuffer(d, dtype=np.dtype([("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")]), count=n, offset=84)
with open(dst, "w") as f:
    base = 1
    for a in sorted(set(t["a"].tolist())):
        sel = t[t["a"] == a]
        r, g, b = (a & 31) * 255 // 31, ((a >> 5) & 31) * 255 // 31, ((a >> 10) & 31) * 255 // 31
        f.write(f"o color_{r:02x}{g:02x}{b:02x}\n")
        for tri in sel["v"]:
            for p in tri:
                f.write("v %.6f %.6f %.6f\n" % tuple(p / 1000))
        for k in range(len(sel)):
            i = base + 3 * k
            f.write(f"f {i} {i + 1} {i + 2}\n")
        base += 3 * len(sel)
print(n, "triángulos")
