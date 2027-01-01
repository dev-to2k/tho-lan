"""San hô bàn: tán mỏng nằm ngang trên cuống ngắn, ba tầng lệch nhau, viền tròn không đều và hàng trăm nhánh con. Ảnh giữ nguyên của file cũ.
Chạy: python3 tools/hero/table_coral.py && node tools/hero/put_mesh.mjs public/assets/hero/san-ho-ban-2.glb /tmp/san-ho-ban-vien.glb"""
import math

import bpy
import numpy as np

OUT = '/tmp/san-ho-ban-vien.glb'
TAU = 2 * math.pi
FOOT = (0.1, -0.07, -0.13)

# mỗi tầng: tâm, bán kính, độ cao viền, độ nghiêng theo x và y
TIERS = [
    ((0.0, 0.02), 0.43, 0.27, (0.05, -0.04)),
    ((0.27, -0.2), 0.24, 0.18, (-0.05, 0.07)),
    ((-0.25, -0.22), 0.19, 0.12, (0.06, 0.08)),
]
# số múi, số vòng, nhánh trên mặt, nhánh ở viền (tính cho tầng to nhất), số đốt mỗi nhánh
LEVELS = {
    'san-ho-ban_LOD0': (84, 5, 270, 100, 2),
    'san-ho-ban_LOD1': (42, 3, 190, 170, 1),
    'san-ho-ban_LOD2': (22, 2, 46, 84, 1),
    'san-ho-ban_LOD3': (17, 1, 0, 0, 1),
}


# các vòng của mặt dưới theo số vòng mặt trên: dày ở cuống
UNDER = {
    5: [0, 0.05, 0.1, 0.15, 0.2, 0.26, 0.4, 0.65, 0.88, 1],
    3: [0, 0.07, 0.14, 0.2, 0.3, 0.7, 1],
    2: [0, 0.1, 0.2, 0.45, 1],
    1: [0, 0.2, 1],
}


class Tier:
    def __init__(self, index):
        (self.cx, self.cy), self.reach, self.top, self.lean = TIERS[index]
        rng = np.random.default_rng(40 + index)
        self.waves = [(k, rng.uniform(0, TAU), rng.uniform(0.6, 1)) for k in (2, 3, 5, 8, 13)]
        self.notches = rng.uniform(0, TAU, 3 + index % 2)
        self.part = self.reach / TIERS[0][1]

    def rim(self, a):
        """Viền lượn không đều, có vài khuyết sâu"""
        wavy = sum(w * 0.16 / k * math.sin(k * a + p) for k, p, w in self.waves)
        cut = sum(0.17 * math.exp(-((((a - n + math.pi) % TAU) - math.pi) / 0.09) ** 2) for n in self.notches)
        return self.reach * (1 + wavy - cut)

    def point(self, a, t, under):
        """t: 0 ở giữa, 1 ở viền. Mặt dưới gần phẳng, chỉ thắt lại thành cuống ở giữa"""
        r = self.rim(a) * t
        x, y = self.cx + r * math.cos(a), self.cy + r * math.sin(a)
        z = self.top + self.lean[0] * r * math.cos(a) + self.lean[1] * r * math.sin(a)
        z += 0.02 * self.part * t * t + 0.012 * math.sin(3 * a + 5 * t) * t
        if not under:
            return x, y, z
        stem = 0.2
        z -= 0.045 * max(1 - t, 0) ** 0.8
        if t >= stem:
            return x, y, z
        # cuống: từ vòng trong của tán bóp vào rồi xòe nhẹ ở chân
        down = 1 - t / stem
        wide = self.reach * stem * (1.1 - 0.5 * smooth(down * 1.6) + 0.6 * smooth(down * 2 - 1))
        px = self.cx + (FOOT[0] - self.cx) * smooth(down)
        py = self.cy + (FOOT[1] - self.cy) * smooth(down)
        # cuống sần, méo, không tròn như cột tiện
        wide *= 1 + (0.2 * math.sin(3 * a + 4 * down + self.cx * 9) + 0.12 * math.sin(7 * a - 6 * down)) * smooth(down * 3)
        return px + wide * math.cos(a), py + wide * math.sin(a), z + (FOOT[2] - z) * down


