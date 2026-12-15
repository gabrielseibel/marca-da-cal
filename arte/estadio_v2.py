# Estádio de terceiros (CC0, "Soccer Stadium Lower Poly" de MrChimp2313, Blend Swap) adaptado para o jogo.
#   blender -b -P arte/estadio_v2.py -- <pasta_saida> <arquivo.blend>
# - tira o que pesa ou o jogo já desenha (cadeiras individuais, rede, gols, gramado, céu)
# - alinha a linha do gol na origem (coordenadas do jogo: gol em z = 0, campo para +z)
# - gera fileiras de cadeiras leves sobre os degraus e os lugares da torcida
# - UV do lightmap + bake da luz (mesmo sol do jogo) + máscara de sombra do chão

import bpy
import bmesh
import math
import os
import sys
import json
import random
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gerar as G  # noqa: E402  (reaproveita material, assar, T, SOL_DIR_JOGO…)

args = sys.argv[sys.argv.index('--') + 1:]
SAIDA = os.path.abspath(args[0])
BLEND = args[1]
random.seed(11)

bpy.ops.wm.open_mainfile(filepath=BLEND)

# ---------------------------------------------------------------- medidas do campo e limpeza
linhas = bpy.data.objects['Field Lines']
bb = [linhas.matrix_world @ Vector(c) for c in linhas.bound_box]
x0, x1 = min(v.x for v in bb), max(v.x for v in bb)
y0, y1 = min(v.y for v in bb), max(v.y for v in bb)
LARGURA_LINHA = 0.12
CX = (x0 + x1) / 2
Y_GOL = y1 - LARGURA_LINHA / 2  # linha do gol do lado y maior
COMPRIMENTO = round((y1 - y0) - LARGURA_LINHA, 2)
LARGURA = round((x1 - x0) - LARGURA_LINHA, 2)
print('campo', COMPRIMENTO, 'x', LARGURA)

borda = bpy.data.objects['Boundry']
bbb = [borda.matrix_world @ Vector(c) for c in borda.bound_box]

# Aplica os modificadores (espelhos, arrays…) ANTES de apagar os vazios que eles usam como referência
malhas = [o for o in bpy.data.objects if o.type == 'MESH' and o.name not in ('Seats', 'Net', 'Skydome')]
for o in malhas:
    if o.data.users > 1:
        o.data = o.data.copy()
    # Subdivisão e chanfro multiplicam os triângulos (o corrimão ia de 9 mil para 149 mil): fora.
    for m in list(o.modifiers):
        if m.type in ('SUBSURF', 'BEVEL'):
            o.modifiers.remove(m)
G.selecionar(malhas)
bpy.ops.object.convert(target='MESH')

FORA = {'Seats', 'Net', 'Goals', 'Field 01', 'Field 02', 'Field Lines', 'Field Outside', 'Skydome', 'Soccer Ball', 'Ground',
        # nunca aparecem de dentro do estádio (ou pesam demais para o que mostram)
        'Outer Windows', 'Outer Supports.002', 'Back Poles', 'behindstands', 'Rails', 'Rails Extra'}
for o in list(bpy.data.objects):
    if o.type != 'MESH' or o.name in FORA or o.name.startswith('Low Poly'):
        bpy.data.objects.remove(o)
obs = [o for o in bpy.data.objects if o.type == 'MESH']
for o in obs:
    if o.data.users > 1:
        o.data = o.data.copy()
G.selecionar(obs)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
desloc = Vector((-CX, -Y_GOL, 0))
for o in obs:
    o.data.transform(__import__('mathutils').Matrix.Translation(desloc))
    o.data.update()

# Retângulo do chão (por dentro do muro do campo), em coordenadas do jogo
xs = [v.x - CX for v in bbb]
zs = [-(v.y - Y_GOL) for v in bbb]
CHAO = (round(min(xs) - 3, 1), round(min(zs) - 3, 1), round(max(xs) + 3, 1), round(max(zs) + 3, 1))
G.CHAO = CHAO
G.ESCALA_CEU = 1.1  # estádio coberto: o céu pela abertura e os rebotes pesam mais
G.PERCENTIL_LUZ = 88
print('chão', CHAO)

