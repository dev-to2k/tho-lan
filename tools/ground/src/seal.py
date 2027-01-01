"""Dựng mặt sau cho vách quét chỉ có mặt trước: python seal.py <vào.glb> <ra.glb> <tên node> <số hàng lưới ở lưng> <lùi vào, mét>
Mặt sau thành node <tên>_sau, chung mép, chung ảnh. Bản nhẹ cho lùi vào 0.4 m vì nó đổ bóng thay bản đẹp, phình ra ngoài là thành mảng tối. Node mặt trước giữ nguyên vì Vách Hòn Mây trải nó như một tấm."""
import json
import struct
import sys
import bpy
import numpy as np
from mathutils import Vector, noise

BURIED = 0.6  # chân kéo sâu thêm dưới điểm thấp nhất, để cát dốc cũng không hở
ROUNDED = 0.3  # lưng phình ra chừng này so với chiều cao
ROUGH = 0.55  # bậc đá lồi lõm trên lưng, mét
CLEAN_PATCH = (0.035, 0.155, 0.14, 0.36)  # mảng đá phẳng, sạch trong ảnh rock_cliff_02: trái, phải, dưới, trên
PATCH_WIDTH = 2.6  # mét


def read(mesh):
    """Đỉnh đã gộp theo vị trí, tam giác"""
    mesh.calc_loop_triangles()
    points = np.array([v.co for v in mesh.vertices], dtype=float)
    loops = np.array([t.loops for t in mesh.loop_triangles])
    corner = np.array([loop.vertex_index for loop in mesh.loops])
    step = np.ptp(points, axis=0).max() * 1e-4
    _, first, weld = np.unique(np.round(points / step), axis=0, return_index=True, return_inverse=True)
    weld = weld.ravel()
    return points[first], weld[corner][loops]


def open_edges(faces):
    """Cạnh chỉ thuộc một mặt, giữ chiều đi của mặt đó: [đỉnh đầu, đỉnh cuối, mặt, góc]"""
    edges = np.concatenate([np.column_stack([faces[:, i], faces[:, (i + 1) % 3], np.arange(len(faces)), np.full(len(faces), i)]) for i in range(3)])
    _, back, count = np.unique(np.sort(edges[:, :2], axis=1), axis=0, return_inverse=True, return_counts=True)
    return edges[count[back.ravel()] == 1]


def add_mesh(name, like, points, faces, uv):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points.tolist(), [], faces.tolist())
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.reshape(-1))
    mesh.materials.append(like.data.materials[0])
    mesh.shade_smooth()
    node = bpy.data.objects.new(name, mesh)
    node.matrix_world = like.matrix_world
    bpy.context.scene.collection.objects.link(node)
    return node


def rim_loop(edges):
    """Nối các cạnh hở thành một vòng kín, theo đúng chiều của mặt trước"""
    follow = {int(start): int(end) for start, end, *_ in edges}
    loop = [int(edges[0][0])]
    while follow[loop[-1]] != loop[0]:
        loop.append(follow[loop[-1]])
    assert len(loop) == len(edges), 'vách có hơn một chỗ hở'
    return loop


def softened(ring, rounds):
    """Gọt dần các mũi nhọn của mép"""
    for _ in range(rounds):
        ring = ring / 2 + (np.roll(ring, 1, axis=0) + np.roll(ring, -1, axis=0)) / 4
    return ring


def rough(point):
    """Đá nứt thành khối: mỗi ô lồi hay lõm một mức, thêm gồ ghề nhỏ"""
    at = Vector((point[0], point[1], point[2] * 1.7))
    block = noise.cell(at * 0.55 + Vector((0, 0, noise.noise(at * 0.4))))
    return ROUGH * (block - 0.5) + 0.35 * noise.noise(at * 0.9) + 0.12 * noise.noise(at * 2.6)


