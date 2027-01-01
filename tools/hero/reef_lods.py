"""reef-lod.glb: bản nhẹ nhất của vật bám, thảm rêu (_lod2) và san hô (_lod3, riêng san hô cành có cả _lod2), chỉ có lưới, game mượn vật liệu của bản gần.
Chạy: python3 tools/hero/reef_lods.py

Vật đặc thì decimate. Cành, ống thì dựng lại thành ống ít cạnh, lá cắt alpha thì dựng lại thành tấm phẳng;
vị trí, UV và màu đều lấy từ chính lưới gốc nên khớp ảnh của bản gần."""
import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import ConvexHull

ASSETS = Path(__file__).resolve().parents[2] / 'public/assets'
OUT = ASSETS / 'hero/reef-lod.glb'
FIELDS = {'pos': 3, 'uv': 2, 'col': 4, 'nrm': 3, 'sway': 1}


def read(obj):
    """Mỗi tam giác ba góc: vị trí, UV, màu, pháp tuyến, độ đung đưa"""
    mesh = obj.data
    mesh.calc_loop_triangles()
    loops = np.array([t.loops for t in mesh.loop_triangles])
    verts = np.array([v.vertex_index for v in mesh.loops])[loops]
    point = lambda items, size: np.array(items, float).reshape(-1, size)
    color = next(iter(mesh.color_attributes), None)
    color_index = verts if color and color.domain == 'POINT' else loops
    sway = mesh.attributes.get('_SWAY')
    return {
        'pos': point([obj.matrix_world @ v.co for v in mesh.vertices], 3)[verts],
        'uv': point([d.uv for d in mesh.uv_layers[0].data], 2)[loops],
        'col': point([d.color for d in color.data], 4)[color_index] if color else np.ones((*loops.shape, 4)),
        'nrm': point([n.vector for n in mesh.corner_normals], 3)[loops],
        'sway': point([d.value for d in sway.data], 1)[verts] if sway else np.zeros((*loops.shape, 1)),
    }


def split(mesh):
    """Tách thành các mảnh rời, mảnh to nhất trước"""
    _, ids = np.unique(mesh['pos'].reshape(-1, 3).round(5), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    label = np.arange(ids.max() + 1)
    while True:
        low = label[ids].min(1)
        before = label.copy()
        np.minimum.at(label, ids.ravel(), np.repeat(low, 3))
        if (label == before).all():
            break
    part = label[ids[:, 0]]
    parts = [{k: v[part == p] for k, v in mesh.items()} for p in np.unique(part)]
    return sorted(parts, key=lambda p: -len(p['pos']))


def join(parts):
    return {k: np.concatenate([p[k] for p in parts]) for k in FIELDS}


def flat(part):
    return {k: v.reshape(-1, v.shape[-1]) for k, v in part.items()}


def weights(point, tri):
    a, b, c = tri
    w, *_ = np.linalg.lstsq(np.stack([b - a, c - a], 1), point - a, rcond=None)
    w = np.clip([1 - w.sum(), *w], 0, 1)
    return w / w.sum()


def nearest(source):
    """Hàm tra thuộc tính tại điểm gần nhất trên bề mặt gốc"""
    tree = BVHTree.FromPolygons(source['pos'].reshape(-1, 3).tolist(), np.arange(len(source['pos']) * 3).reshape(-1, 3).tolist())

    def look(point):
        hit, _, face, _ = tree.find_nearest(Vector(point))
        w = weights(np.array(hit), source['pos'][face])
        return {k: w @ source[k][face] for k in FIELDS}
    return look


def locate(corners, spot):
    """Tam giác phẳng chứa điểm (hoặc gần nhất) và trọng số ba góc"""
    a, ab, ac = corners[:, 0], corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]
    det = ab[:, 0] * ac[:, 1] - ab[:, 1] * ac[:, 0]
    det = np.where(abs(det) < 1e-12, 1e-12, det)
    d = spot - a
    wb = (d[:, 0] * ac[:, 1] - d[:, 1] * ac[:, 0]) / det
    wc = (ab[:, 0] * d[:, 1] - ab[:, 1] * d[:, 0]) / det
    w = np.stack([1 - wb - wc, wb, wc], 1)
    face = np.argmax(w.min(1))
    w = np.clip(w[face], 0, 1)
    return face, w / w.sum()


