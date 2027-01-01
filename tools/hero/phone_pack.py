"""dien-thoai.glb: gói model rạn cho điện thoại. Lưới nhẹ có UV riêng, màu và normal nướng từ bản nặng, chung một atlas một vật liệu.
Chạy: nice python3 tools/hero/phone_pack.py                 (các model trong PACK)
      nice python3 tools/hero/phone_pack.py plate_coral     (thử vài model, ghi ra /tmp/phone/thu.glb)
Ảnh so bản nặng với bản nhẹ: python3 tools/hero/phone_pack_check.py"""
import heapq
import io
import json
import math
import struct
import sys
import time
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image

ASSETS = Path(__file__).resolve().parents[2] / 'public/assets'
OUT = ASSETS / 'hero/dien-thoai.glb'
TMP = Path('/tmp/phone')

# ---- bảng cấu hình: thay model nguồn thì chỉ sửa ở đây ----
# tris: số tam giác mức 0, mức 1.  share: phần atlas của từng mức (tỉ lệ với nhau).
# reach: tia nướng xuất phát cách mặt nhẹ bao nhiêu mét; lớn hơn độ lệch giữa hai lưới, nhỏ hơn khe giữa các phiến.
# rim: 0..1, giữ thêm đỉnh ở mép phiến mỏng.
MODELS = {
    'plate_coral': dict(file='env/coral/plate_coral.glb', node='plate_coral', tris=(420, 120), share=(18, 4), reach=(0.012, 0.02), rim=1),
    'hang': dict(file='hero/hang.glb', node='hang_LOD0', tris=(3000, 900), share=(54, 8), reach=(0.05, 0.08)),
    'table_coral': dict(file='hero/san-ho-ban.glb', node='san_ho_ban_LOD0', tris=(420, 140), share=(9, 2), reach=(0.05, 0.05)),
    'brain_coral': dict(file='hero/san-ho-nao.glb', node='san-ho-nao_LOD0', tris=(220, 70), share=(9, 2), reach=(0.03, 0.05)),
}
PACK = ['plate_coral', 'hang']  # hai loài sau chưa soi kỹ, chưa đưa vào gói
COLOR_SIZE, COLOR_QUALITY = 2048, 76
NORMAL_SIZE, NORMAL_QUALITY = 1024, 82
GAP = 6              # điểm ảnh (của ảnh màu) chừa giữa hai mảnh UV
SAMPLES = 8
THREADS = 2
AO_TEXTURE = 0.5     # phần che khuất lấy từ ảnh occlusion của bản nặng
AO_SHAPE = 0.4       # phần che khuất tính từ hình khối
AO_DISTANCE = 0.12
ROUGHNESS = 0.9
CONE = 62            # mảnh UV chỉ gom các mặt lệch hướng trung bình dưới chừng này độ
SHARP = 70           # mép gắt hơn thì cắt UV và cắt pháp tuyến


def load(config):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ASSETS / config['file']))
    fresh = set(bpy.data.objects) - before
    heavy = next(o for o in fresh if o.name.split('.')[0] == config['node'])
    heavy.data.transform(heavy.matrix_world)
    heavy.parent = None
    heavy.matrix_world.identity()
    for obj in fresh - {heavy}:
        bpy.data.objects.remove(obj)
    return heavy


def triangles(mesh):
    """Đỉnh đã hàn và tam giác, bỏ tam giác suy biến"""
    mesh.calc_loop_triangles()
    points = np.array([v.co for v in mesh.vertices])
    faces = np.array([t.vertices for t in mesh.loop_triangles])
    _, first, ids = np.unique(points.round(5), axis=0, return_index=True, return_inverse=True)
    faces = ids.ravel()[faces]
    keep = (faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])
    return points[first], faces[keep]


