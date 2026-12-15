# Prévia do corpo e do rosto do atleta (pose de repouso):
#   blender -b -P arte/previa_rosto.py -- atleta.glb saida_prefixo [jogador|goleiro]
import bpy
import math
import sys
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
quem = args[2] if len(args) > 2 else 'jogador'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = 640
sc.render.resolution_y = 640
w = bpy.data.worlds.new('w')
sc.world = w
w.color = (0.3, 0.36, 0.42)
for ang, e in ((25, 3.2), (205, 1.0)):
    l = bpy.data.lights.new('l', 'SUN')
    l.energy = e
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.rotation_euler = (math.radians(55), 0, math.radians(ang))
outro = 'goleiro' if quem == 'jogador' else 'jogador'
for o in sc.objects:
    nomes = o.name + ' ' + (o.parent.name if o.parent else '')
    if outro + '_corpo' in nomes or ('cabelo_' in nomes and 'cabelo_curto' not in nomes):
        o.hide_render = True
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
arm.data.pose_position = 'REST'
cam = bpy.data.cameras.new('c')
co = bpy.data.objects.new('c', cam)
sc.collection.objects.link(co)
sc.camera = co
for nome, lente, pos, alvo in (
    ('corpo', 50, (0.9, -3.4, 1.05), (0, 0, 0.92)),
    ('rosto', 85, (0.25, -1.0, 1.7), (0, 0, 1.68)),
    ('perfil', 85, (-1.0, -0.25, 1.7), (0, 0, 1.68)),
):
    cam.lens = lente
    co.location = pos
    co.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{args[1]}_{nome}.png'
    bpy.ops.render.render(write_still=True)
