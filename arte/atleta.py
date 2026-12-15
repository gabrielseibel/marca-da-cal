# Jogador e goleiro no esqueleto do Mixamo, com todas as animações num .glb só.
#   blender -b -P arte/atleta.py -- <pasta_fbx> <saida.glb>
# O corpo é o personagem que vem nos próprios .fbx do Mixamo (já com os pesos do esqueleto, então
# deforma direito em todas as animações), reduzido e "vestido" aqui: cada região vira uma peça do
# uniforme (camisa, calção, meião, chuteira, luvas) com um pouco de volume, mais cabelo e rosto.
# As animações vêm dos .fbx do Mixamo (sem os dedos, para pesar menos).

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
# O personagem do Mixamo (Beta_Surface + Beta_Joints) vira a base dos dois corpos
BASE = [o for o in bpy.data.objects if o.type == 'MESH']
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
    'olho': material('olho', '#d8d0c4', 0.3),
    'iris': material('iris', '#2a1a10', 0.15),
}
ORDEM = list(M)
IDX = {k: i for i, k in enumerate(ORDEM)}


def osso_dominante(ob, v):
    g = max(v.groups, key=lambda g: g.weight, default=None)
    return ob.vertex_groups[g.group].name.replace('mixamorig:', '') if g else ''


def gauss(d2, r):
    return math.exp(-d2 / (r * r))


def esculpir_rosto(ob, mw, inv, dono):
    """Dá feições à cabeça lisa do manequim: testa, olhos fundos, nariz, maçãs, boca, queixo e mandíbula."""
    me = ob.data
    cab = [i for i, d in enumerate(dono) if d in ('Head', 'HeadTop_End')]
    pts = {i: mw @ me.vertices[i].co for i in cab}
    lo = Vector((min(c.x for c in pts.values()), min(c.y for c in pts.values()), min(c.z for c in pts.values())))
    hi = Vector((max(c.x for c in pts.values()), max(c.y for c in pts.values()), max(c.z for c in pts.values())))
    topo = hi.z
    meio_y = (lo.y + hi.y) / 2
    # Referências do rosto (alturas a partir do topo da cabeça; frente = -Y)
    z_olho = topo - 0.118
    z_nariz = topo - 0.165
    z_boca = topo - 0.195
    z_queixo = topo - 0.228
    for i, c in pts.items():
        x, y, z = c.x, c.y, c.z
        frente = max(0.0, (meio_y - y) / max(0.01, meio_y - lo.y))  # 0 atrás .. 1 na face
        d = Vector()
        f = frente ** 2
        # crânio um pouco mais estreito atrás e nuca mais reta
        d.x -= x * 0.06 * (1 - frente)
        # testa/arcada
        d.y -= 0.006 * f * gauss((z - (z_olho + 0.022)) ** 2, 0.014) * gauss(x * x, 0.05)
        # olhos fundos
        for sx in (1, -1):
            d.y += 0.009 * f * gauss((x - sx * 0.032) ** 2 + (z - z_olho) ** 2, 0.015)
        # nariz: dorso do meio dos olhos até a ponta
        t = max(0.0, min(1.0, (z_olho - z) / (z_olho - z_nariz)))
        if z < z_olho + 0.01 and z > z_nariz - 0.02:
            d.y -= f * (0.006 + 0.014 * t) * gauss(x * x, 0.0085 + 0.007 * t) * gauss(max(0.0, z_nariz - 0.004 - z) ** 2, 0.008)
        # maçãs do rosto
        for sx in (1, -1):
            d.y -= 0.004 * f * gauss((x - sx * 0.045) ** 2 + (z - (z_nariz + 0.008)) ** 2, 0.02)
        # boca (lábios levemente para a frente) e sulco abaixo
        d.y -= 0.004 * f * gauss(x * x, 0.022) * gauss((z - z_boca) ** 2, 0.008)
        d.y += 0.002 * f * gauss(x * x, 0.02) * gauss((z - (z_boca - 0.014)) ** 2, 0.005)
        # queixo e mandíbula
        d.y -= 0.007 * f * gauss(x * x, 0.022) * gauss((z - z_queixo) ** 2, 0.012)
        if z < z_nariz:
            d.x += x * 0.08 * gauss((z - (z_queixo + 0.02)) ** 2, 0.03) * (1 - f * 0.5)
        me.vertices[i].co = inv @ (c + d)
    return lo, hi, z_olho


