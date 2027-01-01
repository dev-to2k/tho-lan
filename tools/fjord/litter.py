"""litter.glb: vỏ sò, vỏ vẹm, vỏ ngao và mẩu tảo rách nằm trên đáy vịnh lạnh.
Chạy: /home/user/bl/bin/python tools/fjord/litter.py [build] [shot]   (không tham số = làm cả hai)
Gốc ở giữa vật, sát đáy, Y lên, đơn vị mét. Cả bốn vật chung một atlas 1024."""
import math, os, sys
import bpy
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../public/assets/fjord/litter.glb')
TMP = os.environ.get('TMPDIR', '/tmp')
CELL = 512
NAMES = ['scallop', 'mussel', 'clam', 'scrap']


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def cloud(scale, seed, stretch=1):
    """Nhiễu mềm 0..1 cỡ một ô atlas"""
    random = np.random.default_rng(seed)
    total, weight = np.zeros((CELL, CELL)), 0
    for octave in range(4):
        n = max(2, int(scale * 2 ** octave))
        layer = Image.fromarray(random.random((n, max(2, int(n * stretch)))).astype('f4')).resize((CELL, CELL), Image.BICUBIC)
        total += np.asarray(layer) * 0.5 ** octave
        weight += 0.5 ** octave
    total /= weight
    return np.clip((total - total.min()) / (total.max() - total.min()), 0, 1)


def mix(a, b, t):
    return np.asarray(a) + (np.asarray(b) - np.asarray(a)) * t[..., None]


# ---------- Hình: mỗi vỏ là quạt tỏa từ bản lề (0, 0), v đi từ bản lề ra mép ----------
SPREAD = {'scallop': 1.32, 'mussel': 1.3, 'clam': 1.6}
RIBS = 21


def rim(name, a):
    """Khoảng cách từ bản lề tới mép theo góc a, tính bằng mét"""
    if name == 'scallop':
        return 0.105 * np.cos(a * 0.9) ** 0.5 * (1 + 0.014 * np.cos(a / SPREAD[name] * math.pi * RIBS / 2))
    if name == 'mussel':
        return 0.125 * np.cos(a - 0.1) ** 2.2
    return 0.088 * np.cos(a * 0.92) ** 0.6


def dome(name, v):
    height = {'scallop': 0.021, 'mussel': 0.026, 'clam': 0.027}[name]
    return height * np.clip(1 - np.abs(2 * (v * 0.94 + 0.03) ** 0.72 - 1) ** 2.3, 0, 1)


def shell(name, columns, rows):
    angles = np.linspace(-SPREAD[name], SPREAD[name], columns + 1)
    points = [(0, 0, 0)]
    for v in np.linspace(0, 1, rows + 1)[1:]:
        for a in angles:
            r = rim(name, a) * v
            side = 1 - (abs(a) / SPREAD[name]) ** 5
            points.append((r * math.sin(a), r * math.cos(a), dome(name, v) * side))
    at = lambda i, k: 0 if i == 0 else 1 + (i - 1) * (columns + 1) + k
    faces = []
    for i in range(rows):
        for k in range(columns):
            if i == 0:
                faces.append((0, at(1, k + 1), at(1, k)))
            else:
                faces.append((at(i, k), at(i, k + 1), at(i + 1, k + 1), at(i + 1, k)))
    return np.array(points), faces


SCRAP_LENGTH, SCRAP_WIDTH = 0.3, 0.06


def scrap(columns, rows):
    """Mẩu lá tảo rách: dải cong, mép lượn, một đầu cuộn lên"""
    points, faces = [], []
    for i in range(rows + 1):
        t = i / rows
        half = SCRAP_WIDTH / 2 * (0.45 + 0.55 * math.sin(math.pi * (0.12 + 0.8 * t))) * (1 + 0.16 * math.sin(t * 17))
        for k in range(columns + 1):
            s = k / columns * 2 - 1
            torn = 0.02 * math.sin(s * 7 + 1) * (t > 0.99) - 0.016 * math.sin(s * 9) * (t < 0.01)
            bend = 0.055 * math.sin(t * 3.4)
            ruffle = 0.011 * abs(s) * (1 + math.sin(t * 15 + s * 2.1))
            curl = 0.05 * max(0, t - 0.72) ** 1.3 / 0.28 ** 1.3
            points.append((s * half + bend, t * SCRAP_LENGTH + torn, 0.004 + ruffle + curl + 0.006 * math.sin(t * 8)))
    for i in range(rows):
        for k in range(columns):
            a = i * (columns + 1) + k
            faces.append((a, a + 1, a + columns + 2, a + columns + 1))
    return np.array(points), faces


