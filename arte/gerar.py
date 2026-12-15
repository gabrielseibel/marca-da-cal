# Gera a arte do Marca da Cal no Blender (sem interface):
#   blender -b -P arte/gerar.py -- <pasta_saida> [estadio] [jogador] [bola] [torcedor]
#
# Tudo é criado por código (nada baixado). Coordenadas pensadas no sistema do jogo (three.js):
# gol na linha z = 0, campo para +z, y para cima. Função T() converte para o Blender (z para cima).
# O estádio sai com a luz "assada" (lightmap) — sol, céu e sombra da cobertura — para pesar pouco no navegador.

import bpy
import bmesh
import math
import random
import sys
import os
import json
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAIDA = os.path.abspath(ARGS[0] if ARGS else 'arte/saida')
QUAIS = set(ARGS[1:]) or {'estadio', 'jogador', 'bola', 'torcedor'}
os.makedirs(SAIDA, exist_ok=True)
random.seed(7)

# Sol (mesma direção usada no three.js): vindo de trás do batedor, à direita, final de tarde.
SOL_DIR_JOGO = Vector((0.36, 0.84, 0.42)).normalized()  # aponta DO chão PARA o sol (x, y, z do jogo)


def T(x, y, z):
    """Jogo (x, y-cima, z) → Blender (x, -z, y)."""
    return Vector((x, -z, y))


def limpar():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(nome, cor, rugosidade=0.8, metal=0.0, emissao=None, forca_emissao=0.0, alfa=1.0):
    m = bpy.data.materials.get(nome) or bpy.data.materials.new(nome)
    if not m.node_tree:
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*cor, 1.0)
    bsdf.inputs['Roughness'].default_value = rugosidade
    bsdf.inputs['Metallic'].default_value = metal
    if emissao:
        bsdf.inputs['Emission Color'].default_value = (*emissao, 1.0)
        bsdf.inputs['Emission Strength'].default_value = forca_emissao
    if alfa < 1:
        bsdf.inputs['Alpha'].default_value = alfa
    m.diffuse_color = (*cor, alfa)
    return m


def srgb(h):
    """'#rrggbb' → cor linear (o Principled trabalha em linear)."""
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def objeto_de_bmesh(bm, nome, mats):
    me = bpy.data.meshes.new(nome)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(ob)
    for m in mats:
        ob.data.materials.append(m)
    return ob


def suavizar(ob, angulo=40):
    for p in ob.data.polygons:
        p.use_smooth = True
    try:
        ob.data.set_sharp_from_angle(angle=math.radians(angulo))
    except Exception:
        pass


def selecionar(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def aplicar_modificadores(ob):
    selecionar([ob])
    for mod in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)


def exportar(caminho, obs, cores_vertice=False, normais=True):
    selecionar(obs)
    kw = dict(filepath=caminho, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
              export_texcoords=True, export_normals=normais, export_materials='EXPORT', export_extras=True,
              export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE' if cores_vertice else 'NONE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=cores_vertice)
    print('exportado', caminho)


# =====================================================================================
# ESTÁDIO
# =====================================================================================

# Contorno interno da arquibancada (retângulo de cantos arredondados em volta do campo)
CX, CZ = 0.0, 52.5  # centro
MX, MZ = 41.0, 60.0  # meia-largura / meia-profundidade até a frente da arquibancada
RAIO = 16.0


def caminho_contorno(passo_reta=6.0, segs_canto=14):
    """Pontos (x, z), normal para fora (nx, nz) e comprimento acumulado, no sentido anti-horário."""
    pts = []
    cantos = [(MX - RAIO, MZ - RAIO, 0), (-(MX - RAIO), MZ - RAIO, 90), (-(MX - RAIO), -(MZ - RAIO), 180), ((MX - RAIO), -(MZ - RAIO), 270)]
    for i, (ccx, ccz, ang0) in enumerate(cantos):
        for k in range(segs_canto + 1):
            a = math.radians(ang0 + 90 * k / segs_canto)
            nx, nz = math.cos(a), math.sin(a)
            pts.append((CX + ccx + nx * RAIO, CZ + ccz + nz * RAIO, nx, nz))
        # reta até o próximo canto
        prox = cantos[(i + 1) % 4]
        a_fim = math.radians(ang0 + 90)
        nx, nz = math.cos(a_fim), math.sin(a_fim)
        x0, z0 = CX + ccx + nx * RAIO, CZ + ccz + nz * RAIO
        x1, z1 = CX + prox[0] + nx * RAIO, CZ + prox[1] + nz * RAIO
        n = max(1, int(math.hypot(x1 - x0, z1 - z0) / passo_reta))
        for k in range(1, n):
            t = k / n
            pts.append((x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, nx, nz))
    out = []
    acum = 0.0
    for i, p in enumerate(pts):
        if i:
            acum += math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1])
        out.append((*p, acum))
    return out


