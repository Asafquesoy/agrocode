# Uso: FreeCADCmd.exe step-a-obj.py <entrada.step> <salida.obj>
# Exporta cada sólido del STEP como un grupo del OBJ (con su nombre), en milímetros.
import sys, FreeCAD, Import, Mesh, MeshPart
args = [a for a in sys.argv if a.lower().endswith((".step", ".stp", ".obj"))]
src, dst = args[-2], args[-1]
doc = FreeCAD.newDocument("m")
Import.insert(src, doc.Name)
base = 1
with open(dst, "w") as f:
    k = 0
    for obj in doc.Objects:
        shp = getattr(obj, "Shape", None)
        if shp is None or shp.isNull() or not shp.Solids and not shp.Faces:
            continue
        if any(hasattr(c, "Shape") for c in obj.OutList):
            continue  # solo las piezas, no los contenedores que las agrupan
        for i, solid in enumerate(shp.Solids or [shp]):
            m = MeshPart.meshFromShape(Shape=solid, LinearDeflection=0.02, AngularDeflection=0.25, Relative=False)
            if m.CountFacets == 0:
                continue
            name = (obj.Label + f"_{i}").replace(" ", "_")
            f.write(f"o {k}_{name}\n")
            pts, facets = m.Topology
            for p in pts:
                f.write("v %.4f %.4f %.4f\n" % (p.x / 1000, p.y / 1000, p.z / 1000))
            for a, b, c in facets:
                f.write("f %d %d %d\n" % (a + base, b + base, c + base))
            base += len(pts)
            k += 1
print("grupos", k)
