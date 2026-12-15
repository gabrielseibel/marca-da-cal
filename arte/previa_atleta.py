# Prévia do atleta animado: blender -b -P arte/previa_atleta.py -- atleta.glb saida_prefixo
import bpy
import sys
import math
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=args[0])
pref = args[1]
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = 700
sc.render.resolution_y = 700
w = bpy.data.worlds.new('w')
sc.world = w
w.color = (0.35, 0.42, 0.5)
for ang, e in ((30, 3.5), (210, 1.2)):
    l = bpy.data.lights.new('l', 'SUN')
    l.energy = e
    o = bpy.data.objects.new('l', l)
    sc.collection.objects.link(o)
    o.rotation_euler = (math.radians(50), 0, math.radians(ang))
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
cam = bpy.data.cameras.new('c')
cam.lens = 45
co = bpy.data.objects.new('c', cam)
sc.collection.objects.link(co)
sc.camera = co
cenas = [('jogador', 'chute', 1), ('jogador', 'chute', 23), ('goleiro', 'gol_parado', 1), ('goleiro', 'gol_mergulho_alto', 31), ('goleiro', 'gol_mergulho_baixo', 40)]
# Cenas pela linha de comando: quem:acao:quadro ...
if len(args) > 2:
    cenas = [(q, a, int(f)) for q, a, f in (x.split(':') for x in args[2:])]
for i, (quem, acao, quadro) in enumerate(cenas):
    for o in sc.objects:
        if o.type == 'MESH':
            nomes = o.name + ' ' + (o.parent.name if o.parent else '')
            o.hide_render = ('goleiro' in nomes if quem == 'jogador' else 'jogador' in nomes) or 'cabelo_' in nomes
    arm.animation_data.action = bpy.data.actions[acao]
    sc.frame_set(quadro)
    alvo = arm.matrix_world @ arm.pose.bones['mixamorig:Hips'].head
    co.location = alvo + Vector((2.2, -2.6, 0.4))
    co.rotation_euler = (alvo - co.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = f'{pref}_{i}.png'
    bpy.ops.render.render(write_still=True)
