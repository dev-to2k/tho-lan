"""Đá hết phẳng góc: chia nhỏ các gờ, vát mũi nhọn, đẩy lồi lõm, rồi bớt tam giác ở chỗ phẳng cho số lượng về gần như cũ.
Mỗi file chỉ chạy một lần trên bản gốc, chạy lại là lồi lõm chồng lên nhau.
Chạy: python3 tools/hero/rough_rim.py <hang|tang-ran> && node tools/hero/put_mesh.mjs public/assets/hero/<file>.glb /tmp/<file>-vien.glb"""
import math
import sys
from pathlib import Path

import bpy
import bmesh
from mathutils import Vector, noise

NAME = sys.argv[1]
SOURCE = Path(__file__).resolve().parents[2] / f'public/assets/hero/{NAME}.glb'
OUT = f'/tmp/{NAME}-vien.glb'
# tên mức: cạnh gờ dài hơn bao nhiêu mét thì chia, số tam giác sau khi bớt, số lần vát mũi nhọn.
# Chỉ vát mức nhẹ: mức nặng đã có gờ thật, vát thêm là thành nếp gập
LEVELS = {
    'hang': {'hang_LOD0': (0.035, 13000, 0), 'hang_LOD1': (0.07, 4400, 0)},
    'tang-ran': {'tang_a_LOD0': (0.06, 4800, 0), 'tang_a_LOD1': (0.12, 1250, 2)},
}[NAME]
SHARP = math.radians(24)


def push(point):
    """Lồi lõm chỉ phụ thuộc vị trí nên mọi mức khớp nhau: bướu cỡ 25 cm, hốc cỡ 10 cm, sứt mẻ cỡ 5 cm"""
    big = noise.noise(point * 4.1)
    dent = max(0.0, noise.noise(point * 9.7 + Vector((7, 3, 1))) - 0.15)
    chip = noise.noise(point * 21 + Vector((2, 9, 4)))
    return 0.03 * big - 0.055 * dent + 0.01 * chip


def ridges(bm, longest):
    return [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > SHARP and e.calc_length() > longest]


def roughen(obj, longest, target, blunt):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    for _ in range(3):
        edges = ridges(bm, longest)
        if not edges:
            break
        around = {e for edge in edges for f in edge.link_faces for e in f.edges if e.calc_length() > longest}
        bmesh.ops.subdivide_edges(bm, edges=list(around), cuts=1, smooth=0.0)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    for _ in range(blunt):
        corners = list({v for e in ridges(bm, 0) for v in e.verts if not v.is_boundary})
        bmesh.ops.smooth_vert(bm, verts=corners, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    crest = {v.index for e in ridges(bm, 0) for v in e.verts}
    # mép hở và đáy chôn trong cát đứng yên
    moves = [(v, v.normal * push(v.co)) for v in bm.verts if not v.is_boundary]
    for v, move in moves:
        v.co += move
    bm.verts.index_update()
    bm.to_mesh(obj.data)
    bm.free()
    group = obj.vertex_groups.new(name='phang')
    group.add([v.index for v in obj.data.vertices if v.index not in crest], 1.0, 'REPLACE')
    group.add(list(crest), 0.25, 'REPLACE')
    shrink = obj.modifiers.new('bot', 'DECIMATE')
    shrink.ratio = min(1, target / len(obj.data.polygons))
    shrink.vertex_group = 'phang'
    bpy.context.view_layer.objects.active = obj
    before = len(obj.data.polygons)
    bpy.ops.object.modifier_apply(modifier='bot')
    for face in obj.data.polygons:
        face.use_smooth = True
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    print(obj.name, before, '->', len(obj.data.polygons))


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(SOURCE))
for obj in list(bpy.data.objects):
    if obj.name in LEVELS:
        roughen(obj, *LEVELS[obj.name])
    else:
        bpy.data.objects.remove(obj)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_materials='NONE', export_yup=True)
