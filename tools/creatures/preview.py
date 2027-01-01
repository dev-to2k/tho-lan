"""Re-import a GLB and render it. python3 preview.py file.glb out.png view[,view] [clip frac] [res] ; views below; --air hides ground"""
import bpy, sys, math, os, numpy as np
from mathutils import Vector
from PIL import Image
A = [a for a in sys.argv[1:] if not a.startswith('--')]
f, out, views = A[:3]; clip = A[3] if len(A) > 3 else '-'; frac = float(A[4]) if len(A) > 4 else 0
res = int(A[5]) if len(A) > 5 else 640; tmp = f'/tmp/_pv{os.getpid()}.png'
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f); sc = bpy.context.scene
LODV = '--lod1' in sys.argv
for o in list(sc.objects):
    if o.type == 'MESH' and (o.name.endswith('_lod1') != LODV) and any(q.name.endswith('_lod1') for q in sc.objects): o.hide_render = True
ob = [o for o in sc.objects if o.type == 'MESH' and len(o.data.polygons) > 100 and not o.hide_render]; arm = [o for o in sc.objects if o.type == 'ARMATURE']
print('CLIPS', [(a.name, round((a.frame_range[1] - a.frame_range[0]) / sc.render.fps, 2)) for a in bpy.data.actions], 'tris', sum(len(o.data.polygons) for o in ob))
if arm and arm[0].animation_data:
    ad = arm[0].animation_data
    for t in ad.nla_tracks: t.mute = True
    ad.action = None
    for b in arm[0].pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
    if clip != '-':
        a = [x for x in bpy.data.actions if x.name.startswith(clip)][0]; ad.action = a
        if hasattr(ad, 'action_slot') and a.slots: ad.action_slot = a.slots[0]
        fr = a.frame_range[0] + frac * (a.frame_range[1] - a.frame_range[0]); sc.frame_set(int(fr), subframe=fr % 1)
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); P = []
for o in ob:
    e = o.evaluated_get(dg); m = e.to_mesh(); a = np.empty(len(m.vertices) * 3); m.vertices.foreach_get('co', a)
    M = np.array(e.matrix_world); P.append(a.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
P = np.concatenate(P); lo, hi = P.min(0), P.max(0); print('BBOX blender xyz', lo.round(3), hi.round(3))
q0, q1 = np.percentile(P, 4, 0), np.percentile(P, 96, 0); c = Vector((q0 + q1) / 2); R = float(np.linalg.norm(q1 - q0)) / 2
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x = res; sc.render.resolution_y = int(res * .75)
sc.view_settings.view_transform = 'AgX'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.55, .68, .75, 1); bg.inputs[1].default_value = .6
def area(d, e, s):
    l = bpy.data.lights.new('a', 'AREA'); l.energy = e * R * R; l.size = s * R; o = bpy.data.objects.new('a', l); sc.collection.objects.link(o)
    o.location = c + Vector(d) * R * 4; o.rotation_euler = (c - o.location).to_track_quat('-Z', 'Y').to_euler()
area((.5, -.5, 1), 700, 1.5); area((-1, .6, .5), 250, 2)
bpy.ops.mesh.primitive_plane_add(size=R * 200, location=(0, 0, lo[2] - .0005 - (R * 1.5 if '--air' in sys.argv else 0))); pl = bpy.context.object; m = bpy.data.materials.new('g'); m.use_nodes = True
m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.22, .21, .19, 1); pl.data.materials.append(m)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.lens = 55; cam.clip_start = .001
VW = dict(front34=(.75, -1, .55, 2.9), top=(0, -.01, 1, 3.2), side=(1, 0, .12, 3.0), front=(0, -1, .25, 2.6), back34=(.8, 1, .7, 2.9), close=(.6, -1, .5, 1.25), under=(.6, -1, -.5, 2.9), closeback=(.6, 1, .8, 1.3), closetop=(.15, -.2, 1, 1.5), closefront=(.1, -1, .25, 1.1), tail=(.25, 1, .9, 1.3), full=(.75, -1, .7, 4.2))
ims = []
for v in views.split(','):
    x, y, z, d = VW[v]; t = c.copy()
    if v in ('close', 'closefront'): t.y -= R * .4
    if v == 'tail': t = Vector((0, (hi[1] if hi[1] < .3 else c.y) - R * .2, c.z))
    if v == 'closeback': t.y += R * .5
    co.location = t + Vector((x, y, z)).normalized() * R * d; co.rotation_euler = (t - co.location).to_track_quat('-Z', 'Y').to_euler()
    pl.hide_render = v == 'under'; sc.render.filepath = tmp; bpy.ops.render.render(write_still=True); ims.append(Image.open(tmp).convert('RGB').copy())
n = len(ims); cols = min(n, 2); W, H = ims[0].size; S = Image.new('RGB', (W * cols, H * math.ceil(n / cols)))
for i, im in enumerate(ims): S.paste(im, (W * (i % cols), H * (i // cols)))
S.save(out)