def pele_base():
    """O personagem do Mixamo num corpo só: cascas fundidas (remesh), pesos transferidos, rosto esculpido e reduzido."""
    copias = []
    for b in BASE:
        o = b.copy()
        o.data = b.data.copy()
        bpy.context.scene.collection.objects.link(o)
        copias.append(o)
    selecionar(copias, copias[0])
    bpy.ops.object.join()
    fonte = bpy.context.view_layer.objects.active
    ob = fonte.copy()
    ob.data = fonte.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    escala = ob.matrix_world.to_scale().x
    ob.data.remesh_voxel_size = VOXEL / escala
    selecionar([ob])
    bpy.ops.object.voxel_remesh()
    # Suaviza as emendas (bolas das articulações, "viseira" do rosto)
    lisa = ob.modifiers.new('lisa', 'LAPLACIANSMOOTH')
    lisa.lambda_factor = 0.6
    lisa.iterations = 8
    lisa.use_volume_preserve = True
    bpy.ops.object.modifier_move_to_index(modifier='lisa', index=0)
    bpy.ops.object.modifier_apply(modifier='lisa')
    # Pesos do esqueleto vindos do original
    for g in fonte.vertex_groups:
        if g.name not in ob.vertex_groups:
            ob.vertex_groups.new(name=g.name)
    dt = ob.modifiers.new('pesos', 'DATA_TRANSFER')
    dt.object = fonte
    dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'
    dt.layers_vgroup_select_src = 'ALL'
    dt.layers_vgroup_select_dst = 'NAME'
    bpy.ops.object.modifier_move_to_index(modifier='pesos', index=0)
    bpy.ops.object.modifier_apply(modifier='pesos')
    bpy.data.objects.remove(fonte)
    mw = ob.matrix_world.copy()
    inv = mw.inverted()
    dono = [osso_dominante(ob, v) for v in ob.data.vertices]
    esculpir_rosto(ob, mw, inv, dono)
    z_joelho, z_quadril, z_peito = P('LeftLeg').z, P('Hips').z, P('Spine2').z
    for v in ob.data.vertices:
        c = mw @ v.co
        if not (z_joelho < c.z < z_peito) or abs(c.x) > 0.3:
            continue
        if c.z < z_quadril:
            w = (c.z - z_joelho) / (z_quadril - z_joelho)
        else:
            w = 1 - (c.z - z_quadril) / (z_peito - z_quadril)
        w = w * w * (3 - 2 * w)
        c.x *= 1 - 0.18 * w
        # nádegas do manequim (atrás = +Y) bem mais contidas; frente só um pouco
        dy = c.y - P('Hips').y
        c.y = P('Hips').y + dy * (1 - (0.22 if dy > 0 else 0.06) * w)
        v.co = inv @ c
    # Reduz para o navegador
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = min(1.0, TRIS / tris)
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
    print('pele base: remesh', tris, 'tris ->', sum(len(p.vertices) - 2 for p in ob.data.polygons))
    return ob