def at_uv(part, u, v):
    """Điểm trên tấm lá ứng với một toạ độ ảnh"""
    spot = np.array([u, v])
    face, w = locate(part['uv'], spot)
    return {**{k: w @ part[k][face] for k in FIELDS}, 'uv': spot}


def from_above(part, spot):
    """Điểm trên mặt đĩa ứng với một chỗ nhìn từ trên xuống"""
    face, w = locate(part['pos'][..., :2], spot)
    return {k: w @ part[k][face] for k in FIELDS}


def mesh_of(tris):
    """Gom danh sách tam giác, mỗi góc là một dict thuộc tính"""
    return {k: np.array([[corner[k] for corner in tri] for tri in tris], float) for k in FIELDS}


def facing(tri):
    """Xoay chiều tam giác cho khớp pháp tuyến"""
    a, b, c = (corner['pos'] for corner in tri)
    return tri if np.cross(b - a, c - a) @ sum(corner['nrm'] for corner in tri) >= 0 else [tri[0], tri[2], tri[1]]


def both_sides(tris):
    """Vật liệu lá chỉ vẽ một mặt nên lưới có hai mặt; pháp tuyến giữ chung như bản gốc"""
    return tris + [list(reversed(tri)) for tri in tris]


def sheet(part, columns, rows):
    """Tấm lá thành lưới columns x rows, phủ đúng vùng ảnh cũ"""
    (u0, v0), (u1, v1) = part['uv'].min((0, 1)), part['uv'].max((0, 1))
    grid = [[at_uv(part, u, v) for u in np.linspace(u0, u1, columns + 1)] for v in np.linspace(v0, v1, rows + 1)]
    quads = [(grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]) for r in range(rows) for c in range(columns)]
    return [facing(list(tri)) for a, b, c, d in quads for tri in ((a, b, c), (a, c, d))]


def petal(part):
    """Cánh hình vòm: năm góc, vì góc trên của ảnh trong suốt"""
    u0, u1 = part['uv'][..., 0].min(), part['uv'][..., 0].max()
    low, middle, high = rows_of(part, 0, 0.5, 1)
    root, right, top_right, top_left, left = (at_uv(part, u0 + (u1 - u0) * u, v) for u, v in ((0.5, low), (1, middle), (0.85, high), (0.15, high), (0, middle)))
    return [facing(tri) for tri in ([root, right, left], [right, top_right, left], [top_right, top_left, left])]


def grow(tris, scale):
    """Phóng tấm lá quanh chỗ giữa để bù phần lá đã bỏ"""
    centre = np.mean([corner['pos'] for tri in tris for corner in tri], 0)
    return [[{**corner, 'pos': centre + (corner['pos'] - centre) * scale} for corner in tri] for tri in tris]


def decimate(part, count):
    """Giảm lưới bằng modifier Decimate của Blender, rồi lấy lại pháp tuyến và độ đung đưa từ bản gốc"""
    points, ids = np.unique(part['pos'].reshape(-1, 3).round(5), axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    keep = np.array([len(set(face)) == 3 for face in ids])
    mesh = bpy.data.meshes.new('tmp')
    mesh.from_pydata(points.tolist(), [], ids[keep].tolist())
    mesh.uv_layers.new().data.foreach_set('uv', part['uv'][keep].ravel())
    mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', part['col'][keep].ravel())
    obj = bpy.data.objects.new('tmp', mesh)
    bpy.context.collection.objects.link(obj)
    modifier = obj.modifiers.new('less', 'DECIMATE')
    modifier.ratio = count / keep.sum()
    less = bpy.data.objects.new('less', bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get())))
    result = read(less)
    look = nearest(part)
    for face, corner in np.ndindex(result['pos'].shape[:2]):
        near = look(result['pos'][face, corner])
        result['nrm'][face, corner], result['sway'][face, corner] = near['nrm'], near['sway']
    for x in (obj, less):
        bpy.data.objects.remove(x)
    return result