def smooth(t):
    t = min(max(t, 0), 1)
    return t * t * (3 - 2 * t)


class Sheet:
    def __init__(self):
        self.verts, self.faces, self.uvs, self.shades = [], [], [], []

    def add(self, point, uv, shade):
        self.verts.append(point)
        self.uvs.append(uv)
        self.shades.append(shade)
        return len(self.verts) - 1


def plate(sheet, tier, columns, rings, rng):
    columns = 2 * max(4, round(columns * (0.45 + 0.55 * tier.part) / 2))
    for under in (False, True):
        rows = []
        spots = UNDER[rings] if under else [i / rings for i in range(rings + 1)]
        steps = len(spots) - 1
        for i in range(steps + 1):
            t = spots[i]
            row = []
            for c in range(columns + 1):
                a = TAU * (c % columns) / columns
                edge = t
                if i == steps:
                    # mức xa nhất không có chồi nên viền gãy răng cưa sâu hơn
                    bite = 0.07 if rings == 1 else 0.035
                    edge += bite if c % 2 else -bite
                x, y, z = tier.point(a, edge, under)
                if under and 0 < i and columns > 30:
                    z += (0.004 if c % 2 else -0.003) * tier.part * smooth(t * 2.5) * smooth((1 - t) * 8)
                if under:
                    # ảnh vỏ nhánh chạy từ viền về chân: mặt dưới thành các nhánh dính nhau
                    uv = (0.06 + 0.75 * (1 - t), 0.40 - 0.38 * abs((c / columns * 6) % 2 - 1))
                    # rãnh giữa hai gân tối hơn
                    shade = (0.62 + 0.38 * t) * (1 if c % 2 == 0 or columns < 30 else 0.72)
                else:
                    uv = (0.2925 + 0.272 * edge * math.cos(a), 1 - 0.2925 + 0.272 * edge * math.sin(a))
                    shade = (0.72 + 0.28 * t) * (0.62 if rings == 1 else 1)
                row.append(sheet.add((x, y, z), uv, shade))
            rows.append(row)
        for i in range(steps):
            for c in range(columns):
                quad = [rows[i][c], rows[i + 1][c], rows[i + 1][c + 1], rows[i][c + 1]]
                quad = quad[::-1] if under else quad
                if i == 0 and not under:
                    quad = [v for v in quad if v != rows[0][c + 1]]
                sheet.faces.append(quad)


def twig(sheet, base, lean, length, thick, parts, rng):
    lean = np.array(lean) / np.linalg.norm(lean)
    side = np.cross(lean, (0.3, 0.9, 0.2))
    side /= np.linalg.norm(side)
    other = np.cross(lean, side)
    spin, strip = rng.uniform(0, TAU), rng.uniform(0.03, 0.34)
    rings = []
    for p in range(parts):
        # đốt cuối ngắn để đầu nhánh tù
        along = 0.72 * p / max(parts - 1, 1)
        wide = thick * (1 - 0.25 * along)
        ring = []
        for k in range(4):
            a = spin + TAU * k / 3
            at = np.array(base) + lean * length * along + (side * math.cos(a) + other * math.sin(a)) * wide
            ring.append(sheet.add(tuple(at), (0.34 - 0.3 * along, strip + 0.02 * k), 0.66 + 0.3 * along))
        rings.append(ring)
    tip = sheet.add(tuple(np.array(base) + lean * length), (0.02, strip + 0.03), 1.0)
    for low, high in zip(rings, rings[1:]):
        for k in range(3):
            sheet.faces.append([low[k], low[k + 1], high[k + 1], high[k]])
    for k in range(3):
        sheet.faces.append([rings[-1][k], rings[-1][k + 1], tip])


