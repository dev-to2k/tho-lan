"""san-ho-canh-xa.glb: san hô cành nhìn xa, ba tấm ảnh đứng cắt nhau và một tấm ngang, ảnh chụp từ bản gốc bằng Blender.
Chạy: python3 tools/hero/coral_cards.py

Lưới có sẵn hai mặt và vật liệu để một mặt: three.js lật pháp tuyến ở mặt sau của vật liệu hai mặt,
làm hỏng pháp tuyến hình cầu (mặt sau sẽ tối đen)."""
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import ConvexHull

ASSETS = Path(__file__).resolve().parents[2] / 'public/assets'
SOURCE = ASSETS / 'env/coral/staghorn.glb'
OUT = ASSETS / 'hero/san-ho-canh-xa.glb'
CELL = 512
CUTOFF = 0.4
MARGIN = 1.03
CAMERA_GAP = 3
ANGLES = [0, math.pi / 3, math.pi * 2 / 3]
TOP_HEIGHT = 0.6
# bản lưới sáng tối theo từng cành, tấm phẳng thì sáng đều: hệ số đo từ ảnh so để độ sáng trung bình bằng nhau
SIDE_GAIN = (1.33, 1.47, 1.47)
TOP_GAIN = (1.4, 1.55, 1.5)


def albedo(image):
    """Chỉ màu gốc nhân màu đỉnh và che khuất trong kẽ, phát sáng đều, không có nắng"""
    material = bpy.data.materials.new('chup')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    picture, paint, crease = nodes.new('ShaderNodeTexImage'), nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeAmbientOcclusion')
    picture.image = image
    paint.layer_name = 'Color'
    crease.inputs['Distance'].default_value = 0.12
    soft = nodes.new('ShaderNodeMapRange')
    soft.inputs['To Min'].default_value = 0.35
    # mặt dưới cành ít ánh nước hơn mặt trên: giữ độ tròn của cành trên tấm phẳng
    shape, tall, under = nodes.new('ShaderNodeNewGeometry'), nodes.new('ShaderNodeSeparateXYZ'), nodes.new('ShaderNodeMapRange')
    under.inputs['From Min'].default_value = -1
    under.inputs['To Min'].default_value = 0.3
    links.new(shape.outputs['Normal'], tall.inputs[0])
    links.new(tall.outputs['Z'], under.inputs['Value'])
    links.new(crease.outputs['AO'], soft.inputs['Value'])
    times = [nodes.new('ShaderNodeVectorMath') for _ in range(4)]
    for node in times:
        node.operation = 'MULTIPLY'
    links.new(picture.outputs['Color'], times[0].inputs[0])
    links.new(paint.outputs['Color'], times[0].inputs[1])
    links.new(times[0].outputs[0], times[1].inputs[0])
    links.new(soft.outputs[0], times[1].inputs[1])
    glow, out = nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeOutputMaterial')
    links.new(times[1].outputs[0], times[2].inputs[0])
    links.new(under.outputs[0], times[2].inputs[1])
    # cành phía sau tối dần để tấm phẳng vẫn có lớp trước lớp sau
    lens, depth = nodes.new('ShaderNodeCameraData'), nodes.new('ShaderNodeMapRange')
    for name, value in {'From Min': CAMERA_GAP - 0.25, 'From Max': CAMERA_GAP + 0.25, 'To Min': 1, 'To Max': 0.3}.items():
        depth.inputs[name].default_value = value
    links.new(lens.outputs['View Z Depth'], depth.inputs['Value'])
    links.new(times[2].outputs[0], times[3].inputs[0])
    links.new(depth.outputs[0], times[3].inputs[1])
    links.new(times[3].outputs[0], glow.inputs['Color'])
    links.new(glow.outputs[0], out.inputs['Surface'])
    return material


def load_source():
    """Bản gốc và bản chỉ có cành, bỏ đế, để chụp từ trên"""
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    whole = bpy.data.objects['staghorn']
    image = next(i for i in bpy.data.images if 'color' in i.name)
    for other in [o for o in bpy.data.objects if o is not whole]:
        bpy.data.objects.remove(other)
    whole.data.materials.clear()
    whole.data.materials.append(albedo(image))
    return whole


