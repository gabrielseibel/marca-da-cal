# Prévia rápida de um .glb: blender -b -P arte/previa.py -- <arquivo.glb> <saida.png> [distancia]
import bpy
import sys
import math
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
arquivo, saida = args[0], args[1]
dist = float(args[2]) if len(args) > 2 else 3.0
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=arquivo)
obs = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.data.vertices]
mn = Vector((1e9, 1e9, 1e9))
mx = -mn
for o in obs:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        mn = Vector(map(min, mn, w))
        mx = Vector(map(max, mx, w))
centro = (mn + mx) / 2
if len(args) > 3:
    centro = Vector((0, 0, float(args[3])))
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = 900
sc.render.resolution_y = 900
w = bpy.data.worlds.new('w')
sc.world = w
w.color = (0.35, 0.4, 0.45)
for ang, ene in ((35, 4.0), (200, 1.5)):
    l = bpy.data.lights.new('l', 'SUN')
    l.energy = ene
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.rotation_euler = (math.radians(50), 0, math.radians(ang))
for i, (ax, nome) in enumerate(((0, 'frente'), (math.radians(140), 'lado'), (math.radians(25), 'rosto'))):
    cam = bpy.data.cameras.new('c')
    cam.lens = 60
    co = bpy.data.objects.new('c', cam)
    sc.collection.objects.link(co)
    alvo = centro + Vector((0, 0, 0.7)) if nome == 'rosto' else centro
    dd = dist * 0.35 if nome == 'rosto' else dist
    co.location = alvo + Vector((math.sin(ax) * dd, -math.cos(ax) * dd, dd * 0.1))
    co.rotation_euler = (alvo - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sc.render.filepath = saida.replace('.png', f'_{nome}.png')
    bpy.ops.render.render(write_still=True)