def extrudar_ao_longo(contorno, perfil, nome, mats, idx_mat_por_seg=None, fechar=True, uv_escala=(1.0, 1.0), luz=None):
    """Extruda um perfil 2D (d para fora, h para cima) ao longo do contorno.
    idx_mat_por_seg: material de cada segmento do perfil.
    luz: (v_por_ponto, regiao) para a UV do lightmap; regiao = dict(y0, h, linhas, perim).
    O contorno é cortado em `linhas` faixas empilhadas na textura (melhor aproveitamento)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    uvl = bm.loops.layers.uv.new('luz') if luz else None
    anel = []
    for (x, z, nx, nz, _s) in contorno:
        anel.append([bm.verts.new(T(x + nx * d, h, z + nz * d)) for (d, h) in perfil])
    bm.verts.ensure_lookup_table()
    acum_p = [0.0]
    for j in range(1, len(perfil)):
        acum_p.append(acum_p[-1] + math.hypot(perfil[j][0] - perfil[j - 1][0], perfil[j][1] - perfil[j - 1][1]))
    n = len(contorno)
    perim = contorno[-1][4] + math.hypot(contorno[0][0] - contorno[-1][0], contorno[0][1] - contorno[-1][1])
    for i in range(n if fechar else n - 1):
        a, b = anel[i], anel[(i + 1) % n]
        s0 = contorno[i][4]
        s1 = contorno[i + 1][4] if (i + 1) < n else perim
        for j in range(len(perfil) - 1):
            try:
                f = bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
            except ValueError:
                continue
            if idx_mat_por_seg:
                f.material_index = idx_mat_por_seg[j]
            cantos = ((s0, j), (s1, j), (s1, j + 1), (s0, j + 1))
            for loop, (s, jj) in zip(f.loops, cantos):
                loop[uv].uv = (s * uv_escala[0], acum_p[jj] * uv_escala[1])
            if luz:
                vs, reg = luz
                K = reg['linhas']
                trecho = perim / K
                linha = min(K - 1, int(s0 / trecho))
                alt = reg['h'] / K
                for loop, (s, jj) in zip(f.loops, cantos):
                    u = (s - linha * trecho) / (trecho + 10.0)
                    v = reg['y0'] + linha * alt + (0.01 + 0.98 * vs[jj]) * alt
                    loop[uvl].uv = (u, v)
    bm.normal_update()
    return objeto_de_bmesh(bm, nome, mats)


def perfil_arquibancada():
    """Perfil (d, h) da arquibancada de dois anéis + índice de material por segmento.
    Materiais: 0 concreto, 1 degrau claro, 2 vidro camarote, 3 concreto escuro, 4 estrutura."""
    p, m = [], []
    d, h = 0.0, 0.0

    def ponto(dd, hh, mat):
        p.append((dd, hh))
        m.append(mat)

    # mureta da frente
    ponto(d, h, 3)
    h = 1.3
    ponto(d, h, 3)
    d += 0.35
    ponto(d, h, 1)
    degraus_baixo = []
    for r in range(18):  # anel de baixo
        h += 0.40
        ponto(d, h, 0)
        d += 0.82
        ponto(d, h, 1)
        degraus_baixo.append((d - 0.45, h))
    # corredor + camarotes envidraçados
    d += 1.2
    ponto(d, h, 3)
    h += 0.25
    ponto(d, h, 2)
    h += 2.4
    ponto(d, h, 3)
    d += 1.0
    ponto(d, h, 1)
    degraus_cima = []
    for r in range(16):  # anel de cima (mais íngreme)
        h += 0.56
        ponto(d, h, 0)
        d += 0.80
        ponto(d, h, 1)
        degraus_cima.append((d - 0.45, h))
    # parede de trás
    h += 2.2
    ponto(d, h, 3)
    d += 0.5
    ponto(d, h, 4)
    h = 0.0
    ponto(d, h, 3)
    m = m[:len(p) - 1]
    return p, m, degraus_baixo + degraus_cima


def textura_cadeiras():
    """Textura pequena e repetida: encosto + assento, com fresta entre as cadeiras."""
    w, hh = 64, 32
    img = bpy.data.images.new('cadeiras', w, hh, alpha=False)
    px = []
    for y in range(hh):
        for x in range(w):
            fresta = (x % 32) < 3
            if fresta:
                c = (0.08, 0.09, 0.1)
            elif y > 12:
                c = (0.12, 0.2, 0.42)  # encosto
            else:
                c = (0.09, 0.15, 0.33)  # assento (mais sombra)
            px.extend((*c, 1.0))
    img.pixels = px
    img.pack()
    return img


def textura_concreto():
    w = 128
    img = bpy.data.images.new('concreto', w, w, alpha=False)
    px = []
    for y in range(w):
        for x in range(w):
            v = 0.62 + random.uniform(-0.04, 0.04) + 0.03 * math.sin(x * 0.4) * math.sin(y * 0.3)
            px.extend((v, v * 0.98, v * 0.94, 1.0))
    img.pixels = px
    img.pack()
    return img


def mat_com_textura(nome, img, rugosidade=0.85):
    m = material(nome, (1, 1, 1), rugosidade)
    nt = m.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = img
    tex.interpolation = 'Closest'
    nt.links.new(tex.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color'])
    return m


def caixa(nome, centro, tam, mat, rot_y=0.0):
    """Caixa nas coordenadas do jogo (centro x,y,z; tam = largura x, altura y, profundidade z)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * tam[0], v.co.y * tam[2], v.co.z * tam[1]))
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(rot_y, 3, 'Z'))
    for v in bm.verts:
        v.co += T(*centro)
    return objeto_de_bmesh(bm, nome, [mat])


def cilindro(nome, a, b, raio, mat, segs=10):
    """Cilindro entre dois pontos do jogo."""
    pa, pb = T(*a), T(*b)
    d = pb - pa
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=raio, radius2=raio, depth=d.length)
    rot = d.to_track_quat('Z', 'Y').to_matrix()
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    for v in bm.verts:
        v.co += (pa + pb) / 2
    return objeto_de_bmesh(bm, nome, [mat])


