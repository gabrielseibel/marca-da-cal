# Jogador e goleiro no esqueleto do Mixamo, com todas as animações num .glb só.
#   blender -b -P arte/atleta.py -- <pasta_fbx> <saida.glb>
# O corpo é nosso (modificador Skin, encaixado nas posições dos ossos do Mixamo); as animações
# vêm dos .fbx do Mixamo (sem os dedos, para pesar menos).

import bpy
import bmesh
import math
import os
import sys
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
PASTA, SAIDA = args[0], args[1]

CLIPES = {
    'chute': 'Soccer Penalty Kick.fbx',
    'corrida': 'Strike Foward Jog.fbx',
    'gol_parado': 'Goalkeeper Idle.fbx',
    'gol_parado2': 'Goalkeeper Idle (1).fbx',
    'gol_lateral': 'Goalkeeper Sidestep.fbx',
    'gol_mergulho_alto': 'Goalkeeper Diving Save.fbx',
    'gol_mergulho_baixo': 'Goalkeeper Diving Save (1).fbx',
    'gol_bloqueio': 'Goalkeeper Body Block.fbx',
    'gol_bloqueio2': 'Goalkeeper Body Block (1).fbx',
    'gol_bloqueio3': 'Goalkeeper Body Block (2).fbx',
    'gol_pega': 'Goalkeeper Catch.fbx',
    'gol_pega_alto': 'Goalkeeper Catch (1).fbx',
    'gol_pega_baixo': 'Goalkeeper Catch (2).fbx',
    'gol_recolhe': 'Goalkeeper Scoop.fbx',
}
DEDOS = ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def material(nome, cor, rug=0.7, metal=0.0):
    m = bpy.data.materials.new(nome)
    if not m.node_tree:
        m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(cor), 1)
    b.inputs['Roughness'].default_value = rug
    b.inputs['Metallic'].default_value = metal
    return m


def selecionar(obs, ativo=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = ativo or obs[0]


def aplicar(ob):
    selecionar([ob])
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def suave(ob, ang=60):
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(ang))
    except Exception:
        pass


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.join(PASTA, CLIPES['chute']))
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
arm.name = 'esqueleto'
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    bpy.data.objects.remove(o)
arm.data.pose_position = 'REST'
bpy.context.view_layer.update()


def P(osso, cauda=False):
    """Posição de um osso em repouso, no mundo do Blender."""
    b = arm.data.bones['mixamorig:' + osso]
    return arm.matrix_world @ (b.tail_local if cauda else b.head_local)


# Medidas do esqueleto (para centralizar a cabeça, mãos etc.)
topo_cabeca = P('HeadTop_End')
cabeca = P('Head')
print('altura', round(topo_cabeca.z, 3), 'quadril', round(P('Hips').z, 3), 'mão E', tuple(round(v, 2) for v in P('LeftHand')))

M = {
    'camisa': material('camisa', '#ff5a4e', 0.62),
    'detalhe': material('camisa_detalhe', '#ffffff', 0.6),
    'calcao': material('calcao', '#f4f4f4', 0.7),
    'meiao': material('meiao', '#ff5a4e', 0.8),
    'pele': material('pele', '#c98e62', 0.5),
    'cabelo': material('cabelo', '#1d140e', 0.75),
    'chuteira': material('chuteira', '#16171a', 0.3, 0.15),
    'sola': material('sola', '#e8e8e8', 0.5),
    'luva': material('luva', '#f2f2f2', 0.55),
    'olho': material('olho', '#f5f3ee', 0.25),
    'iris': material('iris', '#24160d', 0.15),
}
ORDEM = list(M)
IDX = {k: i for i, k in enumerate(ORDEM)}