def build_back(node, rows, inset):
    """Thả mép vách xuống tận dưới cát thành lưng đá, rồi đóng đáy"""
    points, faces = read(node.data)
    rim = points[rim_loop(open_edges(faces))]
    count, floor = len(rim), points[:, 2].min() - BURIED
    flat = softened(rim[:, :2], count // 8)
    along = np.roll(flat, -1, axis=0) - np.roll(flat, 1, axis=0)
    # bên trái hay phải của mép là phía ngoài: nhìn theo diện tích có dấu của vòng
    area = np.sum(flat[:, 0] * np.roll(flat[:, 1], -1) - flat[:, 1] * np.roll(flat[:, 0], -1))
    out = np.column_stack([along[:, 1], -along[:, 0]]) * np.sign(area)
    out = softened(out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6), count // 12)
    tall = rim[:, 2] - floor
    rings = [rim]
    for row in range(1, rows + 1):
        t = row / rows
        ring = np.column_stack([rim[:, :2] * (1 - t) ** 2 + flat * (1 - (1 - t) ** 2), rim[:, 2] - tall * t])
        push = ROUNDED * tall * np.sin(t * np.pi * 0.6) * np.minimum(1, tall / 4)
        bumps = np.array([rough(p) for p in ring]) * min(1, t * 3) * np.minimum(1, tall / 2) - inset * min(1, t * 3)
        ring[:, :2] += out * (push + bumps)[:, None]
        rings.append(ring)
    rings.append(np.array([[*rings[-1][:, :2].mean(0), floor]]))
    made = []
    for row in range(rows):
        for i in range(count):
            a, b = row * count + i, row * count + (i + 1) % count
            made += [[b, a, a + count], [b, a + count, b + count]]
    last = rows * count
    made += [[last + (i + 1) % count, last + i, last + count] for i in range(count)]
    everything, made = np.concatenate(rings), np.array(made)
    return add_mesh(f'{node.name}_sau', node, everything, made, borrowed_uv(rim, rows)[made])


def borrowed_uv(rim, rows):
    """Lưng mượn mảng đá sạch trong ảnh mặt trước, lật gương qua lại. Chỗ gập trùng cột và hàng của lưới nên vân không bị nhòe."""
    count = len(rim)
    left, right, bottom, top = CLEAN_PATCH
    pieces = 2 * round(np.linalg.norm(np.roll(rim, -1, axis=0) - rim, axis=1).sum() / PATCH_WIDTH / 2)
    folds = np.round(np.arange(pieces + 1) * count / pieces)
    across = np.interp(np.arange(count), folds, np.arange(pieces + 1) % 2)
    down = 1 - np.abs(1 - np.arange(rows + 1) / rows * 2)
    grid = np.array([[left + (right - left) * u, top + (bottom - top) * v] for v in down for u in across])
    return np.concatenate([grid, grid[:1]])


def arrays(mesh):
    """Lưới Blender (trục z hướng lên) thành vị trí, pháp tuyến, UV và chỉ số kiểu glTF"""
    mesh.calc_loop_triangles()
    uv = np.array([item.uv for item in mesh.uv_layers.active.data])
    corners = np.array([t.loops for t in mesh.loop_triangles]).ravel()
    at = np.array([loop.vertex_index for loop in mesh.loops])
    points = np.array([v.co for v in mesh.vertices])[at]
    normals = np.array([item.vector for item in mesh.corner_normals])
    turn = lambda p: np.column_stack([p[:, 0], p[:, 2], -p[:, 1]])
    packed = np.column_stack([turn(points), turn(normals), uv[:, 0], 1 - uv[:, 1]]).astype('f4')[corners]
    rows, index = np.unique(packed, axis=0, return_inverse=True)
    return rows[:, :3], rows[:, 3:6], rows[:, 6:], index.ravel().astype('u2')


def append_node(source, target, like, name, mesh):
    """Thêm một node vào GLB gốc, không đụng lưới và ảnh đang có"""
    raw = open(source, 'rb').read()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc, blob = json.loads(raw[20:20 + size]), bytearray(raw[28 + size:])
    first = next(n for n in doc['nodes'] if n.get('name') == like)
    material = doc['meshes'][first['mesh']]['primitives'][0]['material']
    made = []
    for data, kind, component in zip(arrays(mesh), ('VEC3', 'VEC3', 'VEC2', 'SCALAR'), (5126, 5126, 5126, 5123)):
        blob += b'\0' * (-len(blob) % 4)
        doc['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes, 'target': 34963 if kind == 'SCALAR' else 34962})
        entry = {'bufferView': len(doc['bufferViews']) - 1, 'componentType': component, 'count': len(data), 'type': kind}
        if not made:
            entry |= {'min': data.min(0).tolist(), 'max': data.max(0).tolist()}
        doc['accessors'].append(entry)
        made.append(len(doc['accessors']) - 1)
        blob += data.tobytes()
    blob += b'\0' * (-len(blob) % 4)
    doc['buffers'][0]['byteLength'] = len(blob)
    doc['meshes'].append({'name': name, 'primitives': [{'attributes': dict(zip(('POSITION', 'NORMAL', 'TEXCOORD_0'), made)), 'indices': made[3], 'material': material}]})
    doc['nodes'].append({**{k: v for k, v in first.items() if k in ('translation', 'rotation', 'scale')}, 'name': name, 'mesh': len(doc['meshes']) - 1})
    doc['scenes'][0]['nodes'].append(len(doc['nodes']) - 1)
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    open(target, 'wb').write(b'glTF' + struct.pack('<II', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(blob), b'BIN\0') + blob)


source, target, name, rows, inset = sys.argv[1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source)
back = build_back(bpy.data.objects[name], int(rows), float(inset))
bpy.ops.wm.save_as_mainfile(filepath=target.replace('.glb', '.blend'))
append_node(source, target, name, back.name, back.data)
print(back.name, len(back.data.polygons), 'tam giác')