def setup_camera():
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = CELL
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    camera = bpy.data.objects.new('may', bpy.data.cameras.new('may'))
    camera.data.type = 'ORTHO'
    camera.data.clip_start, camera.data.clip_end = 0.01, 10
    scene.collection.objects.link(camera)
    scene.camera = camera
    return camera


def shoot(camera, view, path):
    """view: tâm, trục ngang, trục đứng của ảnh và cạnh ô tính bằng mét"""
    centre, right, up, size = view
    toward = right.cross(up)
    camera.matrix_world = Matrix.Translation(centre + toward * CAMERA_GAP) @ Matrix((right, up, toward)).transposed().to_4x4()
    camera.data.ortho_scale = size
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(path).convert('RGBA'), float) / 255


def outline(alpha):
    """Hình thang ôm sát ảnh, toạ độ 0..1 trong ô, gốc ở góc dưới trái: hai cạnh bên nghiêng theo dáng cụm"""
    rows, columns = np.nonzero(alpha > 0.2)
    points = np.stack([(columns + 0.5) / CELL, 1 - (rows + 0.5) / CELL], 1)
    hull = points[ConvexHull(points).vertices]
    bottom, top = points[:, 1].min() - 0.003, points[:, 1].max() + 0.003

    def edge(side):
        """side -1 là cạnh trái, 1 là cạnh phải"""
        wall = np.clip((side * hull[:, 0]).max() * side + side * 0.003, 0, 1)
        lines = [(wall, wall)]
        for a, b in zip(hull, np.roll(hull, -1, 0)):
            if abs(a[1] - b[1]) < 1e-6:
                continue
            at = lambda y: a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + side * 0.003
            outside = all(side * (at(y) - x) >= 0 for x, y in hull)
            if outside and 0 <= at(bottom) <= 1 and 0 <= at(top) <= 1:
                lines.append((at(bottom), at(top)))
        return min(lines, key=lambda line: side * sum(line))

    (left_low, left_high), (right_low, right_high) = edge(-1), edge(1)
    return [np.array(p) for p in ((left_low, bottom), (right_low, bottom), (right_high, top), (left_high, top))]


def bleed(cell):
    """Màu viền loang ra nền trong suốt để thu nhỏ không có viền đen"""
    solid = cell[..., 3] > 0.6
    nearest = distance_transform_edt(~solid, return_distances=False, return_indices=True)
    return np.dstack([cell[..., :3][tuple(nearest)], cell[..., 3]])


def brighten(cell, gain):
    """Nhân độ sáng trong không gian tuyến tính"""
    color = np.clip(cell[..., :3], 0, 1) ** 2.2 * gain
    return np.dstack([np.clip(color, 0, 1) ** (1 / 2.2), cell[..., 3]])