def corpo(goleiro: bool):
    # ---- esqueleto do Skin a partir dos ossos do Mixamo: (posição, raio lateral, raio frente-trás)
    nos = {}

    def no(nome, pos, rx, ry=None):
        nos[nome] = (Vector(pos), rx, ry if ry is not None else rx)

    no('quadril', P('Hips') + Vector((0, 0, -0.02)), 0.155, 0.11)
    no('cintura', P('Spine'), 0.142, 0.1)
    no('barriga', P('Spine1'), 0.152, 0.105)
    no('peito', P('Spine2') + Vector((0, -0.01, 0)), 0.172, 0.112)
    no('pescoco', P('Neck'), 0.055)
    no('nuca', P('Head') + Vector((0, 0, 0.02)), 0.05)
    for L in ('Left', 'Right'):
        s = L[0]
        no('ombro' + s, P(L + 'Shoulder') + Vector((0, 0, -0.01)), 0.075, 0.07)
        no('braco' + s, P(L + 'Arm'), 0.062)
        no('cotovelo' + s, P(L + 'ForeArm'), 0.044)
        no('pulso' + s, P(L + 'Hand'), 0.032, 0.026)
        no('virilha' + s, P(L + 'UpLeg'), 0.096)
        coxa = P(L + 'UpLeg').lerp(P(L + 'Leg'), 0.45)
        no('coxa' + s, coxa, 0.086)
        no('joelho' + s, P(L + 'Leg'), 0.058, 0.062)
        pant = P(L + 'Leg').lerp(P(L + 'Foot'), 0.32) + Vector((0, 0.012, 0))
        no('panturrilha' + s, pant, 0.062, 0.066)
        no('tornozelo' + s, P(L + 'Foot'), 0.037, 0.04)
    arestas = [('quadril', 'cintura'), ('cintura', 'barriga'), ('barriga', 'peito'), ('peito', 'pescoco'), ('pescoco', 'nuca')]
    for s in 'LR':
        arestas += [('peito', 'ombro' + s), ('ombro' + s, 'braco' + s), ('braco' + s, 'cotovelo' + s), ('cotovelo' + s, 'pulso' + s),
                    ('quadril', 'virilha' + s), ('virilha' + s, 'coxa' + s), ('coxa' + s, 'joelho' + s), ('joelho' + s, 'panturrilha' + s), ('panturrilha' + s, 'tornozelo' + s)]
    nomes = list(nos)
    me = bpy.data.meshes.new('corpo')
    me.from_pydata([nos[n][0] for n in nomes], [(nomes.index(a), nomes.index(b)) for a, b in arestas], [])
    ob = bpy.data.objects.new('goleiro_corpo' if goleiro else 'jogador_corpo', me)
    bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    for i, n in enumerate(nomes):
        d = me.skin_vertices[0].data[i]
        d.radius = (nos[n][1], nos[n][2])
        d.use_root = n == 'quadril'
    ob.modifiers.new('sub', 'SUBSURF').levels = 2
    aplicar(ob)
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = 0.62
    aplicar(ob)

    # Cortes retos onde o uniforme muda (alturas no tronco/pernas; distância no braço em pose T)
    ombro_x = abs(P('LeftArm').x)
    alt_cintura = P('Spine').z + 0.02
    alt_calcao = P('LeftUpLeg').lerp(P('LeftLeg'), 0.55).z
    alt_meiao = P('LeftLeg').z - 0.03
    manga = ombro_x + (0.5 if goleiro else 0.17)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for z in (alt_cintura, alt_calcao, alt_meiao, P('Neck').z + 0.015):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
    for sx in (1, -1):
        for xc in (manga, manga + 0.025):
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(sx * xc, 0, 0), plane_no=(1, 0, 0))
    bm.to_mesh(ob.data)
    bm.free()
    for m in ORDEM:
        ob.data.materials.append(M[m])
    for p in ob.data.polygons:
        c = p.center
        ax = abs(c.x)
        if c.z > P('Neck').z + 0.015:
            mat = 'pele'
        elif ax > ombro_x - 0.02 and c.z > P('LeftArm').z - 0.13:  # braço (horizontal na pose T)
            if ax < manga:
                mat = 'camisa'
            elif ax < manga + 0.025 and not goleiro:
                mat = 'detalhe'
            else:
                mat = 'camisa' if goleiro and ax < manga else 'pele'
        elif c.z > alt_cintura:
            mat = 'camisa'
        elif c.z > alt_calcao:
            mat = 'calcao'
        elif c.z > alt_meiao:
            mat = 'pele'
        else:
            mat = 'meiao'
        p.material_index = IDX[mat]
    # Calção folgado e camisa um pouco solta
    for v in ob.data.vertices:
        c = v.co
        if alt_calcao < c.z < alt_cintura + 0.02 and abs(c.x) < ombro_x - 0.03:
            eixo = 0.0 if c.z > P('Hips').z - 0.04 else math.copysign(abs(P('LeftUpLeg').x), c.x)
            c.x = eixo + (c.x - eixo) * 1.14
            c.y *= 1.1

    extras = []

    def elipse(nome, centro, raios, mat, u=20, v=12, giro=None, osso='Head'):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
        for vv in bm.verts:
            vv.co = Vector((vv.co.x * raios[0], vv.co.y * raios[1], vv.co.z * raios[2]))
        if giro:
            bmesh.ops.rotate(bm, verts=bm.verts, matrix=giro)
        for vv in bm.verts:
            vv.co += centro
        o = bpy.data.objects.new(nome, bpy.data.meshes.new(nome))
        bm.to_mesh(o.data)
        bm.free()
        bpy.context.scene.collection.objects.link(o)
        for m in ORDEM:
            o.data.materials.append(M[m])
        for p in o.data.polygons:
            p.material_index = IDX[mat]
        suave(o, 85)
        o.vertex_groups.new(name='fixo:' + osso).add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
        extras.append(o)
        return o

    # Cabeça (frente = -Y do Blender)
    cc = P('Head') + Vector((0, -0.012, 0.095))
    elipse('cranio', cc, (0.098, 0.112, 0.118), 'pele', 28, 18)
    elipse('mandibula', cc + Vector((0, -0.028, -0.062)), (0.074, 0.072, 0.05), 'pele')
    elipse('nariz', cc + Vector((0, -0.106, -0.012)), (0.016, 0.022, 0.026), 'pele', 10, 6)
    for s in (1, -1):
        elipse('orelha', cc + Vector((s * 0.097, 0.005, -0.005)), (0.016, 0.022, 0.03), 'pele', 10, 6)
        elipse('olho', cc + Vector((s * 0.036, -0.09, 0.012)), (0.018, 0.011, 0.014), 'olho', 12, 8)
        elipse('iris', cc + Vector((s * 0.036, -0.1, 0.012)), (0.009, 0.005, 0.0105), 'iris', 10, 6)
        elipse('sobrancelha', cc + Vector((s * 0.039, -0.096, 0.04)), (0.024, 0.009, 0.006), 'cabelo', 8, 4)
        # Mãos (luvas no goleiro): ao longo do braço, que está na horizontal na pose T
        lado = 'Left' if s > 0 else 'Right'
        mao = P(lado + 'Hand')
        if goleiro:
            elipse('luva', mao + Vector((s * 0.075, -0.005, 0)), (0.085, 0.045, 0.055), 'luva', 16, 10, osso=lado + 'Hand')
        else:
            elipse('mao', mao + Vector((s * 0.058, -0.005, -0.004)), (0.064, 0.03, 0.036), 'pele', 14, 8, osso=lado + 'Hand')
            elipse('dedao', mao + Vector((s * 0.03, -0.032, -0.006)), (0.03, 0.014, 0.014), 'pele', 8, 6, osso=lado + 'Hand')
        # Chuteira: do tornozelo até a ponta do pé
        pe = P(('Left' if s > 0 else 'Right') + 'Foot')
        ponta = P(('Left' if s > 0 else 'Right') + 'ToeBase', cauda=True)
        meio = (pe + ponta) / 2
        meio.z = 0.05
        comp = max(0.24, (Vector((ponta.x, ponta.y, 0)) - Vector((pe.x, pe.y, 0))).length + 0.06)
        elipse('chuteira', meio + Vector((0, 0, 0.01)), (0.05, comp / 2, 0.048), 'chuteira', 18, 10, osso=lado + 'Foot')
        elipse('sola', meio + Vector((0, 0, -0.03)), (0.053, comp / 2 + 0.004, 0.013), 'sola', 14, 6, osso=lado + 'Foot')
    # Gola
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=0.074, radius2=0.064, depth=0.035)
    for v in bm.verts:
        v.co += P('Neck') + Vector((0, -0.004, 0.0))
    g = bpy.data.objects.new('gola', bpy.data.meshes.new('gola'))
    bm.to_mesh(g.data)
    bm.free()
    bpy.context.scene.collection.objects.link(g)
    for m in ORDEM:
        g.data.materials.append(M[m])
    for p in g.data.polygons:
        p.material_index = IDX['detalhe']
    g.vertex_groups.new(name='fixo:Spine2').add(list(range(len(g.data.vertices))), 1.0, 'REPLACE')
    extras.append(g)

    selecionar([ob] + extras, ob)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    suave(ob, 60)
    # Pesos automáticos no esqueleto do Mixamo
    selecionar([ob, arm], arm)
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    # Peças separadas (cabeça, mãos, chuteiras, gola) ficam 100% no osso delas
    fixos = {g.index: 'mixamorig:' + g.name.split(':', 1)[1] for g in ob.vertex_groups if g.name.startswith('fixo:')}
    alvo_idx = {g.name: g.index for g in ob.vertex_groups}
    for v in ob.data.vertices:
        f = next((fixos[gg.group] for gg in v.groups if gg.group in fixos and gg.weight > 0.5), None)
        if not f:
            continue
        for gg in list(v.groups):
            ob.vertex_groups[gg.group].remove([v.index])
        ob.vertex_groups[alvo_idx[f]].add([v.index], 1.0, 'REPLACE')
    for i in sorted(fixos, reverse=True):
        ob.vertex_groups.remove(ob.vertex_groups[i])
    sem = [g.name for g in ob.vertex_groups if not any(gg.group == g.index and gg.weight > 0.01 for v in ob.data.vertices for gg in v.groups)]
    print(ob.name, 'tris', sum(len(p.vertices) - 2 for p in ob.data.polygons), 'grupos vazios', len(sem))
    return ob


