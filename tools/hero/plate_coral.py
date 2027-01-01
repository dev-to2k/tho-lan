"""San hô phiến: một tấm mỏng xoắn liền quanh gốc như hoa hồng, mép lượn sóng, có vài khe sâu tách thành thùy. Ảnh giữ nguyên của file cũ.
Chạy: python3 tools/hero/plate_coral.py && node tools/hero/put_mesh.mjs public/assets/hero/san-ho-phien.glb /tmp/san-ho-phien-xoan.glb"""
import math

import bpy
import numpy as np

OUT = '/tmp/san-ho-phien-xoan.glb'
TAU = 2 * math.pi
TURNS = 4.2
THICK = 0.007
# số đoạn quanh tấm, số vòng mặt trên, số vòng mặt dưới (0: vật liệu đã vẽ hai mặt nên mức xa khỏi cần)
LEVELS = {
    'san-ho-phien_LOD0': (220, 6, 4),
    'san-ho-phien_LOD1': (160, 3, 1),
    'san-ho-phien_LOD2': (104, 2, 0),
    'san-ho-phien_LOD3': (50, 1, 0),
}
# tâm, bán kính đĩa trong ảnh: mặt trên, mặt dưới
TOP_UV = (0.3125, 0.3125, 0.298)
UNDER_UV = (0.8125, 0.186, 0.168)

rng = np.random.default_rng(12)
WAVES = [(k, rng.uniform(0, TAU), rng.uniform(0.7, 1)) for k in (0.9, 2.3)]


def smooth(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


def point(s, t):
    """s: 0 ở lõi trên cùng, 1 ở vòng ngoài thấp nhất. t: 0 ở gốc, 1 ở mép"""
    a = s * TURNS * TAU
    reach = 0.12 + 0.28 * s ** 0.75
    reach *= 1 + sum(w * 0.16 / k * math.sin(k * a + p) for k, p, w in WAVES)
    # thùy tròn lồi ra, khe nhọn lõm vào, mỗi vòng chừng hai thùy rưỡi to nhỏ khác nhau
    reach *= 0.66 + 0.38 * abs(math.sin(1.27 * a + 0.9 * math.sin(0.61 * a) + 0.4)) ** 0.55
    # hai đầu tấm thu nhỏ dần vào gốc
    open_up = 0.3 + 0.7 * smooth(s * 7)
    reach *= open_up * (0.3 + 0.7 * smooth((1 - s) * 7))
    r = 0.025 + reach * t
    root = 0.3 * (1 - s) ** 1.1
    # lòng chén ở trong, mép ngoài vươn ngang rồi lượn
    rise = (0.12 - 0.05 * s) * t ** 1.3 * open_up
    ruffle = (0.02 * math.sin(3.3 * a + 1) + 0.014 * math.sin(7.1 * a) + 0.006 * math.sin(15.7 * a)) * t ** 2.2 * (0.35 + 0.9 * s)
    # các lớp nghiêng lệch nhau, không đều như chồng bát
    sway = 0.1 * r * math.cos(a - 7 * s)
    return r * math.cos(a), r * math.sin(a), root + rise + ruffle + sway, a, r


def build(name, around, over, below):
    verts, faces, uvs, shades = [], [], [], []
    for under, steps in ((False, over), (True, below)):
        if steps == 0:
            continue
        start = len(verts)
        cx, cy, wide = UNDER_UV if under else TOP_UV
        # vòng cuối hẹp để viền trắng mảnh
        spots = [0.94 * j / max(steps - 1, 1) for j in range(steps)] + [1] if steps > 1 else [0, 1]
        for i in range(around + 1):
            for j in range(steps + 1):
                s, t = (i / around) ** 0.8, spots[j]
                # viền khía nhỏ xen kẽ, che cạnh đa giác
                nick = (0.03 if i % 2 else -0.03) if t == 1 else 0
                x, y, z, a, r = point(s, t + nick)
                if under:
                    z -= THICK * (1 - t) * 3 + THICK * 0.6
                verts.append((x, y, z))
                # mép lấn ra phần viền trắng của ảnh
                turn = a
                spread = wide * (0.25 + 0.66 * t + (0.09 if t == 1 else 0))
                uvs.append((cx + spread * math.cos(turn), 1 - cy + spread * math.sin(turn)))
                shades.append((0.34 + 0.4 * t if under else 0.3 + 0.3 * t ** 0.8 + (0.12 if t == 1 else 0)) * (1 - 0.15 * s * (1 - t)))
        for i in range(around):
            for j in range(steps):
                quad = [start + i * (steps + 1) + j, start + i * (steps + 1) + j + 1, start + (i + 1) * (steps + 1) + j + 1, start + (i + 1) * (steps + 1) + j]
                faces.append(quad[::-1] if under else quad)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    uv = mesh.uv_layers.new(name='UVMap')
    color = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
    for loop in mesh.loops:
        uv.data[loop.index].uv = uvs[loop.vertex_index]
    for i, shade in enumerate(shades):
        color.data[i].color = (shade, shade, shade, 1)
    mesh.shade_smooth()
    mesh.materials.append(MATERIAL)
    bpy.context.scene.collection.objects.link(bpy.data.objects.new(name, mesh))
    points = np.array(verts)
    print(name, len(faces) * 2, points.min(0).round(3), points.max(0).round(3))


bpy.ops.wm.read_factory_settings(use_empty=True)
MATERIAL = bpy.data.materials.new('san_ho_phien')
for name, level in LEVELS.items():
    build(name, *level)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_yup=True)