def corpo(base, goleiro: bool):
    """Cópia da pele base vestida com o uniforme."""
    ob = base.copy()
    ob.data = base.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = 'goleiro_corpo' if goleiro else 'jogador_corpo'
    selecionar([ob])

    me = ob.data
    me.materials.clear()
    for m in ORDEM:
        me.materials.append(M[m])
    mw = ob.matrix_world.copy()
    inv = mw.inverted()
    nm = mw.to_3x3().inverted().transposed()
    mundo = [mw @ v.co for v in me.vertices]
    normal = [(nm @ v.normal).normalized() for v in me.vertices]
    dono = [osso_dominante(ob, v) for v in me.vertices]

    ombro_x = abs(P('LeftArm').x)
    pulso_x = abs(P('LeftHand').x)
    alt_pescoco = P('Neck').z + 0.03
    alt_cintura = P('Hips').z + 0.07
    alt_calcao = P('LeftUpLeg').lerp(P('LeftLeg'), 0.5).z
    alt_meiao = P('LeftLeg').z - 0.05
    alt_tornozelo = P('LeftFoot').z + 0.035
    manga = ombro_x + (pulso_x - ombro_x) * (0.97 if goleiro else 0.36)
    braco_z = P('LeftArm').z
    peito_z = P('Spine2').z
    # um plano z = const no mundo, visto no espaço local: normal = (M^T) z
    nm_local_z = (mw.to_3x3().transposed() @ Vector((0, 0, 1))).normalized()
    nm_local_x = (mw.to_3x3().transposed() @ Vector((1, 0, 0))).normalized()
    nm_local_y = (mw.to_3x3().transposed() @ Vector((0, 1, 0))).normalized()

    pescoco = P('Neck')

    def regiao(c, d):
        ax = abs(c.x)
        dist = math.hypot(c.x - pescoco.x, c.y - pescoco.y)
        if d in ('Head', 'HeadTop_End') or (c.z > alt_pescoco and dist < 0.075):
            return 'pele'
        if ax > ombro_x - 0.02 and abs(c.z - braco_z) < 0.14 and d not in ('Spine2', 'Spine1', 'Neck'):  # braço (pose T)
            if ax > pulso_x - 0.01 or 'Hand' in d or any(x in d for x in DEDOS):
                return 'luva' if goleiro else 'pele'
            if ax < manga - 0.03:
                return 'camisa'
            if ax < manga:
                return 'camisa' if goleiro else 'detalhe'
            return 'pele'
        if c.z > alt_pescoco - 0.025 and dist < 0.09:
            return 'detalhe'  # gola
        if c.z > alt_cintura:
            return 'camisa'
        if c.z > alt_calcao:
            return 'calcao'
        if c.z > alt_meiao + 0.06:
            return 'pele'
        if c.z > alt_meiao + 0.035:
            return 'detalhe'  # faixa no alto do meião
        if c.z > alt_tornozelo:
            return 'meiao'
        if c.z < 0.018:
            return 'sola'
        return 'chuteira'

    # Cortes retos onde o uniforme muda (bainhas limpas, sem serrilhado dos triângulos)
    bm = bmesh.new()
    bm.from_mesh(me)
    cortes_z = [alt_pescoco - 0.025, alt_pescoco, alt_cintura, alt_calcao, alt_meiao + 0.06, alt_meiao + 0.035, alt_tornozelo, 0.018]
    for z in cortes_z:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector((0, 0, z)), plane_no=nm_local_z)
    for sx in (1, -1):
        for xc in (manga - 0.03, manga, pulso_x - 0.01):
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=inv @ Vector((sx * xc, 0, braco_z)), plane_no=nm_local_x)
    bm.to_mesh(me)
    bm.free()
    mundo = [mw @ v.co for v in me.vertices]
    dono = [osso_dominante(ob, v) for v in me.vertices]
    # Linha do cabelo (testa, têmporas, acima das orelhas, nuca): cortes só nas faces da cabeça
    cab = [mundo[i] for i in range(len(me.vertices)) if dono[i] in ('Head', 'HeadTop_End')]
    topo = max(c.z for c in cab)
    meio_y = (min(c.y for c in cab) + max(c.y for c in cab)) / 2
    z_testa, z_orelha, z_nuca = topo - 0.052, topo - 0.098, topo - 0.19
    y_tempora, y_atras = meio_y - 0.03, meio_y + 0.035
    bm = bmesh.new()
    bm.from_mesh(me)
    dv = bm.verts.layers.deform.active

    def da_cabeca(f):
        return sum(1 for v in f.verts if dono_bm(v) == 'Head') * 2 > len(f.verts)

    nomes_grupos = {g.index: g.name.replace('mixamorig:', '') for g in ob.vertex_groups}

    def dono_bm(v):
        d = v[dv]
        return nomes_grupos[max(d.keys(), key=lambda k: d[k])] if len(d) else ''

    for co, no in (((0, 0, z_testa), nm_local_z), ((0, 0, z_orelha), nm_local_z), ((0, 0, z_nuca), nm_local_z), ((0, y_tempora, 0), nm_local_y), ((0, y_atras, 0), nm_local_y)):
        faces = [f for f in bm.faces if da_cabeca(f)]
        geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=inv @ Vector(co), plane_no=no)
    bm.to_mesh(me)
    bm.free()
    mundo = [mw @ v.co for v in me.vertices]
    normal = [(nm @ v.normal).normalized() for v in me.vertices]
    dono = [osso_dominante(ob, v) for v in me.vertices]

    def cabelo(c):
        if c.y < y_tempora:
            return c.z > z_testa
        if c.y < y_atras:
            return c.z > z_orelha
        return c.z > z_nuca

    reg_face = []
    for p in me.polygons:
        c = sum((mundo[i] for i in p.vertices), Vector()) / len(p.vertices)
        ds = [dono[i] for i in p.vertices]
        d = max(ds, key=ds.count)
        r = regiao(c, d)
        if r == 'pele' and d in ('Head', 'HeadTop_End') and cabelo(c):
            r = 'cabelo'
        p.material_index = IDX[r]
        reg_face.append(r)
    # Região de cada vértice = a peça mais "de fora" entre as faces dele
    camada = {'pele': 0, 'cabelo': 1, 'meiao': 1, 'chuteira': 2, 'sola': 2, 'luva': 2, 'camisa': 3, 'detalhe': 3, 'calcao': 4}
    reg_v = ['pele'] * len(me.vertices)
    for p, r in zip(me.polygons, reg_face):
        for i in p.vertices:
            if camada.get(r, 0) > camada.get(reg_v[i], 0):
                reg_v[i] = r
    # Volume do uniforme: cada peça sai um pouco da pele, ao longo da normal
    for i, v in enumerate(me.vertices):
        r = reg_v[i]
        c = mundo[i]
        folga = 0.0
        if r in ('camisa', 'detalhe'):
            folga = 0.008
            if alt_cintura < c.z < peito_z and abs(c.x) < ombro_x:
                # a camisa cai reta do peito até a cintura (esconde a cintura fina do manequim)
                k = (peito_z - c.z) / max(0.01, peito_z - alt_cintura)
                folga += 0.034 * k
        elif r == 'calcao':
            k = max(0.0, min(1.0, (alt_cintura - c.z) / max(0.01, alt_cintura - alt_calcao)))
            folga = 0.006 + 0.008 * k
        elif r == 'meiao':
            folga = 0.004
        elif r in ('chuteira', 'sola'):
            folga = 0.007
        elif r == 'luva':
            folga = 0.012
        elif r == 'cabelo':
            folga = 0.004
        if folga:
            v.co = inv @ (c + normal[i] * folga)
    for p in me.polygons:
        p.use_smooth = True

    # Orelhas, nariz e sobrancelhas (presos 100% ao osso da cabeça)
    cab = [mundo[i] for i in range(len(me.vertices)) if dono[i] in ('Head', 'HeadTop_End')]
    lo = Vector((min(c.x for c in cab), min(c.y for c in cab), min(c.z for c in cab)))
    hi = Vector((max(c.x for c in cab), max(c.y for c in cab), max(c.z for c in cab)))
    print(ob.name, 'cabeça', tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi))
    cc = (lo + hi) / 2
    raios = (hi - lo) / 2
    extras = []

    def elipse(nome, centro, r3, mat, u=16, v=10):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
        for vv in bm.verts:
            vv.co = Vector((vv.co.x * r3[0], vv.co.y * r3[1], vv.co.z * r3[2])) + centro
        o = bpy.data.objects.new(nome, bpy.data.meshes.new(nome))
        bm.to_mesh(o.data)
        bm.free()
        bpy.context.scene.collection.objects.link(o)
        o.matrix_world = mw
        o.data.transform(inv)
        for m in ORDEM:
            o.data.materials.append(M[m])
        for pp in o.data.polygons:
            pp.material_index = IDX[mat]
            pp.use_smooth = True
        o.vertex_groups.new(name='mixamorig:Head').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
        extras.append(o)
        return o

    topo = hi.z
    z_olho = topo - 0.118
    for sx in (1, -1):
        elipse('orelha', Vector((sx * (hi.x - 0.004), cc.y + 0.008, z_olho - 0.022)), (0.011, 0.02, 0.03), 'pele', 10, 6)
        # olho: no fundo da órbita esculpida (frente da cabeça naquele ponto)
        perto = [mundo[i].y for i in range(len(me.vertices)) if dono[i] == 'Head' and abs(mundo[i].x - sx * 0.032) < 0.008 and abs(mundo[i].z - z_olho) < 0.008]
        y_olho = min(perto) if perto else lo.y + 0.02
        elipse('olho', Vector((sx * 0.032, y_olho + 0.004, z_olho)), (0.0118, 0.005, 0.0058), 'olho', 12, 8)
        elipse('iris', Vector((sx * 0.031, y_olho - 0.0012, z_olho)), (0.0056, 0.0028, 0.0056), 'iris', 10, 6)
        elipse('sobrancelha', Vector((sx * 0.034, y_olho - 0.004, z_olho + 0.02)), (0.022, 0.007, 0.0045), 'cabelo', 8, 4)
    casca = None
    if not goleiro:
        casca = ob.copy()
        casca.data = me.copy()
        bpy.context.scene.collection.objects.link(casca)
        casca.name = 'cabelo_volume'
        bm = bmesh.new()
        bm.from_mesh(casca.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != IDX['cabelo']], context='FACES')
        bm.normal_update()
        for v in bm.verts:
            w = mw @ v.co
            n = (nm @ v.normal).normalized()
            alto = max(0.0, min(1.0, (w.z - z_orelha) / (topo - z_orelha)))
            v.co = inv @ (w + n * (0.008 + 0.016 * alto))
        bm.to_mesh(casca.data)
        bm.free()
        casca.data.materials.clear()
        casca.data.materials.append(M['cabelo'])
        for pp in casca.data.polygons:
            pp.material_index = 0
            pp.use_smooth = True
    selecionar([ob] + extras, ob)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    print(ob.name, 'tris', sum(len(p.vertices) - 2 for p in ob.data.polygons))
    return ob, casca


VOXEL = float(os.environ.get('MARCA_VOXEL', '0.0065'))
TRIS = int(os.environ.get('MARCA_TRIS', '13000'))
arm.data.pose_position = 'REST'
pele = pele_base()
jogador, volume = corpo(pele, False)
goleiro, _ = corpo(pele, True)
for b in BASE + [pele]:
    bpy.data.objects.remove(b)
# Cabelo: o curto e o raspado são pintados no crânio; o "volume" é uma casca por cima
cabelos = [volume]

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

for a in list(bpy.data.actions):
    if a not in acoes:
        bpy.data.actions.remove(a)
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
