"""Ảnh so bản nặng (hàng lẻ) với bản điện thoại (hàng chẵn), cùng đèn, hai góc, ở 400 và 150 điểm ảnh; in cả độ lệch hình.
Chạy: nice python3 tools/hero/phone_pack_check.py [file.glb]   ảnh ra ở /tmp/phone/so-<tên>.png"""
import json
import math
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from phone_pack import MODELS, OUT, THREADS, TMP, load, triangles

# góc quay quanh trục đứng, góc nhìn xuống (độ); góc 0 nhìn vào cửa hang
VIEWS = [(20, 18), (150, 35)]


def render(path, obj, size, yaw, pitch, frame):
    centre, span = frame
    scene = bpy.context.scene
    for other in bpy.data.objects:
        other.hide_render = other.type == 'MESH' and other != obj
    turn = Matrix.Rotation(math.radians(yaw), 4, 'Z') @ Matrix.Rotation(math.radians(90 - pitch), 4, 'X')
    scene.camera.matrix_world = Matrix.Translation(centre) @ turn @ Matrix.Translation((0, 0, 8))
    scene.camera.data.ortho_scale = span
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return Image.open(path).convert('RGB')


def gap(a, b, near=None):
    """Độ lệch lớn nhất và phân vị 95 từ mặt a tới mặt b, lấy mẫu ở đỉnh, tâm mặt, giữa cạnh"""
    (points, faces), tree = a, BVHTree.FromPolygons(b[0].tolist(), b[1].tolist())
    tri = points[faces]
    spots = np.concatenate([points[np.unique(faces)], tri.mean(1), (tri[:, 0] + tri[:, 1]) / 2, (tri[:, 1] + tri[:, 2]) / 2, (tri[:, 2] + tri[:, 0]) / 2])
    if near:
        spots = spots[near(spots)]
    far = np.array([tree.find_nearest(Vector(p))[3] for p in spots])
    return f'{far.max() * 100:.1f} cm (95%: {np.percentile(far, 95) * 100:.1f})'


def main():
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
    data = path.read_bytes()
    names = [n['name'] for n in json.loads(data[20:20 + struct.unpack('<I', data[12:16])[0]])['nodes']]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(path))
    light = {n: bpy.data.objects[n] for n in names}
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 3.2, 0.03, (0.6, 0.25, 0.4)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    camera.data.type = 'ORTHO'
    for obj in (sun, camera):
        scene.collection.objects.link(obj)
    scene.camera = camera
    scene.world = bpy.data.worlds.new('world')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.55, 0.62, 1)
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = 24, False
    scene.render.threads_mode, scene.render.threads = 'FIXED', THREADS
    scene.view_settings.view_transform = 'Standard'
    for name in [n for n in names if not n.endswith('_lod1')]:
        heavy = load(MODELS[name])
        box = [Vector(c) for c in heavy.bound_box]
        frame = (box[0] + box[6]) / 2, (box[6] - box[0]).length * 0.85
        full = triangles(heavy.data)
        for low in (light[name], light[f'{name}_lod1']):
            less = triangles(low.data)
            print(f'{low.name}: nhẹ tới nặng {gap(less, full)}, nặng tới nhẹ {gap(full, less)}')
            if name == 'hang':  # miệng hang: vùng quanh cửa, trong Blender cửa nhìn về +Y
                mouth = lambda p: (abs(p[:, 0]) < 0.75) & (p[:, 2] < 0.75) & (p[:, 2] > 0) & (p[:, 1] > 0)
                print(f'  riêng miệng: {gap(less, full, mouth)}, ngược lại {gap(full, less, mouth)}')
        rows = []
        for yaw, pitch in VIEWS:
            yaw += 180 if name == 'hang' else 0
            big = [render(TMP / 'tam.png', o, 400, yaw, pitch, frame) for o in (heavy, light[name], light[f'{name}_lod1'])]
            small = [render(TMP / 'tam.png', o, 150, yaw, pitch, frame) for o in (heavy, light[name], light[f'{name}_lod1'])]
            row = Image.new('RGB', (1360, 450), 'white')
            for i, (b, s) in enumerate(zip(big, small)):
                row.paste(b, (i * 400, 0))
                row.paste(s, (1205, i * 150))
            rows.append(row)
        sheet = Image.new('RGB', (1360, 900), 'white')
        for i, row in enumerate(rows):
            sheet.paste(row, (0, i * 450))
        sheet.save(TMP / f'so-{name}.png')
        print(TMP / f'so-{name}.png')


if __name__ == '__main__':
    main()
