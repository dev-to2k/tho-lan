"""Dựng và kết xuất hình giao diện bằng Blender. 1 đơn vị Blender = 100 px trên màn hình.
Chạy: python tools/ui/build.py <thư mục ra> [tên món ...]   (cần pip install bpy==5.3.1 pillow)
Máy ảnh nhìn thẳng từ trên, một bộ đèn chung: đèn chính phía trên bên trái. Nền trong suốt, bóng đổ nằm sẵn trong hình."""
import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, 'nguon')
OUT = sys.argv[1]


def linear(hex_color):
    channels = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels) + (1,)


# ---------- vật liệu

class Nodes:
    def __init__(self, material):
        self.tree = material.node_tree
        self.bsdf = next(n for n in self.tree.nodes if n.type == 'BSDF_PRINCIPLED')

    def add(self, kind, inputs=None, **props):
        node = self.tree.nodes.new('ShaderNode' + kind)
        for key, value in props.items():
            setattr(node, key, value)
        for key, value in (inputs or {}).items():
            self.put(node.inputs[key], value)
        return node

    def put(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, operation, a, b=0.0, c=0.0):
        return self.add('Math', {0: a, 1: b, 2: c}, operation=operation).outputs[0]

    def smooth(self, value, low, high):
        return self.add('MapRange', {0: value, 1: low, 2: high}, interpolation_type='SMOOTHSTEP').outputs[0]

    def mix(self, factor, a, b, blend='MIX'):
        return self.add('Mix', {0: factor, 6: a, 7: b}, data_type='RGBA', blend_type=blend).outputs[2]

    def noise(self, scale, detail=5, stretch=(1, 1, 1)):
        coord = self.add('Mapping', {0: self.add('TexCoord').outputs['Object'], 'Scale': stretch}).outputs[0]
        return self.add('TexNoise', {'Vector': coord, 'Scale': scale, 'Detail': detail}).outputs[0]


def new_material(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    return material, Nodes(material)


def plain(color, rough=0.5, metal=0.0, bump=0.0, coat=0.0):
    material, n = new_material('plain')
    n.put(n.bsdf.inputs['Base Color'], linear(color))
    n.put(n.bsdf.inputs['Metallic'], metal)
    n.put(n.bsdf.inputs['Coat Weight'], coat)
    n.put(n.bsdf.inputs['Roughness'], n.math('MULTIPLY_ADD', n.noise(9), 0.25, rough - 0.12))
    if bump:
        n.put(n.bsdf.inputs['Normal'], n.add('Bump', {'Height': n.noise(14, 7), 'Distance': bump}).outputs[0])
    return material


def wood(picture, paint, mean, scale=0.25, tint=0.8, wear=0.5, offset=(0, 0), bump=0.02, contrast=0.8):
    """Ảnh gỗ thật cho thớ và vết nứt, màu sơn phủ lên, mép và chỗ xước lộ gỗ mộc."""
    material, n = new_material('wood')
    coord = n.add('TexCoord').outputs['Object']
    uv = n.add('Mapping', {0: coord, 'Scale': (scale, scale, scale), 'Location': (*offset, 0)}).outputs[0]
    image = n.add('TexImage', {0: uv}, image=bpy.data.images.load(os.path.join(SOURCE, picture), check_existing=True))
    light = n.math('DIVIDE', n.add('RGBToBW', {0: image.outputs[0]}).outputs[0], mean)
    shade = n.math('POWER', light, contrast)
    painted = n.mix(1.0, linear(paint), n.add('CombineColor', {0: shade, 1: shade, 2: shade}).outputs[0], 'MULTIPLY')
    color = n.mix(tint, image.outputs[0], painted)
    bevel = n.add('Bevel', {'Radius': 0.035}, samples=8).outputs[0]
    facing = n.add('VectorMath', {0: bevel, 1: n.add('NewGeometry').outputs['Normal']}, operation='DOT_PRODUCT').outputs['Value']
    edge = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, facing), 5.0)
    grain = n.noise(7, 8, (0.35, 2.2, 1))
    worn = n.smooth(n.math('ADD', edge, n.math('MULTIPLY', n.math('SUBTRACT', grain, 0.5), 2.4)), 0.42, 0.62)
    n.put(n.bsdf.inputs['Base Color'], n.mix(n.math('MULTIPLY', worn, wear), color, linear('#a8835a')))
    n.put(n.bsdf.inputs['Specular IOR Level'], 0.22)
    n.put(n.bsdf.inputs['Roughness'], n.math('MULTIPLY_ADD', grain, 0.3, 0.38))
    n.put(n.bsdf.inputs['Normal'], n.add('Bump', {'Height': light, 'Distance': bump}).outputs[0])
    return material