arm.data.pose_position = 'REST'
jogador = corpo(False)
goleiro = corpo(True)

# Cabelos (variações) presos ao osso da cabeça
cabelos = []
cc = P('Head') + Vector((0, -0.012, 0.095))
for nome, raios, dz, dy in (('cabelo_curto', (0.104, 0.118, 0.1), 0.028, 0.012), ('cabelo_volume', (0.128, 0.14, 0.122), 0.05, 0.018), ('cabelo_raspado', (0.101, 0.115, 0.092), 0.022, 0.006)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=22, v_segments=14, radius=1.0)
    apagar = [v for v in bm.verts if v.co.z < -0.62 or (v.co.y < -0.42 and v.co.z < 0.42) or (abs(v.co.x) > 0.75 and v.co.z < 0.05 and v.co.y < 0.2)]
    bmesh.ops.delete(bm, geom=apagar, context='VERTS')
    for v in bm.verts:
        v.co = Vector((v.co.x * raios[0], v.co.y * raios[1], v.co.z * raios[2])) + cc + Vector((0, dy, dz))
    o = bpy.data.objects.new(nome, bpy.data.meshes.new(nome))
    bm.to_mesh(o.data)
    bm.free()
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(M['cabelo'])
    suave(o, 85)
    o.vertex_groups.new(name='mixamorig:Head').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    o.parent = arm
    o.matrix_parent_inverse = arm.matrix_world.inverted()
    o.modifiers.new('esqueleto', 'ARMATURE').object = arm
    cabelos.append(o)

