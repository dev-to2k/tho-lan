"""Chụp thử file .glb đã xuất, không bake lại. python3 xem.py <file.glb> <ảnh.png> <ngửa 0|1> cx cy cz tx ty tz [lens]"""
import sys
from kit import *
file, out, flip, *at = sys.argv[1:]; at = [float(v) for v in at]
reset(); bpy.ops.import_scene.gltf(filepath=OUT + file)
for o in D.objects:
    if o.type != 'MESH': continue
    o.hide_render = not o.name.endswith('_LOD0')
    if o.name.startswith('can_'): o.location = (.05, .17, 0)  # lon và chai chung một file, tách ra cho dễ nhìn
    if flip == '1': o.rotation_mode = 'XYZ'; apply(o); o.rotation_euler = (math.pi, 0, .25); o.location = (0, 0, .03)
under(res=(1200, 900), samples=48); shot(PRE + out, at[:3], at[3:6], at[6] if len(at) > 6 else 50)
