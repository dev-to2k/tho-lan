"""Khóm cỏ biển (Enhalus, Thalassia): dựng sáu lá chi tiết trong Blender, chụp thành một tấm ảnh lá, rồi ghép khóm ba mức LOD.

Chạy: python grass.py <file glb ra> <ảnh xem thử ra> [thư mục nháp]"""
import os
import sys
from lib import *
from PIL import Image

sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../diver/src'))
from bakelib import GLB, img, srgb, webp

LEAF_W, LEAF_L = .014, .42  # mét, một ô lá trong tấm ảnh
ATLAS = 512
SHOT_W, SHOT_H = ATLAS * 2, ATLAS * 10  # chụp gần đúng tỉ lệ thật rồi thu lại, khử răng cưa luôn
VEINS = 9

# già: phần ngọn ngả nâu; bám: rong và vôi; ngọn: kiểu đầu lá; cắn: số vết cá gặm
LEAVES = [
    dict(old=.35, foul=.5, tip='tron', bites=2, green=('717c40', 'a0a55e')),
    dict(old=.55, foul=1.3, tip='mon', bites=3, green=('777844', 'a09a5b')),
    dict(old=.08, foul=.12, tip='tron', bites=0, green=('7a8a48', 'a9b268')),
    dict(old=.95, foul=.9, tip='mon', bites=4, green=('8a7d48', 'ad9c60')),
    dict(old=.3, foul=.7, tip='cut', bites=3, green=('68773f', '95a05c')),
    dict(old=.6, foul=.8, tip='xien', bites=5, green=('79814a', 'a8ab66')),
]


# ---------- sáu lá chi tiết ----------
def tip_line(kind, u, rng):
    """độ dài lá theo bề ngang, 1 là hết ô"""
    ragged = np.interp(u, np.linspace(-1, 1, 15), rng.random(15))
    if kind == 'tron':
        return .992 - .035 * (1 - np.sqrt(np.clip(1 - u ** 2, 0, 1))) - .002 * ragged
    if kind == 'cut':
        return .975 - .022 * ragged - .012 * u
    if kind == 'xien':
        return .965 + .025 * u - .012 * ragged - .03 * np.abs(u) ** 4
    return .985 - .05 * np.abs(u) ** 2.5 - .03 * ragged ** 2


def leaf(index, spec):
    """phiến lá: gân nổi thật, mép dày, vết cắn cắt thật; trả về lưới, hàm đọc độ cao và độ dài ngọn"""
    rng = np.random.default_rng(50 + index)
    rows, cols = 1500, 61
    t, u = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, cols), indexing='ij')
    streak = sample(fbm(512, 8, 4, 100 + index), t * .35, u * .32 + .5).reshape(t.shape)
    blotch = sample(fbm(512, 10, 5, 200 + index), t * 2.2, u * .09 + .5).reshape(t.shape)
    grain = sample(fbm(512, 64, 3, 300 + index), t * 4, u * .14 + .5).reshape(t.shape)
    vein = np.cos(u * np.pi * VEINS) * .5 + .5
    rim = step(.86, .98, np.abs(u))
    middle = np.exp(-(u / .07) ** 2)
    z = .00016 * vein + .00022 * rim + .0002 * middle + .0006 * u ** 2 + .00012 * grain

    color = mix(lin(spec['green'][0]), lin(spec['green'][1]), step(.3, .7, streak))
    color *= (1 + .28 * (vein - .5) + .16 * middle + .3 * (grain - .5))[..., None]
    color = mix(color, lin('4c4f27'), .45 * rim)
    worn = step(1.02 - .75 * spec['old'], 1.1 - .2 * spec['old'], t + .5 * (blotch - .5) + .25 * (streak - .5) + .05 * np.abs(u))
    color = mix(color, mix(lin('b09c60'), lin('806440'), step(.35, .7, grain * .5 + blotch * .5)), .9 * worn)
    film = step(.52, .68, blotch * .6 + grain * .4 + .16 * (t - .6)) * step(.15, .6, t) * min(spec['foul'], 1)
    color = mix(color, lin('a69a70'), .55 * film)
    end = tip_line(spec['tip'], u[0], rng)
    frayed = step(.05, .0, end - t + .03 * (blotch - .5))
    color = mix(color, lin('5b442a'), .8 * frayed * min(1, .35 + spec['old']))
    color = mix(color, lin('c9c795'), .85 * step(.16, .02, t + .08 * (streak - .5)))
    rough = .46 + .1 * (1 - vein) + .25 * film + .2 * worn

    keep = t <= end
    for _ in range(spec['bites']):
        side, at, deep, long = rng.choice((-1, 1)), rng.uniform(.3, .95), rng.uniform(.2, .55), rng.uniform(.004, .012)
        keep &= ((u - side) / deep) ** 2 + ((t - at) / long) ** 2 > 1 + .5 * (grain - .5)
    i = np.arange(rows * cols).reshape(rows, cols)
    quads = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1)
    whole = keep[:-1, :-1] & keep[:-1, 1:] & keep[1:, 1:] & keep[1:, :-1]
    verts = np.stack([u * LEAF_W / 2, t * LEAF_L, z], -1).reshape(-1, 3)
    return verts, quads[whole], color.reshape(-1, 3), rough.ravel(), keep


