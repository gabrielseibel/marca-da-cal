import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
malhas = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in ('Seats', 'Net', 'Skydome')]
for o in malhas:
    if o.data.users > 1:
        o.data = o.data.copy()
bpy.ops.object.select_all(action='DESELECT')
for o in malhas: o.select_set(True)
bpy.context.view_layer.objects.active = malhas[0]
mods = {o.name: [m.type for m in o.modifiers] for o in malhas}
bpy.ops.object.convert(target='MESH')
for o in sorted(malhas, key=lambda o: -len(o.data.polygons)):
    print(f'{o.name:24} tris~{sum(len(p.vertices)-2 for p in o.data.polygons):7} mods={mods[o.name]}')
