"""quat-bien.glb: quạt biển ba mức sea_fan_LOD0/_LOD1/_LOD2 (600, 150, 40 tam giác), chung một bộ ảnh 512.
Chạy: python3 tools/hero/sea_fan.py

Mạng nhánh mọc bằng thuật toán chiếm chỗ: nhánh vươn về phía còn trống nên toả đều và cong mềm. Ảnh màu, pháp tuyến
và che khuất tính từ mặt cắt tròn của từng nhánh. Lưới là tấm cong cắt alpha, thêm hai tấm con để nhìn nghiêng vẫn có khối."""
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / 'public/assets/hero/quat-bien.glb'
WORK = Path(tempfile.mkdtemp())
SIZE = 512
OVER = 3
THREADS = 2
TAU = 2 * math.pi
# khung ảnh tính theo mét: trái, đáy, cạnh. Ô vỏ cây cho thân tròn nằm ở góc dưới trái
FAN_BOX = (-0.395, -0.04, 0.8)
BARK = 0.085


def smooth(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def noise(points, freq, seed):
    """Nhiễu trơn -1..1 lặp lại theo ô 24"""
    grid = np.random.default_rng(seed).uniform(-1, 1, (24, 24, 24))
    spots = np.moveaxis(np.asarray(points) * freq + 7.3, -1, 0)
    return np.clip(map_coordinates(grid, spots.reshape(3, -1), order=3, mode='grid-wrap').reshape(spots.shape[1:]) * 1.5, -1, 1)


def to_srgb(linear):
    return np.clip(linear, 0, 1) ** (1 / 2.2)


def shrink(image):
    return image.reshape(SIZE, OVER, SIZE, OVER, -1).mean((1, 3))


def save(name, picture, quality):
    path = WORK / f'{name}.webp'
    data = (np.clip(picture, 0, 1) * 255).round().astype('uint8')
    Image.fromarray(data).save(path, quality=quality, alpha_quality=100, method=6, exact=True)
    return path


def fan_edge(angle):
    """Viền quạt nhìn từ tâm (0, 0.415): hơi lệch, có vài khuyết"""
    base = 0.366 + 0.028 * np.sin(3 * angle + 0.7) + 0.02 * np.sin(5 * angle + 2.1) + 0.014 * np.sin(8 * angle + 0.4)
    for where, deep, wide in ((1.05, 0.085, 0.13), (2.35, 0.06, 0.11), (0.15, 0.05, 0.12)):
        base = base - deep * np.exp(-((angle - where) / wide) ** 2)
    # rộng ngang hơn cao
    return base * (1 + 0.06 * np.cos(2 * angle))


def prune(nodes, parent, shortest=5):
    """Bỏ gai cụt đâm ngang: nhánh ngọn ngắn hơn vài đốt"""
    for _ in range(3):
        sons = np.bincount(parent[1:], minlength=len(nodes))
        keep = np.ones(len(nodes), bool)
        for tip in np.flatnonzero(sons == 0):
            chain, k = [], tip
            while k > 0 and sons[k] < 2:
                chain.append(k)
                k = parent[k]
            if len(chain) < shortest:
                keep[chain] = False
        fresh = np.cumsum(keep) - 1
        nodes, parent = nodes[keep], np.where(parent[keep] < 0, -1, fresh[parent[keep]])
    return nodes, parent


def grow_fan(seed=5):
    """Nhánh mọc về phía chỗ còn trống, nên toả đều, cong mềm và không cắt nhau"""
    rng = np.random.default_rng(seed)
    cloud = rng.uniform([-0.4, 0.02], [0.4, 0.8], (20000, 2))
    off = cloud - [0, 0.415]
    angle = np.arctan2(off[:, 1], off[:, 0]) % TAU
    near_root = (np.abs(cloud[:, 0]) < 0.02 + (cloud[:, 1] - 0.02) * 1.5) & (cloud[:, 1] > 0.035) & (np.abs(cloud[:, 0] - 0.005) < 0.373)
    cloud = cloud[(np.hypot(*off.T) < fan_edge(angle)) & near_root]
    nodes = [np.array([0.0, y]) for y in np.arange(-0.04, 0.018, 0.006)]
    parent = [-1] + list(range(len(nodes) - 1))
    step, kill, reach = 0.006, 0.0112, 0.05
    for _ in range(400):
        tree = cKDTree(np.array(nodes))
        dist, index = tree.query(cloud)
        cloud, index, dist = cloud[dist > kill], index[dist > kill], dist[dist > kill]
        pull = dist < reach
        if not pull.any():
            break
        grown = False
        spots = np.array(nodes)
        # lực đẩy ngang đổi chiều chậm theo vị trí cho nhánh lượn chữ S
        flat = np.column_stack([spots, 0 * spots[:, 0]])
        drift = 0.6 * np.stack([noise(flat, 17, 31), noise(flat, 17, 32)], -1)
        for k in np.unique(index[pull]):
            way = unit(cloud[pull][index[pull] == k] - spots[k]).sum(0)
            # giữ đà cũ cho cong mềm
            way = unit(unit(way) + 0.55 * unit(spots[k] - spots[parent[k]]) + drift[k])
            fresh = spots[k] + way * step
            if tree.query(fresh)[0] > step * 0.5:
                nodes.append(fresh)
                parent.append(int(k))
                grown = True
        if not grown:
            break
    nodes, parent = np.array(nodes), np.array(parent)
    nodes, parent = prune(nodes, parent)
    children = [[] for _ in nodes]
    for k, p in enumerate(parent):
        if p >= 0:
            children[p].append(k)
    weight = np.ones(len(nodes))
    for k in range(len(nodes) - 1, 0, -1):
        if not children[k]:
            weight[k] = 1
        weight[parent[k]] += weight[k]
    for _ in range(10):
        target = nodes.copy()
        for k in range(1, len(nodes)):
            if children[k]:
                heir = max(children[k], key=lambda c: weight[c])
                target[k] = (nodes[parent[k]] + nodes[heir]) / 2
        nodes = nodes * 0.4 + target * 0.6
    radius = np.clip(0.00155 * (weight / 6) ** 0.36, 0.00165, 0.0135)
    strokes = [(nodes[parent[k]], nodes[k], radius[max(parent[k], 0)] if len(children[parent[k]]) < 2 else min(radius[parent[k]], radius[k] * 1.35), radius[k]) for k in range(1, len(nodes))]
    # vài chỗ ngọn lượn sang nhập vào nhánh bên như lưới quạt thật, chỉ nối khi thuận chiều mọc
    tree = cKDTree(nodes)
    for k in range(len(nodes)):
        if children[k] or k < 9 or rng.random() > 0.6:
            continue
        family, up = {k}, k
        for _ in range(14):
            up = max(parent[up], 0)
            family.add(up)
        ahead = unit(nodes[k] - nodes[parent[parent[parent[k]]]])
        for other in tree.query_ball_point(nodes[k] + ahead * 0.014, 0.012):
            way = nodes[other] - nodes[k]
            if other in family or not children[other] or unit(way) @ ahead < 0.72:
                continue
            f = np.linspace(0, 1, 7)[:, None]
            knee = nodes[k] + ahead * np.linalg.norm(way) * 0.5
            curve = nodes[k] * (1 - f) ** 2 + 2 * knee * f * (1 - f) + nodes[other] * f ** 2
            strokes += [(a, b, 0.0017, 0.0017) for a, b in zip(curve, curve[1:])]
            break
    return strokes


def fan_atlas():
    rng = np.random.default_rng(8)
    spots, radii = [], []
    for a, b, ra, rb in grow_fan():
        n = max(2, int(np.linalg.norm(b - a) / 0.0009))
        f = np.linspace(0, 1, n)[:, None]
        spots.append(a + (b - a) * f)
        radii.append((ra + (rb - ra) * f)[:, 0])
    spots, radii = np.concatenate(spots), np.concatenate(radii)
    # polyp nhú hai bên nhánh làm mép sần nhẹ
    picks = rng.choice(len(spots), len(spots) // 7)
    bumps = spots[picks] + unit(rng.normal(size=(len(picks), 2))) * radii[picks, None] * 0.85
    spots, radii = np.concatenate([spots, bumps]), np.concatenate([radii, np.full(len(bumps), 0.0012)])
    full = SIZE * OVER
    x0, y0, span = FAN_BOX
    y, x = np.meshgrid(y0 + span * (1 - (np.arange(full) + 0.5) / full), x0 + span * (np.arange(full) + 0.5) / full, indexing='ij')
    at = np.stack([x, y], -1).reshape(-1, 2)
    # nhánh uốn nhẹ toàn cục
    at3 = np.column_stack([at, 0 * at[:, 0]])
    at = at + np.stack([noise(at3, 11, 1), noise(at3, 11, 2)], -1) * 0.011 * smooth(at[:, 1:], 0.05, 0.3)
    tree, pieces = cKDTree(spots), []
    for part in np.array_split(at, 24):
        dist, index = tree.query(part, k=10, workers=THREADS)
        near = radii[index]
        best = (near - dist).argmax(1)[:, None]
        tall = np.sqrt(np.maximum((near ** 2 - dist ** 2).max(1), 0))
        pieces.append([np.take_along_axis(near - dist, best, 1)[:, 0], np.take_along_axis(near, best, 1)[:, 0], tall])
    edge, thick, tall = (np.concatenate(p).reshape(full, full) for p in zip(*pieces))
    texel = span / SIZE
    alpha = np.clip(0.5 + edge / texel, 0, 1)
    dots = noise(at3, 330, 4).reshape(full, full)
    tone = 0.52 * (1 - 0.45 * smooth(thick, 0.0017, 0.008)) * (1 + 0.2 * dots + 0.16 * noise(at3, 14, 5).reshape(full, full))
    tone *= 0.5 + 0.5 * np.clip(tall / np.maximum(thick, 1e-5), 0, 1)
    height = tall + 0.0005 * dots
    gy, gx = np.gradient(height, span / full)
    bump = np.stack([-gx, gy, np.ones_like(gx)], -1)
    bump[edge <= 0] = [0, 0, 1]
    bump = unit(bump * [0.8, 0.8, 1])
    # ô vỏ cây đặc ở góc dưới trái cho thân tròn
    bark = (x - x0 < BARK * span) & (y - y0 < BARK * span)
    grooves = noise(np.stack([x * 1.0, y * 0.25, 0 * x], -1), 260, 6)
    alpha[bark], tone[bark] = 1, 0.26 * (1 + 0.25 * grooves[bark])
    bump[bark] = unit(np.stack([0.5 * noise(np.stack([x * 1.0, y * 0.25, 0 * x], -1), 260, 7)[bark], 0 * x[bark], 1 + 0 * x[bark]], -1))
    small = shrink(alpha[..., None])
    solid = np.maximum(alpha, 0.02)[..., None]
    color = shrink(tone[..., None] * solid) / shrink(solid) * [1.02, 0.98, 0.97]
    bump = unit(shrink(bump))
    ao = 0.72 + 0.28 * shrink(np.clip(tall / np.maximum(thick, 1e-5), 0, 1)[..., None])
    packed = np.concatenate([ao, 0 * ao + 0.85, 0 * ao], -1).reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean((1, 3))
    print('sea_fan độ phủ', float((small > 0.4).mean()).__round__(3))
    picture = np.concatenate([to_srgb(color), small], -1)
    return (save('sea_fan_mau', picture, 82), save('sea_fan_phap', bump * 0.5 + 0.5, 82), save('sea_fan_ao', packed, 75)), small[..., 0]


def fan_sheet(x, y):
    """Mặt quạt cong nhiều múi: lòng chảo nông cộng gợn dọc"""
    bowl = 0.1 * (x / 0.39) ** 2 * smooth(y, 0, 0.35)
    ripple = 0.035 * np.sin(x * 13 + y * 3) * smooth(y, 0.1, 0.5)
    depth = bowl + ripple + (0.05 * np.sin(y * 5.2 + 0.5) - 0.045) * smooth(y, 0.05, 0.4)
    return np.stack([x, depth, y], -1)


def zip_rings(first, second):
    """Khâu hai vòng đỉnh có số đỉnh khác nhau. Mỗi vòng: [(a, chỉ số)], a chạy từ 0 tới 1"""
    i, j, faces = 0, 0, []
    while i < len(first) - 1 or j < len(second) - 1:
        step_first = j == len(second) - 1 or (i < len(first) - 1 and first[i + 1][0] + first[i][0] <= second[j + 1][0] + second[j][0])
        if step_first:
            faces.append((first[i][1], first[i + 1][1], second[j][1]))
            i += 1
        else:
            faces.append((first[i][1], second[j + 1][1], second[j][1]))
            j += 1
    return faces


class Draft:
    """Gom đỉnh và tam giác của một mức"""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.faces = [], [], [], []

    def add(self, pos, nrm, uv):
        start = len(self.pos)
        self.pos += list(pos)
        self.nrm += list(nrm)
        self.uv += list(uv)
        return range(start, len(self.pos))

    def finish(self):
        """Gộp đỉnh trùng, bỏ tam giác dẹt, quay mặt theo pháp tuyến"""
        pos, nrm, uv = (np.array(x, float) for x in (self.pos, self.nrm, self.uv))
        _, first, index = np.unique(np.concatenate([pos, uv], 1).round(6), axis=0, return_index=True, return_inverse=True)
        faces = index.reshape(-1)[np.array(self.faces)]
        pos, nrm, uv = pos[first], nrm[first], uv[first]
        faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
        tri = pos[faces]
        wrong = (np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]) * nrm[faces].mean(1)).sum(-1) < 0
        faces[wrong] = faces[wrong][:, ::-1]
        return pos, nrm, uv, faces


