import bpy, sys, os
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gerar as G
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[1])
dg = bpy.context.evaluated_depsgraph_get()
sol = G.T(*G.SOL_DIR_JOGO)
ob = bpy.context.scene.objects[0]
for zj in (0, 11, 30, 55, 80, 100):
    p = G.T(0, 0.05, zj)
    hit, loc, nor, idx, o, mat = bpy.context.scene.ray_cast(dg, p, sol)
    if hit:
        pol = o.data.polygons[idx]
        print('z', zj, 'acertou', tuple(round(v, 1) for v in loc), 'mat', o.data.materials[pol.material_index].name, 'normal', tuple(round(v,2) for v in pol.normal))
    else:
        print('z', zj, 'sol')
