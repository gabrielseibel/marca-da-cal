import bpy, sys, os
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gerar as G
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[1])
dg = bpy.context.evaluated_depsgraph_get()
sol = G.T(*G.SOL_DIR_JOGO)
cx, gy = 34.8, 0.0
for zj in (0, 11, 30, 55, 80, 100):
    p = Vector((cx, gy - zj, 0.05))
    hit, loc, nor, idx, ob, mat = bpy.context.scene.ray_cast(dg, p + sol * 0.2, sol)
    print('z', zj, 'acertou' if hit else 'sol', ob.name if hit else '', tuple(round(v, 1) for v in loc) if hit else '')
for o in bpy.data.objects:
    if o.name in ('Screens', 'Roof', 'Roof Beams', 'Rails Extra', 'Entrances.001'):
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        print(o.name, 'x', round(min(v.x for v in bb),1), round(max(v.x for v in bb),1), 'y', round(min(v.y for v in bb),1), round(max(v.y for v in bb),1), 'z', round(min(v.z for v in bb),1), round(max(v.z for v in bb),1))
