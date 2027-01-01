"""Đồ nghề chung để dựng nền biển lặp kín trong Blender (bpy), rồi chụp thẳng từ trên xuống làm ảnh bề mặt.

Mặt nền có tám bản sao quanh ô, vật rải sát mép được đặt lại ở mép đối diện, nên hình và bóng kẽ đều liền."""
import os
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

TAU = 2 * np.pi
EDGE = .09  # vật dài nhất khoảng 10 cm


# ---------- nhiễu lặp kín trên ô [0,1)x[0,1), hàng 0 là y = 0 ----------
def value_noise(n, freq, seed):
    grid = np.random.default_rng(seed).random((freq, freq))
    at = (np.arange(n) + .5) / n * freq - .5
    yy, xx = np.meshgrid(at, at, indexing='ij')
    return ndi.map_coordinates(grid, [yy, xx], order=3, mode='grid-wrap').astype(np.float32)


def fbm(n, freq, octaves, seed, gain=.5):
    total, weight, amp = 0, 0, 1
    for k in range(octaves):
        f = freq * 2 ** k
        if f > n:
            break
        total = total + amp * value_noise(n, f, seed + k)
        weight += amp
        amp *= gain
    return total / weight


def pixel_grid(n):
    at = (np.arange(n) + .5) / n
    y, x = np.meshgrid(at, at, indexing='ij')
    return x, y


def worley(x, y, count, seed, k=2):
    """khoảng cách tới k hạt gần nhất (tính theo bề ngang trung bình một ô) và số thứ tự hạt"""
    points = np.random.default_rng(seed).random((count, 2))
    dist, index = cKDTree(points, boxsize=1).query(np.stack([x % 1, y % 1], -1).reshape(-1, 2), k=k, workers=-1)
    return (dist * count ** .5).reshape(*x.shape, k).astype(np.float32), index.reshape(*x.shape, k), points


def warp(field, dx, dy):
    """kéo méo một ô lặp kín, dx dy tính theo phần của ô"""
    n = field.shape[0]
    row, col = np.meshgrid(np.arange(n), np.arange(n), indexing='ij')
    return ndi.map_coordinates(field, [row + dy * n, col + dx * n], order=1, mode='grid-wrap')


def relief(height, sigma):
    """chỗ nhô (+) và chỗ lõm (-) so với xung quanh, độ lệch chuẩn bằng 1"""
    rise = height - ndi.gaussian_filter(height, sigma, mode='wrap')
    return rise / rise.std()


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def lin(hexa):
    c = np.array([int(hexa[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4).astype(np.float32)


def mix(a, b, t):
    t = np.asarray(t, np.float32)[..., None]
    return a * (1 - t) + b * t


def sample(field, x, y):
    """đọc ô lặp kín ở toạ độ 0..1"""
    n = field.shape[0]
    return ndi.map_coordinates(field, [np.atleast_1d(y) % 1 * n - .5, np.atleast_1d(x) % 1 * n - .5], order=1, mode='grid-wrap')


# ---------- lưới ----------
def make_mesh(name, verts, faces, smooth=True):
    verts = np.asarray(verts, np.float32)
    faces = np.asarray(faces, np.int32)
    size = faces.shape[1]
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set('co', verts.ravel())
    mesh.loops.add(faces.size)
    mesh.loops.foreach_set('vertex_index', faces.ravel())
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set('loop_start', np.arange(0, faces.size, size))
    mesh.polygons.foreach_set('use_smooth', np.full(len(faces), smooth))
    mesh.update(calc_edges=True)
    return mesh


def height_mesh(height, length, n):
    """mặt cao thấp của cả ô; mép phải trùng khít mép trái của ô kế bên"""
    at = np.arange(n + 1) / n
    y, x = np.meshgrid(at, at, indexing='ij')
    z = sample(height, x.ravel(), y.ravel())
    i = np.arange(n * (n + 1)).reshape(n, n + 1)[:, :-1].ravel()
    mesh = make_mesh('nen', np.stack([x.ravel() * length, y.ravel() * length, z], -1), np.stack([i, i + 1, i + n + 2, i + n + 1], -1))
    uv = mesh.uv_layers.new(name='UVMap')
    loops = np.zeros(len(mesh.loops), np.int32)
    mesh.loops.foreach_get('vertex_index', loops)
    uv.data.foreach_set('uv', np.stack([x.ravel()[loops], y.ravel()[loops]], -1).astype(np.float32).ravel())
    return mesh


def tube(path, radii, sides=10, lumps=None):
    """ống dọc theo đường path, hai đầu khép; lumps(góc, dọc) nhân vào bán kính"""
    path = np.asarray(path, float)
    tangent = np.gradient(path, axis=0)
    tangent /= np.linalg.norm(tangent, axis=1, keepdims=True)
    side = np.cross(tangent, (.13, .21, 1))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    up = np.cross(side, tangent)
    a = np.arange(sides) / sides * TAU
    r = np.asarray(radii, float)[:, None] * np.ones(sides)
    if lumps is not None:
        r = r * lumps(a[None], np.linspace(0, 1, len(path))[:, None])
    ring = path[:, None] + r[..., None] * (np.cos(a)[None, :, None] * side[:, None] + np.sin(a)[None, :, None] * up[:, None])
    verts = np.concatenate([ring.reshape(-1, 3), path[:1], path[-1:]])
    rows = len(path)
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(sides), indexing='ij')
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % sides
    quads = np.stack([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1)
    j = np.arange(sides)
    k = (j + 1) % sides
    low, high, base = rows * sides, rows * sides + 1, (rows - 1) * sides
    tris = np.concatenate([np.stack([np.full(sides, low), k, j], -1), np.stack([np.full(sides, high), base + j, base + k], -1)])
    return verts, np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]], tris])


