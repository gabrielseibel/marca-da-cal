# Altura/avanço dos pés por quadro de um .fbx do Mixamo (para achar chutes dentro de um clipe).
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=args[0])
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
a = arm.animation_data.action
f0, f1 = map(int, a.frame_range)
sc = bpy.context.scene
for f in range(f0, f1 + 1, 2):
    sc.frame_set(f)
    def p(n):
        return arm.matrix_world @ arm.pose.bones['mixamorig:' + n].head
    pd, pe, h = p('RightToeBase'), p('LeftToeBase'), p('Hips')
    print(f, 'quadril y%.2f' % -h.y, '| dir z%.2f y%.2f' % (pd.z, -pd.y - -h.y), '| esq z%.2f y%.2f' % (pe.z, -pe.y - -h.y))
