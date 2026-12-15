# Analisa animações do Mixamo: posição (coordenadas do jogo) de quadril, mãos e pés ao longo do tempo.
#   blender -b -P arte/analisar_anim.py -- arquivo.fbx [...]
import bpy
import sys
import os
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]


def jogo(v):
    # Blender (x, y, z) → jogo (x, y, z) com o personagem olhando para +z do jogo (-y do Blender)
    return (round(v.x, 2), round(v.z, 2), round(-v.y, 2))


for arq in args:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=arq)
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    acao = arm.animation_data.action
    f0, f1 = map(int, acao.frame_range)
    print('=====', os.path.basename(arq), 'quadros', f0, f1, 'escala', tuple(round(s, 3) for s in arm.scale))
    sc = bpy.context.scene
    ossos = ['mixamorig:Hips', 'mixamorig:LeftHand', 'mixamorig:RightHand', 'mixamorig:LeftFoot', 'mixamorig:RightFoot', 'mixamorig:Head']
    ant = {}
    passo = max(1, (f1 - f0) // 14)
    for f in list(range(f0, f1 + 1, passo)) + [f1]:
        sc.frame_set(f)
        linha = []
        for b in ossos:
            p = arm.matrix_world @ arm.pose.bones[b].head
            linha.append(f"{b.split(':')[1][:5]}{jogo(p)}")
        print(f'  f{f:3}', ' '.join(linha))