def fouling(index, spec, keep):
    """vôi bám thành mảng, giun ống trắng, túm rong nâu; dày dần lên ngọn"""
    rng = np.random.default_rng(80 + index)
    parts, tints = [], []
    patchy = fbm(256, 12, 3, 400 + index)

    def put(part, tint):
        parts.append(part)
        tints.append(np.tile(lin(tint) * rng.uniform(.8, 1.15), (len(part[0]), 1)))

    def spot(power):
        while True:
            t, u = .2 + .8 * rng.random() ** (1 / power), rng.uniform(-.92, .92)
            # bám thành đám: chỗ nào nhiễu thấp thì để trống
            if patchy[int(t * 255), int((u + 1) * 20)] > rng.uniform(.35, .6) and keep[int(t * (keep.shape[0] - 1)), int((u + 1) / 2 * (keep.shape[1] - 1))]:
                return np.array([u * LEAF_W / 2, t * LEAF_L, .0006 * u * u + .00015])

    for _ in range(int(95 * spec['foul'])):
        size = min(rng.lognormal(-.35, .6) * .0008, .0019)
        verts, faces = blob(2, rng.integers(999), .5, (size, size * rng.uniform(1, 2.6), size * .22))
        put((verts + spot(2.2), faces), rng.choice(['bdb49a', 'a89a8a', '9a8474', 'cfc8b4', '8f8a66']))
    for _ in range(int(14 * spec['foul'])):
        a = np.linspace(0, TAU * 1.6, 18)
        ring = np.linspace(.00025, .0007, 18)
        path = np.stack([np.cos(a) * ring, np.sin(a) * ring, np.full(18, .0001)], -1)
        verts, faces = tube(path, np.linspace(.00012, .00022, 18), 6)
        put((verts + spot(1.6), faces), 'd3ccb8')
    for _ in range(int(40 * spec['foul'])):
        root, lean = spot(2.8), rng.uniform(-.5, .5)
        for _ in range(7):
            s = np.linspace(0, 1, 6)[:, None]
            way = np.array([np.sin(lean + rng.normal(0, .35)), 1, .12]) * rng.uniform(.002, .007)
            path = root + s * way + np.sin(s * 5 + rng.uniform(0, 6)) * np.array([.0003, 0, .0002])
            put(tube(path, np.linspace(.00014, .00004, 6), 5), rng.choice(['6a5a35', '7b6a42', '56542e']))
    return *join(parts), np.concatenate(tints)


def painted(name, verts, faces, color, rough):
    mesh = make_mesh(name, verts, faces)
    tint = mesh.attributes.new('mau', 'FLOAT_COLOR', 'POINT')
    tint.data.foreach_set('color', np.concatenate([np.clip(color, 0, 1), np.broadcast_to(rough, len(color))[:, None]], -1).astype(np.float32).ravel())
    return mesh