# ---------------------------------------------------------------- materiais (cores mais naturais)
CORES = {
    'white': '#d9d6cf', 'white.002': '#e6e4df', 'Grey': '#8c8f93', 'Grey Darker': '#4a4e54', 'Grey.002': '#6b6e72',
    'Orange Light': '#c86a3a', 'Orange Dark': '#9a4a2c', 'Glass': '#2b3b4a', 'Grey_Gloss': '#202428', 'white Chalk': '#ffffff',
    'Brown': '#6b3a26', 'Blue.002': '#2b4c7e',
}
for m in bpy.data.materials:
    if not m.node_tree:
        try:
            m.use_nodes = True
        except Exception:
            continue
    b = m.node_tree.nodes.get('Principled BSDF')
    if not b:
        # material antigo sem Principled: troca por um simples
        for n in list(m.node_tree.nodes):
            m.node_tree.nodes.remove(n)
        b = m.node_tree.nodes.new('ShaderNodeBsdfPrincipled')
        out = m.node_tree.nodes.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(b.outputs[0], out.inputs[0])
    if m.name in CORES:
        b.inputs['Base Color'].default_value = (*G.srgb(CORES[m.name]), 1)
    b.inputs['Roughness'].default_value = 0.85
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE':
            m.node_tree.nodes.remove(n)

# ---------------------------------------------------------------- junta tudo e faz a UV do lightmap
for o in obs:
    me = o.data
    while len(me.uv_layers):
        me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='luz')
G.selecionar(obs)
bpy.ops.object.join()
est = bpy.context.view_layer.objects.active
est.name = 'estadio'
me = est.data
# Tira faces minúsculas/duplicadas que só atrapalham o bake
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.002)
# Pisos rentes ao chão dentro da arena: o jogo desenha o próprio gramado/entorno (e eles sombreavam a máscara)
rentes = [f for f in bm.faces if f.normal.z > 0.9 and max(v.co.z for v in f.verts) < 0.12
          and CHAO[0] - 2 < f.calc_center_median().x < CHAO[2] + 2 and CHAO[1] - 2 < -f.calc_center_median().y < CHAO[3] + 2]
print('pisos removidos', len(rentes))
bmesh.ops.delete(bm, geom=rentes, context='FACES')
bm.to_mesh(me)
bm.free()
me.uv_layers.active = me.uv_layers['luz']
G.selecionar([est])
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.002, area_weight=0.0, scale_to_bounds=False)
try:
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0015)
except Exception as e:
    print('pack', e)
bpy.ops.object.mode_set(mode='OBJECT')
# UVMap (textura) = cópia simples por enquanto
print('estadio tris', sum(len(p.vertices) - 2 for p in me.polygons))

# ---------------------------------------------------------------- degraus → cadeiras + lugares da torcida
ORIGEM_CAMPO = Vector((0, -COMPRIMENTO / 2, 0))  # centro do campo (Blender)
luz = me.uv_layers['luz']
degraus = []  # (borda de trás a, b, uv_a, uv_b, altura)
for p in me.polygons:
    if p.normal.z < 0.97 or p.area < 0.25 or p.center.z < 0.6:
        continue
    c = p.center
    # Só degraus de arquibancada: largos e estreitos (fileira)
    vs = [me.vertices[i].co for i in p.vertices]
    if len(vs) != 4:
        continue
    lados = [(vs[i], vs[(i + 1) % 4], p.loop_indices[i], p.loop_indices[(i + 1) % 4]) for i in range(4)]
    comp = sorted(lados, key=lambda l: (l[1] - l[0]).length, reverse=True)
    longo = (comp[0][1] - comp[0][0]).length
    curto = (comp[2][1] - comp[2][0]).length
    if longo < 1.2 or curto > 1.4 or curto < 0.5:
        continue
    # borda de trás = a mais longe do centro do campo
    a1, b1 = comp[0], comp[1]
    d1 = ((a1[0] + a1[1]) / 2 - ORIGEM_CAMPO).xy.length
    d2 = ((b1[0] + b1[1]) / 2 - ORIGEM_CAMPO).xy.length
    tras = a1 if d1 > d2 else b1
    frente = b1 if d1 > d2 else a1
    para_frente = ((frente[0] + frente[1]) / 2 - (tras[0] + tras[1]) / 2)
    para_frente.z = 0
    if para_frente.length < 1e-3:
        continue
    degraus.append((tras[0].copy(), tras[1].copy(), luz.data[tras[2]].uv.copy(), luz.data[tras[3]].uv.copy(), para_frente.normalized()))
print('degraus', len(degraus))

