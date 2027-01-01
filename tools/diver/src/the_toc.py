"""Tóc và lông mày bằng thẻ sợi thật: node con 'toc' của 'body', vật liệu MASK, một bộ ảnh riêng. Dùng cho mọi người, tham số ở mh/nguoi/<tên>.json.

Hai bước:
1. the_toc.py nuong        vẽ các lọn sợi bằng tóc curves của Blender, nướng ra mh/toc/soi.png (chung cho mọi người, chỉ chạy lại khi đổi lọn).
2. build(P, N, tree, nguoi) rải thẻ cong lên da đầu dày P, N (chưa nâng khối nền), tô màu theo người, trả về build.Part.

Mục "toc" trong JSON (chan, cao_sat xem toc.py):
  mau, mau_ngon   màu gốc và ngọn        bac       phần sợi bạc 0..1
  chai            tổng các hướng: sau (ra gáy), toa (toả từ xoáy), xuong (rủ), ngang (rẽ ngôi: + sang trái người), re (x của ngôi, dm)
  dai             độ dài sợi, dm: tran, dinh, ben, gay        bong    nhân độ bồng của toc.volume
  xoan            [biên độ mm, bước mm]        day       nhân số thẻ      roi      độ lệch hướng giữa các lọn
Kích thước khác tính bằng mét. Góc quanh đầu: 0 trước mặt, 180 gáy.
"""
import os, sys
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import body as B
import toc as T
from bakelib import fill, img, lin, mix, srgb, ss

EYE, unit = B.J_EYE, B.unit
SOI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'toc', 'soi.png')
SIZE = 1024
NEN = .50                         # khối nền tối dưới thẻ cao bằng mấy phần toc.volume (hero.make_skin dùng)
# ô ảnh, điểm ảnh: (x, rộng, y từ dưới lên, cao). Gốc sợi ở đáy ô.
O = {'nen': [(0, 172, 0, 760), (172, 172, 0, 760)],                                # lọn dày, lõi kín
     'lon': [(344, 148, 0, 760), (492, 148, 0, 760), (640, 148, 0, 760)],             # lọn ngọn tách
     'bay': [(788, 100, 0, 760)],                                                     # sợi bay lưa thưa
     'ngan': [(888, 136, 0, 253), (888, 136, 253, 253), (888, 136, 506, 253)],        # tóc ngắn, lông tơ
     'may': [(0, 512, 764, 256), (512, 512, 764, 256)]}                               # cả hàng lông mày, đầu mày bên trái


# ---------- bước 1: nướng sợi ----------
def lock(rng, box, n, spread, clumps, tight, reach, wave, r, ragged=.10):
    """Sợi của một lọn, toạ độ điểm ảnh: gốc trải đều, ngọn chụm theo từng cụm nhỏ. -> đường (n, K, 3), bán kính (n, K)"""
    x0, w, y0, h = box
    K = 24
    t = np.linspace(0, 1, K)[None]
    mid, half = x0 + w / 2, w / 2 - 5
    u = rng.uniform(-1, 1, n) * .97
    u = np.sign(u) * np.abs(u) ** .9
    gc = np.linspace(-1, 1, clumps) * .80 + rng.normal(0, .05, clumps)
    k = np.abs(u[:, None] - gc[None] + rng.normal(0, .10, (n, clumps))).argmin(1)
    L = (reach[0] + (reach[1] - reach[0]) * rng.random(clumps))[k] * (1 - .34 * rng.random(n) ** 1.6)
    pull = tight * t ** 1.5
    lane = u[:, None] * (1 - pull) + (gc[k] * spread)[:, None] * pull
    sway = wave * np.sin(t * 2.2 * np.pi * L[:, None] + rng.uniform(0, 6.3, clumps)[k][:, None]) * t
    jit = np.cumsum(rng.normal(0, .010, (n, K)), 1) * (1 - .6 * t)
    x = mid + half * np.clip(lane + sway + jit, -1, 1)
    y = y0 + 4 + (h - 10) * (t * L[:, None] + ragged * rng.random(n)[:, None] ** 1.5 * (1 - t))
    z = (rng.random(n)[:, None] * 26 + 10 * np.cos(lane * np.pi / 2)) * np.ones((1, K))
    z = z + 9 * np.cos((u - gc[k])[:, None] * clumps * 1.3) * t
    rad = r * rng.uniform(.75, 1.2, n)[:, None] * (1 - .75 * ss(.72, 1, t))
    return np.stack([x, y, z], -1), rad


