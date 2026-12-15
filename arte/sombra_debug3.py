import bpy, sys, os
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gerar as G
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[1])
FORA = {'Seats', 'Net', 'Goals', 'Field 01', 'Field 02', 'Field Lines', 'Field Outside', 'Skydome', 'Soccer Ball', 'Ground'}
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name in FORA or o.name.startswith('Low Poly'):
        bpy.data.objects.remove(o)
obs = [o for o in bpy.data.objects if o.type == 'MESH']
for o in obs:
    if o.data.users > 1:
        print('compartilhada', o.name, o.data.users)
        o.data = o.data.copy()
G.selecionar(obs)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
dg = bpy.context.evaluated_depsgraph_get()
sol = G.T(*G.SOL_DIR_JOGO)
for zj in (30, 55, 80):
    p = Vector((34.8, -zj, 0.05))
    hit, loc, nor, idx, o, mat = bpy.context.scene.ray_cast(dg, p, sol)
    print('z', zj, o.name if hit else 'sol', tuple(round(v, 1) for v in loc) if hit else '')