def shell(part, top, bottom):
    """Phiến mỏng: giảm riêng mặt trên và mặt dưới để màu tối mặt dưới không lem lên"""
    up = part['nrm'].mean(1)[:, 2] > 0.5
    return join([decimate({k: v[side] for k, v in part.items()}, count) for side, count in ((up, top), (~up, bottom))])


def ring(part, v, sides, axis, scale, phase, lowest):
    """Vòng đỉnh của ống tại một hàng ảnh: tâm và bán kính đo từ các đỉnh gốc ở hàng đó"""
    f = flat(part)
    distance = abs(f['uv'][:, 1] - v)
    row = f['pos'][distance <= np.partition(distance, lowest)[lowest] + 1e-6]
    row = np.unique(row.round(6), axis=0)
    centre = (row.min(0) + row.max(0)) / 2
    offset = row - centre
    radius = np.linalg.norm(offset - np.outer(offset @ axis, axis), axis=1).mean() * scale
    side = np.cross(axis, [0.31, 0.95, 0.05])
    side /= np.linalg.norm(side)
    other = np.cross(axis, side)
    u0, u1 = f['uv'][:, 0].min(), f['uv'][:, 0].max()
    look = nearest(part)
    corners = []
    for i in range(sides + 1):
        angle = phase + i / sides * math.tau
        normal = side * math.cos(angle) + other * math.sin(angle)
        pos = centre + normal * radius
        near = look(pos)
        corners.append({'pos': pos, 'nrm': normal, 'uv': np.array([u0 + (u1 - u0) * i / sides, v]), 'col': near['col'], 'sway': near['sway']})
    return corners, centre


def tube(part, rows, sides, scales, pointed=False, phase=0.0, lowest=3, axis=None):
    """Ống theo các hàng ảnh rows, từ gốc tới ngọn; pointed thì chụm ngọn"""
    f = flat(part)
    middle = [f['pos'][np.argsort(abs(f['uv'][:, 1] - v))[:4]].mean(0) for v in (rows[0], rows[-1])]
    axis = middle[1] - middle[0] if axis is None else np.array(axis, float)
    axis /= np.linalg.norm(axis)
    rings = [ring(part, v, sides, axis, s, phase, lowest) for v, s in zip(rows, scales)]
    tris = []
    for level in range(len(rings) - 1):
        (low, _), (high, tip) = rings[level], rings[level + 1]
        for i in range(sides):
            if pointed and level == len(rings) - 2:
                top = {**high[i], 'pos': tip, 'nrm': low[i]['nrm'] + low[i + 1]['nrm'], 'uv': (high[i]['uv'] + high[i + 1]['uv']) / 2}
                tris.append([low[i], low[i + 1], top])
            else:
                tris += [[low[i], low[i + 1], high[i + 1]], [low[i], high[i + 1], high[i]]]
    return [facing(tri) for tri in tris], rings[-1]


def length(part):
    return np.linalg.norm(np.ptp(part['pos'].reshape(-1, 3), axis=0))


def rows_of(part, *shares):
    low, high = part['uv'][..., 1].min(), part['uv'][..., 1].max()
    return [low + (high - low) * s for s in shares]


# ---- vật bám: 12-40 tam giác ----

def sea_squirts(parts):
    """Hải tiêu: mỗi con một ống ba cạnh, vòi phụ là hai tam giác"""
    bodies = [p for p in parts if len(p['pos']) == len(parts[0]['pos'])]
    tris = [tri for i, body in enumerate(bodies) for tri in tube(body, rows_of(body, 0.15, 0.85), 3, (1.45, 1.45), phase=i)[0]]
    tris = [[{**corner, 'nrm': corner['nrm'] + [0, 0, 0.25]} for corner in tri] for tri in tris]  # thân gốc phình, vai hứng sáng từ trên
    for siphon in parts[len(bodies):]:
        tris += tube(siphon, rows_of(siphon, 0, 1), 3, (1.5, 1.2), pointed=True)[0][:2]
    return mesh_of(tris)