# ---- animações: importa cada .fbx, pega a ação e descarta o resto
acoes = []
for nome, arq in CLIPES.items():
    antes = set(bpy.data.objects)
    acoes_antes = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=os.path.join(PASTA, arq))
    nova = [a for a in bpy.data.actions if a not in acoes_antes][0]
    nova.name = nome
    nova.use_fake_user = True
    for o in set(bpy.data.objects) - antes:
        bpy.data.objects.remove(o)
    acoes.append(nova)


def canais(acao):
    """fcurves da ação (API antiga ou ações em camadas do Blender 4.4+)."""
    if hasattr(acao, 'fcurves') and len(getattr(acao, 'fcurves', [])):
        return acao.fcurves, None
    out = []
    for camada in getattr(acao, 'layers', []):
        for faixa in camada.strips:
            for cb in faixa.channelbags:
                out.extend((fc, cb) for fc in cb.fcurves)
    return out, True


for a in acoes:
    lista, camadas = canais(a)
    removidas = 0
    if camadas:
        for fc, cb in list(lista):
            if any(d in fc.data_path for d in DEDOS) or 'Toe_End' in fc.data_path or 'HeadTop_End' in fc.data_path:
                cb.fcurves.remove(fc)
                removidas += 1
    else:
        for fc in list(lista):
            if any(d in fc.data_path for d in DEDOS) or 'Toe_End' in fc.data_path or 'HeadTop_End' in fc.data_path:
                a.fcurves.remove(fc)
                removidas += 1
    print('ação', a.name, 'quadros', tuple(a.frame_range), 'canais removidos', removidas)

arm.data.pose_position = 'POSE'
arm.animation_data_create()
arm.animation_data.action = None
selecionar([arm, jogador, goleiro] + cabelos, arm)
kw = dict(filepath=SAIDA, export_format='GLB', use_selection=True, export_apply=False, export_yup=True, export_texcoords=False, export_normals=True,
          export_materials='EXPORT', export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
          export_def_bones=False, export_optimize_animation_size=True, export_anim_single_armature=True)
try:
    bpy.ops.export_scene.gltf(**kw)
except TypeError as e:
    print('opção não aceita, tentando sem extras:', e)
    for k in ('export_optimize_animation_size', 'export_anim_single_armature', 'export_def_bones'):
        kw.pop(k, None)
    bpy.ops.export_scene.gltf(**kw)
print('exportado', SAIDA, os.path.getsize(SAIDA) // 1024, 'KB')