def build(views, cells, atlas_path, height):
    """Lưới: mỗi tấm đứng 2 tam giác x 2 mặt, tấm ngang 4 tam giác vồng lên"""
    points, uvs, faces = [], [], []
    slots = [(0, 0.5), (0.5, 0.5), (0, 0), (0.5, 0)]

    def corner(index, spot, lift=0.0):
        centre, right, up, size = views[index]
        pos = centre + right * (spot[0] - 0.5) * size + up * (spot[1] - 0.5) * size
        pos.z += lift
        points.append(pos)
        uvs.append((slots[index][0] + spot[0] / 2, slots[index][1] + spot[1] / 2))
        return len(points) - 1

    for index in range(3):
        # đỉnh riêng cho từng mặt, Blender không nhận hai mặt ngược chiều chung đỉnh
        for order in ((0, 1, 2, 0, 2, 3), (2, 1, 0, 3, 2, 0)):
            quad = [corner(index, spot) for spot in outline(cells[index][..., 3])]
            faces += [tuple(quad[k] for k in order[:3]), tuple(quad[k] for k in order[3:])]
    rim = outline(cells[3][..., 3])
    middle = corner(3, np.mean(rim, 0), 0.015)
    edge = [corner(3, spot, -0.015) for spot in rim]
    faces += [(middle, edge[i], edge[(i + 1) % 4]) for i in range(4)]

    mesh = bpy.data.meshes.new('staghorn_card')
    mesh.from_pydata(points, [], faces)
    layer = mesh.uv_layers.new(name='UVMap')
    for loop in mesh.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    mesh.shade_smooth()
    # pháp tuyến như quả cầu: toả từ gốc, nghiêng lên, và phồng về phía người nhìn ở mỗi mặt tấm đứng
    root = Vector((views[0][0].x, views[0][0].y, 0))
    bulge = [Vector() for _ in points]
    for face in faces[:12]:
        a, b, c = (points[k] for k in face)
        for k in face:
            bulge[k] = (b - a).cross(c - a).normalized() * 0.7
    mesh.normals_split_custom_set_from_vertices([((p - root) / height + out + Vector((0, 0, 0.25))).normalized() for p, out in zip(points, bulge)])
    obj = bpy.data.objects.new('staghorn_card', mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.materials.append(card_material(atlas_path))
    return obj


def card_material(path):
    material = bpy.data.materials.new('staghorn_card')
    material.use_nodes = True
    material.use_backface_culling = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = nodes['Principled BSDF']
    surface.inputs['Roughness'].default_value = 1
    surface.inputs['Metallic'].default_value = 0
    picture, cut = nodes.new('ShaderNodeTexImage'), nodes.new('ShaderNodeMath')
    picture.image = bpy.data.images.load(str(path))
    cut.operation = 'GREATER_THAN'
    cut.inputs[1].default_value = CUTOFF
    links.new(picture.outputs['Color'], surface.inputs['Base Color'])
    links.new(picture.outputs['Alpha'], cut.inputs[0])
    links.new(cut.outputs[0], surface.inputs['Alpha'])
    return material


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    work = Path(tempfile.mkdtemp())
    source = load_source()
    camera = setup_camera()
    points = np.array([v.co for v in source.data.vertices])
    low, high = points.min(0), points.max(0)
    middle = (low + high) / 2

    def view(right, up, level=None):
        right, up = Vector(right), Vector(up)
        across, along = points @ right, points @ up
        spot = right * (across.min() + across.max()) / 2 + up * (along.min() + along.max()) / 2
        centre = Vector(middle) + right * (spot - Vector(middle)).dot(right) + up * (spot - Vector(middle)).dot(up)
        if level is not None:
            centre.z = level
        return centre, right, up, max(np.ptp(across), np.ptp(along)) * MARGIN

    views = [view((math.cos(a), math.sin(a), 0), (0, 0, 1)) for a in ANGLES]
    views.append(view((1, 0, 0), (0, 1, 0), low[2] + (high[2] - low[2]) * TOP_HEIGHT))
    cells = [shoot(camera, v, work / f'{i}.png') for i, v in enumerate(views[:3])]
    # tấm ngang treo lưng chừng nên chỉ chụp phần cành, không chụp đế
    camera.data.clip_end = CAMERA_GAP + views[3][0].z - 0.1
    cells.append(shoot(camera, views[3], work / '3.png'))

    filled = [brighten(bleed(cell), gain) for cell, gain in zip(cells, [SIDE_GAIN] * 3 + [TOP_GAIN])]
    atlas = np.concatenate([np.concatenate(filled[:2], 1), np.concatenate(filled[2:], 1)], 0)
    atlas_path = work / 'staghorn_card.webp'
    Image.fromarray((atlas * 255).round().astype('uint8')).save(atlas_path, quality=82, alpha_quality=90, method=6, exact=True)
    card = build(views, cells, atlas_path, high[2])

    bpy.ops.object.select_all(action='DESELECT')
    card.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), use_selection=True, export_format='GLB', export_image_format='AUTO', export_yup=True, export_animations=False)
    print(OUT, OUT.stat().st_size, 'tam giác', len(card.data.polygons))


if __name__ == '__main__':
    main()