def teal(**k):
    return wood('blue_painted_planks.webp', '#1b93a3', 0.2, scale=0.16, bump=0.05, **k)


def navy(**k):
    return wood('PaintedWood007A.webp', '#15667a', 0.05, scale=0.3, **k)


def red(color='#d4300f', **k):
    return wood('PaintedWood008C.webp', color, 0.12, scale=0.28, tint=0.985, contrast=0.6, **k)


def brown(color='#6b3f1f', **k):
    return wood('PaintedWood008C.webp', color, 0.12, scale=0.28, tint=0.95, **k)


def paper(color='#f4e3bb'):
    material, n = new_material('paper')
    coord = n.add('Mapping', {0: n.add('TexCoord').outputs['Object'], 'Scale': (0.2, 0.2, 1)}).outputs[0]
    image = n.add('TexImage', {0: coord}, image=bpy.data.images.load(os.path.join(SOURCE, 'Paper003.webp'), check_existing=True))
    stain = n.smooth(n.noise(0.9, 6), 0.5, 0.85)
    n.put(n.bsdf.inputs['Base Color'], n.mix(n.math('MULTIPLY', stain, 0.45), linear(color), linear('#d8b87c')))
    n.put(n.bsdf.inputs['Roughness'], 0.85)
    n.put(n.bsdf.inputs['Normal'], n.add('Bump', {'Height': image.outputs[0], 'Distance': 0.06}).outputs[0])
    return material


def brass():
    return plain('#d9a441', rough=0.34, metal=1.0, bump=0.004)


# ---------- hình khối

def link(mesh_or_curve, material):
    obj = bpy.data.objects.new('o', mesh_or_curve)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def prism(points, depth, material, bevel=0.03, z=0.0):
    count = len(points)
    vertices = [(x, y, z) for x, y in points] + [(x, y, z + depth) for x, y in points]
    faces = [list(range(count))[::-1], list(range(count, 2 * count))]
    faces += [(i, (i + 1) % count, count + (i + 1) % count, count + i) for i in range(count)]
    mesh = bpy.data.meshes.new('m')
    mesh.from_pydata(vertices, [], faces)
    obj = link(mesh, material)
    if bevel:
        mod = obj.modifiers.new('b', 'BEVEL')
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 4, 'ANGLE', math.radians(50)
        mod.harden_normals = True
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(50))
    return obj


def outline(width, height, radius=0.07, rough=0.0, seed=0):
    """Viền chữ nhật bo góc; rough làm mép gồ ghề như cưa tay."""
    points = []
    w, h = width / 2, height / 2
    corners = [(w - radius, h - radius, 0), (radius - w, h - radius, 90), (radius - w, radius - h, 180), (w - radius, radius - h, 270)]
    for index, (cx, cy, start) in enumerate(corners):
        for step in range(5):
            angle = math.radians(start + step * 22.5)
            points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
        nx, ny, next_start = corners[(index + 1) % 4]
        angle = math.radians(next_start)
        end = (nx + radius * math.cos(angle), ny + radius * math.sin(angle))
        begin = points[-1]
        steps = max(2, int(math.dist(begin, end) / 0.12)) if rough else 1
        points += [tuple(begin[k] + (end[k] - begin[k]) * s / steps for k in (0, 1)) for s in range(1, steps)]
    if not rough:
        return points
    jitter = lambda x, y: noise.noise_vector(Vector((x * 1.7, y * 1.7, seed * 9.1))) * rough
    return [(x + jitter(x, y).x, y + jitter(x, y).y) for x, y in points]


def plank(width, height, material, depth=0.14, z=0.0, at=(0, 0), seed=0, rough=0.014, bevel=0.035, radius=0.06):
    points = [(x + at[0], y + at[1]) for x, y in outline(width, height, radius, rough, seed)]
    return prism(points, depth, material, bevel, z)