M_CAD = G.material('cadeiras_v2', G.srgb('#b5532f'), 0.55)
img_cad = bpy.data.images.new('cadeiras_v2', 64, 32, alpha=False)
px = []
for y in range(32):
    for x in range(64):
        fresta = (x % 32) < 3
        c = (0.05, 0.05, 0.05) if fresta else ((0.62, 0.22, 0.1) if y > 12 else (0.45, 0.16, 0.07))
        px.extend((*c, 1.0))
img_cad.pixels = px
img_cad.pack()
tex = M_CAD.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = img_cad
tex.interpolation = 'Closest'
M_CAD.node_tree.links.new(tex.outputs['Color'], M_CAD.node_tree.nodes['Principled BSDF'].inputs['Base Color'])

bm = bmesh.new()
uv0 = bm.loops.layers.uv.new('UVMap')
uvl = bm.loops.layers.uv.new('luz')
PERFIL = [(0.42, 0.06), (0.1, 0.06), (0.06, 0.46), (0.0, 0.46)]  # (para a frente, altura): assento, encosto, topo
lugares = []
sol = G.T(*G.SOL_DIR_JOGO)
cena = bpy.context.scene
dg = bpy.context.evaluated_depsgraph_get()
for (a, b, ua, ub, fr) in degraus:
    a2 = a + fr * 0.12
    b2 = b + fr * 0.12
    comp = (b2 - a2).length
    aneis = [[bm.verts.new(base + fr * d + Vector((0, 0, h))) for (d, h) in PERFIL] for base in (a2, b2)]
    for j in range(len(PERFIL) - 1):
        try:
            f = bm.faces.new((aneis[0][j], aneis[1][j], aneis[1][j + 1], aneis[0][j + 1]))
        except ValueError:
            continue
        for loop, (u, uvl_) in zip(f.loops, ((0, ua), (comp / 1.1, ub), (comp / 1.1, ub), (0, ua))):
            loop[uv0].uv = (u, j / 3)
            loop[uvl].uv = uvl_
    # torcida: a cada 0,6 m, ~55% dos lugares
    n = int(comp / 0.6)
    for k in range(n):
        p = a2.lerp(b2, (k + 0.5) / max(1, n)) + fr * 0.28
        p_alt = p.z
        if random.random() > (0.42 if p_alt < 12 else 0.24):
            continue
        hit, *_ = cena.ray_cast(dg, p + Vector((0, 0, 1.3)) + sol * 0.3, sol)
        jx, jy, jz = p.x, p.z, -p.y  # → jogo
        ry = math.atan2(fr.x, -fr.y)  # olhando para a frente (para o campo)
        lugares.append([round(jx, 2), round(jy, 2), round(jz, 2), round(ry, 2), 0.42 if hit else 1.0])
me_cad = bpy.data.meshes.new('cadeiras')
bm.to_mesh(me_cad)
bm.free()
cad = bpy.data.objects.new('cadeiras', me_cad)
bpy.context.scene.collection.objects.link(cad)
cad.data.materials.append(M_CAD)
print('cadeiras tris', len(cad.data.polygons) * 2, 'lugares', len(lugares))
random.shuffle(lugares)

# ---------------------------------------------------------------- bake (estádio + chão), depois junta as cadeiras
bm = bmesh.new()
vs = [bm.verts.new(G.T(x, 0, z)) for (x, z) in ((CHAO[0], CHAO[1]), (CHAO[0], CHAO[3]), (CHAO[2], CHAO[3]), (CHAO[2], CHAO[1]))]
bm.faces.new(vs)
chao = G.objeto_de_bmesh(bm, 'chao_sombra', [G.material('chao_bake', (0.8, 0.8, 0.8))])
chao.data.uv_layers.new(name='UVMap')
chao.data.uv_layers.new(name='luz')
cad.hide_render = True  # as cadeiras usam a luz do degrau; não entram no bake
info_luz = G.assar(est, chao, 4096)
cad.hide_render = False
G.selecionar([chao])
bpy.ops.object.delete()
for m in list(est.data.materials) + list(cad.data.materials):
    for n in list(m.node_tree.nodes):
        if n.name == 'BAKE':
            m.node_tree.nodes.remove(n)
G.exportar(os.path.join(SAIDA, 'estadio.glb'), [est, cad], normais=False)  # luz assada: não precisa de normais
with open(os.path.join(SAIDA, 'lugares.json'), 'w') as f:
    json.dump({'luz': info_luz, 'chao': list(CHAO), 'sol': list(G.SOL_DIR_JOGO), 'campo': {'comprimento': COMPRIMENTO, 'largura': LARGURA}, 'lugares': lugares}, f, separators=(',', ':'))
print('FIM estadio_v2')
