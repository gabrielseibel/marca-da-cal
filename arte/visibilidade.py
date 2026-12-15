import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=args[0])
vl = bpy.context.view_layer
for o in bpy.data.objects:
    if o.type == 'MESH':
        print(f'{o.name:28} render_oculto={o.hide_render} viewport_oculto={o.hide_viewport} visivel={o.visible_get()} col={[c.name for c in o.users_collection]}')
for c in bpy.data.collections:
    lc = vl.layer_collection.children.get(c.name)
    print('COL', c.name, 'excluida' if (lc and lc.exclude) else '', 'render_oculta' if c.hide_render else '')
