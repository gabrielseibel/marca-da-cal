# Acha em que quadros a corrida (antes do chute embutido) casa com a cobrança, comparando as poses.
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
ossos = ['Hips', 'Spine', 'Spine2', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']

def poses(arq):
    antes = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=arq)
    arm = next(o for o in set(bpy.data.objects) - antes if o.type == 'ARMATURE')
    a = arm.animation_data.action
    f0, f1 = map(int, a.frame_range)
    out = {}
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        h = arm.matrix_world @ arm.pose.bones['mixamorig:Hips'].head
        out[f] = [(arm.matrix_world @ arm.pose.bones['mixamorig:' + n].tail) - h for n in ossos]
    for o in set(bpy.data.objects) - antes:
        bpy.data.objects.remove(o)
    return out

jog = poses(args[0])
chute = poses(args[1])
for j in range(1, 15):
    melhores = sorted((sum((x - y).length for x, y in zip(jog[j], chute[k])), k) for k in range(1, 22))[:3]
    print('jog', j, ' '.join('chute%d=%.2f' % (k, d) for d, k in melhores))
# ciclos dentro da própria cobrança
for a in range(1, 6):
    melhores = sorted((sum((x - y).length for x, y in zip(chute[a], chute[k])), k) for k in range(a + 8, 22))[:2]
    print('chute', a, ' '.join('chute%d=%.2f' % (k, d) for d, k in melhores))