def gerar_estadio():
    limpar()
    M = {
        'concreto': mat_com_textura('concreto', textura_concreto()),
        'degrau': material('degrau', srgb('#b9b3a6'), 0.9),
        'vidro': material('vidro', srgb('#1c2a36'), 0.15, 0.2),
        'escuro': material('concreto_escuro', srgb('#5d5a55'), 0.9),
        'estrutura': material('estrutura', srgb('#d9dde2'), 0.45, 0.6),
        'cadeiras': mat_com_textura('cadeiras', textura_cadeiras(), 0.6),
        'teto': material('teto', srgb('#e9ebee'), 0.6, 0.1),
        'luz': material('luz', (1, 1, 1), 0.3, 0, (1.0, 0.97, 0.85), 8.0),
        'telao': material('telao', srgb('#0e1116'), 0.3, 0, (0.05, 0.08, 0.12), 1.0),
    }
    contorno = caminho_contorno(passo_reta=9.0, segs_canto=12)
    perfil, mats_perfil, degraus = perfil_arquibancada()
    # v do lightmap por ponto do perfil (comprimento acumulado normalizado)
    acum = [0.0]
    for j in range(1, len(perfil)):
        acum.append(acum[-1] + math.hypot(perfil[j][0] - perfil[j - 1][0], perfil[j][1] - perfil[j - 1][1]))
    v_perfil = [a / acum[-1] for a in acum]
    REG_ARQ = {'y0': 0.2, 'h': 0.8, 'linhas': 4}
    REG_TETO = {'y0': 0.1, 'h': 0.1, 'linhas': 2}
    ordem = ['concreto', 'degrau', 'vidro', 'escuro', 'estrutura']
    arq = extrudar_ao_longo(contorno, perfil, 'arquibancada', [M[k] for k in ordem], mats_perfil, uv_escala=(0.25, 0.25), luz=(v_perfil, REG_ARQ))
    partes = [arq]

    # Cadeiras: uma tira por degrau. No lightmap usam o mesmo ponto do degrau embaixo (mesma luz e sombra).
    cad_perfil = [(-0.42, 0.0), (-0.42, 0.06), (-0.10, 0.06), (-0.06, 0.48), (0.0, 0.48), (-0.05, 0.0)]
    for i, (d, h) in enumerate(degraus):
        j_mais_perto = min(range(len(perfil)), key=lambda j: (perfil[j][0] - d) ** 2 + (perfil[j][1] - h) ** 2)
        p = [(d + dd + 0.25, h + hh) for (dd, hh) in cad_perfil]
        vs = [v_perfil[j_mais_perto]] * len(p)
        partes.append(extrudar_ao_longo(contorno, p, f'cadeiras_{i}', [M['cadeiras']], uv_escala=(1 / 1.1, 1.0), luz=(vs, REG_ARQ)))

    # Cobertura
    d_tras = perfil[-3][0]
    h_topo = perfil[-3][1]
    teto_perfil = [(d_tras + 0.4, h_topo + 0.7), (d_tras * 0.33, h_topo + 3.7), (d_tras * 0.33, h_topo + 4.2), (d_tras + 0.4, h_topo + 1.2)]
    ac = [0.0]
    for j in range(1, len(teto_perfil)):
        ac.append(ac[-1] + math.hypot(teto_perfil[j][0] - teto_perfil[j - 1][0], teto_perfil[j][1] - teto_perfil[j - 1][1]))
    partes.append(extrudar_ao_longo(contorno, teto_perfil, 'cobertura', [M['teto']], uv_escala=(0.2, 0.2), luz=([a / ac[-1] for a in ac], REG_TETO)))

    # Peças pequenas (UV do lightmap no canto de baixo da textura)
    pequenas = []
    borda = [(d_tras * 0.33 + 0.05, h_topo + 3.55), (d_tras * 0.33 + 0.05, h_topo + 3.75), (d_tras * 0.33 + 0.7, h_topo + 3.68), (d_tras * 0.33 + 0.7, h_topo + 3.5)]
    pequenas.append(extrudar_ao_longo(contorno, borda, 'refletores', [M['luz']]))
    for k, (x, z, nx, nz, s) in enumerate(contorno):
        if k % 2:
            continue
        a = (x + nx * (d_tras + 0.3), h_topo, z + nz * (d_tras + 0.3))
        b = (x + nx * (d_tras + 0.3), h_topo + 9.0, z + nz * (d_tras + 0.3))
        c = (x + nx * (d_tras * 0.36), h_topo + 4.3, z + nz * (d_tras * 0.36))
        pequenas.append(cilindro(f'mastro_{k}', a, b, 0.22, M['estrutura'], 8))
        pequenas.append(cilindro(f'cabo_{k}', b, c, 0.07, M['estrutura'], 6))
    for zc in (44.0, 61.0):
        pequenas.append(caixa('banco_base', (38.3, 0.25, zc), (1.6, 0.5, 9.0), M['escuro']))
        pequenas.append(caixa('banco_fundo', (39.1, 1.2, zc), (0.15, 2.4, 9.0), M['escuro']))
        pequenas.append(caixa('banco_teto', (38.5, 2.4, zc), (2.0, 0.1, 9.2), M['vidro']))
    for (x, z) in ((-52, -16), (52, -16), (-52, 121), (52, 121)):
        pequenas.append(cilindro('torre', (x, 0, z), (x * 0.96, 44, z), 0.7, M['estrutura'], 8))
        pequenas.append(caixa('painel_luz', (x * 0.95, 45, z), (8.0, 4.5, 0.8), M['luz'], rot_y=math.atan2(-x * 0.95, 52.5 - z)))
    pequenas.append(caixa('telao_estrutura', (0, 30, 125.5), (26, 10, 1.2), M['escuro']))
    pequenas.append(caixa('telao', (0, 30, 124.8), (24, 8.6, 0.2), M['telao']))
    for ob in pequenas:
        if 'UVMap' not in ob.data.uv_layers:
            ob.data.uv_layers.new(name='UVMap')
        if 'luz' not in ob.data.uv_layers:
            ob.data.uv_layers.new(name='luz')
        ob.data.uv_layers.active = ob.data.uv_layers['luz']
    selecionar(pequenas)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.01, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    for ob in pequenas:
        for d in ob.data.uv_layers['luz'].data:
            d.uv = (d.uv.x, d.uv.y * 0.098 + 0.001)
    partes += pequenas

    for ob in partes:
        ob.data.uv_layers.active_index = 0
    selecionar(partes)
    bpy.ops.object.join()
    estadio = bpy.context.view_layer.objects.active
    estadio.name = 'estadio'

    # Chão inteiro como receptor da sombra (o three.js desenha gramado + entorno e multiplica pela máscara)
    bm = bmesh.new()
    vs = [bm.verts.new(T(x, 0, z)) for (x, z) in ((CHAO[0], CHAO[1]), (CHAO[0], CHAO[3]), (CHAO[2], CHAO[3]), (CHAO[2], CHAO[1]))]
    bm.faces.new(vs)
    campo = objeto_de_bmesh(bm, 'chao_sombra', [material('chao_bake', (0.8, 0.8, 0.8))])
    campo.data.uv_layers.new(name='UVMap')
    campo.data.uv_layers.new(name='luz')

    luz_ok = assar(estadio, campo)
    lugares = calcular_lugares(contorno, degraus, estadio)

    selecionar([campo])
    bpy.ops.object.delete()
    for m in estadio.data.materials:
        for n in list(m.node_tree.nodes):
            if n.name == 'BAKE':
                m.node_tree.nodes.remove(n)
    exportar(os.path.join(SAIDA, 'estadio.glb'), [estadio])
    with open(os.path.join(SAIDA, 'lugares.json'), 'w') as f:
        json.dump({'luz': luz_ok, 'chao': CHAO, 'sol': list(SOL_DIR_JOGO), 'lugares': lugares}, f, separators=(',', ':'))
    print('lugares', len(lugares), 'tris', sum(len(p.vertices) - 2 for p in estadio.data.polygons))