# ---------- Màu: vẽ thẳng lên mặt phẳng xy của từng vật ----------
BOUNDS = {  # góc trái dưới và cạnh ô vuông phủ hết vật
    'scallop': (-0.09, -0.02, 0.18),
    'mussel': (-0.07, -0.01, 0.14),
    'clam': (-0.08, -0.02, 0.16),
    'scrap': (-0.08, -0.03, 0.4),
}


def plane(name):
    x0, y0, size = BOUNDS[name]
    line = (np.arange(CELL) + 0.5) / CELL * size
    x, y = np.meshgrid(x0 + line, y0 + line[::-1])
    return x, y


def paint(name):
    """Trả về màu (sRGB 0..1), độ cao để ra pháp tuyến, độ nhám"""
    x, y = plane(name)
    a, r = np.arctan2(x, y), np.hypot(x, y)
    grime, speck = cloud(3, 5 + len(name)), cloud(26, 9)
    if name == 'scrap':
        vein = cloud(9, 3, 3)
        color = mix((0.33, 0.20, 0.07), (0.50, 0.34, 0.12), vein)
        color = mix(color, (0.66, 0.56, 0.36), smooth(0.66, 0.82, grime) * 0.7)
        color = mix(color, (0.72, 0.69, 0.60), smooth(0.80, 0.86, speck) * 0.8)
        return color, vein * 0.5 + speck * 0.3, 0.42 + 0.3 * grime
    v = r / rim(name, np.clip(a, -SPREAD[name], SPREAD[name]))
    ring = np.sin(v ** 1.25 * 46 + grime * 3.5) * 0.5 + 0.5
    band = smooth(0.35, 0.65, np.sin(v ** 1.3 * 15 + grime * 2) * 0.5 + 0.5)
    if name == 'scallop':
        rib = np.cos(a / SPREAD[name] * math.pi * RIBS / 2) * 0.5 + 0.5
        color = mix(mix((0.78, 0.58, 0.47), (0.56, 0.27, 0.20), band), (0.90, 0.83, 0.74), smooth(0.45, 1, rib) * 0.55)
        height = rib * smooth(0.05, 0.4, v) * 1.6 + ring * 0.25
        rough = 0.62 + 0.2 * grime
    elif name == 'mussel':
        color = mix(mix((0.13, 0.13, 0.20), (0.27, 0.23, 0.30), ring), (0.56, 0.52, 0.56), smooth(0.35, 0.02, v) * 0.8)
        height = ring * 0.35 + grime * 0.3
        rough = 0.34 + 0.35 * grime
    else:
        color = mix(mix((0.80, 0.76, 0.66), (0.63, 0.55, 0.42), band), (0.35, 0.28, 0.20), smooth(0.86, 1, v) * 0.6)
        height = ring * 0.7 + band * 0.3
        rough = 0.6 + 0.25 * grime
    # hà bám và tảo vôi, vỏ nằm lâu dưới đáy không sạch bóng
    color = mix(color, (0.62, 0.38, 0.40), smooth(0.62, 0.76, grime) * 0.55)
    dots = smooth(0.78, 0.86, speck)
    return mix(color, (0.86, 0.84, 0.78), dots * 0.8), height + dots * 0.8, rough