def cross(points, faces):
    a, b, c = points[faces[:, 0]], points[faces[:, 1]], points[faces[:, 2]]
    return np.cross(b - a, c - a)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def edges_of(faces):
    edges = defaultdict(list)
    for i, face in enumerate(faces):
        for k in range(3):
            a, b = int(face[k]), int(face[(k + 1) % 3])
            edges[min(a, b), max(a, b)].append(i)
    return edges


# ---- lưới nhẹ ----

def new_object(name, points, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(np.asarray(points).tolist(), [], np.asarray(faces).tolist())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def decimate(points, faces, count, rim=0):
    obj = new_object('less', points, faces)
    modifier = obj.modifiers.new('less', 'DECIMATE')
    if rim:
        normals = unit(cross(points, faces))
        sharp = np.zeros(len(points))
        for (a, b), owners in edges_of(faces).items():
            if len(owners) == 2 and normals[owners[0]] @ normals[owners[1]] < 0.6:
                sharp[[a, b]] = 1
        group = obj.vertex_groups.new(name='giua')
        for i, s in enumerate(sharp):
            group.add([i], 1 - 0.8 * s * rim, 'REPLACE')
        modifier.vertex_group = group.name

    def made(ratio):
        modifier.ratio = ratio
        return bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    low, high = 0.0, 1.0
    for _ in range(12):  # tỉ lệ của Blender không ra đúng số tam giác, dò cho sát
        middle = (low + high) / 2
        if len(triangles(made(middle))[1]) <= count:
            low = middle
        else:
            high = middle
    result = triangles(made(low))
    bpy.data.objects.remove(obj)
    return result


# ---- chia mảnh UV: gộp dần các mặt cùng hướng, ưu tiên mảnh tròn trịa ----

def charts(points, faces):
    doubled = cross(points, faces)
    normal, area = unit(doubled), np.linalg.norm(doubled, axis=1) / 2
    total = area.sum()
    members = {i: [i] for i in range(len(faces))}
    summed = {i: doubled[i] for i in members}
    surface = {i: area[i] for i in members}
    rim = {i: 0.0 for i in members}
    stamp = {i: 0 for i in members}
    touch = defaultdict(dict)  # mảnh -> {mảnh kề: (chiều dài chung, phần gắt)}
    for (a, b), owners in edges_of(faces).items():
        size = float(np.linalg.norm(points[a] - points[b]))
        for o in owners:
            rim[o] += size
        if len(owners) == 2:
            i, j = owners
            hard = size if normal[i] @ normal[j] < math.cos(math.radians(SHARP)) else 0.0
            old = touch[i].get(j, (0.0, 0.0))
            touch[i][j] = touch[j][i] = (old[0] + size, old[1] + hard)

    def cost(i, j, relaxed):
        shared, hard = touch[i][j]
        if hard > shared * 0.3:
            return None
        small = min(surface[i], surface[j]) < total * 0.004
        worst = (normal[members[i] + members[j]] @ unit(summed[i] + summed[j])).min()
        if worst < math.cos(math.radians(80 if relaxed and small else CONE)):
            return None
        edge, both = rim[i] + rim[j] - 2 * shared, surface[i] + surface[j]
        return (1 - worst) + 0.12 * edge * edge / (4 * math.pi * both) + 0.5 * both / total

    for relaxed in (False, True):
        heap = []

        def push(i, j):
            c = cost(i, j, relaxed)
            if c is not None:
                heapq.heappush(heap, (c, i, j, stamp[i], stamp[j]))
        for i in members:
            for j in touch[i]:
                if i < j:
                    push(i, j)
        while heap:
            _, i, j, si, sj = heapq.heappop(heap)
            if i not in members or j not in members or stamp[i] != si or stamp[j] != sj:
                continue
            rim[i] += rim[j] - 2 * touch[i][j][0]
            members[i] += members.pop(j)
            summed[i] = summed[i] + summed.pop(j)
            surface[i] += surface.pop(j)
            stamp[i] += 1
            del touch[i][j]
            for k, (length, hard) in touch.pop(j).items():
                if k != i:
                    del touch[k][j]
                    old = touch[i].get(k, (0.0, 0.0))
                    touch[i][k] = touch[k][i] = (old[0] + length, old[1] + hard)
            for k in touch[i]:
                push(i, k)
    label = np.zeros(len(faces), int)
    for number, inside in enumerate(members.values()):
        label[inside] = number
    return label


def select_only(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


def edit_uv(obj, *operations):
    select_only(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    for operation in operations:
        operation()
    bpy.ops.object.mode_set(mode='OBJECT')


def corner_uv(mesh):
    data = np.zeros(len(mesh.loops) * 2, np.float32)
    mesh.uv_layers[0].data.foreach_get('uv', data)
    return data.reshape(-1, 3, 2).astype(float)


def signed_area(uv):
    a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    return (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2


def unwrap(obj, points, faces, share):
    mesh = obj.data
    mesh.uv_layers.new(name='UVMap')
    label, normal, owners = charts(points, faces), unit(cross(points, faces)), edges_of(faces)
    mesh.shade_smooth()
    for edge in mesh.edges:
        near = owners[tuple(sorted(edge.vertices))]
        cut = bool(len(near) != 2 or label[near[0]] != label[near[1]])
        edge.use_seam = cut
        edge.use_edge_sharp = bool(cut and len(near) == 2 and normal[near[0]] @ normal[near[1]] < math.cos(math.radians(SHARP)))
    edit_uv(obj, lambda: bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', fill_holes=False, margin=0.001, iterations=40), bpy.ops.uv.average_islands_scale)
    uv = corner_uv(mesh)
    scale = math.sqrt(share / abs(signed_area(uv)).sum())
    mesh.uv_layers[0].data.foreach_set('uv', (uv * scale).ravel().astype(np.float32))
    return label


def pack(uv, island):
    """Xếp các mảnh UV vào ô vuông 0..1 kiểu xếp gạch: mảnh cao trước, thả vào chỗ thấp nhất.
    Bộ xếp của Blender mất cả phút với lưới này nên tự viết."""
    columns, gap = 1024, GAP / COLOR_SIZE
    shapes = []
    for number in np.unique(island):
        here = np.flatnonzero(island == number)
        flat = uv[here].reshape(-1, 2)
        turned = []
        for angle in np.arange(0, math.pi, math.pi / 24):
            c, s = math.cos(angle), math.sin(angle)
            spots = flat @ np.array([[c, s], [-s, c]])
            spots -= spots.min(0)
            turned.append((spots.max(0).prod() * (1 if np.ptp(spots[:, 1]) >= np.ptp(spots[:, 0]) else 1.0001), angle, spots))
        shapes.append((here, min(turned, key=lambda t: t[:2])[2].reshape(-1, 3, 2)))
    shapes.sort(key=lambda shape: -shape[1][..., 1].max())

    def outline(tris, scale):
        """Mép dưới và mép trên của mảnh theo từng cột"""
        tris = tris * scale * columns
        width = int(math.ceil(tris[..., 0].max() + gap * columns)) + 1
        low, high = np.full(width, np.inf), np.full(width, -np.inf)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            steps = np.linspace(0, 1, int(tris.max()) * 2 + 2)[:, None, None]
            line = (tris[:, a] * (1 - steps) + tris[:, b] * steps).reshape(-1, 2)
            spot = line[:, 0].astype(int)
            np.minimum.at(low, spot, line[:, 1])
            np.maximum.at(high, spot, line[:, 1])
        pad = int(math.ceil(gap * columns))
        for k in range(1, pad + 1):  # nới sang hai bên một khe
            low[k:] = np.minimum(low[k:], low[:-k].copy())
            high[k:] = np.maximum(high[k:], high[:-k].copy())
        empty = np.isinf(low)
        low[empty], high[empty] = tris[..., 1].max(), 0
        return low, high + gap * columns

    def place(scale):
        floor, spots = np.zeros(columns), []
        for here, tris in shapes:
            best = None
            for flip in (False, True):  # xoay nửa vòng thử thêm
                shape = tris.max((0, 1)) - tris if flip else tris
                low, high = outline(shape, scale)
                if len(low) > columns:
                    return None
                windows = np.lib.stride_tricks.sliding_window_view(floor, len(low))
                base = (windows - low).max(1)
                base = np.maximum(base, 0)
                waste = (base[:, None] + low - windows).sum(1)
                x = int(np.argmin(base + high.max() + 0.5 * waste / len(low)))
                score = base[x] + high.max() + 0.5 * waste[x] / len(low)
                if best is None or score < best[0]:
                    best = score, x, base[x], high, shape
            _, x, y, high, shape = best
            floor[x:x + len(high)] = np.maximum(floor[x:x + len(high)], y + high)
            if floor.max() > columns:
                return None
            spots.append((here, shape * scale + np.array([x, y]) / columns + gap / 2))
        return spots
    total = abs(signed_area(uv)).sum()
    low, high, best = math.sqrt(0.2 / total), math.sqrt(1 / total), None
    for _ in range(9):
        middle = (low + high) / 2
        made = place(middle)
        low, high, best = (middle, high, made) if made else (low, middle, best)
    result = np.zeros_like(uv)
    for here, tris in best:
        result[here] = tris
    return result


# ---- nướng ----

def heavy_materials(heavy):
    """Thêm lượt màu cho vật liệu bản nặng: albedo x màu đỉnh x che khuất. Trả về hàm đổi giữa lượt màu và lượt normal"""
    switches = []
    for material in heavy.data.materials:
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
        output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)

        def image_of(node):
            """Ảnh đầu tiên gặp khi đi ngược dây"""
            if node.type == 'TEX_IMAGE':
                return node
            return next(filter(None, (image_of(link.from_node) for socket in node.inputs for link in socket.links)), None)

        def image_at(name):
            wires = shader.inputs[name].links
            return image_of(wires[0].from_node) if wires else None

        def times(a, b, share):
            node = nodes.new('ShaderNodeMix')
            node.data_type, node.blend_type = 'RGBA', 'MULTIPLY'
            node.inputs[0].default_value = share
            links.new(a, node.inputs[6])
            links.new(b, node.inputs[7])
            return node.outputs[2]
        color = image_at('Base Color').outputs['Color']
        if heavy.data.color_attributes:
            tint = nodes.new('ShaderNodeVertexColor')
            tint.layer_name = heavy.data.color_attributes[0].name
            color = times(color, tint.outputs['Color'], 1)
        packed = image_at('Roughness')
        if packed:
            split = nodes.new('ShaderNodeSeparateColor')
            links.new(packed.outputs['Color'], split.inputs[0])
            color = times(color, split.outputs[0], AO_TEXTURE)
        shade = nodes.new('ShaderNodeAmbientOcclusion')
        shade.samples = 2
        shade.inputs['Distance'].default_value = AO_DISTANCE
        color = times(color, shade.outputs['AO'], AO_SHAPE)
        glow = nodes.new('ShaderNodeEmission')
        links.new(color, glow.inputs['Color'])
        switches.append(lambda mode, links=links, glow=glow, shader=shader, output=output:
                        links.new((glow if mode == 'EMIT' else shader).outputs[0], output.inputs['Surface']))
    return switches


def bake(target, cage, sources, mode, size):
    image = bpy.data.images.new(mode, size, size, alpha=True, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    nodes = target.data.materials[0].node_tree.nodes
    node = nodes.new('ShaderNodeTexImage')
    node.image = image
    nodes.active = node
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = SAMPLES, False
    scene.render.threads_mode, scene.render.threads = 'FIXED', THREADS
    select_only(*sources, target)
    bpy.ops.object.bake(type=mode, use_selected_to_active=True, use_cage=True, cage_object=cage.name,
                        margin=0, normal_space='TANGENT', use_clear=True)
    pixels = np.zeros(size * size * 4, np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(size, size, 4)[::-1, :, :3]


def fill(picture, mask):
    """Loang màu ra chỗ trống theo bậc ảnh thu nhỏ, để mip xa không lem"""
    levels = [(picture * mask[..., None], mask.astype(np.float32))]
    while len(levels[-1][1]) > 1:
        color, full = levels[-1]
        size = len(full) // 2
        weight = full.reshape(size, 2, size, 2).sum((1, 3))
        color = color.reshape(size, 2, size, 2, -1).sum((1, 3)) / np.maximum(weight, 1)[..., None]
        levels.append((color, (weight > 0).astype(np.float32)))
    result = levels[-1][0]
    for color, full in reversed(levels[:-1]):
        result = np.where(full[..., None] > 0, color, result.repeat(2, 0).repeat(2, 1))
    return result


def webp(picture, quality):
    data = io.BytesIO()
    Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).save(data, 'WEBP', quality=quality, method=6)
    return data.getvalue()


# ---- ghi GLB ----

def write_glb(path, models, images):
    blob, views, accessors, nodes, meshes = bytearray(), [], [], [], []

    def view(data, **extra):
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), **extra})
        blob.extend(data + bytes(-len(data) % 4))
        return len(views) - 1

    def accessor(array, kind, component, target, **extra):
        accessors.append({'bufferView': view(array.tobytes(), target=target), 'componentType': component, 'count': len(array), 'type': kind, **extra})
        return len(accessors) - 1

    for name, corners in models.items():
        _, first, index = np.unique(corners.round(5), axis=0, return_index=True, return_inverse=True)
        order = np.argsort(first)
        place = np.argsort(order)
        row, index = corners[first[order]].astype(np.float32), place[index.ravel()].astype(np.uint16)
        spots = row[:, :3]
        attributes = {'POSITION': accessor(spots, 'VEC3', 5126, 34962, min=spots.min(0).tolist(), max=spots.max(0).tolist()),
                      'NORMAL': accessor(row[:, 3:6], 'VEC3', 5126, 34962),
                      'TEXCOORD_0': accessor(row[:, 6:8], 'VEC2', 5126, 34962)}
        nodes.append({'name': name, 'mesh': len(meshes)})
        meshes.append({'name': name, 'primitives': [{'attributes': attributes, 'indices': accessor(index, 'SCALAR', 5123, 34963), 'material': 0}]})
        print(f'  {name}: {len(index) // 3} tam giác, {len(row)} đỉnh')
    pictures = [{'bufferView': view(data), 'mimeType': 'image/webp', 'name': name} for name, data in images.items()]
    document = {
        'asset': {'version': '2.0', 'generator': 'phone_pack.py'},
        'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'],
        'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes,
        'materials': [{'name': 'dien_thoai', 'normalTexture': {'index': 1},
                       'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': ROUGHNESS}}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
        'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(2)],
        'images': pictures, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(blob)) + struct.pack('<I4s', len(text), b'JSON') + text
                     + struct.pack('<I4s', len(blob), b'BIN\0') + blob)