def leaf_material():
    material, tree, bsdf, rough = new_material('la')
    read = tree.nodes.new('ShaderNodeAttribute')
    read.attribute_name = 'mau'
    tree.links.new(read.outputs['Color'], bsdf.inputs['Color'])
    tree.links.new(read.outputs['Alpha'], rough.inputs['Value'])
    return material


def shoot_leaves(folder):
    """chụp thẳng từ trên xuống sáu lá nằm cạnh nhau"""
    tile = Tile('la_co', LEAF_L)
    material = leaf_material()
    for k, spec in enumerate(LEAVES):
        verts, faces, color, rough, keep = leaf(k, spec)
        for mesh in (painted(f'la_{k}', verts, faces, color, rough), painted(f'bam_{k}', *fouling(k, spec, keep), .85)):
            mesh.materials.append(material)
            tile.link(mesh, Matrix.Translation(((k + .5) * LEAF_W, 0, 0)), (1, 1, 1))
    scene = tile.scene
    camera = bpy.data.objects.new('may_chup', bpy.data.cameras.new('may_chup'))
    camera.data.type, camera.data.ortho_scale = 'ORTHO', LEAF_L
    camera.location = (LEAF_W * len(LEAVES) / 2, LEAF_L / 2, 1)
    scene.collection.objects.link(camera)
    scene.camera = camera
    world = scene.world = bpy.data.worlds.new('troi')
    world.light_settings.distance = .0025
    render, cycles, layer = scene.render, scene.cycles, scene.view_layers[0]
    render.engine, render.film_transparent = 'CYCLES', True
    render.threads_mode, render.threads = 'FIXED', 2
    cycles.samples, cycles.max_bounces = 8, 0
    cycles.use_adaptive_sampling = cycles.use_denoising = False
    render.resolution_x, render.resolution_y = SHOT_W, SHOT_H
    render.pixel_aspect_x = LEAF_W * len(LEAVES) / SHOT_W / (LEAF_L / SHOT_H)
    layer.use_pass_diffuse_color = layer.use_pass_normal = layer.use_pass_ambient_occlusion = True
    aov = layer.aovs.add()
    aov.name, aov.type = 'nham', 'VALUE'
    settings = render.image_settings
    if hasattr(settings, 'media_type'):
        settings.media_type = 'MULTI_LAYER_IMAGE'
    settings.file_format, settings.color_depth = 'OPEN_EXR_MULTILAYER', '32'
    render.filepath = os.path.join(folder, 'la_co.exr')
    bpy.ops.render.render(write_still=True)
    return read_passes(render.filepath)