def ring(outer, inner, depth, material, z=0.0, bevel=0.02, at=(0, 0)):
    """Vành tròn tiện, mặt cắt chữ nhật bo góc."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=outer, depth=depth, location=(*at, z + depth / 2))
    obj = bpy.context.object
    obj.data.materials.append(material)
    if inner:
        bpy.ops.mesh.primitive_cylinder_add(vertices=160, radius=inner, depth=depth * 3, location=(*at, z + depth / 2))
        cutter = bpy.context.object
        cutter.hide_render = True
        cut = obj.modifiers.new('c', 'BOOLEAN')
        cut.object, cut.operation, cut.solver = cutter, 'DIFFERENCE', 'EXACT'
    mod = obj.modifiers.new('b', 'BEVEL')
    mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 5, 'ANGLE', math.radians(50)
    obj.data.shade_smooth()
    obj.data.set_sharp_from_angle(angle=math.radians(40))
    return obj


def dome(radius, height, material, at=(0, 0), z=0.0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1, location=(*at, z))
    obj = bpy.context.object
    obj.scale = (radius, radius, height)
    obj.data.materials.append(material)
    obj.data.shade_smooth()
    return obj


def nails(width, height, z, inset=0.13, radius=0.042):
    metal = plain('#a8a29a', rough=0.45, metal=1.0, bump=0.01)
    for sx in (-1, 1):
        for sy in (-1, 1):
            dome(radius, radius * 0.6, metal, (sx * (width / 2 - inset), sy * (height / 2 - inset)), z)


def text(body, size, depth, material, z, at=(0, 0), bevel=0.01, squeeze=1.0):
    curve = bpy.data.curves.new('t', 'FONT')
    curve.body, curve.size = body, size
    curve.font = bpy.data.fonts.load(os.path.join(SOURCE, 'Phudu800.ttf'), check_existing=True)
    curve.align_x, curve.align_y = 'CENTER', 'CENTER'
    curve.extrude, curve.bevel_depth, curve.bevel_resolution = depth / 2, bevel, 3
    curve.space_character = squeeze
    obj = link(curve, material)
    obj.location = (*at, z + depth / 2)
    return obj


def stroke(points, width, depth, material, z, closed=False, at=(0, 0), scale=1.0):
    """Nét vẽ nổi cho biểu tượng, hai đầu tròn."""
    curve = bpy.data.curves.new('s', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth, curve.bevel_resolution, curve.use_fill_caps = width / 2, 6, True
    spline = curve.splines.new('POLY')
    spline.points.add(len(points) - 1)
    for point, (x, y) in zip(spline.points, points):
        point.co = (x * scale, y * scale, 0, 1)
    spline.use_cyclic_u = closed
    obj = link(curve, material)
    obj.location = (*at, z)
    obj.scale = (1, 1, depth / width)
    for x, y in ([] if closed else (points[0], points[-1])):
        dome(width / 2, depth / 2, material, (at[0] + x * scale, at[1] + y * scale), z)
    return obj


# ---------- sân khấu

def stage(width, height, shadow=True):
    scene = bpy.context.scene
    camera = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    camera.data.type, camera.data.ortho_scale = 'ORTHO', max(width, height)
    camera.location = (0, 0, 12)
    scene.collection.objects.link(camera)
    scene.camera = camera
    for location, size, power, color in (((-5, 6, 7), 4, 900, (1, 0.94, 0.84)), ((6, -3, 6), 5, 190, (0.72, 0.9, 1)), ((0, 9, 3.5), 5, 260, (1, 1, 1))):
        lamp = bpy.data.lights.new('l', 'AREA')
        lamp.size, lamp.energy, lamp.color = size, power, color
        obj = bpy.data.objects.new('l', lamp)
        obj.location = location
        obj.rotation_euler = (-Vector(location)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(obj)
    scene.world = bpy.data.worlds.new('w')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (0.62, 0.68, 0.72, 1)
    scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0.55
    if shadow:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
        bpy.context.object.is_shadow_catcher = True


def shoot(name, width, height, pixels_per_unit, samples=96):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = samples, True
    scene.cycles.device = 'CPU'
    scene.render.threads_mode, scene.render.threads = 'FIXED', int(os.environ.get('LUONG', '4'))
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0.0
    scene.render.resolution_x, scene.render.resolution_y = round(width * pixels_per_unit), round(height * pixels_per_unit)
    scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGBA'
    scene.render.filepath = os.path.join(OUT, name + '.png')
    bpy.ops.render.render(write_still=True)


# ---------- từng món. Lề 0,2 quanh ván để chứa bóng đổ.

MARGIN = 0.2


def button(name, make, pressed=False, width=4.0, height=0.72):
    depth = 0.07 if pressed else 0.17
    stage(width + 2 * MARGIN, height + 2 * MARGIN)
    plank(width, height, make(offset=(0.31, 0.12)), depth=depth, seed=3)
    nails(width, height, depth)
    if pressed:
        bpy.context.scene.view_settings.exposure = 0
    shoot(name, width + 2 * MARGIN, height + 2 * MARGIN, 200)


def tag(name, color, pressed=False):
    """Thẻ giá bằng bìa dày, bo góc, có gờ."""
    width, height, depth = 2.0, 0.6, 0.05 if pressed else 0.13
    stage(width + 2 * MARGIN, height + 2 * MARGIN)
    face = wood('PaintedWood008C.webp', color, 0.12, scale=0.3, tint=0.99, wear=0.12, bump=0.006, contrast=0.28)
    plank(width, height, face, depth=depth, radius=0.09, rough=0.006, bevel=0.03)
    shoot(name, width + 2 * MARGIN, height + 2 * MARGIN, 200)


def board(name, make, width, height, planks, ppu):
    """Tấm bảng ghép từ nhiều ván ngang."""
    stage(width + 2 * MARGIN, height + 2 * MARGIN)
    each = height / planks
    for index in range(planks):
        y = height / 2 - each * (index + 0.5)
        plank(width - random.Random(index).uniform(0, 0.03), each - 0.012, make(offset=(0.37 * index, 0.23 * index)), 0.18, at=(0, y), seed=index + 5, bevel=0.03)
    nails(width, height, 0.18, inset=0.17, radius=0.055)
    shoot(name, width + 2 * MARGIN, height + 2 * MARGIN, ppu)


def rope(x, y_low, y_high, material, z):
    length = y_high - y_low
    turns = length / 0.32
    for phase in range(3):
        points = []
        for step in range(int(turns * 24) + 1):
            t = step / (turns * 24)
            angle = t * turns * 2 * math.pi + phase * 2 * math.pi / 3
            points.append((x + 0.034 * math.cos(angle), y_low + length * t, z + 0.034 * math.sin(angle)))
        curve = bpy.data.curves.new('r', 'CURVE')
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', 0.042, 4
        spline = curve.splines.new('POLY')
        spline.points.add(len(points) - 1)
        for point, position in zip(spline.points, points):
            point.co = (*position, 1)
        link(curve, material)


def sign():
    """Bảng hiệu tên game: ba ván sơn xanh, chữ gỗ nổi viền đỏ, hai dây thừng."""
    width, height = 6.0, 3.1
    stage(6.4, 4.8)
    for index in range(3):
        plank(width - 0.05 * (index % 2), height / 3 - 0.015, teal(offset=(0.3 * index, 0.33 * index), wear=0.75), 0.2, at=(0, -0.6 + height / 2 - height / 3 * (index + 0.5)), seed=index + 2, rough=0.03, bevel=0.04)
    cream = plain('#fdf0d0', rough=0.55, bump=0.01)
    crimson = plain('#b02a14', rough=0.5, bump=0.01)
    text('THỢ LẶN', 1.72, 0.14, crimson, 0.2, at=(0.03, -0.27), bevel=0.05)
    text('THỢ LẶN', 1.72, 0.12, cream, 0.34, at=(0, -0.2), bevel=0.012)
    hemp = plain('#c79f63', rough=0.9, bump=0.02)
    for side in (-1, 1):
        rope(side * 2.35, 0.8, 2.56, hemp, 0.3)
        ring(0.13, 0.06, 0.06, brass(), 0.2, at=(side * 2.35, 0.74))
    for side in (-1, 1):
        for y in (-1.95, -0.6):
            dome(0.055, 0.035, plain('#a8a29a', rough=0.45, metal=1.0, bump=0.01), (side * 2.8, y), 0.2)
    shoot('bang-hieu', 6.4, 4.8, 170)


def shop():
    """Tủ hàng: lưng ván sẫm, khung gỗ nâu."""
    width, height = 6.2, 4.2
    stage(width + 2 * MARGIN, height + 2 * MARGIN)
    for index in range(6):
        plank(width - 0.1, 0.69, brown('#2c1709', wear=0.06, offset=(0.4 * index, 0.3 * index)), 0.05, at=(0, height / 2 - 0.35 - 0.7 * index), seed=index, rough=0.008, bevel=0.012)
    frame = brown('#8a5226', wear=0.55)
    for y in (-1, 1):
        plank(width, 0.2, frame, 0.3, at=(0, y * (height / 2 - 0.1)), seed=y + 4)
    for x in (-1, 1):
        plank(0.2, height - 0.38, frame, 0.28, at=(x * (width / 2 - 0.1), 0), seed=x + 8)
    shoot('tu-hang', width + 2 * MARGIN, height + 2 * MARGIN, 130)


def shelf():
    stage(6.4, 0.6)
    plank(6.0, 0.2, brown('#a06a35', wear=0.6), 0.3, seed=2)
    shoot('ke', 6.4, 0.6, 150)


def sheet():
    """Phiếu giấy hơi cong, bốn góc vênh nên bóng không đều."""
    width, height = 4.0, 3.6
    stage(width + 2 * MARGIN, height + 2 * MARGIN)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=90, y_subdivisions=80, size=1)
    obj = bpy.context.object
    for vertex in obj.data.vertices:
        x, y = vertex.co.x * 2, vertex.co.y * 2
        edge = max(abs(x), abs(y))
        ragged = noise.noise(Vector((x * 9, y * 9, 2))) * 0.012 * (edge > 0.97)
        lift = 0.03 + 0.1 * (abs(x) * abs(y)) ** 4 + 0.018 * noise.noise(Vector((x * 1.3, y * 1.3, 7)))
        vertex.co = (x * width / 2 + ragged, y * height / 2 + ragged, lift)
    obj.data.materials.append(paper())
    obj.data.shade_smooth()
    shoot('giay', width + 2 * MARGIN, height + 2 * MARGIN, 150)


def header():
    stage(14.0, 1.2, shadow=False)
    for index in range(2):
        plank(15, 0.59, teal(offset=(0.2 + 0.4 * index, 0.3 * index), wear=0.4), 0.16, at=(0, 0.3 - 0.6 * index), seed=index, bevel=0.025)
    shoot('dau-trang', 14.0, 1.2, 110)


SWEEP = 260
LOW = 0.3


def on_dial(radius, ratio):
    angle = math.radians((ratio - 0.5) * SWEEP)
    return radius * math.sin(angle), radius * math.cos(angle)


def arc_band(start, end, inner, outer, material, z):
    steps = 60
    ratios = [start + (end - start) * i / steps for i in range(steps + 1)]
    points = [on_dial(outer, r) for r in ratios] + [on_dial(inner, r) for r in reversed(ratios)]
    return prism(points[::-1], 0.008, material, 0, z)


def gauge(name, face, groove):
    """Đồng hồ hơi: vỏ đồng tiện, mặt men, rãnh trống. Cung màu và kim nằm riêng để code điều khiển."""
    size = 2.5
    stage(size, size)
    ring(1.0, 0.86, 0.36, brass(), 0, bevel=0.055)
    ring(0.9, 0.845, 0.28, plain('#5a3a14', rough=0.5, metal=1.0), 0, bevel=0.01)
    ring(0.87, 0, 0.1, plain(face, rough=0.35, coat=0.6), 0, bevel=0.005)
    arc_band(0, 1, 0.6, 0.79, plain(groove, rough=0.6), 0.1)
    shoot(name, size, size, 168)


def arc():
    """Cung hơi đầy: một phần ba đầu màu cam báo sắp hết, còn lại xanh, có vạch chia."""
    size = 2.5
    stage(size, size, shadow=False)
    arc_band(0, LOW, 0.62, 0.77, plain('#ff8f14', rough=0.35, coat=0.5), 0.12)
    arc_band(LOW, 1, 0.62, 0.77, plain('#12909c', rough=0.35, coat=0.5), 0.12)
    for step in range(1, 10):
        (x0, y0), (x1, y1) = on_dial(0.76, step / 10), on_dial(0.63, step / 10)
        stroke([(x0, y0), (x1, y1)], 0.02, 0.015, plain('#fff8e6', rough=0.5), 0.13)
    shoot('cung', size, size, 168)


def rope_tile():
    """Đoạn dây thừng lặp được theo chiều dọc, khớp với dây trên bảng hiệu."""
    stage(0.4, 1.6)
    rope(0, -1.12, 1.12, plain('#c79f63', rough=0.9, bump=0.02), 0.3)
    shoot('day', 0.4, 1.6, 170)


def needle():
    size = 2.5
    stage(size, size, shadow=False)
    prism([(-0.065, -0.12), (0.065, -0.12), (0.012, 0.7), (-0.012, 0.7)], 0.04, plain('#1f130b', rough=0.35, coat=0.5), 0.01, 0.16)
    ring(0.12, 0, 0.1, brass(), 0.16, bevel=0.03)
    shoot('kim', size, size, 168)


ICONS = {
    'den': [[(-0.3, 0.16), (0.3, 0.16), (0.14, -0.12), (0.14, -0.52), (-0.14, -0.52), (-0.14, -0.12), (-0.3, 0.16)], [(0, 0.34), (0, 0.52)], [(-0.26, 0.32), (-0.38, 0.46)], [(0.26, 0.32), (0.38, 0.46)]],
    'dung': [[(-0.17, 0.32), (-0.17, -0.32)], [(0.17, 0.32), (0.17, -0.32)]],
    'len': [[(0, -0.4), (0, 0.36)], [(-0.3, 0.1), (0, 0.4), (0.3, 0.1)]],
    'xuong': [[(0, 0.4), (0, -0.36)], [(-0.3, -0.1), (0, -0.4), (0.3, -0.1)]],
    'nhin': [[(-0.46, 0.2), (-0.46, 0.44), (-0.22, 0.44)], [(0.46, 0.2), (0.46, 0.44), (0.22, 0.44)], [(0.13 * math.cos(a * math.pi / 8), 0.2 + 0.13 * math.sin(a * math.pi / 8)) for a in range(17)], [(0.3 * math.cos(a * math.pi / 10), -0.42 + 0.34 * math.sin(a * math.pi / 10)) for a in range(11)]],
    'nhanh': [[(-0.36, 0.3), (-0.06, 0), (-0.36, -0.3)], [(0.04, 0.3), (0.34, 0), (0.04, -0.3)]],
}


def round_button(name, radius, face, icon, icon_color, pressed=False, cell=0.8):
    """Nút tròn men trong vành đồng. Nhấn xuống thì mặt men lún vào vành."""
    stage(cell, cell)
    ring(radius, radius * 0.86, 0.13, brass(), 0, bevel=0.02)
    dome(radius * 0.885, 0.035 if pressed else 0.13, plain(face, rough=0.3, coat=0.8), z=0.05)
    top = 0.08 if pressed else 0.165
    if icon in ICONS:
        for line in ICONS[icon]:
            stroke(line, 0.042, 0.03, plain(icon_color, rough=0.4), top, scale=0.36)
    shoot(name, cell, cell, 200)


def hand(scale, color, z, at):
    """Bàn tay xòe: lòng bàn tay và năm ngón bo tròn."""
    skin = plain(color, rough=0.45, coat=0.3)
    fingers = [((-0.2, 0.0), (-0.29, 0.4)), ((-0.07, 0.05), (-0.1, 0.56)), ((0.07, 0.05), (0.09, 0.55)), ((0.2, 0.0), (0.27, 0.42)), ((0.2, -0.3), (0.47, 0.02))]
    for start, end in fingers:
        stroke([start, end], 0.125 * scale, 0.07, skin, z, scale=scale, at=at)
    points = [(x * scale + at[0], (y - 0.2) * scale + at[1]) for x, y in outline(0.54, 0.56, 0.17)]
    prism(points, 0.05, skin, 0.018, z - 0.02)


def poke_rod(scale, color, z, at):
    rod = plain(color, rough=0.45, coat=0.3)
    stroke([(-0.45, -0.45), (0.2, 0.2), (0.26, 0.46)], 0.1 * scale, 0.07, rod, z, scale=scale, at=at)
    stroke([(0.2, 0.2), (0.5, 0.3)], 0.1 * scale, 0.07, rod, z, scale=scale, at=at)


def action(name, face, icon, color, pressed=False):
    """Nút bắt to như trái phao. Chừa phần dưới cho chữ thật."""
    cell, radius = 1.3, 0.52
    stage(cell, cell)
    ring(radius, radius * 0.88, 0.15, plain('#f3e6c8', rough=0.5) if face != '#e2cc98' else brass(), 0, bevel=0.03)
    dome(radius * 0.9, 0.06 if pressed else 0.2, plain(face, rough=0.3, coat=0.8), z=0.05)
    icon(0.34, color, 0.13 if pressed else 0.26, (0, 0.13))
    shoot(name, cell, cell, 200)


def stick_ring():
    stage(1.7, 1.7)
    ring(0.7, 0.6, 0.12, brown('#a87a42', wear=0.5), 0, bevel=0.035)
    for angle in (45, 135, 225, 315):
        radian = math.radians(angle)
        dome(0.03, 0.02, brass(), (0.65 * math.cos(radian), 0.65 * math.sin(radian)), 0.12)
    shoot('can-vanh', 1.7, 1.7, 180)


def boat_pin():
    """Mũi tên cam chỉ hướng về thuyền, nằm trên vành đồng hồ."""
    stage(2.5, 2.5, shadow=False)
    points = [(-0.16, 0.9), (0.16, 0.9), (0, 1.19)]
    prism(points, 0.09, plain('#f04a1c', rough=0.35, coat=0.7), 0.025, 0.36)
    shoot('mui-ten', 2.5, 2.5, 168)


CREAM, READY = '#e2cc98', '#f0561f'
INK, LIGHT = '#2b1c12', '#fff3dc'
ITEMS = {
    'nut-do': lambda: button('nut-do', red),
    'nut-do-nhan': lambda: button('nut-do-nhan', lambda **k: red('#a82a15', **k), True),
    'nut-nau': lambda: button('nut-nau', lambda **k: brown('#7d4c26', **k)),
    'nut-nau-nhan': lambda: button('nut-nau-nhan', lambda **k: brown('#54301a', **k), True),
    'nut-khoa': lambda: button('nut-khoa', lambda **k: brown('#4a4038', **k), True),
    'the-vang': lambda: tag('the-vang', '#f8b91f'),
    'the-vang-nhan': lambda: tag('the-vang-nhan', '#d39a22', True),
    'the-khoa': lambda: tag('the-khoa', '#a99a7c', True),
    'o-chim': lambda: tag('o-chim', '#0c3a46', True),
    'bang-hieu': sign,
    'bang-xanh': lambda: board('bang-xanh', navy, 5.6, 4.6, 4, 130),
    'tu-hang': shop,
    'ke': shelf,
    'giay': sheet,
    'dau-trang': header,
    'dong-ho': lambda: gauge('dong-ho', '#f8ebcb', '#b9a67c'),
    'dong-ho-do': lambda: gauge('dong-ho-do', '#c02c12', '#6d1204'),
    'cung': arc,
    'day': rope_tile,
    'kim': needle,
    'mui-ten': boat_pin,
    'can-vanh': stick_ring,
    'can-num': lambda: round_button('can-num', 0.34, CREAM, '', INK),
    'bat-cho': lambda: action('bat-cho', CREAM, hand, INK),
    'bat': lambda: action('bat', READY, hand, LIGHT),
    'bat-nhan': lambda: action('bat-nhan', '#c43d0f', hand, LIGHT, True),
    'choc': lambda: action('choc', READY, poke_rod, LIGHT),
    'choc-nhan': lambda: action('choc-nhan', '#c43d0f', poke_rod, LIGHT, True),
}
for icon_name in ICONS:
    ITEMS[f'tron-{icon_name}'] = lambda i=icon_name: round_button(f'tron-{i}', 0.32, CREAM, i, INK)
    ITEMS[f'tron-{icon_name}-nhan'] = lambda i=icon_name: round_button(f'tron-{i}-nhan', 0.32, '#f0b52c', i, INK, True)

for item in sys.argv[2:] or ITEMS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ITEMS[item]()
    print('XONG', item, flush=True)
