import bpy, sys
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
cx, gy = 34.7, 0.0
o = bpy.data.objects['Screens']
dg = bpy.context.evaluated_depsgraph_get()
me = o.evaluated_get(dg).to_mesh()
mats = [m.name for m in o.data.materials]
grupos = {}
for p in me.polygons:
    if mats[p.material_index] != 'Grey_Gloss' or p.area < 5:
        continue
    c = o.matrix_world @ p.center
    n = (o.matrix_world.to_3x3() @ p.normal).normalized()
    chave = round(c.y / 50)
    grupos.setdefault(chave, []).append((p.area, c, n))
for k, fs in grupos.items():
    a, c, n = max(fs, key=lambda f: f[0])
    print('tela area', round(a, 1), 'centro jogo', (round(c.x - cx, 1), round(c.z, 1), round(-(c.y - gy), 1)), 'normal jogo', (round(n.x, 2), round(n.z, 2), round(-n.y, 2)))