def shrink(field, size):
    h, w = field.shape[:2]
    return field.reshape(size[1], h // size[1], size[0], w // size[0], -1).mean((1, 3))


def leaf_images(passes):
    """màu + alpha, normal, ORM; điểm trống được lấp bằng màu lá gần nhất cho khỏi viền đen"""
    def find(short, full, channel):
        return next(v for k, v in passes.items() if k.startswith((short + '.', full + '.')) and k.endswith(channel))

    cover = find('Combined', 'Combined', 'A')

    def read(short, full, channels, size):
        field = np.stack([find(short, full, c) for c in channels], -1)
        alpha = shrink(cover, size)
        gap = alpha[..., 0] < .3
        near = ndi.distance_transform_edt(gap, sampling=(size[0] / size[1] * 5, 1), return_indices=True)[1]
        return (shrink(field, size) / np.maximum(alpha, 1e-4))[tuple(near)], alpha

    color, alpha = read('DiffCol', 'Diffuse Color', 'RGB', (ATLAS, ATLAS))
    normal, _ = read('Normal', 'Normal', 'XYZ', (ATLAS, ATLAS // 2))
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    small = (ATLAS // 2, ATLAS // 2)
    shade, _ = read('AO', 'Ambient Occlusion', ('',), small)
    rough, _ = read('nham', 'nham', ('',), small)
    orm = np.concatenate([np.clip(shade, .35, 1), np.clip(rough, .35, .95), np.zeros_like(rough)], -1)
    return [img(a) for a in (np.concatenate([srgb(color), alpha], -1), normal * .5 + .5, orm)]


# ---------- khóm lá ----------
def grow_tuft(seed=7):
    """các chồi 3-5 lá xoè hai bên, rải trong vòng 24 cm; mỗi lá là một đường cong dài theo mét"""
    rng = np.random.default_rng(seed)
    blades = []
    for shoot, count in enumerate([5, 4, 4, 4, 4, 4, 3]):
        angle, away = shoot * 2.4 + rng.uniform(-.3, .3), .2 * np.sqrt((shoot + .35) / 7)
        root = np.array([np.cos(angle) * away, 0, np.sin(angle) * away])
        plane = rng.uniform(0, TAU)
        for k in range(count):
            heading = plane + np.pi * (k % 2) + rng.normal(0, .35)
            inner = 1 - k / count  # lá trong non, dài và đứng hơn lá ngoài
            length = (.27 + .25 * inner + rng.uniform(-.06, .05)) * (.5 if rng.random() < .14 else 1)
            lean, bend = rng.uniform(.02, .12) + .2 * (1 - inner), rng.uniform(.4, 1.5)
            fold = rng.uniform(.5, .72) if len(blades) % 9 == 4 else None
            s = np.linspace(0, 1, 101)
            tilt = lean + bend * s ** 1.3 + rng.uniform(-.12, .12) * np.sin(s * 4)
            if fold:
                tilt = tilt + step(fold - .01, fold + .01, s) * rng.uniform(1.2, 1.7)
            ahead = np.array([np.cos(heading), 0, np.sin(heading)])
            tangent = np.sin(tilt)[:, None] * ahead + np.cos(tilt)[:, None] * np.array([0, 1, 0])
            path = np.concatenate([np.zeros((1, 3)), np.cumsum(tangent[:-1], 0) * length / 100])
            path += root + ahead * .006
            turn = rng.uniform(-.25, .25) + rng.uniform(-.8, .8) * s
            flat = np.array([-np.sin(heading), 0, np.cos(heading)])
            side = np.cos(turn)[:, None] * flat + np.sin(turn)[:, None] * np.cross(tangent, flat)
            kind = rng.choice([0, 2, 4]) if inner > .9 else rng.choice([0, 1, 3, 4, 5])
            tone = rng.uniform(.82, 1.12) * np.array([1 + rng.uniform(-.06, .08), 1, 1 + rng.uniform(-.1, .05)])
            blades.append(dict(rank=k, path=path, side=side, tangent=tangent, fold=fold, kind=kind, tone=tone, width=rng.uniform(.0095, .0155)))
    return blades


def rings(blade, segments):
    """chỗ cắt ngang lá; lá gãy luôn giữ một vòng ở nếp gãy"""
    if segments < 2 or not blade['fold']:
        return np.linspace(0, 1, segments + 1)
    low = max(1, round(segments * blade['fold'])) if segments > 2 else 1
    return np.concatenate([np.linspace(0, blade['fold'], low + 1), np.linspace(blade['fold'], 1, segments - low + 1)[1:]])


def tuft_mesh(blades, plan, widen, top):
    """plan: (lá thứ mấy, số đoạn); trả về các mảng đỉnh và tam giác"""
    out = dict(P=[], N=[], UV=[], C=[], S=[])
    faces, base = [], 0
    for index, segments in plan:
        b = blades[index]
        s = rings(b, segments)
        at = np.round(s * 100).astype(int)
        path, side, tangent = b['path'][at], b['side'][at], b['tangent'][at]
        half = b['width'] * widen / 2 * np.interp(s, [0, .2, .7, 1], [.62, 1, 1, .82])
        front = np.cross(side, tangent)
        front *= np.sign(front[len(s) // 2, 1] or 1)
        for edge in (-1, 1):
            p = path + edge * half[:, None] * side
            p[0, 1] = 0
            out['P'].append(p)
            normal = np.array([0, .85, 0]) + .5 * front
            out['N'].append(normal / np.linalg.norm(normal, axis=1, keepdims=True))
            out['UV'].append(np.stack([(b['kind'] + .5 + edge * .47) / len(LEAVES) * np.ones(len(s)), s * .998], -1))
            out['C'].append(b['tone'] * (.74 + .26 * step(0, .14, p[:, 1]))[:, None])
            out['S'].append(np.clip(p[:, 1] / top, 0, 1))
        n = len(s)
        i = base + np.arange(n - 1)
        quad = np.stack([i, i + n, i + n + 1, i, i + n + 1, i + 1], -1).reshape(-1, 3)
        # mặt trước của tam giác trùng phía pháp tuyến
        p = np.concatenate(out['P'][-2:])
        a, c, d = p[quad[0] - base]
        if np.dot(np.cross(c - a, d - a), front[0]) < 0:
            quad = quad[:, ::-1]
        faces.append(quad)
        base += 2 * n
    return {k: np.concatenate(v) for k, v in out.items()}, np.concatenate(faces)


def tuft_levels():
    blades = grow_tuft()
    top = max(b['path'][:, 1].max() for b in blades)
    # bậc xa là tập con của bậc gần, lấy lá trong trước để dáng khóm không nhảy khi đổi
    order = sorted(range(len(blades)), key=lambda i: blades[i]['rank'])
    near = [(i, 5 if blades[i]['fold'] else 4) for i in order]
    middle = [(i, 3) for i in order[:16]]
    far = [(i, 2 if k < 2 else 1) for k, i in enumerate(order[:10])]
    return [tuft_mesh(blades, plan, widen, top) for plan, widen in ((near, 1), (middle, 1.5), (far, 2.8))]


def write_glb(path, images, levels):
    glb = GLB('tho-lan tools/ground grass.py')
    color, normal, orm = [glb.tex(webp(im, q)) for im, q in zip(images, (84, 80, 65))]
    glb.j['materials'] = [dict(
        name='co_bien', doubleSided=True, alphaMode='MASK', alphaCutoff=.4,
        pbrMetallicRoughness=dict(baseColorTexture=dict(index=color), metallicRoughnessTexture=dict(index=orm), metallicFactor=0),
        normalTexture=dict(index=normal), occlusionTexture=dict(index=orm))]
    for k, (data, faces) in enumerate(levels):
        name = f'grass_lod{k}' if k else 'grass'
        prim = glb.prim(data['P'], data['N'], data['UV'], faces, 0)
        tone = np.concatenate([np.clip(data['C'] * 205, 0, 255), np.full((len(data['C']), 1), 255)], -1).astype(np.uint8)
        prim['attributes'] |= dict(COLOR_0=glb.acc(tone, 'VEC4', 34962, norm=True), _SWAY=glb.acc(data['S'].astype('f'), 'SCALAR', 34962))
        glb.j['meshes'].append(dict(name=name, primitives=[prim]))
        glb.j['nodes'].append(dict(name=name, mesh=k))
        glb.j['scenes'][0]['nodes'].append(k)
    glb.save(path)


# ---------- xem thử: đọc lại chính file GLB ----------
def let_light_through(material):
    """lá mỏng cho nắng xuyên qua, giống phần translucency của shader trong game"""
    tree = material.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    target = bsdf.outputs[0].links[0].to_socket
    thin, both = tree.nodes.new('ShaderNodeBsdfTranslucent'), tree.nodes.new('ShaderNodeMixShader')
    both.inputs[0].default_value = .4
    tree.links.new(bsdf.inputs['Base Color'].links[0].from_socket, thin.inputs['Color'])
    clear, cut = tree.nodes.new('ShaderNodeBsdfTransparent'), tree.nodes.new('ShaderNodeMixShader')
    tree.links.new(bsdf.inputs['Alpha'].links[0].from_socket, cut.inputs[0])
    tree.links.new(clear.outputs[0], cut.inputs[1])
    tree.links.new(thin.outputs[0], cut.inputs[2])
    tree.links.new(bsdf.outputs[0], both.inputs[1])
    tree.links.new(cut.outputs[0], both.inputs[2])
    tree.links.new(both.outputs[0], target)


def preview(glb, picture, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    scene = bpy.context.scene
    let_light_through(bpy.data.materials['co_bien'])
    nodes = [bpy.data.objects[n] for n in ('grass', 'grass_lod1', 'grass_lod2')]
    for node in nodes:
        node.hide_render = True
    sand = make_mesh('cat', [[-20, -20, 0], [20, -20, 0], [20, 20, 0], [-20, 20, 0]], [[0, 1, 2, 3]])
    material, _, bsdf, _ = new_material('cat')
    bsdf.inputs['Color'].default_value = (*lin('a89f86'), 1)
    sand.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new('cat', sand))

    def plant(node, x, y, size=1, turn=0):
        copy = bpy.data.objects.new('khom', node.data)
        copy.matrix_world = Matrix.LocRotScale(Vector((x, y, 0)), Euler((0, 0, turn)), Vector((size,) * 3)) @ node.matrix_world
        scene.collection.objects.link(copy)

    sun = bpy.data.objects.new('nang', bpy.data.lights.new('nang', 'SUN'))
    sun.data.energy, sun.data.angle = 3.6, .05
    sun.rotation_euler = (.55, .35, 0)
    scene.collection.objects.link(sun)
    world = scene.world = bpy.data.worlds.new('nuoc')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (.25, .52, .55, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = .9
    camera = bpy.data.objects.new('may', bpy.data.cameras.new('may'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    render = scene.render
    render.engine, scene.cycles.samples, scene.cycles.use_denoising = 'CYCLES', 40, False
    render.threads_mode, render.threads = 'FIXED', 3
    scene.view_settings.view_transform = 'Standard'
    render.image_settings.file_format = 'PNG'

    def shot(name, eye, aim, lens, size):
        camera.location, camera.data.lens = eye, lens
        camera.rotation_euler = (Vector(aim) - Vector(eye)).to_track_quat('-Z', 'Y').to_euler()
        render.resolution_x, render.resolution_y = size
        render.filepath = os.path.join(folder, name + '.png')
        bpy.ops.render.render(write_still=True)
        return Image.open(render.filepath).convert('RGB')

    for k, node in enumerate(nodes):
        plant(node, k * .75, 0)
    row = shot('hang', (.75, -2.6, .6), (.75, 0, .22), 42, (1500, 560))
    close = shot('gan', (-.1, -.75, .42), (0, 0, .24), 38, (750, 750))
    rng = np.random.default_rng(3)
    for k, node in enumerate(nodes):
        for _ in range(75):
            plant(node, 40 + k * 2.2 + rng.uniform(-1, 1), rng.uniform(0, 4), rng.uniform(.6, 1.4), rng.uniform(0, TAU))
    floor = bpy.data.objects['cat']
    floor.location.x = 40
    field = shot('bai', (42.2, -3.4, 1.3), (42.2, 1.2, .1), 30, (1500, 560))
    atlas = Image.open(os.path.join(folder, 'la_mau.png')).resize((750, 750))
    paper = Image.new('RGB', atlas.size, (90, 120, 125))
    paper.paste(atlas, mask=atlas.getchannel('A'))
    sheet = Image.new('RGB', (1500, 750 + 560 * 2))
    for im, at in ((close, (0, 0)), (paper, (750, 0)), (row, (0, 750)), (field, (0, 1310))):
        sheet.paste(im, at)
    sheet.save(picture, quality=86)


if __name__ == '__main__':
    target, picture = sys.argv[1:3]
    folder = sys.argv[3] if len(sys.argv) > 3 else os.path.dirname(os.path.abspath(picture))
    images = leaf_images(shoot_leaves(folder))
    images[0].save(os.path.join(folder, 'la_mau.png'))
    images[1].save(os.path.join(folder, 'la_normal.png'))
    levels = tuft_levels()
    write_glb(target, images, levels)
    print('tam giác', [len(f) for _, f in levels], 'dung lượng', os.path.getsize(target))
    preview(target, picture, folder)