# Luz do céu no bake e percentil usado para normalizar o lightmap
ESCALA_CEU = 0.35
PERCENTIL_LUZ = 96

# Retângulo do chão coberto pela máscara de sombra: x0, z0, x1, z1 (jogo)
CHAO = (-64.0, -44.0, 64.0, 150.0)


def configurar_ceu_e_sol():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for tipo in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try:
                prefs.compute_device_type = tipo
                prefs.get_devices()
                if any(d.type == tipo for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = True
                    sc.cycles.device = 'GPU'
                    print('bake na GPU:', tipo)
                    break
            except Exception:
                continue
    except Exception:
        pass
    sc.cycles.samples = 96
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    world = bpy.data.worlds.new('ceu')
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get('Background') or nt.nodes.new('ShaderNodeBackground')
    out = nt.nodes.get('World Output') or nt.nodes.new('ShaderNodeOutputWorld')
    ceu = nt.nodes.new('ShaderNodeTexSky')
    ok = False
    for tipo in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING', 'HOSEK_WILKIE', 'PREETHAM'):
        try:
            ceu.sky_type = tipo
            ok = True
            break
        except Exception:
            continue
    try:
        ceu.sun_disc = False
    except Exception:
        pass
    # direção do sol no céu do Blender
    sd = T(*SOL_DIR_JOGO)
    try:
        ceu.sun_elevation = math.asin(sd.z)
        ceu.sun_rotation = math.atan2(sd.x, sd.y)
    except Exception:
        pass
    try:
        ceu.sun_direction = sd
    except Exception:
        pass
    nt.links.new(ceu.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = ESCALA_CEU if ok else 1.0
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    # Sol
    sol_d = bpy.data.lights.new('sol', 'SUN')
    sol_d.energy = 4.0
    sol_d.angle = math.radians(1.5)
    sol = bpy.data.objects.new('sol', sol_d)
    sc.collection.objects.link(sol)
    sol.rotation_euler = (-sd).to_track_quat('-Z', 'Y').to_euler()


def assar(estadio, campo, tamanho=2048):
    """Assa a irradiância (luz direta + indireta, sem a cor) do estádio e a sombra do campo."""
    configurar_ceu_e_sol()
    import numpy as np

    def preparar(obs, img):
        for ob in obs:
            ob.data.uv_layers.active = ob.data.uv_layers['luz']
            for m in ob.data.materials:
                nt = m.node_tree
                n = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage')
                n.name = 'BAKE'
                n.image = img
                nt.nodes.active = n

    def salvar(img, nome, escala):
        """Grava como JPEG sRGB (o three.js decodifica para linear)."""
        a = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
        rgb = np.clip(a[:, :3] * escala, 0, 1) ** (1 / 2.2)
        out = bpy.data.images.new(nome, img.size[0], img.size[1], alpha=False)
        out.colorspace_settings.name = 'Non-Color'
        px = np.ones((rgb.shape[0], 4), dtype=np.float32)
        px[:, :3] = rgb
        out.pixels = px.ravel()
        out.filepath_raw = os.path.join(SAIDA, nome + '.jpg')
        out.file_format = 'JPEG'
        bpy.context.scene.render.image_settings.quality = 88
        out.save()
        print('salvo', out.filepath_raw)

    # 1) Estádio: irradiância
    img = bpy.data.images.new('luz_estadio', tamanho, tamanho, float_buffer=True, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    preparar([estadio], img)
    selecionar([estadio])
    sc = bpy.context.scene
    sc.render.bake.margin = 6
    sc.render.bake.use_pass_color = False
    sc.render.bake.use_pass_direct = True
    sc.render.bake.use_pass_indirect = True
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=6, use_clear=True)
    a = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :3].max(axis=1)
    ref = float(np.percentile(a[a > 0.01], PERCENTIL_LUZ)) if np.any(a > 0.01) else 1.0
    escala = 0.92 / max(ref, 1e-4)
    salvar(img, 'estadio_luz', escala)

    # 2) Campo: só a sombra do sol (1 = sol, 0 = sombra)
    selecionar([campo])
    me = campo.data
    me.uv_layers.active = me.uv_layers['luz']
    for loop in me.loops:
        pass
    bm = bmesh.new()
    bm.from_mesh(me)
    uvl = bm.loops.layers.uv['luz']
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uvl].uv = ((co.x - CHAO[0]) / (CHAO[2] - CHAO[0]), (-co.y - CHAO[1]) / (CHAO[3] - CHAO[1]))
    bm.to_mesh(me)
    bm.free()
    img2 = bpy.data.images.new('sombra_campo', 1024, 1536, float_buffer=True, alpha=False)
    img2.colorspace_settings.name = 'Non-Color'
    preparar([campo], img2)
    try:
        bpy.ops.object.bake(type='SHADOW', margin=2, use_clear=True)
        salvar(img2, 'campo_sombra', 1.0)
    except Exception as e:
        print('sem bake de sombra do campo:', e)
    return {'escala': escala}