def even(count):
    return np.linspace(0, 1, count + 1)


def fan_level(alpha, level):
    x0, y0, span = FAN_BOX
    main, left, right, trunk = [((14, 13), (8, 8), (6, 6), (6, 3)), ((8, 6), (3, 4), (2, 3), (4, 2)), ((4, 3), (2, 2), (2, 2), None)][level]
    mask = alpha > 0.3
    corner = int(SIZE * BARK) + 1
    mask[-corner:, :corner] = False
    rows = np.flatnonzero(mask.any(1))
    top = y0 + span * (1 - rows[0] / SIZE) + 0.002
    left_side = np.array([np.flatnonzero(mask[r])[0] if mask[r].any() else SIZE for r in range(SIZE)]) / SIZE * span + x0
    right_side = np.array([np.flatnonzero(mask[r])[-1] + 1 if mask[r].any() else 0 for r in range(SIZE)]) / SIZE * span + x0
    row_of = lambda y: np.clip(((1 - (y - y0) / span) * SIZE).astype(int), 0, SIZE - 1)
    draft = Draft()

    def card(grid, place):
        nx, ny = grid
        heights = -0.035 + (top + 0.035) * np.linspace(0, 1, ny + 1) ** 0.9
        edges = []
        for k, y in enumerate(heights):
            # viền chọn rộng nhất trong hai nửa khoảng kề để dây cung không cắt mất ngọn
            low, high = heights[max(k - 1, 0)], heights[min(k + 1, ny)]
            band = row_of(np.linspace(y + (low - y) * 0.6, y + (high - y) * 0.6, 40))
            edges.append((left_side[band].min() - 0.004, right_side[band].max() + 0.004))
        x = np.array([np.linspace(a, b, nx + 1) for a, b in edges])
        y = np.repeat(heights[:, None], nx + 1, 1)
        spot, e = fan_sheet(x, y), 1e-3
        normal = unit(np.cross(fan_sheet(x + e, y) - spot, fan_sheet(x, y + e) - spot))
        pos, normal = place(spot), place(normal, True)
        uv = np.stack([(x - x0) / span, (y - y0) / span], -1)
        ids = np.array(draft.add(pos.reshape(-1, 3), normal.reshape(-1, 3), uv.reshape(-1, 2))).reshape(ny + 1, nx + 1)
        for j in range(ny):
            for i in range(nx):
                a, b, c, d = ids[j, i], ids[j, i + 1], ids[j + 1, i + 1], ids[j + 1, i]
                draft.faces += [(a, b, c), (a, c, d)] if (i + j) % 2 else [(a, b, d), (b, c, d)]

    def placer(yaw, lean, scale, mirror, lift):
        cy, sy, cl, sl = math.cos(yaw), math.sin(yaw), math.cos(lean), math.sin(lean)
        spin = np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cl, -sl], [0, sl, cl]])

        def place(v, direction=False):
            v = v * [mirror, 1, 1]
            # gương lật chiều pháp tuyến đã tự đúng vì chỉ đổi dấu x
            return v @ spin.T if direction else v @ spin.T * scale + [0, 0, lift]
        return place

    card(main, placer(0, 0, 1, 1, 0))
    card(left, placer(0.62, 0.2, 0.62, -1, 0.0))
    card(right, placer(-0.75, -0.24, 0.5, 1, 0.0))
    if trunk:
        sides, steps = trunk
        t = np.linspace(0, 1, steps + 1)
        ring = even(sides)
        wide = 0.0125 + 0.022 * (1 - t) ** 3
        height = -0.035 + 0.125 * t
        ids = []
        for k in range(steps + 1):
            centre = fan_sheet(np.array(0.0), np.array(height[k])) * [1, 1, 1]
            out = np.stack([np.cos(ring * TAU), np.sin(ring * TAU), 0 * ring], -1)
            uv = np.stack([0.008 + ring * (BARK - 0.02), np.full(len(ring), 0.008 + t[k] * (BARK - 0.02))], -1)
            ids.append(list(zip(ring, draft.add(centre + out * wide[k], unit(out + [0, 0, 0.3]), uv))))
        for a, b in zip(ids, ids[1:]):
            draft.faces += zip_rings(a, b)
    return draft.finish()


