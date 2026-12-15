# Prévia do estádio de terceiros: blender -b -P arte/previa_estadio.py -- <arquivo.blend> <saida_prefixo>
import bpy
import sys
import math
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
pref = args[1]
sc = bpy.context.scene
for o in bpy.data.objects:
    nome = o.name
    o.hide_render = nome.startswith('Low Poly') or nome == 'Skydome'
    if o.name == 'Field Lines':
        print('linhas', [tuple(round(v, 1) for v in o.matrix_world @ Vector(c)) for c in (o.bound_box[0], o.bound_box[6])])
    if o.name == 'Goals':
        print('gols bbox', [tuple(round(v, 1) for v in o.matrix_world @ Vector(c)) for c in (o.bound_box[0], o.bound_box[6])])
    if o.name in ('Seats', 'Steps', 'Stands', 'Roof'):
        print(o.name, 'bbox', [tuple(round(v, 1) for v in o.matrix_world @ Vector(c)) for c in (o.bound_box[0], o.bound_box[6])])
sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = 1280
sc.render.resolution_y = 720
w = bpy.data.worlds.new('w')
sc.world = w
w.color = (0.5, 0.6, 0.75)
l = bpy.data.lights.new('sol', 'SUN')
l.energy = 3.5
lo = bpy.data.objects.new('sol', l)
sc.collection.objects.link(lo)
lo.rotation_euler = (math.radians(45), 0, math.radians(30))
for nome, pos, alvo in (('aerea', (90, -150, 110), (0, 0, 0)), ('atras', (0, -40, 3), (0, -60, 10)), ('lado', (30, 0, 3), (-80, 0, 15))):
    cam = bpy.data.cameras.new(nome)
    cam.lens = 24
    co = bpy.data.objects.new(nome, cam)
    sc.collection.objects.link(co)
    co.location = pos
    co.rotation_euler = (Vector(alvo) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    sc.render.filepath = f'{pref}_{nome}.png'
    bpy.ops.render.render(write_still=True)