def calcular_lugares(contorno, degraus, estadio):
    """Lugares da torcida (x, y, z do jogo, sombra 0–1). Ocupação ~60%, mais cheia perto dos gols."""
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get()
    sol = T(*SOL_DIR_JOGO)
    lugares = []
    # reamostra o contorno a cada 0,62 m
    pts = []
    for i in range(len(contorno)):
        a, b = contorno[i], contorno[(i + 1) % len(contorno)]
        dist = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, int(dist / 0.62))
        for k in range(n):
            t = k / n
            pts.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2], a[3]))
    for (x, z, nx, nz) in pts:
        perto_gol = math.exp(-((z - 0) / 40) ** 2) + math.exp(-((z - 105) / 40) ** 2)
        for (d, h) in degraus:
            if random.random() > 0.5 + 0.35 * perto_gol:
                continue
            px, py, pz = x + nx * (d + 0.12), h, z + nz * (d + 0.12)
            origem = T(px, py + 1.3, pz)
            atingiu, *_ = sc.ray_cast(dg, origem + sol * 0.3, sol)
            sombra = 0.42 if atingiu else 1.0
            ry = math.atan2(-nx, -nz)
            lugares.append([round(px, 2), round(py, 2), round(pz, 2), round(ry, 2), sombra])
    random.shuffle(lugares)
    return lugares


# =====================================================================================
# JOGADOR (peças rígidas penduradas em articulações com os mesmos nomes do código)
# =====================================================================================

def peca_esfera(nome, centro, raios, mat, pai, segs=18, aneis=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=aneis, radius=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * raios[0], v.co.y * raios[2], v.co.z * raios[1])) + T(*centro)
    ob = objeto_de_bmesh(bm, nome, [mat])
    suavizar(ob, 80)
    ob.parent = pai
    return ob