def brow_hairs(rng, box, n):
    """Cả hàng lông mày: đầu mày mọc đứng, thân xuôi ra đuôi, hai hàng trên dưới chụm vào giữa."""
    (X0, W, Y0, H), (x0, w, y0, h) = box, (0, 470, 0, 124)                    # tính ở khung 470 x 124 rồi kéo ra ô
    K = 10
    s = rng.beta(1.75, 1.6, n)
    v = np.clip(rng.normal(0, .5, n), -1, 1)
    wide = np.interp(s, [0, .1, .35, .7, 1], [.55, .80, .82, .52, .12])
    px, py = x0 + 16 + (w - 90) * s, y0 + h / 2 + (h / 2 - 22) * wide * v
    ang = np.radians(np.interp(s, [0, .10, .3, 1], [78, 52, 22, 4]) - v * np.interp(s, [0, .2, 1], [6, 24, 14]) + rng.normal(0, 7, n))
    L = rng.uniform(44, 74, n) * np.interp(s, [0, .2, .8, 1], [.62, 1, .95, .75])
    t = np.linspace(0, 1, K)[None]
    a = ang[:, None] - np.radians(np.interp(s, [0, .3, 1], [34, 20, 10]))[:, None] * t
    step = L[:, None] / (K - 1)
    x, y = px[:, None] + np.cumsum(np.cos(a) * step, 1), py[:, None] + np.cumsum(np.sin(a) * step, 1)
    z = rng.random(n)[:, None] * 12 + 8 * np.sin(t * np.pi)
    return np.stack([X0 + 3 + np.clip(x, 0, w) * (W - 6) / w, Y0 + np.clip(y, 2, h - 2) * H / h, z], -1), 2.5 * rng.uniform(.8, 1.15, n)[:, None] * (1 - .80 * t ** 1.6)


def strands():
    rng = np.random.default_rng(24)
    out = []
    for i, b in enumerate(O['nen']):
        out.append(lock(rng, b, 760, .95, 9, .45, (.70, 1.0), .10, 1.3, .16))
    for i, b in enumerate(O['lon']):
        out.append(lock(rng, b, 430, [.85, .7, .8][i], [5, 3, 6][i], .80, (.66, 1.0), .13, 1.35, .30))
    for b in O['bay']:
        out.append(lock(rng, b, 52, .8, 7, .5, (.55, 1.0), .16, 1.7))
    for i, b in enumerate(O['ngan']):
        out.append(lock(rng, b, [120, 60, 30][i], 1., [22, 20, 16][i], .22, (.35, 1.0), .10, 1.7, .50))
    for b, n in zip(O['may'], (430, 230)):
        out.append(brow_hairs(rng, b, n))
    return out