def main():
    began = time.time()
    log = lambda text: print(f'[{time.time() - began:4.0f}s] {text}', flush=True)
    wanted = sys.argv[1:] or PACK
    TMP.mkdir(exist_ok=True)
    out = TMP / 'thu.glb' if sys.argv[1:] else OUT
    bpy.ops.wm.read_factory_settings(use_empty=True)
    atlas = bpy.data.materials.new('atlas')
    atlas.use_nodes = True
    lights, sources, switches = [], [], []
    for name in wanted:
        config = MODELS[name]
        heavy = load(config)
        switches += heavy_materials(heavy)
        full = triangles(heavy.data)
        for level in (0, 1):
            points, faces = decimate(*full, config['tris'][level], config.get('rim', 0))
            obj = new_object(f'{name}_{level}', points, faces)
            label = unwrap(obj, points, faces, config['share'][level])
            flipped = (signed_area(corner_uv(obj.data)) <= 0).sum()
            log(f'{name} mức {level}: {len(faces)} tam giác, {label.max() + 1} mảnh UV, {flipped} tam giác UV lật')
            # mỗi cặp nặng nhẹ đứng riêng một chỗ để nướng mọi model trong một lượt
            shift = Matrix.Translation((len(lights) * 6.0, 0, 0))
            obj.data.transform(shift)
            obj.data.materials.append(atlas)
            copy = heavy.copy()
            bpy.context.collection.objects.link(copy)
            copy.matrix_world = shift
            sources.append(copy)
            lights.append(dict(name=name + '_lod1' * level, obj=obj, points=points, faces=faces, label=label, reach=config['reach'][level]))
    target = lights[0]['obj']
    # Blender nối lưới theo thứ tự tên, không theo thứ tự chọn: ghi số model và số mảnh UV lên từng mặt
    for number, light in enumerate(lights):
        for key, value in (('chu', np.full(len(light['faces']), number)), ('manh', light['label'] + number * 10000)):
            light['obj'].data.attributes.new(key, 'INT', 'FACE').data.foreach_set('value', value.astype(np.int32))
    select_only(*[light['obj'] for light in lights[1:]], target)
    if len(lights) > 1:
        bpy.ops.object.join()
    mesh = target.data
    uv = pack(corner_uv(mesh), np.array([d.value for d in mesh.attributes['manh'].data]))
    mesh.uv_layers[0].data.foreach_set('uv', uv.ravel().astype(np.float32))
    log(f'xếp UV xong, phủ {abs(signed_area(uv)).sum():.0%} atlas')
    spots = np.array([v.co for v in mesh.vertices])
    reach = np.array([lights[round(x / 6)]['reach'] for x in spots[:, 0]])
    outward = np.array([n.vector for n in mesh.vertex_normals])
    cage = bpy.data.objects.new('cage', mesh.copy())
    bpy.context.collection.objects.link(cage)
    cage.data.vertices.foreach_set('co', (spots + outward * reach[:, None]).ravel().astype(np.float32))

    pictures = {}
    for mode, size in (('EMIT', COLOR_SIZE), ('NORMAL', NORMAL_SIZE)):
        for switch in switches:
            switch(mode)
        pictures[mode] = bake(target, cage, sources, mode, size)
        log(f'nướng xong {mode}')
    color, normal = pictures['EMIT'], pictures['NORMAL']
    color = fill(color, color.max(2) > 1e-4)
    color = np.where(color <= 0.0031308, color * 12.92, 1.055 * np.maximum(color, 1e-9) ** (1 / 2.4) - 0.055)
    vector = normal * 2 - 1
    normal = unit(fill(vector, (normal.max(2) > 0) & (vector[..., 2] > 0.02)))
    images = {'dien_thoai_mau': webp(color, COLOR_QUALITY), 'dien_thoai_normal': webp(normal * 0.5 + 0.5, NORMAL_QUALITY)}
    for name, data in images.items():
        (TMP / f'{name}.webp').write_bytes(data)
        log(f'{name}: {len(data) // 1024} KB')

    owner = np.array([d.value for d in mesh.attributes['chu'].data])
    corner = np.array([n.vector for n in mesh.corner_normals]).reshape(-1, 3, 3)
    upright = lambda v: np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)
    models = {}
    for number, light in enumerate(lights):
        here, faces = owner == number, light['faces']
        columns = [upright(light['points'][faces]), upright(corner[here]), uv[here] * [1, -1] + [0, 1]]
        models[light['name']] = np.concatenate(columns, -1).reshape(len(faces) * 3, -1)
    write_glb(out, models, images)
    log(f'{out} {out.stat().st_size / 1000:.0f} KB')


if __name__ == '__main__':
    main()