def cup_corals(parts):
    """San hô cốc: đế decimate, mỗi bông là ba tam giác xếp thành sao chín cánh"""
    heads = []
    for arm in parts[1:]:
        points = arm['pos'].reshape(-1, 3)
        home = next((h for h in heads if np.linalg.norm(np.mean([p.mean(0) for p in h], 0) - points.mean(0)) < 0.014), None)
        heads.append([points]) if home is None else home.append(points)
    strip = flat(join(parts[1:]))
    u, (v0, v1) = np.median(strip['uv'][:, 0]), (strip['uv'][:, 1].min(), strip['uv'][:, 1].max())
    color = strip['col'].mean(0) * [0.72, 0.68, 0.72, 1]  # tua dày che nhau nên tối hơn một tấm phẳng
    tris = []
    for head in heads:
        points = np.concatenate(head)
        centre = points.mean(0)
        up = np.linalg.svd(points - centre)[2][2]
        up = up if up @ (centre - [0, 0, 0]) > 0 else -up
        side = np.cross(up, [0.9, 0.1, 0.3])
        side /= np.linalg.norm(side)
        reach = np.linalg.norm(points - centre, axis=1).max() * 1.05
        for turn in range(3):
            angles = [turn * math.tau / 9 + k * math.tau / 3 for k in range(3)]
            tri = []
            for k, angle in enumerate(angles):
                out = side * math.cos(angle) + np.cross(up, side) * math.sin(angle)
                tri.append({'pos': centre + out * reach + up * 0.0012 * turn, 'nrm': up + out * 0.5, 'uv': np.array([u, v0 + (v1 - v0) * (0, 0.35, 0.8)[k]]), 'col': color, 'sway': np.zeros(1)})
            tris.append(facing(tri))
    return join([decimate(parts[0], 40 - len(tris)), mesh_of(tris)])


def fan_worms(parts):
    """Giun quạt: mỗi con một phễu năm cạnh hai mặt và một thân ba cạnh"""
    tris = []
    for crown in parts[:3]:
        open_way = crown['nrm'].mean((0, 1)) + [0, 0, 0.5]
        funnel = tube(crown, rows_of(crown, 0, 1), 5, (1, 1.12), lowest=5)[0][1::2]
        # đáy phễu vốn tối nhưng rất nhỏ, ở đây lấy màu vành cho cả phễu
        bright = flat(crown)['col'][flat(crown)['uv'][:, 1] > rows_of(crown, 0.9)[0]].mean(0)
        tris += both_sides([[{**corner, 'nrm': open_way, 'col': bright} for corner in tri] for tri in funnel])
    for body in parts[3:6]:
        tris += tube(body, rows_of(body, 0, 1), 3, (1.5, 1), pointed=True)[0]
    return mesh_of(tris)


def leafy_algae(parts):
    """Tảo vôi: mỗi cánh ba tam giác, đế decimate"""
    return join([decimate(parts[0], 40 - 3 * len(parts[1:])), mesh_of([tri for leaf in parts[1:] for tri in grow(petal(leaf), 1.25)])])


def turf_algae(parts):
    """Bó tảo: nửa số lá, phóng to cho đủ rậm"""
    around = sorted(parts, key=lambda p: math.atan2(*p['pos'].mean((0, 1))[:2]))
    return mesh_of([tri for leaf in around[::2] for tri in both_sides(grow(sheet(leaf, 1, 1), 1.3))])


def moss_mat(parts):
    """Thảm rêu: nón dẹt mười cạnh, độ cao khớp theo bình phương nhỏ nhất với mặt gốc, thêm một bụi cỏ hai mặt"""
    sides, mat = 10, parts[0]
    spots = mat['uv'].reshape(-1, 2)
    centre = (spots.min(0) + spots.max(0)) / 2
    angles = np.arange(sides) / sides * math.tau
    rim = [spots[np.argmax((spots - centre) @ [math.cos(a), math.sin(a)])] for a in angles]
    corners = [at_uv(mat, *spot) for spot in [centre, *rim]]
    fan = [(0, i + 1, (i + 1) % sides + 1) for i in range(sides)]
    flat_spots = [np.array([corners[i]['pos'][:2] for i in face]) for face in fan]
    rows, heights = [], []
    for point in np.unique(mat['pos'].reshape(-1, 3).round(5), axis=0):
        angle = [np.linalg.norm(weights(point[:2], tri) @ tri - point[:2]) for tri in flat_spots]
        face = int(np.argmin(angle))
        row = np.zeros(sides + 1)
        row[list(fan[face])] = weights(point[:2], flat_spots[face])
        rows.append(row)
        heights.append(point[2])
    for corner, height in zip(corners, np.linalg.lstsq(np.array(rows), np.array(heights), rcond=None)[0]):
        corner['pos'] = np.array([*corner['pos'][:2], height])
    tuft = max(parts[1:], key=length)
    return mesh_of([facing([corners[i] for i in face]) for face in fan] + both_sides(grow(sheet(tuft, 1, 1), 1.2)))