def atlas():
    color, normal, orm = (np.zeros((CELL * 2, CELL * 2, 3)) for _ in range(3))
    for i, name in enumerate(NAMES):
        rows, cols = slice((i // 2) * CELL, (i // 2 + 1) * CELL), slice((i % 2) * CELL, (i % 2 + 1) * CELL)
        c, h, rough = paint(name)
        slope_y, slope_x = np.gradient(h * 7)
        n = np.dstack([-slope_x, slope_y, np.ones_like(h)])
        n /= np.linalg.norm(n, axis=2, keepdims=True)
        color[rows, cols], normal[rows, cols] = c, n * 0.5 + 0.5
        orm[rows, cols] = np.dstack([0.75 + 0.25 * smooth(0, 1, h), np.clip(rough, 0, 1), np.zeros_like(h)])
    images = []
    for key, pixels in (('color', color), ('normal', normal), ('orm', orm)):
        path = os.path.join(TMP, f'litter_{key}.png')
        Image.fromarray((np.clip(pixels, 0, 1) * 255 + 0.5).astype('u1')).save(path)
        image = bpy.data.images.load(path)
        if key != 'color':
            image.colorspace_settings.name = 'Non-Color'
        images.append(image)
    return images


def make_material():
    color, normal, orm = atlas()
    material = bpy.data.materials.new('litter')
    material.use_nodes = True
    material.use_backface_culling = False
    tree = material.node_tree
    shader, link = tree.nodes['Principled BSDF'], tree.links.new

    def texture(image):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        return node.outputs['Color']

    link(texture(color), shader.inputs['Base Color'])
    bump = tree.nodes.new('ShaderNodeNormalMap')
    link(texture(normal), bump.inputs['Color'])
    link(bump.outputs['Normal'], shader.inputs['Normal'])
    split = tree.nodes.new('ShaderNodeSeparateColor')
    link(texture(orm), split.inputs['Color'])
    link(split.outputs['Green'], shader.inputs['Roughness'])
    shader.inputs['Metallic'].default_value = 0
    return material


def make_object(label, name, points, faces, material):
    x0, y0, size = BOUNDS[name]
    i = NAMES.index(name)
    u = (np.clip((points[:, 0] - x0) / size, 0.01, 0.99) + i % 2) / 2
    v = (np.clip((points[:, 1] - y0) / size, 0.01, 0.99) + 1 - i // 2) / 2
    centre = (points[:, :2].min(0) + points[:, :2].max(0)) / 2
    points = points - [*centre, 0]
    mesh = bpy.data.meshes.new(label)
    mesh.from_pydata(points.tolist(), [], [tuple(reversed(f)) if len(f) == 4 and name != 'scrap' else f for f in faces])
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    layer = mesh.uv_layers.new()
    for loop in mesh.loops:
        layer.data[loop.index].uv = (u[loop.vertex_index], v[loop.vertex_index])
    if sum(p.normal.z * p.area for p in mesh.polygons) < 0:
        mesh.flip_normals()
    mesh.materials.append(material)
    thing = bpy.data.objects.new(label, mesh)
    bpy.context.scene.collection.objects.link(thing)
    print(label, 'tam giác', sum(len(p.vertices) - 2 for p in mesh.polygons), 'cao', round(float(np.ptp(points[:, 2])), 3))


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    material = make_material()
    for name, full, light in (('scallop', (22, 7), (9, 4)), ('mussel', (12, 7), (7, 4)), ('clam', (14, 7), (8, 4))):
        make_object(name, name, *shell(name, *full), material)
        make_object(f'{name}_lod1', name, *shell(name, *light), material)
    make_object('scrap', 'scrap', *scrap(5, 16), material)
    make_object('scrap_lod1', 'scrap', *scrap(2, 5), material)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_yup=True)
    print('litter.glb', os.path.getsize(OUT) // 1024, 'KB')


def shot():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=OUT)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 1000, 420
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.2, 0.25, 0.28, 1)
    scene.world = world
    for i, name in enumerate(NAMES):
        for row, suffix in enumerate(('', '_lod1')):
            thing = bpy.data.objects[name + suffix]
            thing.location = ((i - 1.5) * 0.2, 0.18 - row * 0.34, 0)
    bpy.ops.mesh.primitive_plane_add(size=5)
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy, sun.rotation_euler = 3, (0.9, 0.3, 0)
    camera = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    camera.location, camera.rotation_euler, camera.data.lens = (0, -0.8, 0.85), (0.75, 0, 0), 36
    scene.collection.objects.link(sun)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.filepath = os.path.join(HERE, 'previews/litter.jpg')
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    steps = sys.argv[1:] or ['build', 'shot']
    if 'build' in steps:
        build()
    if 'shot' in steps:
        shot()