def bake_strands():
    """Dựng sợi thành hair curves, máy ảnh trực giao nhìn thẳng, Cycles phát sáng: lượt 1 (số riêng của sợi, dọc sợi, cao), lượt 2 pháp tuyến."""
    import bpy, tempfile
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sets, rng = strands(), np.random.default_rng(7)
    sizes = [p.shape[1] for p, _ in sets for _ in range(p.shape[0])]
    P = np.concatenate([p.reshape(-1, 3) for p, _ in sets])
    R = np.concatenate([np.broadcast_to(r, p.shape[:2]).ravel() for p, r in sets])
    data = bpy.data.hair_curves.new('soi')
    data.add_curves(sizes)
    data.attributes['position'].data.foreach_set('vector', P.astype('f').ravel())
    (data.attributes.get('radius') or data.attributes.new('radius', 'FLOAT', 'POINT')).data.foreach_set('value', R.astype('f'))
    own = np.repeat(rng.random(len(sizes)), sizes)
    along = np.concatenate([np.linspace(0, 1, n) for n in sizes])
    data.attributes.new('so', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.stack([own, along, np.clip(P[:, 2] / 50, 0, 1)], 1).astype('f').ravel())
    o = bpy.data.objects.new('soi', data)
    sc = bpy.context.scene
    sc.collection.objects.link(o)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type, cam.data.ortho_scale, cam.data.clip_end = 'ORTHO', SIZE, 1000
    cam.location = (SIZE / 2, SIZE / 2, 300)
    sc.collection.objects.link(cam)
    sc.camera, sc.render.engine = cam, 'CYCLES'
    sc.cycles.samples, sc.cycles.use_denoising, sc.cycles.device = 48, False, 'CPU'
    sc.cycles.max_bounces = 0
    sc.cycles.transparent_max_bounces = 0
    sc.cycles_curves.shape = 'THICK'
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.film_transparent = True
    sc.render.threads_mode, sc.render.threads = 'FIXED', 2
    sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth = 'OPEN_EXR', '32'
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    emit, mo = nt.nodes.new('ShaderNodeEmission'), nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(emit.outputs[0], mo.inputs[0])
    data.materials.append(m)
    attr, geo, vm = nt.nodes.new('ShaderNodeAttribute'), nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath')
    attr.attribute_name = 'so'
    vm.operation = 'MULTIPLY_ADD'
    vm.inputs[1].default_value = vm.inputs[2].default_value = (.5, .5, .5)
    nt.links.new(geo.outputs['Normal'], vm.inputs[0])
    made = []
    for out in (attr.outputs['Vector'], vm.outputs[0]):
        nt.links.new(out, emit.inputs[0])
        f = tempfile.mktemp('.exr')
        sc.render.filepath = f
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(f)
        a = np.array(im.pixels[:], 'f').reshape(SIZE, SIZE, 4)[::-1]           # hàng trên cùng trước
        made.append(a)
        os.remove(f)
    a = made[0][..., 3]
    rgb = [np.clip(k[..., :3] / np.maximum(a, 1e-4)[..., None], 0, 1) for k in made]
    top, low = np.concatenate([rgb[0], a[..., None]], -1), np.concatenate([rgb[1], np.ones_like(a)[..., None]], -1)
    Image.fromarray((np.concatenate([top, low]) * 255 + .5).astype(np.uint8), 'RGBA').save(SOI, optimize=True)
    print('đã nướng', len(sizes), 'sợi ->', SOI, os.path.getsize(SOI) // 1024, 'KB')


# ---------- bước 2: rải thẻ ----------
class Head:
    """Da đầu chưa nâng, bỏ tai; hỏi khoảng cách, hướng ra, vùng tóc."""
    def __init__(s, P, N, toc):
        a, d = T.around(P)
        ear = (np.abs(a) > 60) & (np.abs(a) < 104) & (d < .17) & (np.abs(P[:, 0]) > .066)
        ok = ~ear & (d > -.9)
        s.P, s.N, s.toc = P[ok], N[ok], toc
        s.hair, s.top, s.cap = (k[ok] for k in T.zones(P, toc))
        s.over, s.side = (k[ok] for k in T.margins(P, toc))
        s.tree, s.scalp = cKDTree(s.P), T.Scalp(s.P, s.N)

    def near(s, p):
        return s.scalp.near(p)

    def rim(s, p):
        """1 ở hàng chân tóc trước trán, 0 ở trong"""
        a, d = T.around(p)
        line = PchipInterpolator(*s.toc['chan'])(np.abs(a))
        return ss(.20, .05, d - line) * ss(70, 55, np.abs(a))

    def ground(s, p):
        """Độ cao mặt khối nền tối dưới tóc tại p"""
        i = s.tree.query(p)[1]
        return s.cap[i] * T.volume(s.P[i]) * NEN


def by_zone(table, P):
    """Trị theo vùng trán, đỉnh, bên, gáy"""
    a, d = T.around(P)
    a = np.abs(a)
    front, back = ss(.01, .07, P[:, 2] - T.AXIS), ss(-.01, -.07, P[:, 2] - T.AXIS)
    w = np.stack([front, (1 - front) * (1 - back), 0 * front, back], 1)
    low = ss(.62, .25, d)
    w[:, :] *= (1 - low)[:, None]
    w[:, 2] += low * ss(150, 110, a) * ss(25, 50, a)
    w[:, 3] += low * ss(110, 150, a)
    w[:, 0] += low * ss(50, 25, a)
    return w @ np.array([table[k] for k in ('tran', 'dinh', 'ben', 'gay')]) / w.sum(1)


def flow(P, n, toc):
    """Hướng chải trên mặt da đầu"""
    c, o = toc['chai'], np.zeros(len(P))
    whorl = np.array([.006, EYE[1] + .11, T.AXIS - .055])                     # xoáy sau đỉnh, lệch trái
    away = unit(P - whorl)
    side = np.tanh((P[:, 0] - c.get('re', 0) * .1) / .012)
    d = c.get('sau', 0) * np.stack([P[:, 0] * (1.5 - 3.4 * ss(.02, .075, P[:, 2] - T.AXIS)), o - .05, o - 1], 1) + c.get('toa', 0) * away
    d = d + c.get('ngang', 0) * np.stack([side, o, o], 1)
    d[:, 1] -= c.get('xuong', 0) + 1.3 * c.get('sau', 0) * ss(.02, -.07, P[:, 2] - T.AXIS)
    return unit(d - n * (d * n).sum(1, keepdims=True))


def grow(head, root, length, ratio, rng, K, sunk):
    """Đường giữa của các thẻ: dựng lên ở chân, ngả theo hướng chải, lượn cách da đầu đúng height. -> (n, K, 3), hướng ra (n, K, 3)"""
    toc, m = head.toc, len(root)
    turn = rng.normal(0, toc.get('roi', .13), m)
    bend = rng.normal(0, toc.get('roi', .13) * 1.3, m)
    h, n = head.near(root)
    height = ratio * T.volume(root) * toc.get('bong', 1) + .0015
    p, path, nor, prev = root + n * ((height * .42 - h) * (1 - sunk))[:, None], [], [], None      # chỉ hàng chân tóc mọc từ da; thẻ phía trong bắt đầu lưng chừng, gốc khuất dưới thẻ trước
    sub = 3
    for k in range((K - 1) * sub + 1):
        t = k / ((K - 1) * sub)
        h, n = head.near(p)
        low = head.ground(p) + .0012
        if k:
            under = np.clip(low * min(1, t / .25) - h, 0, None)
            p = p + n * under[:, None]
        if k % sub == 0:
            path.append(p.copy())
            nor.append(n)
        d = flow(p, n, toc)
        d = unit(d + (np.array([0, 1., 0]) - n * n[:, 1:2]) * (1.1 * sunk * ss(.5, .05, t))[:, None])      # hàng chân tóc trán mọc hướng lên rồi mới ngả ra sau
        x = np.cross(n, d)
        d = unit(d + x * (turn + bend * (t - .3))[:, None])
        step = length / ((K - 1) * sub)
        rest = ss(.35, 1, t)
        full = ratio * T.volume(p) * toc.get('bong', 1) + .0015                  # theo độ bồng ngay tại chỗ đang đi qua: lớp sau nối êm vào lớp trước
        goal = full * (sunk * (1.10 - .10 * t) * min(1, t / .26) ** .6 + (1 - sunk) * (.42 + .53 * ss(0, .5, t))) * (1 - .15 * rest)
        a, dd = T.around(p)
        goal = goal * (1 - .62 * ss(.20, -.02, dd - T.crop(a, toc)) * ss(45, 60, np.abs(a)))      # sát mép cạo thì ép xuống da
        rise = np.clip((goal - h) / step * .55, -.9, 2.2)
        d = unit(d + n * rise[:, None])
        if prev is not None:
            d = unit(d + prev * .9)
        prev = d
        p = p + d * step[:, None]
    path, nor = np.stack(path, 1), np.stack(nor, 1)
    for _ in range(2):                                                         # bỏ góc gãy
        path[:, 1:-1] = .5 * path[:, 1:-1] + .25 * (path[:, :-2] + path[:, 2:])
    amp, wave = toc.get('xoan', [0, 40])
    if amp:
        s = np.linspace(0, 1, K)[None] * length[:, None]
        x = unit(np.cross(nor, np.gradient(path, axis=1)))
        ph = s / (wave * .001) * 2 * np.pi + rng.uniform(0, 6.3, m)[:, None]
        grow_in = np.linspace(0, 1, K)[None] ** .6 * amp * .001
        path = path + x * (np.sin(ph) * grow_in)[..., None] + nor * (.6 * np.cos(ph) * grow_in)[..., None]
    return path, nor


def trim(head, path, K, rng, least=.35):
    """Cắt thẻ ở chỗ chạm xuống phần cạo sát, hoặc ra khỏi chân tóc"""
    m = len(path)
    a, d = T.around(path.reshape(-1, 3))
    over = (d - T.crop(a, head.toc)).reshape(m, K) + rng.uniform(-.05, .13, m)[:, None]      # mỗi thẻ dừng một mức, mép không thành đường
    over[:, :2] = 1
    end = np.where((over < 0).any(1), (over < 0).argmax(1) - 1 + .5, K - 1.)
    keep = end > least * (K - 1)
    s = np.linspace(0, 1, K)[None] * end[:, None]
    j = np.minimum(s.astype(int), K - 2)
    return keep, lambda q: np.take_along_axis(q, j[..., None], 1) * (1 - (s - j))[..., None] + np.take_along_axis(q, j[..., None] + 1, 1) * (s - j)[..., None]


def cards(path, nor, width, boxes, rng, cols=3, arch=.20, soft=.62, taper=(.55, 1, 1, .85), tilt=0., cut=1.):
    """Thẻ cong quanh trục dọc. Pháp tuyến bẻ về hướng hộp sọ (soft) cho tóc sáng mềm như một khối."""
    m, K = path.shape[:2]
    tan = unit(np.gradient(path, axis=1))
    side = unit(np.cross(nor, tan))
    roll = rng.normal(0, tilt, m)[:, None, None] if tilt else 0
    face = unit(np.cross(tan, side))
    side, face = unit(side + face * roll), unit(face - side * roll)
    w = (width * rng.uniform(.85, 1.15, m))[:, None] * np.interp(np.linspace(0, 1, K), np.linspace(0, 1, len(taper)), taper)[None] / 2
    x = np.linspace(-1, 1, cols)
    P = path[:, :, None] + side[:, :, None] * (x[None, None, :, None] * w[..., None, None]) - face[:, :, None] * (arch * 2 * w[..., None, None] * x[None, None, :, None] ** 2)
    N = unit(nor[:, :, None] * soft + face[:, :, None] * (1 - soft) + side[:, :, None] * x[None, None, :, None] * .42)
    box = np.array(boxes)[rng.integers(len(boxes), size=m)].astype(float)
    flip = rng.choice([-1, 1], m)
    u = (box[:, 0, None, None] + box[:, 1, None, None] * (.5 + .485 * x[None, None] * flip[:, None, None])) / SIZE * np.ones((1, K, 1))
    v = (box[:, 2, None, None] + 5 + (box[:, 3, None, None] * cut - 10) * np.linspace(0, 1, K)[None, :, None]) / SIZE * np.ones((1, 1, cols))
    a = (np.arange(K - 1)[:, None] * cols + np.arange(cols - 1)).ravel()
    f = np.concatenate([np.stack([a, a + 1, a + cols + 1], 1), np.stack([a, a + cols + 1, a + cols], 1)])
    F = (f[None] + np.arange(m)[:, None, None] * K * cols).reshape(-1, 3)
    P, N, UV = P.reshape(-1, 3), N.reshape(-1, 3), np.stack([u, v], -1).reshape(-1, 2)
    g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = (g * N[F].mean(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]
    return P, N, UV, F


def sow(P, weight, radius, rng, tries=7000):
    return T.poisson(P, weight + 1e-9, radius, rng, tries) if weight.max() > 0 else np.zeros((0, 3))


def hair(P, N, toc):
    head, rng = Head(P, N, toc), np.random.default_rng(toc.get('hat', 3))
    a, d = T.around(head.P)
    many = 1 / np.sqrt(toc.get('day', 1))
    size = lambda p: by_zone(toc['dai'], p) * .1
    out = []

    def layer(root, high, scale, width, boxes, K, **kw):
        if not len(root):
            return
        L = size(root) * scale * rng.uniform(.82, 1.12, len(root))
        path, nor = grow(head, root, L, high * rng.uniform(.93, 1.07, len(root)), rng, K, head.rim(root))
        keep, cutter = trim(head, path, K, rng)
        path, nor = cutter(path)[keep], unit(cutter(nor)[keep])
        out.append(cards(path, nor, width, boxes, rng, **kw))
    body = head.top * (head.over > .055) * (head.top > .5)
    rim = (head.over > .03) * (head.over < .11) * (np.abs(a) < 62)                # hàng chân tóc trước trán
    layer(sow(head.P, body, .0169 * many, rng), .92, 1., .0195, O['nen'], 6, taper=(.55, 1, .95, .55))
    layer(sow(head.P, rim * 1., .0075 * many, rng), 1.0, 1.12, .0140, O['lon'], 7, taper=(.9, 1, 1.1, .8), tilt=.08)
    layer(sow(head.P, body, .0190 * many, rng), 1.05, 1.08, .0140, O['lon'], 6, tilt=.12, taper=(.55, 1, .95, .6))
    layer(sow(head.P, body * (head.rim(head.P) < .05), .0240 * many, rng), 1.06, 1.10, .0130, O['bay'], 6, cols=2, arch=0, tilt=.3)
    ground = head.P[body > 0]
    for _ in range(3):                                                          # vá chỗ hở: da đầu nào không có thẻ gần phía trên thì trồng thêm
        near, n = np.concatenate([k[0] for k in out]), head.N
        spot = head.P + n * (T.volume(head.P) * toc.get('bong', 1) * .8)[:, None]
        bare = (head.top > .6) * (cKDTree(near).query(spot)[0] > .0090)
        c = sow(head.P, bare * 1., .010, rng, 600)
        if not len(c):
            break
        back = c - flow(c, head.near(c)[1], toc) * (size(c) * .35)[:, None]
        layer(ground[cKDTree(ground).query(back)[1]], 1., 1., .019, O['nen'], 5)
    # lông tơ: thẻ ngắn nằm vắt qua chân tóc và mép cạo sát, che đường ranh
    fore, edge = np.abs(a) < 44, head.over
    for lo, hi, gap, box in ((.035, .085, .0042, 1), (.012, .050, .0056, 2)):       # thưa dần ra ngoài
        short(head, sow(head.P, 1. * fore * (edge > lo) * (edge < hi), gap, rng), .0135, .0062, O['ngan'][box:box + 1], rng, out, .0012)
    side, low = head.side, (head.hair > .8) * (np.abs(a) > 48)
    for lo, hi, gap, long, box in ((-.03, .07, .0070, .019, 0), (-.075, -.015, .0078, .015, 1), (-.12, -.07, .0110, .011, 2)):
        short(head, sow(head.P, 1. * low * (side > lo) * (side < hi), gap, rng), long, .0115, O['ngan'][box:box + 1], rng, out, .0016 if box < 1 else .0006)
    return out


def short(head, root, length, width, boxes, rng, out, high):
    if not len(root):
        return
    L = length * rng.uniform(.7, 1.25, len(root))
    K = 4
    h0, n = head.near(root)
    d = flow(root, n, head.toc)
    up = np.array([0, 1., 0]) - n * n[:, 1:2]
    d = unit(d + up * (1.2 * ss(.02, .06, root[:, 2] - T.AXIS))[:, None])       # chân tóc trán mọc hướng lên, không nằm ngang
    d = unit(d + np.cross(n, d) * rng.normal(0, .25, len(root))[:, None])
    t = np.linspace(0, 1, K)
    base = head.ground(root) + .0004
    path = root[:, None] + d[:, None] * (L[:, None] * t)[..., None]
    q = path.reshape(-1, 3)
    h, nn = head.near(q)
    want = head.ground(q) + .0005 + high * np.sin(np.tile(t, len(root)) * 2.2)
    path = (q + nn * (want - h)[:, None]).reshape(path.shape)
    for _ in range(2):
        path[:, 1:-1] = .34 * path[:, 1:-1] + .33 * (path[:, :-2] + path[:, 2:])      # da đầu gồ ghề không làm sợi ngắn gãy khúc
    path = path + nn.reshape(path.shape) * .0003
    out.append(cards(path, nn.reshape(path.shape), width, boxes, rng, cols=2, arch=0, soft=.9))


def brows(tree, may):
    """Hai hàng lông mày, mỗi hàng hai lớp thẻ cong ôm gờ mày; ảnh đã có sẵn hướng từng sợi."""
    mid = PchipInterpolator(may['x'], may['cao'])
    x0, x1 = may['x'][0] - .035, may['x'][-1] + .05
    wide = max(may['rong'])
    K, out = 11, []
    for s in (1, -1):
        for k, (box, lift) in enumerate(zip(O['may'], (.0005, .0013))):
            x = np.linspace(x0, x1, K)
            y = mid(np.clip(x, may['x'][0], may['x'][-1])) + np.clip(x - may['x'][-1], 0, None) * mid.derivative()(may['x'][-1])
            slope = np.gradient(y, x)
            nx = unit(np.stack([-slope, np.ones(K)], 1))
            P, N, UV = [], [], []
            for i in range(K):
                for j, r in enumerate((-1, 0, 1)):
                    px, py = np.array([x[i], y[i]]) + nx[i] * r * wide * 1.75
                    hit = tree.ray_cast((s * px * .1, EYE[1] + py * .1, 1.), (0, 0, -1))
                    n = np.array(hit[1])
                    P.append(np.array(hit[0]) + n * (lift + .0004 * (r == 0)))
                    N.append(n)
                    UV.append([(box[0] + 4 + box[1] * .864 * i / (K - 1)) / SIZE, (box[2] + box[3] * (.5 + .48 * r)) / SIZE])
            a = (np.arange(K - 1)[:, None] * 3 + np.arange(2)).ravel()
            F = np.concatenate([np.stack([a, a + 1, a + 4], 1), np.stack([a, a + 4, a + 3], 1)])
            P, N = np.array(P), np.array(N)
            g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
            F = F[:, ::-1] if (g * N[F].mean(1)).sum() < 0 else F
            out.append((P, N, np.array(UV), F))
    return out


def paint(nguoi):
    """Ảnh sợi chung + màu của người -> màu RGBA, normal, ORM"""
    toc, sheet = nguoi['toc'], np.asarray(Image.open(SOI)).astype(float) / 255
    look, nm = sheet[:SIZE], sheet[SIZE:, :, :3]
    own, along, high, a = (look[..., k] for k in range(4))
    solid = a > .35
    own, along, high = (fill(k, solid) for k in (own, along, high))
    y = SIZE - 1 - np.arange(SIZE)[:, None] * np.ones((1, SIZE))
    brow = y >= O['may'][0][2]
    c = mix(lin(toc['mau']), lin(toc.get('mau_ngon', toc['mau'])), ss(.25, 1, along))
    c = mix(c, lin('b9b4ac') * .8, (own > 1 - toc.get('bac', 0)) * .85)
    c = np.where(brow[..., None], lin(nguoi['mau'].get('long_may', toc['mau'])) * 4.2, c)          # sáng hơn nền sơn một chút: nhìn xa sợi tan vào nền, không thành vạch răng cưa
    c = c * (.30 + 1.15 * own)[..., None] * (.35 + .75 * high)[..., None] * (1 - .45 * ss(.22, 0, along) * ~brow)[..., None]
    nm = fill(nm, solid) * 2 - 1
    nm[..., :2] *= 1.25
    nm = unit(nm)
    orm = np.stack([np.maximum(.45 + .55 * high, brow), .40 + .22 * (1 - own) + .25 * brow, 0 * a], -1)
    color = np.concatenate([srgb(np.clip(c, 0, 1)), a[..., None]], -1)
    color = Image.fromarray((np.clip(color, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    half = lambda m: (m if isinstance(m, Image.Image) else img(m)).resize((SIZE // 2, SIZE // 2), Image.BOX)
    return half(color), half(nm * .5 + .5), half(orm)


def build(P, N, tree, nguoi):
    """P, N: da đầu dày chưa nâng. tree: BVH da mặt (để đặt lông mày)."""
    from build import Part
    sets = hair(P, N, nguoi['toc'])
    count = [len(k[3]) for k in sets]
    sets += brows(tree, nguoi['long_may'])
    off = np.cumsum([0] + [len(k[0]) for k in sets])
    P, N, UV = (np.concatenate([k[i] for k in sets]) for i in range(3))
    F = np.concatenate([k[3] + o for k, o in zip(sets, off)])
    W = B.head_only(len(P))
    J = np.argsort(-W, 1)[:, :4]
    print('thẻ tóc:', len(F), 'tam giác, từng lớp', count)
    return Part('toc', P, N, UV, F, J, np.take_along_axis(W, J, 1), *paint(nguoi), True, 'body', 'MASK')


if __name__ == '__main__' and sys.argv[1:] == ['nuong']:
    bake_strands()