# ---- san hô: 60-90 tam giác ----

def staghorn(parts):
    """San hô cành: giữ các cành dài nhất, mỗi cành một chóp ba cạnh"""
    branches = sorted(parts[1:], key=length, reverse=True)[:27]
    tris = [tri for i, b in enumerate(branches) for tri in tube(b, rows_of(b, 0.18 if b['uv'][..., 1].min() < 0.1 else 0, 1), 3, (2.7, 1), pointed=True, phase=i)[0]]
    return join([decimate(parts[0], 9), mesh_of(tris)])


def staghorn_middle(parts):
    """Bậc giữa của san hô cành: thân chính gãy khúc theo dáng gốc, nhánh con là chóp ba cạnh"""
    branches = sorted(parts[1:], key=length, reverse=True)
    tris = []
    for i, branch in enumerate(branches[:62]):
        start = 0.18 if branch['uv'][..., 1].min() < 0.1 else 0
        bent = i < 8
        tris += tube(branch, rows_of(branch, start, 0.55, 1) if bent else rows_of(branch, start, 1), 3, (1.5, 1.5, 1) if bent else (1.9, 1), pointed=True, phase=i)[0]
    return join([decimate(parts[0], 24), mesh_of(tris)])


def table_coral(parts):
    """San hô bàn: đĩa tròn 20 cạnh, hàng nụ ở mép là một vành liền mang hình nụ trắng có sẵn ở rìa ảnh mặt dưới"""
    sides = 20
    under, top, stem = parts[:3]
    points = top['pos'].reshape(-1, 3)[:, :2]
    centre = (points.min(0) + points.max(0)) / 2
    angles = np.arange(sides) / sides * math.tau
    ways = np.stack([np.cos(angles), np.sin(angles)], 1)
    offset = points - centre
    around = np.arctan2(offset[:, 1], offset[:, 0])
    reach = np.linalg.norm(offset, axis=1)
    radius = np.array([reach[np.cos(around - a) > math.cos(math.pi / sides)].max() for a in angles])

    def circle(part, share, step=1):
        return [from_above(part, centre + ways[i] * radius[i] * share) for i in range(0, sides, step)]

    def widen(inner, outer):
        """Nối vòng 10 đỉnh với vòng 20 đỉnh"""
        tris = []
        for i in range(10):
            a, b = inner[i], inner[(i + 1) % 10]
            left, middle, right = outer[2 * i], outer[2 * i + 1], outer[(2 * i + 2) % sides]
            tris += [[a, left, middle], [a, middle, b], [b, middle, right]]
        return tris

    heart, half, rim = from_above(top, centre), circle(top, 0.5, 2), circle(top, 0.985)
    tris = [[heart, half[i], half[(i + 1) % 10]] for i in range(10)] + widen(half, rim)
    low_rim = circle(under, 0.985)
    tris += widen(circle(under, 0.19, 2), low_rim)
    tris = [facing(tri) for tri in tris]
    inner = circle(under, 0.9)
    cream = np.array([0.95, 0.86, 0.7, 1])  # nụ thật ngả vàng kem, và có khe tối xen giữa
    edges = ((circle(under, 0.97), -1, cream * [0.7, 0.7, 0.7, 1]), (rim, 1, cream))  # vành dưới nhìn từ ngoài và từ dưới lên, vành trên nhìn từ trên
    for i in range(sides):
        pair = (i, (i + 1) % sides)
        for edge, side, tone in edges:
            tip = [{**low_rim[n], 'pos': rim[n]['pos'] + [*ways[n] * 0.028, 0.006], 'col': tone} for n in pair]
            foot = [{**edge[n], 'uv': inner[n]['uv'], 'col': tone} for n in pair]
            for corners in (tip, foot):
                for corner, n in zip(corners, pair):
                    corner['nrm'] = np.array([*ways[n], side])
            band = [facing([foot[0], foot[1], tip[1]]), facing([foot[0], tip[1], tip[0]])]
            # nụ nào cũng chĩa lên nên hứng sáng, kể cả khi nhìn từ dưới
            tris += [[{**corner, 'nrm': corner['nrm'] * [1, 1, 0] + [0, 0, 0.9]} for corner in tri] for tri in band]
    column, _ = tube(stem, rows_of(stem, 0, 0.35, 1), 8, (1.05, 1.05, 1.05), lowest=12, axis=(0, 0, 1))
    return mesh_of(tris + column)