def tooth(sheet, tier, a, half, length, rise):
    """Một chồi dẹt ở mép tán, hai mặt, dính liền viền nên nhìn xa là răng cưa nhỏ chứ không phải gai rời"""
    left, right = tier.point(a - half, 0.965, False), tier.point(a + half, 0.965, False)
    x, y, z = tier.point(a, 1, False)
    tip = (x + math.cos(a) * length, y + math.sin(a) * length, z + rise)
    strip = 0.03 + 0.3 * abs(math.sin(a * 37))
    for under in (False, True):
        drop = 0.007 if under else 0
        corners = [sheet.add((px, py, pz - drop), (0.2, strip + 0.02 * k), 0.8) for k, (px, py, pz) in enumerate((left, right))]
        corners.append(sheet.add(tip, (0.02, strip + 0.01), 1.0))
        sheet.faces.append([corners[0], corners[2], corners[1]] if not under else corners)


def build(name, columns, rings, tops, rims, parts):
    sheet = Sheet()
    heavy = tops > 200
    for index in range(len(TIERS)):
        tier = Tier(index)
        rng = np.random.default_rng(7 + index)
        plate(sheet, tier, columns, rings, rng)
        # nhánh ít thì to hơn để nhìn xa vẫn kín
        stout = 1 if heavy else 1.35 if tops > 100 else 2.2
        for i in range(round(tops * tier.part ** 1.6)):
            t = math.sqrt((i + 0.5) / (tops * tier.part ** 1.6)) * (0.97 if heavy else 0.88)
            a = i * 2.39996 + rng.uniform(-0.15, 0.15)
            x, y, z = tier.point(a, t, False)
            out = 0.15 + 0.9 * t ** 2
            length = rng.uniform(0.03, 0.055) * (1.1 - 0.2 * t) * (1 if heavy else 0.75 if tops > 100 else 0.6)
            twig(sheet, (x, y, z - (0.006 if heavy else 0.001)), (out * math.cos(a) + rng.normal(0, 0.16), out * math.sin(a) + rng.normal(0, 0.16), 1), length, 0.0078 * stout, parts, rng)
        count = round(rims * tier.part)
        for i in range(0 if heavy else count):
            a = TAU * (i + rng.uniform(-0.2, 0.2)) / count
            tooth(sheet, tier, a, TAU / count * 0.55, rng.uniform(0.014, 0.045), rng.uniform(0.0, 0.024))
        for i in range(count if heavy else 0):
            a = TAU * (i + rng.uniform(-0.3, 0.3)) / count
            x, y, z = tier.point(a, 0.95, False)
            up = rng.uniform(0.1, 0.75)
            twig(sheet, (x, y, z - 0.008), (math.cos(a) + rng.normal(0, 0.18), math.sin(a) + rng.normal(0, 0.18), up), rng.uniform(0.045, 0.085), 0.0088 * stout, parts, rng)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(sheet.verts, [], sheet.faces)
    uv = mesh.uv_layers.new(name='UVMap')
    color = mesh.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
    for loop in mesh.loops:
        uv.data[loop.index].uv = sheet.uvs[loop.vertex_index]
    for i, shade in enumerate(sheet.shades):
        color.data[i].color = (shade, shade, shade, 1)
    mesh.shade_smooth()
    obj = bpy.data.objects.new(name, mesh)
    mesh.materials.append(MATERIAL)
    bpy.context.scene.collection.objects.link(obj)
    points = np.array(sheet.verts)
    print(name, sum(len(f) - 2 for f in sheet.faces), points.min(0).round(3), points.max(0).round(3))


bpy.ops.wm.read_factory_settings(use_empty=True)
MATERIAL = bpy.data.materials.new('san_ho_ban')
for name, level in LEVELS.items():
    build(name, *level)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_yup=True)