def occlusion_socket():
    """Nhóm node mà bộ xuất glTF đọc để ghi ảnh che khuất"""
    group = bpy.data.node_groups.get('glTF Material Output')
    if not group:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return group


def material(name, paths):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    made.use_backface_culling = False
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = nodes['Principled BSDF']
    surface.inputs['Metallic'].default_value = 0
    color, bump, packed = (nodes.new('ShaderNodeTexImage') for _ in range(3))
    for node, path in zip((color, bump, packed), paths):
        node.image = bpy.data.images.load(str(path))
    bump.image.colorspace_settings.name = packed.image.colorspace_settings.name = 'Non-Color'
    links.new(color.outputs['Color'], surface.inputs['Base Color'])
    turn = nodes.new('ShaderNodeNormalMap')
    links.new(bump.outputs['Color'], turn.inputs['Color'])
    links.new(turn.outputs['Normal'], surface.inputs['Normal'])
    split, extra = nodes.new('ShaderNodeSeparateColor'), nodes.new('ShaderNodeGroup')
    extra.node_tree = occlusion_socket()
    links.new(packed.outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], surface.inputs['Roughness'])
    links.new(split.outputs['Blue'], surface.inputs['Metallic'])
    links.new(split.outputs['Red'], extra.inputs['Occlusion'])
    test = nodes.new('ShaderNodeMath')
    test.operation = 'GREATER_THAN'
    test.inputs[1].default_value = 0.4
    links.new(color.outputs['Alpha'], test.inputs[0])
    links.new(test.outputs[0], surface.inputs['Alpha'])
    return made


def node(name, data, look):
    pos, nrm, uv, faces = data
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(pos.tolist(), [], faces.tolist())
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[faces.ravel()].ravel())
    mesh.attributes.new('_SWAY', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(pos[:, 2] / 0.755, 0, 1) ** 1.5)
    mesh.shade_smooth()
    mesh.normals_split_custom_set_from_vertices(nrm.tolist())
    mesh.materials.append(look)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    print(name, len(mesh.polygons), 'tam giác', pos.min(0).round(3), pos.max(0).round(3))
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    images, alpha = fan_atlas()
    look = material('sea_fan', images)
    made = [node(f'sea_fan_LOD{level}', fan_level(alpha, level), look) for level in range(3)]
    bpy.ops.object.select_all(action='DESELECT')
    for obj in made:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), use_selection=True, export_format='GLB', export_image_format='AUTO', export_yup=True,
                              export_attributes=True, export_vertex_color='NONE', export_animations=False)
    print(OUT, OUT.stat().st_size, {p.name: p.stat().st_size for p in sorted(WORK.iterdir())})


if __name__ == '__main__':
    main()