def pebble(parts):
    """Cuội: dáng của tảng đá, mỗi mặt chiếu phẳng theo trục vào một vùng đá sáng đều trong ảnh"""
    # lưới gốc có nhiều kẽ lồng nhau nên decimate không xuống nổi: bọc 20 đỉnh quanh tảng, đúng 36 mặt
    whole = join(parts)
    points = whole['pos'].reshape(-1, 3)
    centre = (points.min(0) + points.max(0)) / 2
    half = np.ptp(points, axis=0) / 2
    turns = (np.arange(20) + 0.5) / 20
    tall, spin = 1 - 2 * turns, np.arange(20) * math.pi * (3 - math.sqrt(5))
    ways = np.stack([np.cos(spin) * np.sqrt(1 - tall ** 2), np.sin(spin) * np.sqrt(1 - tall ** 2), tall], 1)
    unit = (points - centre) / half
    reach = np.linalg.norm(unit, axis=1)
    corners = np.array([centre + way * half * 0.96 * reach[unit @ way > 0.9 * reach].max() for way in ways])
    faces = ConvexHull(ways).simplices
    faces = np.array([f if np.cross(ways[f[1]] - ways[f[0]], ways[f[2]] - ways[f[0]]) @ ways[f[0]] > 0 else f[::-1] for f in faces])
    flat_normals = np.cross(corners[faces[:, 1]] - corners[faces[:, 0]], corners[faces[:, 2]] - corners[faces[:, 0]])
    smooth = np.zeros_like(corners)
    np.add.at(smooth, faces.ravel(), np.repeat(flat_normals, 3, 0))
    smooth = smooth / np.linalg.norm(smooth, axis=1, keepdims=True) + [0, 0, 0.2]
    stone = {'pos': corners[faces], 'nrm': smooth[faces], 'uv': np.zeros((36, 3, 2)), 'col': np.ones((36, 3, 4)), 'sway': np.zeros((36, 3, 1))}
    low, size = stone['pos'].min((0, 1)), np.ptp(stone['pos'], axis=(0, 1)).max()
    for face in range(len(stone['pos'])):
        a, b, c = stone['pos'][face]
        out = np.cross(b - a, c - a)
        axis = int(np.argmax(abs(out)))
        across, along = ((1, 2), (0, 2), (0, 1))[axis]
        spot = (stone['pos'][face] - low) / size
        # lật trục ngang theo phía nhìn để ảnh nổi không bị lộn trong ngoài
        mirror = (out[axis] < 0) != (axis == 1)
        u = 1 - spot[:, across] if mirror else spot[:, across]
        stone['uv'][face] = np.stack([PALE_ROCK[0] + u * PALE_ROCK[2], PALE_ROCK[1] + spot[:, along] * PALE_ROCK[2]], 1)
    return stone


def plate_coral(parts):
    return join([shell(p, 8, 5) for p in parts[:6]] + [decimate(parts[6], 6)])


def sea_fan(parts):
    """Quạt biển: hai tấm cong theo lưới 4x4, thân và đế decimate"""
    return join([mesh_of(sheet(p, 4, 4)) for p in parts[:2]] + [decimate(parts[2], 12), decimate(parts[3], 8)])


