# Acha o quadro de contato no clipe de chute: velocidade e posição da ponta do pé direito.
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=args[0])
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
sc = bpy.context.scene
ant = None
for f in range(14, 34):
    sc.frame_set(f)
    pb = arm.pose.bones['mixamorig:RightToeBase']
    p = arm.matrix_world @ pb.tail
    lf = arm.matrix_world @ arm.pose.bones['mixamorig:LeftToeBase'].head
    v = (p - ant).length * 30 if ant else 0
    ant = p.copy()
    print(f'f{f} ponta=({p.x:.2f},{p.z:.2f},{-p.y:.2f}) vel={v:.1f} m/s  pe_apoio=({lf.x:.2f},{lf.z:.2f},{-lf.y:.2f})')
