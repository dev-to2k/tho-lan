"""Vân đá vôi rỗ lặp được cho lớp nhìn gần của rạn (src/hero/closeup.ts).
Chạy: python3 tools/hero/rock_grain.py <thư mục ra>   -> darnet_color.webp, darnet_normal.webp
Độ cao nấu bằng nút nhiễu 4 chiều của Blender, cuộn hai chiều ảnh thành hai vòng tròn nên mép trái khớp mép phải."""
import math
import sys
import tempfile

import bpy
import numpy as np
from PIL import Image

OUT = sys.argv[1]
SIZE = 1024
RENDER = SIZE * 2


def wheel(tree, cells):
    """Toạ độ 4 chiều: đi hết ảnh là đi hết một vòng dài bằng số ô"""
    uv = tree.nodes.new('ShaderNodeSeparateXYZ')
    tree.links.new(tree.nodes['UV'].outputs['UV'], uv.inputs[0])
    radius = cells / (2 * math.pi)
    ends = []
    for axis in (0, 1):
        for trig in ('COSINE', 'SINE'):
            turn = tree.nodes.new('ShaderNodeMath')
            turn.operation = 'MULTIPLY'
            turn.inputs[1].default_value = 2 * math.pi
            tree.links.new(uv.outputs[axis], turn.inputs[0])
            wave = tree.nodes.new('ShaderNodeMath')
            wave.operation = trig
            tree.links.new(turn.outputs[0], wave.inputs[0])
            grow = tree.nodes.new('ShaderNodeMath')
            grow.operation = 'MULTIPLY'
            grow.inputs[1].default_value = radius
            tree.links.new(wave.outputs[0], grow.inputs[0])
            ends.append(grow.outputs[0])
    point = tree.nodes.new('ShaderNodeCombineXYZ')
    for i in range(3):
        tree.links.new(ends[i], point.inputs[i])
    return point.outputs[0], ends[3]


def field(kind, cells, detail=0.0, feature='F1'):
    """Chụp thẳng một lớp nhiễu ra mảng số"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    bpy.ops.mesh.primitive_plane_add(size=1)
    mat = bpy.data.materials.new('m')
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    tree.nodes.new('ShaderNodeTexCoord').name = 'UV'
    point, last = wheel(tree, cells)
    if kind == 'noise':
        node = tree.nodes.new('ShaderNodeTexNoise')
        node.inputs['Detail'].default_value = detail
    else:
        node = tree.nodes.new('ShaderNodeTexVoronoi')
        node.feature = feature
    dims = 'noise_dimensions' if kind == 'noise' else 'voronoi_dimensions'
    setattr(node, dims, '4D')
    node.inputs['Scale'].default_value = 1
    tree.links.new(point, node.inputs['Vector'])
    tree.links.new(last, node.inputs['W'])
    glow = tree.nodes.new('ShaderNodeEmission')
    tree.links.new(node.outputs['Fac' if kind == 'noise' else 'Distance'], glow.inputs['Color'])
    end = tree.nodes.new('ShaderNodeOutputMaterial')
    tree.links.new(glow.outputs[0], end.inputs['Surface'])
    bpy.context.object.data.materials.append(mat)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 1
    cam.location.z = 1
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    scene.cycles.use_denoising = False
    scene.cycles.filter_width = 0.01
    scene.render.resolution_x = scene.render.resolution_y = RENDER
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    with tempfile.TemporaryDirectory() as folder:
        scene.render.filepath = folder + '/f.exr'
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(folder + '/f.exr')
        pixels = np.empty(RENDER * RENDER * 4, np.float32)
        image.pixels.foreach_get(pixels)
    return pixels.reshape(RENDER, RENDER, 4)[::-1, :, 0].astype(np.float64)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(x, sigma):
    """Làm mờ vòng quanh mép để ảnh vẫn lặp được"""
    f = np.fft.fftfreq(RENDER)
    low = np.exp(-2 * (np.pi * sigma) ** 2 * (f[:, None] ** 2 + f[None, :] ** 2))
    return np.fft.ifft2(np.fft.fft2(x) * low).real


lumps = field('noise', 7, 5)
patches = field('noise', 5, 2)
worn = field('noise', 26, 6)
grit = field('noise', 120, 3)
pits = field('voronoi', 22)
pores = field('voronoi', 62)
crack = field('voronoi', 5, feature='DISTANCE_TO_EDGE')

rows, cols = np.indices((RENDER, RENDER))


def bend(layer, *pushes):
    """Xô lệch một lớp theo các lớp nhiễu khác, để lỗ không tròn vo và vết nứt không thẳng băng"""
    down, right = rows.astype(float), cols.astype(float)
    for noise, far in pushes:
        down += (noise - 0.5) * far
        right += (np.roll(noise, (RENDER // 3, RENDER // 5), (0, 1)) - 0.5) * far
    return layer[np.rint(down).astype(int) % RENDER, np.rint(right).astype(int) % RENDER]


pits = bend(pits, (worn, 190), (grit, 36))
pores = bend(pores, (worn, 110), (grit, 26))
crack = bend(crack, (lumps, 900), (worn, 260))
crowd = step(0.44, 0.58, patches)
# ngưỡng theo phần trăm, vì lát cắt của ô 4 chiều không có cỡ cố định
dig = lambda cells, share, soft: 1 - step(np.quantile(cells, share * soft), np.quantile(cells, share), cells)
pits = dig(pits, 0.3, 0.1) * (0.25 + 0.75 * crowd)
pores = dig(pores, 0.26, 0.1) * (1 - 0.65 * crowd)
crack = (1 - step(0.0, 0.03, crack)) * step(0.5, 0.64, np.roll(lumps, RENDER // 2, 0))
ridge = 1 - np.abs(worn * 2 - 1)

# đơn vị: điểm ảnh
height = lumps * 190 + worn * 62 + ridge * 16 + grit * 12 - pits * 34 - pores * 12 - crack * 22
height = height - blur(height, 190)
dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2
dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2
normal = np.dstack([-dx, dy, np.ones_like(dx) * 1.3])

# hốc tối, gờ sáng ở bốn cỡ: mắt nhận ra đá rỗ nhờ chỗ này nhiều hơn nhờ màu
cavity = sum(weight * np.tanh((height - blur(height, size)) / size * 1.5) for size, weight in ((3, 0.14), (8, 0.24), (24, 0.3), (70, 0.26)))
tone = 0.44 * np.exp(cavity * 1.5) * (1 - 0.3 * pits) * (1 - 0.25 * pores) * (1 - 0.45 * crack) * (0.86 + 0.28 * grit)
green, rosy = step(0.5, 0.66, blur(worn, 5)) * 0.5, step(0.42, 0.3, patches) * 0.35
color = tone[..., None] * (1 + green[..., None] * (np.array([0.86, 0.95, 0.62]) - 1)) * (1 + rosy[..., None] * (np.array([1.1, 0.84, 0.9]) - 1))

half = lambda x: x.reshape(SIZE, 2, SIZE, 2, 3).mean((1, 3))
normal = half(normal / np.linalg.norm(normal, axis=2, keepdims=True))
normal /= np.linalg.norm(normal, axis=2, keepdims=True)
save = lambda x, name, quality: Image.fromarray((np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=quality, method=6)
save(half(color), 'darnet_color', 82)
save(normal * 0.5 + 0.5, 'darnet_normal', 84)