def join(parts):
    verts, faces, base = [], [], 0
    for v, f in parts:
        verts.append(v)
        faces.append(f + base)
        base += len(v)
    return np.concatenate(verts), np.concatenate(faces)


def blob(subdivisions, seed, rough=.25, scale=(1, 1, 1), freq=1.6):
    """viên sỏi méo"""
    import bmesh
    from mathutils import noise
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1)
    shift = Vector((seed * 3.7, seed * 1.3, seed * 7.1))
    for v in bm.verts:
        d = v.co.normalized()
        v.co = d * (1 + rough * (noise.fractal(d * freq + shift, .9, 2, 4)))
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    verts = np.array([v.co[:] for v in bm.verts])
    bm.verts.index_update()
    faces = np.array([[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    return verts, faces


# ---------- vật liệu ----------
def image(name, array, color):
    n = array.shape[0]
    img = bpy.data.images.new(name, n, n, float_buffer=True, is_data=True)
    rgba = np.ones((n, n, 4), np.float32)
    rgba[..., :3] = array if array.ndim == 3 else array[..., None]
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def new_material(name):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    out, bsdf = tree.nodes.new('ShaderNodeOutputMaterial'), tree.nodes.new('ShaderNodeBsdfDiffuse')
    rough = tree.nodes.new('ShaderNodeOutputAOV')
    rough.aov_name = 'nham'
    tree.links.new(bsdf.outputs[0], out.inputs[0])
    return material, tree, bsdf, rough


def ground_material(color, rough, micro, micro_depth):
    material, tree, bsdf, aov = new_material('nen')
    links = tree.links

    def read(name, array):
        node = tree.nodes.new('ShaderNodeTexImage')
        node.image = image(name, array, False)
        node.extension = 'REPEAT'
        return node.outputs[0]
    links.new(read('mau', color), bsdf.inputs['Color'])
    links.new(read('nham', rough), aov.inputs['Value'])
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = micro_depth
    links.new(read('min', micro), bump.inputs['Height'])
    links.new(bump.outputs[0], bsdf.inputs['Normal'])
    return material


def piece_material(name, rough, freq, grain=.25, bump_depth=.0006, cells=0.):
    """vật rải: màu lấy từ từng vật (object color), lốm đốm theo nhiễu của Blender; cells > 0 thì có lỗ san hô"""
    material, tree, bsdf, aov = new_material(name)
    links, nodes = tree.links, tree.nodes
    info, coords = nodes.new('ShaderNodeObjectInfo'), nodes.new('ShaderNodeTexCoord')
    spots = nodes.new('ShaderNodeTexNoise')
    spots.inputs['Scale'].default_value = freq
    spots.inputs['Detail'].default_value = 5
    links.new(coords.outputs['Object'], spots.inputs['Vector'])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value, span.inputs['From Max'].default_value = .3, .7
    span.inputs['To Min'].default_value, span.inputs['To Max'].default_value = 1 - grain * 1.6, 1 + grain
    links.new(spots.outputs[0], span.inputs[0])
    height = spots.outputs[0]
    tint = span.outputs[0]
    if cells > 0:
        pores = nodes.new('ShaderNodeTexVoronoi')
        pores.inputs['Scale'].default_value = cells
        links.new(coords.outputs['Object'], pores.inputs['Vector'])
        hole = nodes.new('ShaderNodeMapRange')
        hole.inputs['From Min'].default_value, hole.inputs['From Max'].default_value = .12, .42
        links.new(pores.outputs['Distance'], hole.inputs[0])
        ring = nodes.new('ShaderNodeMath')
        ring.operation = 'MULTIPLY_ADD'
        ring.inputs[1].default_value, ring.inputs[2].default_value = .45, .62
        links.new(hole.outputs[0], ring.inputs[0])
        shade = nodes.new('ShaderNodeMath')
        shade.operation = 'MULTIPLY'
        links.new(ring.outputs[0], shade.inputs[0])
        links.new(tint, shade.inputs[1])
        tint, height = shade.outputs[0], hole.outputs[0]
    scale = nodes.new('ShaderNodeVectorMath')
    scale.operation = 'SCALE'
    links.new(info.outputs['Color'], scale.inputs[0])
    links.new(tint, scale.inputs['Scale'])
    links.new(scale.outputs[0], bsdf.inputs['Color'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = bump_depth
    links.new(height, bump.inputs['Height'])
    links.new(bump.outputs[0], bsdf.inputs['Normal'])
    aov.inputs['Value'].default_value = rough
    return material


# ---------- cảnh và chụp ----------
class Tile:
    def __init__(self, name, length):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name, self.length = name, length
        self.scene = bpy.context.scene

    def ground(self, height, cells, color, rough, micro, micro_depth):
        mesh = height_mesh(height, self.length, cells)
        mesh.materials.append(ground_material(color, rough, micro, micro_depth))
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                self.link(mesh, Matrix.Translation((i * self.length, j * self.length, 0)), (1, 1, 1))

    def link(self, mesh, matrix, color):
        obj = bpy.data.objects.new(mesh.name, mesh)
        obj.matrix_world = matrix
        obj.color = (*[float(c) for c in color], 1)
        self.scene.collection.objects.link(obj)

    def put(self, mesh, x, y, z, rotation, scale, color):
        """x, y theo 0..1 của ô; vật sát mép được đặt thêm ở mép đối diện cho liền"""
        turn = rotation if isinstance(rotation, Matrix) else Euler(rotation).to_matrix()
        size = scale if hasattr(scale, '__len__') else (scale,) * 3
        margin = EDGE / self.length
        for i in (-1, 0, 1):
            for j in (-1, 0, 1):
                px, py = x % 1 + i, y % 1 + j
                if -margin < px < 1 + margin and -margin < py < 1 + margin:
                    place = Vector((px * self.length, py * self.length, z))
                    self.link(mesh, Matrix.LocRotScale(place, turn.to_quaternion(), Vector(size)), color)

    def render(self, size, samples, ao_distance, folder):
        scene, half = self.scene, self.length / 2
        camera = bpy.data.objects.new('may_chup', bpy.data.cameras.new('may_chup'))
        camera.data.type, camera.data.ortho_scale = 'ORTHO', self.length
        camera.location = (half, half, 5)
        scene.collection.objects.link(camera)
        scene.camera = camera
        world = bpy.data.worlds.new('troi')
        scene.world = world
        world.light_settings.distance = ao_distance
        render, cycles = scene.render, scene.cycles
        render.engine = 'CYCLES'
        cycles.device, cycles.samples = 'CPU', samples
        cycles.use_adaptive_sampling = cycles.use_denoising = False
        cycles.max_bounces = 0
        cycles.pixel_filter_type, cycles.filter_width = 'GAUSSIAN', 1.3
        render.resolution_x = render.resolution_y = size
        render.resolution_percentage = 100
        layer = scene.view_layers[0]
        layer.use_pass_diffuse_color = layer.use_pass_normal = layer.use_pass_position = layer.use_pass_ambient_occlusion = True
        aov = layer.aovs.add()
        aov.name, aov.type = 'nham', 'VALUE'
        settings = render.image_settings
        if hasattr(settings, 'media_type'):
            settings.media_type = 'MULTI_LAYER_IMAGE'
        settings.file_format, settings.color_depth = 'OPEN_EXR_MULTILAYER', '32'
        path = os.path.join(folder, f'{self.name}.exr')
        render.filepath = path
        bpy.ops.render.render(write_still=True)
        return path


def read_passes(path):
    import OpenEXR
    found = {}
    with OpenEXR.File(path, separate_channels=True) as file:
        for part in file.parts:
            for name, channel in part.channels.items():
                found['.'.join(name.split('.')[-2:])] = np.array(channel.pixels)
    return found


def match(field, mean, spread):
    return np.clip((field - field.mean()) / field.std() * spread + mean, 0, 1)