def tube_sponge(parts):
    """Hải miên ống: ống bốn cạnh, miệng ống là nắp mang màu tối của lòng ống"""
    tris = []
    for i, pipe in enumerate(parts[:7]):
        low, high = pipe['uv'][..., 1].min(), pipe['uv'][..., 1].max()
        sides, (rim, _) = tube(pipe, (high, low + 0.3), 4, (1.1, 1.1), phase=i)
        inner = flat(pipe)
        dark = inner['col'][inner['uv'][:, 1] < low + 0.15].mean(0)
        up = np.mean([c['pos'] for c in rim[:4]], 0) - np.mean([t[0]['pos'] for t in sides], 0)
        cap = [{**c, 'nrm': up / np.linalg.norm(up), 'col': dark, 'uv': np.array([c['uv'][0], low + 0.15])} for c in rim[:4]]
        tris += sides + [facing([cap[0], cap[1], cap[2]]), facing([cap[0], cap[2], cap[3]])]
    return join([mesh_of(tris), decimate(parts[7], 16)])


CRUSTS = {
    'hai_mien_cam_a': lambda parts: decimate(join(parts), 40),
    'hai_mien_cam_b': lambda parts: decimate(join(parts), 36),
    'hai_tieu': sea_squirts,
    'san_ho_coc': cup_corals,
    'giun_quat': fan_worms,
    'tao_voi_a': leafy_algae,
    'tao_voi_b': leafy_algae,
    'bo_tao': turf_algae,
}
# góc dưới trái và bề rộng vùng đá sáng đều trong ảnh tang-ran.glb (màu trung bình đúng bằng cả tảng)
PALE_ROCK = (0.022, 0.545, 0.095)
MATS = ('mang_reu_a', 'mang_reu_b', 'mang_reu_c')
CORALS = {
    'staghorn': staghorn,
    'plate_coral': plate_coral,
    'sea_fan': sea_fan,
    'tube_sponge': tube_sponge,
    'soft_coral': lambda parts: decimate(join(parts), 90),
}


def build(name, data, sways):
    """Lưới thành node Blender, đỉnh trùng hẳn thuộc tính thì bộ xuất glTF tự gộp"""
    count = len(data['pos'])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(data['pos'].reshape(-1, 3).tolist(), [], np.arange(count * 3).reshape(-1, 3).tolist())
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', data['uv'].ravel())
    mesh.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER').data.foreach_set('color', np.clip(data['col'], 0, 1).ravel())
    if sways:
        mesh.attributes.new('_SWAY', 'FLOAT', 'POINT').data.foreach_set('value', data['sway'].ravel())
    mesh.shade_smooth()
    normals = data['nrm'].reshape(-1, 3)
    mesh.normals_split_custom_set((normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)).tolist())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    print(name, count)
    return obj


def load(path):
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / path))


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    load('hero/vat-bam.glb')
    made = []
    for name, maker in CRUSTS.items():
        made.append(build(f'{name}_lod2', maker(split(read(bpy.data.objects[f'{name}_LOD1']))), False))
    load('hero/mang-reu.glb')
    for name in MATS:
        made.append(build(f'{name}_lod2', moss_mat(split(read(bpy.data.objects[f'{name}_LOD0']))), False))
    for name, maker in CORALS.items():
        load(f'env/coral/{name}.glb')
        # bản gần có đủ cành và ống nguyên vẹn, quạt biển thì bản lod1 mới có tấm ảnh liền
        source = bpy.data.objects[f'{name}_lod1' if name == 'sea_fan' else name]
        made.append(build(f'{name}_lod3', maker(split(read(source))), '_SWAY' in source.data.attributes))
    made.append(build('staghorn_lod2', staghorn_middle(split(read(bpy.data.objects['staghorn']))), False))
    load('hero/san-ho-ban.glb')
    made.append(build('table_coral_lod2', table_coral(split(read(bpy.data.objects['san_ho_ban_LOD0']))), False))
    load('hero/tang-ran.glb')
    made.append(build('tang_a_lod3', pebble(split(read(bpy.data.objects['tang_a_LOD0']))), False))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in made:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), use_selection=True, export_format='GLB', export_materials='NONE', export_yup=True,
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_attributes=True, export_animations=False)
    print(OUT, OUT.stat().st_size)


if __name__ == '__main__':
    main()
