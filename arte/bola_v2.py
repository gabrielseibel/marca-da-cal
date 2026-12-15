# Bola a partir da geometria da "Nike Seitiro BPL version" (directoryuser, Blend Swap, CC-BY-SA 3.0).
# A textura original (com marcas) não vem no arquivo; a nossa é desenhada aqui, sem logotipos.
#   blender -b -P arte/bola_v2.py -- <pasta_saida> <NikeSeitiro.blend> [previa.png]
import bpy, bmesh, sys, os, math
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
SAIDA, ARQ = args[0], args[1]
bpy.ops.wm.open_mainfile(filepath=ARQ)
bola = bpy.data.objects['NikeSeitiro']
for o in list(bpy.data.objects):
    if o is not bola:
        bpy.data.objects.remove(o)
bpy.context.view_layer.objects.active = bola
bola.select_set(True)
for m in list(bola.modifiers):
    bpy.ops.object.modifier_apply(modifier=m.name)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
me = bola.data
print('tris antes', sum(len(p.vertices) - 2 for p in me.polygons), 'uvs', [u.name for u in me.uv_layers])
# centraliza e escala para raio 0,11 m
c = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
r = max((v.co - c).length for v in me.vertices)
for v in me.vertices:
    v.co = (v.co - c) * (0.11 / r)
# ---- pintura própria por gomo: regiões ligadas por faces quase coplanares (as costuras separam)
def mat(nome, cor, rug):
    m = bpy.data.materials.new(nome)
    if not m.node_tree:
        m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*cor, 1)
    b.inputs['Roughness'].default_value = rug
    return m


me.materials.clear()
me.materials.append(mat('gomo_branco', (0.86, 0.86, 0.84), 0.35))
me.materials.append(mat('gomo_cor', (0.02, 0.035, 0.09), 0.35))
me.materials.append(mat('costura', (0.35, 0.35, 0.34), 0.6))
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()
regiao = [-1] * len(bm.faces)
regioes = []
for f in bm.faces:
    if regiao[f.index] >= 0:
        continue
    rid = len(regioes)
    pilha = [f]
    regiao[f.index] = rid
    area = 0.0
    membros = []
    while pilha:
        g = pilha.pop()
        area += g.calc_area()
        membros.append(g.index)
        for e in g.edges:
            for h in e.link_faces:
                if regiao[h.index] < 0 and h.normal.angle(g.normal) < math.radians(9):
                    regiao[h.index] = rid
                    pilha.append(h)
    regioes.append((area, membros))
ordem = sorted(range(len(regioes)), key=lambda i: -regioes[i][0])
gomos = ordem[:32]
pent = set(sorted(gomos, key=lambda i: regioes[i][0])[:12])
for i, (area, membros) in enumerate(regioes):
    m = 1 if i in pent else (0 if i in gomos else 2)
    for fi in membros:
        bm.faces[fi].material_index = m
print('regiões', len(regioes), 'áreas', [round(regioes[i][0] * 1e4, 1) for i in ordem[:34]])
bm.to_mesh(me)
bm.free()
while len(me.uv_layers):
    me.uv_layers.remove(me.uv_layers[0])

dec = bola.modifiers.new('dec', 'DECIMATE')
dec.ratio = 0.14
bpy.ops.object.modifier_apply(modifier='dec')
print('tris depois', sum(len(p.vertices) - 2 for p in me.polygons))
for p in me.polygons:
    p.use_smooth = True
if len(args) > 2:
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x = sc.render.resolution_y = 500
    w = bpy.data.worlds.new('w'); sc.world = w; w.color = (0.4, 0.45, 0.5)
    l = bpy.data.lights.new('l', 'SUN'); l.energy = 4; lo = bpy.data.objects.new('l', l); sc.collection.objects.link(lo); lo.rotation_euler = (0.8, 0, 0.6)
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
    co.location = (0.25, -0.35, 0.18); co.rotation_euler = (Vector((0, 0, 0)) - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
    sc.render.filepath = args[2]
    bpy.ops.render.render(write_still=True)

bpy.ops.object.select_all(action='DESELECT')
bola.select_set(True)
bpy.context.view_layer.objects.active = bola
bpy.ops.export_scene.gltf(filepath=os.path.join(SAIDA, 'bola.glb'), export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_materials='EXPORT')
print('exportado bola')
