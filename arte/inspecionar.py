# Lista o conteúdo de .fbx/.blend: blender -b -P arte/inspecionar.py -- arquivo [arquivo…]
import bpy
import sys
import os

args = sys.argv[sys.argv.index('--') + 1:]
for arq in args:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if arq.lower().endswith('.fbx'):
        bpy.ops.import_scene.fbx(filepath=arq)
    else:
        bpy.ops.wm.open_mainfile(filepath=arq)
    print('=====', os.path.basename(arq))
    for o in bpy.data.objects:
        info = ''
        if o.type == 'MESH':
            info = f'verts={len(o.data.vertices)} tris~{sum(len(p.vertices)-2 for p in o.data.polygons)} mats={[m.name for m in o.data.materials if m]}'
        if o.type == 'ARMATURE':
            info = f'ossos={len(o.data.bones)} ex={[b.name for b in o.data.bones][:6]}'
        print(f'  {o.type:9} {o.name:40} layers/col={[c.name for c in o.users_collection][:2]} dim={tuple(round(d,2) for d in o.dimensions)} {info}')
    for a in bpy.data.actions:
        print('  ACAO', a.name, 'quadros', tuple(a.frame_range))
    for im in bpy.data.images:
        print('  IMG', im.name, im.size[:], im.filepath)
    print('  cenas', [s.name for s in bpy.data.scenes], 'fps', bpy.context.scene.render.fps)