def peca_tronco_cone(nome, y0, y1, r0, r1, mat, pai, segs=16, esc=(1.0, 1.0), desloc=(0.0, 0.0), tampas=True):
    """Tronco de cone vertical (coordenadas locais da articulação), com bordas arredondadas por subdivisão."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=tampas, segments=segs, radius1=r0, radius2=r1, depth=abs(y1 - y0))
    for v in bm.verts:
        v.co = Vector((v.co.x * esc[0] + desloc[0], v.co.y * esc[1] - desloc[1], v.co.z + (y0 + y1) / 2))
    ob = objeto_de_bmesh(bm, nome, [mat])
    mod = ob.modifiers.new('sub', 'SUBSURF')
    mod.levels = 1
    mod.render_levels = 1
    aplicar_modificadores(ob)
    suavizar(ob, 70)
    ob.parent = pai
    return ob


def articulacao(nome, pos, pai=None):
    e = bpy.data.objects.new(nome, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = T(*pos)
    e.parent = pai
    return e


def gerar_jogador(goleiro=False):
    """Corpo contínuo (modificador Skin + subdivisão), esqueleto com os nomes das articulações do jogo
    e pesos automáticos. Uniforme pintado por região. goleiro=True: manga longa e luvas."""
    limpar()
    M = {
        'camisa': material('camisa', srgb('#ff5a4e'), 0.62),
        'detalhe': material('camisa_detalhe', srgb('#ffffff'), 0.6),
        'calcao': material('calcao', srgb('#f4f4f4'), 0.7),
        'meiao': material('meiao', srgb('#ff5a4e'), 0.8),
        'pele': material('pele', srgb('#c98e62'), 0.5),
        'cabelo': material('cabelo', srgb('#1d140e'), 0.7),
        'chuteira': material('chuteira', srgb('#16171a'), 0.3, 0.15),
        'sola': material('sola', srgb('#e8e8e8'), 0.5),
        'luva': material('luva', srgb('#f2f2f2'), 0.55),
        'olho': material('olho', srgb('#f5f3ee'), 0.25),
        'iris': material('iris', srgb('#24160d'), 0.15),
    }
    ordem = ['camisa', 'detalhe', 'calcao', 'meiao', 'pele', 'cabelo', 'chuteira', 'sola', 'luva', 'olho', 'iris']
    IDX = {k: i for i, k in enumerate(ordem)}

    # ---- esqueleto do corpo para o modificador Skin: (ponto do jogo, raio x, raio z)
    nos = {
        'quadril': ((0, 0.93, 0), 0.155, 0.11),
        'cintura': ((0, 1.08, 0), 0.145, 0.1),
        'peito': ((0, 1.3, 0.008), 0.175, 0.115),
        'ombros': ((0, 1.43, 0), 0.15, 0.1),
        'pescoco': ((0, 1.53, 0.005), 0.052, 0.052),
        'nuca': ((0, 1.6, 0.0), 0.05, 0.05),
    }
    for lado, s_ in (('E', 1), ('D', -1)):
        nos[f'ombro{lado}'] = ((s_ * 0.215, 1.41, 0), 0.062, 0.062)
        nos[f'cotovelo{lado}'] = ((s_ * 0.265, 1.13, 0.0), 0.045, 0.045)
        nos[f'pulso{lado}'] = ((s_ * 0.295, 0.88, 0.012), 0.034, 0.03)
        nos[f'virilha{lado}'] = ((s_ * 0.098, 0.84, 0), 0.095, 0.095)
        nos[f'coxa{lado}'] = ((s_ * 0.1, 0.66, 0.008), 0.084, 0.086)
        nos[f'joelho{lado}'] = ((s_ * 0.1, 0.45, 0.012), 0.058, 0.06)
        nos[f'panturrilha{lado}'] = ((s_ * 0.1, 0.3, -0.014), 0.062, 0.066)
        nos[f'tornozelo{lado}'] = ((s_ * 0.1, 0.085, -0.006), 0.036, 0.038)
    arestas = [('quadril', 'cintura'), ('cintura', 'peito'), ('peito', 'ombros'), ('ombros', 'pescoco'), ('pescoco', 'nuca')]
    for l in 'ED':
        arestas += [('ombros', f'ombro{l}'), (f'ombro{l}', f'cotovelo{l}'), (f'cotovelo{l}', f'pulso{l}'),
                    ('quadril', f'virilha{l}'), (f'virilha{l}', f'coxa{l}'), (f'coxa{l}', f'joelho{l}'), (f'joelho{l}', f'panturrilha{l}'), (f'panturrilha{l}', f'tornozelo{l}')]
    nomes = list(nos)
    me = bpy.data.meshes.new('corpo')
    me.from_pydata([T(*nos[n][0]) for n in nomes], [(nomes.index(a), nomes.index(b)) for a, b in arestas], [])
    corpo = bpy.data.objects.new('corpo', me)
    bpy.context.scene.collection.objects.link(corpo)
    pele_mod = corpo.modifiers.new('skin', 'SKIN')
    pele_mod.use_smooth_shade = True
    for i, n in enumerate(nomes):
        d = me.skin_vertices[0].data[i]
        d.radius = (nos[n][1], nos[n][2])
        d.use_root = n == 'quadril'
    sub = corpo.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    aplicar_modificadores(corpo)

    # ---- peças extras juntadas ao corpo: cabeça, mãos, chuteiras, gola
    extras = []

    def esfera(nome, centro, raios, mat, segs=20, aneis=12):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=aneis, radius=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * raios[0], v.co.y * raios[2], v.co.z * raios[1])) + T(*centro)
        ob = objeto_de_bmesh(bm, nome, [M[mat]])
        suavizar(ob, 85)
        extras.append(ob)
        return ob

    cy = 1.71  # centro da cabeça
    esfera('cranio', (0, cy, 0.0), (0.104, 0.122, 0.114), 'pele', 24, 16)
    esfera('mandibula', (0, cy - 0.07, 0.022), (0.078, 0.052, 0.078), 'pele')
    esfera('nariz', (0, cy - 0.012, 0.11), (0.017, 0.027, 0.02), 'pele', 10, 6)
    for s_ in (1, -1):
        esfera(f'orelha{s_}', (s_ * 0.103, cy - 0.005, -0.005), (0.017, 0.03, 0.022), 'pele', 10, 6)
        esfera(f'olho{s_}', (s_ * 0.037, cy + 0.012, 0.093), (0.019, 0.015, 0.012), 'olho', 12, 8)
        esfera(f'iris{s_}', (s_ * 0.037, cy + 0.012, 0.103), (0.009, 0.0105, 0.005), 'iris', 10, 6)
        esfera(f'sobrancelha{s_}', (s_ * 0.04, cy + 0.04, 0.099), (0.025, 0.006, 0.009), 'cabelo', 8, 4)
        if goleiro:
            esfera(f'luva{s_}', (s_ * 0.305, 0.825, 0.018), (0.054, 0.088, 0.044), 'luva', 16, 10)
        else:
            esfera(f'mao{s_}', (s_ * 0.3, 0.835, 0.014), (0.034, 0.064, 0.027), 'pele', 14, 8)
        esfera(f'chuteira{s_}', (s_ * 0.1, 0.06, 0.04), (0.052, 0.05, 0.13), 'chuteira', 18, 10)
        esfera(f'sola{s_}', (s_ * 0.1, 0.018, 0.045), (0.053, 0.014, 0.128), 'sola', 14, 6)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=0.078, radius2=0.066, depth=0.04)
    for v in bm.verts:
        v.co += T(0, 1.505, 0.004)
    extras.append(objeto_de_bmesh(bm, 'gola', [M['detalhe']]))

    # Malha mais leve e cortes retos nas alturas onde muda o uniforme (costuras limpas)
    dec = corpo.modifiers.new('dec', 'DECIMATE')
    dec.ratio = 0.6
    aplicar_modificadores(corpo)
    bm = bmesh.new()
    bm.from_mesh(corpo.data)
    for y_corte in (0.47, 0.62, 0.99, 1.17, 1.21, 1.49):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, y_corte), plane_no=(0, 0, 1))
    bm.to_mesh(corpo.data)
    bm.free()
    for m in ordem:
        if m not in [x.name for x in corpo.data.materials]:
            corpo.data.materials.append(M[m])
    # Pinta o corpo por região (coordenadas do jogo)
    for p in corpo.data.polygons:
        c = p.center
        x, y = c.x, c.z
        ax = abs(x)
        if y > 1.49:
            mat = 'pele'
        elif ax > 0.17 and y > 0.84:  # braços
            mat = 'camisa' if (goleiro or y > 1.2) else 'pele'
            if not goleiro and 1.17 < y < 1.21:
                mat = 'detalhe'  # barra da manga
        elif y > 0.99:
            mat = 'camisa'
        elif y > 0.62:
            mat = 'calcao'
        elif y > 0.47:
            mat = 'pele'
        else:
            mat = 'meiao'
        p.material_index = IDX[mat]
    # Calção folgado: empurra para fora, a partir do eixo de cada perna
    calcao = {v for p in corpo.data.polygons if p.material_index == IDX['calcao'] for v in p.vertices}
    for i in calcao:
        v = corpo.data.vertices[i].co
        eixo_x = 0.1 if v.x > 0.03 else (-0.1 if v.x < -0.03 else 0.0)
        if v.z > 0.84:
            eixo_x = 0.0
        v.x = eixo_x + (v.x - eixo_x) * 1.13
        v.y = v.y * 1.1
    for ob in extras:
        mats = [m.name for m in ob.data.materials]
        ob.data.materials.clear()
        for m in ordem:
            ob.data.materials.append(M[m])
        for p in ob.data.polygons:
            p.material_index = [M[k].name for k in ordem].index(mats[0])
    selecionar([corpo] + extras)
    bpy.context.view_layer.objects.active = corpo
    bpy.ops.object.join()
    corpo = bpy.context.view_layer.objects.active
    corpo.name = 'jogador'
    suavizar(corpo, 60)

    # ---- esqueleto (nomes iguais aos do código)
    arm_d = bpy.data.armatures.new('esqueleto')
    arm = bpy.data.objects.new('esqueleto', arm_d)
    bpy.context.scene.collection.objects.link(arm)
    selecionar([arm])
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_d.edit_bones

    def osso(nome, cabeca, cauda, pai=None):
        b = eb.new(nome)
        b.head = T(*cabeca)
        b.tail = T(*cauda)
        b.roll = 0.0
        if pai:
            b.parent = eb[pai]
        return b

    osso('raiz', (0, 0.92, 0), (0, 0.99, 0))
    osso('tronco', (0, 0.95, 0), (0, 1.5, 0), 'raiz')
    osso('cabeca', (0, 1.56, 0), (0, 1.86, 0), 'tronco')
    for l, s_ in (('E', 1), ('D', -1)):
        osso(f'ombro{l}', (s_ * 0.215, 1.41, 0), (s_ * 0.265, 1.13, 0), 'tronco')
        osso(f'cot{l}', (s_ * 0.265, 1.13, 0), (s_ * 0.3, 0.76, 0.015), f'ombro{l}')
        osso(f'coxa{l}', (s_ * 0.098, 0.87, 0), (s_ * 0.1, 0.45, 0.012), 'raiz')
        osso(f'joe{l}', (s_ * 0.1, 0.45, 0.012), (s_ * 0.1, 0.06, 0.0), f'coxa{l}')
    bpy.ops.object.mode_set(mode='OBJECT')
    selecionar([corpo, arm])
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    usados = set()
    for v in corpo.data.vertices:
        for g in v.groups:
            if g.weight > 0.01:
                usados.add(g.group)
    print('grupos sem peso:', [g.name for g in corpo.vertex_groups if g.index not in usados])

    # ---- cabelos (variações; presas ao osso da cabeça)
    cabelos = []
    for nome, raios, dy, dz in (('cabelo_curto', (0.11, 0.098, 0.12), 0.03, -0.012), ('cabelo_volume', (0.135, 0.12, 0.142), 0.05, -0.02), ('cabelo_raspado', (0.107, 0.09, 0.117), 0.025, -0.006)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1.0)
        # tira a parte de baixo e o rosto (frente = -Y no Blender)
        apagar = [v for v in bm.verts if v.co.z < -0.62 or (v.co.y < -0.42 and v.co.z < 0.42) or (abs(v.co.x) > 0.75 and v.co.z < 0.05 and v.co.y < 0.2)]
        bmesh.ops.delete(bm, geom=apagar, context='VERTS')
        for v in bm.verts:
            v.co = Vector((v.co.x * raios[0], v.co.y * raios[2], v.co.z * raios[1])) + T(0, cy + dy, dz)
        ob = objeto_de_bmesh(bm, nome, [M['cabelo']])
        suavizar(ob, 85)
        mw = ob.matrix_world.copy()
        ob.parent = arm
        ob.parent_type = 'BONE'
        ob.parent_bone = 'cabeca'
        ob.matrix_world = mw
        cabelos.append(ob)
    nome = 'goleiro.glb' if goleiro else 'jogador.glb'
    exportar(os.path.join(SAIDA, nome), [arm, corpo] + cabelos)
    print('tris', sum(len(p.vertices) - 2 for p in corpo.data.polygons))


# =====================================================================================
# BOLA: icosaedro truncado (32 gomos) arredondado
# =====================================================================================

def gerar_bola():
    limpar()
    branco = material('gomo_branco', srgb('#f7f7f4'), 0.35)
    preto = material('gomo_preto', srgb('#15181c'), 0.35)
    costura = material('costura', srgb('#9a9a96'), 0.6)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    bmesh.ops.bevel(bm, geom=bm.verts[:], offset=33.333, offset_type='PERCENT', affect='VERTICES', segments=1)
    for f in bm.faces:
        f.material_index = 1 if len(f.verts) == 5 else 0
    gomos = bm.faces[:]
    res = bmesh.ops.inset_individual(bm, faces=gomos, thickness=0.025, depth=-0.012)
    for f in bm.faces:
        if f not in gomos:
            f.material_index = 2
    ob = objeto_de_bmesh(bm, 'bola', [branco, preto, costura])
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    cast = ob.modifiers.new('cast', 'CAST')
    cast.factor = 1.0
    aplicar_modificadores(ob)
    ob.scale = (0.11, 0.11, 0.11)
    selecionar([ob])
    bpy.ops.object.transform_apply(scale=True)
    suavizar(ob, 60)
    exportar(os.path.join(SAIDA, 'bola.glb'), [ob])


# =====================================================================================
# TORCEDOR: low-poly; cor de vértice marca regiões (R = camisa, G = braço, B = pele)
# =====================================================================================

def gerar_torcedor():
    limpar()
    m = material('torcedor', (1, 1, 1), 0.85)
    bm = bmesh.new()
    cor = bm.loops.layers.color.new('Col')

    def bloco(centro, tam, rgb, segs=None):
        r = bmesh.ops.create_cube(bm, size=1.0)
        vs = r['verts']
        for v in vs:
            v.co = Vector((v.co.x * tam[0], v.co.y * tam[2], v.co.z * tam[1])) + T(*centro)
        fs = {f for v in vs for f in v.link_faces}
        for f in fs:
            for l in f.loops:
                l[cor] = (*rgb, 1.0)

    def bolinha(centro, raio, rgb):
        r = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=raio)
        vs = r['verts']
        for v in vs:
            v.co = v.co + T(*centro)
        fs = {f for v in vs for f in v.link_faces}
        for f in fs:
            for l in f.loops:
                l[cor] = (*rgb, 1.0)

    bloco((0, 0.38, 0), (0.3, 0.76, 0.2), (0, 0, 0))  # pernas (calça escura)
    bloco((0, 0.98, 0), (0.42, 0.5, 0.24), (1, 0, 0))  # camisa
    bloco((0.26, 0.98, 0), (0.1, 0.46, 0.12), (1, 1, 0))  # braço E (camisa)
    bloco((-0.26, 0.98, 0), (0.1, 0.46, 0.12), (1, 1, 0))  # braço D
    bolinha((0, 1.4, 0.01), 0.13, (0, 0, 1))  # cabeça (pele)
    bloco((0, 1.5, -0.02), (0.25, 0.08, 0.24), (0, 0, 0))  # cabelo/boné
    ob = objeto_de_bmesh(bm, 'torcedor', [m])
    try:
        ob.data.color_attributes.active_color = ob.data.color_attributes['Col']
        ob.data.color_attributes.render_color_index = 0
    except Exception as e:
        print('cor de vértice:', e)
    exportar(os.path.join(SAIDA, 'torcedor.glb'), [ob], cores_vertice=True)


if __name__ == '__main__' and 'estadio' in QUAIS:
    gerar_estadio()
if __name__ == '__main__' and 'jogador' in QUAIS:
    gerar_jogador(False)
    gerar_jogador(True)
if __name__ == '__main__' and 'bola' in QUAIS:
    gerar_bola()
if __name__ == '__main__' and 'torcedor' in QUAIS:
    gerar_torcedor()
print('FIM')
