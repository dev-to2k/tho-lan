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
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
import body as B
import toc as T
from bakelib import fill, img, lin, mix, srgb, ss

EYE, unit = B.J_EYE, B.unit
SOI = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'toc', 'soi.png')
if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'soi.png')):      # bộ chép cho người ở bến: ảnh sợi nằm cạnh file
    SOI = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'soi.png')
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
        out.append(lock(rng, b, 760, .95, 9, .35, (.90, 1.0), .10, 1.4, .22))
    for i, b in enumerate(O['lon']):
        out.append(lock(rng, b, 430, [.85, .7, .8][i], [5, 3, 6][i], .55, (.88, 1.0), .13, 1.5, .40))
    for b in O['bay']:
        out.append(lock(rng, b, 60, .8, 7, .5, (.7, 1.0), .16, 2.2))
    for i, b in enumerate(O['ngan']):
        out.append(lock(rng, b, [120, 44, 16][i], 1., [22, 14, 9][i], .30, (.35, 1.0), .10, [1.7, 2.1, 2.5][i], .50))
    for b, n in zip(O['may'], (80, 34)):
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


def grow(head, root, length, ratio, rng, K, sunk, lanes=1.):
    """Đường giữa của các thẻ: dựng lên ở chân, ngả theo hướng chải, lượn cách da đầu đúng height. -> (n, K, 3), hướng ra (n, K, 3)"""
    toc, m = head.toc, len(root)
    turn = rng.normal(0, toc.get('roi', .13), m)
    bend = rng.normal(0, toc.get('roi', .13) * 1.3, m)
    h, n = head.near(root)
    wide = 2.5 / toc.get('lon', 26)                                            # mỗi lọn mảnh rộng bấy nhiêu radian
    which = np.floor((np.arctan2(root[:, 0], root[:, 1] - EYE[1] - .02) + .06) / wide).astype(int)
    lane = (which + .5) * wide - .06
    own = np.random.default_rng(toc.get('hat', 3) + 90).normal(0, 1, (3, 200))[:, which % 200]      # cả lọn cùng lệch hướng, dài ngắn, cao thấp
    turn, length = turn + .10 * lanes * own[0], length * (1 + .13 * lanes * np.clip(own[1], -1.5, 1.5))
    ratio = ratio * (1 + .07 * lanes * np.clip(own[2], -1.5, 1.5))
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
        goal = goal * (1 - .90 * ss(.30, .0, dd - T.crop(a, toc)) * ss(45, 60, np.abs(a)))      # sát mép cạo thì ép xuống da
        phi = np.arctan2(p[:, 0], p[:, 1] - EYE[1] - .02)                          # góc quanh trục dọc đầu: chia lọn lớn từ tai này qua tai kia
        off = phi - lane
        goal = goal * (1 - toc.get('ranh', .15) * lanes * np.clip(np.abs(off) / (wide / 2), 0, 1) ** 2 * ss(.05, .35, t))
        e = np.stack([np.cos(phi), -np.sin(phi), 0 * phi], 1)
        d = unit(d - e * (np.clip(off / wide, -1, 1) * .7 * lanes * ss(.05, .5, t))[:, None])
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

    def layer(root, high, scale, width, boxes, K, lanes=1., **kw):
        if not len(root):
            return
        L = size(root) * scale * rng.uniform(.82, 1.12, len(root))
        path, nor = grow(head, root, L, high * rng.uniform(.93, 1.07, len(root)), rng, K, head.rim(root), lanes)
        keep, cutter = trim(head, path, K, rng)
        path, nor = cutter(path)[keep], unit(cutter(nor)[keep])
        out.append(cards(path, nor, width, boxes, rng, **kw))
    body = head.top * (head.over > .055) * (head.top > .5)
    rim = (head.over > .045) * (head.over < .17) * (np.abs(a) < 62)                # hàng chân tóc trước trán
    layer(sow(head.P, body, .0169 * many, rng), .92, 1., .0205, O['nen'], 6, lanes=.25, taper=(.55, 1, .95, .18), soft=.85, arch=.12)
    layer(sow(head.P, rim * 1., .0075 * many, rng), 1.0, 1.12, .0125, O['lon'], 7, taper=(.45, .95, 1.1, .15), tilt=.05, soft=.82, arch=.14)
    layer(sow(head.P, body, .0190 * many, rng), 1.03, 1.08, .0108, O['lon'], 6, tilt=.07, taper=(.5, 1, .9, .14), soft=.82, arch=.14)
    layer(sow(head.P, body * (head.rim(head.P) < .05), .0240 * many, rng), 1.06, 1.10, .0130, O['bay'], 6, cols=2, arch=0, tilt=.3, taper=(.6, 1, .8, .1))
    ground = head.P[body > 0]
    for _ in range(3):                                                          # vá chỗ hở: da đầu nào không có thẻ gần phía trên thì trồng thêm
        near, n = np.concatenate([k[0] for k in out]), head.N
        spot = head.P + n * (T.volume(head.P) * toc.get('bong', 1) * .8)[:, None]
        bare = (head.top > .6) * (cKDTree(near).query(spot)[0] > .0090)
        c = sow(head.P, bare * 1., .010, rng, 600)
        if not len(c):
            break
        back = c - flow(c, head.near(c)[1], toc) * (size(c) * .35)[:, None]
        layer(ground[cKDTree(ground).query(back)[1]], 1., 1., .019, O['nen'], 5, lanes=.25, soft=.85, arch=.12)
    # lông tơ: thẻ ngắn nằm vắt qua chân tóc và mép cạo sát, che đường ranh
    fore, edge = np.abs(a) < 46, head.over                                      # mép cạo không có lọn con: phần dài tự thuôn sát da, màu da lo phần chuyển
    for lo, hi, gap, box in ((.04, .11, .0050, 1), (.018, .07, .0060, 2), (-.005, .03, .0100, 2)):       # thưa dần ra ngoài
        short(head, sow(head.P, 1. * fore * (edge > lo) * (edge < hi), gap, rng), .0165, .0052, O['ngan'][box:box + 1], rng, out, .0010)
    return out


def short(head, root, length, width, boxes, rng, out, high):
    if not len(root):
        return
    L = length * rng.uniform(.5, 1.5, len(root))
    K = 4
    h0, n = head.near(root)
    d = flow(root, n, head.toc)
    up = np.array([0, 1., 0]) - n * n[:, 1:2]
    d = unit(d + up * (.75 * ss(.02, .06, root[:, 2] - T.AXIS))[:, None])       # chân tóc trán mọc hướng lên, không nằm ngang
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
    out.append(cards(path, nn.reshape(path.shape), width, boxes, rng, cols=2, arch=0, soft=.9, taper=(.8, 1, .25)))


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


# ---------- kiểu búi, tóc dài chải về một chỗ buộc ----------
class Skull:
    """Mặt đầu bất kỳ (không cần đầu của thợ lặn). h: cao hơn chân tóc bao nhiêu dm, âm là không có tóc, -9 là vành tai (tóc tránh ra)."""
    def __init__(s, P, N, h):
        ok = h > -.2
        s.P, s.N, s.h = P[ok], N[ok], h[ok]
        s.scalp = T.Scalp(s.P, s.N)
        s.ear = cKDTree(P[h < -5]) if (h < -5).any() else None
        s.brim = P[h < -5][:, 1].max() if s.ear else None                     # đỉnh vành tai

    def near(s, p):
        return s.scalp.near(p)

    def free(s, path, gap=.0035):
        """Thẻ không đè lên vành tai"""
        return np.ones(len(path), bool) if s.ear is None else (s.ear.query(path.reshape(-1, 3))[0] > gap).reshape(path.shape[:2]).all(1)


def sweep(head, root, tie, toc, K, lift, rng):
    """Đường đi từ chân tóc: toả hai bên đường ngôi rồi ôm đầu về chỗ buộc. Bước chia đều theo quãng còn lại nên thẻ nào cũng tới nơi."""
    sub, m = 3, len(root)
    steps = (K - 1) * sub
    lane = rng.normal(0, toc.get('roi', .10), m)
    dist0 = np.linalg.norm(root - tie, axis=1)
    p, path, nor, prev = root.copy(), [], [], None
    for k in range(steps + 1):
        h, n = head.near(p)
        t = k / steps
        goal = .0006 + lift * ss(0, .18, t) * (1 - .45 * ss(.7, 1, t))
        p = p + n * (goal - h)[:, None]
        if k % sub == 0:
            path.append(p.copy()), nor.append(n)
        if k == steps:
            break
        to = tie - p
        far = np.linalg.norm(to, axis=1)
        d = to / far[:, None]
        x = p[:, 0] - toc.get('ngoi', 0)
        open_ = ss(.45, .95, far / dist0.max())[:, None]                      # chỉ phần trước mới toả ngang
        d = d + open_ * np.stack([np.tanh(x / .004) * toc.get('toa', .6), .25 * np.exp(-(x / .03) ** 2), 0 * x], 1)
        d[:, 1] += .6 * toc.get('dung', 1) * ss(.30, 0, t) * open_[:, 0]                      # chân tóc trán hất lên trước rồi mới ngả, không nằm dọc theo mép
        d = unit(d - n * (d * n).sum(1, keepdims=True))
        d = unit(d + np.cross(n, d) * (lane * (1 - t))[:, None])
        if prev is not None:
            d = unit(d + .8 * prev)
        if head.ear is not None:                                              # vòng qua phía trên vành tai
            e, i = head.ear.query(p)
            off = unit(p - head.ear.data[i]) + [0, 1.0, 0]
            d = unit(d + off * (1.6 * ss(.030, .010, e) * (p[:, 1] > head.brim - .035))[:, None])
            d = unit(d - n * (d * n).sum(1, keepdims=True))
        prev = d
        p = p + d * (far * 1.12 / (steps - k))[:, None]
    path, nor = np.stack(path, 1), np.stack(nor, 1)
    for _ in range(3):
        path[:, 1:-1] = .5 * path[:, 1:-1] + .25 * (path[:, :-2] + path[:, 2:])
    seg = np.linalg.norm(np.diff(path, axis=1), axis=2).mean(1)               # dây cung giữa hai điểm lún vào đầu tròn: bù đúng phần lún
    lift2 = (seg ** 2 / (8 * .085) * .7 + .0006)[:, None] * ss(0, .2, np.linspace(0, 1, K))[None]
    t = np.linspace(0, 1, K)[None]
    h, n = head.near(path.reshape(-1, 3))                                     # làm mượt kéo đường lún vào đầu: đặt lại đúng độ cao
    want = .0006 + lift * ss(0, .18, t) * (1 - .45 * ss(.7, 1, t)) + lift2
    return path + (n * (np.broadcast_to(want, (m, K)).ravel() - h)[:, None]).reshape(path.shape), n.reshape(path.shape)


def knot(o, size, rng, wide=.017, many=22):
    """Búi tóc: lõi đặc và các lọn cuộn quanh, hai lọn xoáy che tâm phía sau. size: bán kính ngang, cao, dày (mét)"""
    size = np.array(size)
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 13), np.linspace(-np.pi / 2, np.pi / 2, 7), indexing='ij')
    n = np.stack([np.cos(a) * np.cos(b), np.sin(a) * np.cos(b), np.sin(b)], -1).reshape(-1, 3)
    i, j = (k.ravel() for k in np.meshgrid(np.arange(12), np.arange(6), indexing='ij'))
    q = i * 7 + j
    F = np.concatenate([np.stack([q, q + 7, q + 8], 1), np.stack([q, q + 8, q + 1], 1)])
    x0, w, y0, h = O['nen'][0]
    uv = np.stack([x0 + w * (.35 + .3 * (b.ravel() / np.pi + .5)), y0 + h * (.25 + .35 * np.abs(a.ravel() / np.pi - 1))], 1) / SIZE
    P = o + n * size * .93
    g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    ok = np.linalg.norm(g, axis=1) > 1e-9
    F, g = F[ok], g[ok]
    bad = (g * n[F].mean(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]
    out = [(P, unit(n / size), uv, F)]
    K = 8
    tilt, t = rng.uniform(-.95, .95, many)[:, None], np.linspace(0, 1, K)[None] * rng.uniform(2.3, 3.1, many)[:, None] + rng.uniform(0, 6.28, many)[:, None]
    turn = unit(np.stack([np.cos(t) * np.cos(tilt), np.sin(t) * np.cos(tilt), np.sin(tilt) - .28 * np.sin(t * .5)], -1))
    out.append(cards(o + turn * size * rng.uniform(.98, 1.05, many)[:, None, None], unit(turn / size), wide, O['nen'] + O['lon'][:1], rng, taper=(.5, 1, 1, .5)))
    t, s = np.linspace(0, 1, 10)[None], np.array([0, np.pi])[:, None]
    turn = unit(np.stack([t * np.cos(s + t * 6), t * np.sin(s + t * 6), -1.05 + .35 * t + 0 * s], -1))
    out.append(cards(o + turn * size * 1.06, unit(turn / size), wide * 1.05, O['nen'], rng, taper=(.45, 1, 1, .5)))
    return out


def tied(P, N, h, tie, toc):
    """Kiểu "bui". P, N: mặt đầu đã nâng khối nền; h: dm trên chân tóc; tie: chỗ buộc (mét). -> các bộ (P, N, UV, F)"""
    head, rng = Skull(P, N, h), np.random.default_rng(toc.get('hat', 3))
    gap, out = 1 / np.sqrt(toc.get('day', 1)), []

    def layer(lo, hi, radius, lift, width, boxes, K, **kw):
        w = ((head.h > lo) & (head.h < hi) & (np.linalg.norm(head.P - tie, axis=1) > .055)) * 1.
        root = sow(head.P, w, radius * gap, rng)
        root = root[head.free(root[:, None], .012)]
        if len(root):
            path, nor = sweep(head, root, tie, toc, K, lift, rng)
            ok = head.free(path)
            out.append(cards(path[ok], nor[ok], width, boxes, rng, **kw))
    layer(.10, 9, .0262, .0012, .0240, O['nen'], 9, taper=(.5, 1, 1, .5), soft=.85, arch=.10)
    layer(.02, .12, .0112, .0016, .0140, O['lon'], 9, taper=(.8, 1, 1.1, .5), soft=.85, arch=.10)
    layer(.10, 9, .0300, .0022, .0160, O['lon'], 9, taper=(.5, 1, 1, .5), soft=.8, tilt=.06, arch=.10)
    layer(.05, 9, .0450, .0026, .0120, O['bay'], 7, cols=2, arch=0, tilt=.2)
    for lo, hi, r, box in ((-.01, .05, .0075, 2), (.02, .09, .0070, 1)):        # lông tơ chân tóc
        root = sow(head.P, 1. * (head.h > lo) * (head.h < hi), r, rng)
        root = root[head.free(root[:, None], .010)]
        if len(root):
            full, n = sweep(head, root, tie, toc, 25, .0010, rng)
            ok = head.free(full[:, :4])
            out.append(cards(full[ok, :4], n[ok, :4], .0070, O['ngan'][box:box + 1], rng, cols=2, arch=0, soft=.9))
    b = toc.get('bui', {})
    size = b.get('co', [.050, .042, .030])
    return out + knot(np.asarray(tie) + b.get('lech', [0, -.003, -size[2] * .75]), size, rng, b.get('lon', .017), b.get('so', 22))


def paint(nguoi):
    """Ảnh sợi chung + màu của người -> màu RGBA, normal, ORM"""
    toc, sheet = nguoi['toc'], np.asarray(Image.open(SOI)).astype(float) / 255
    look, nm = sheet[:SIZE], sheet[SIZE:, :, :3]
    own, along, high, a = (look[..., k] for k in range(4))
    solid = a > .35
    own, along, high = (fill(k, solid) for k in (own, along, high))
    y = SIZE - 1 - np.arange(SIZE)[:, None] * np.ones((1, SIZE))
    brow = y >= O['may'][0][2]
    c = mix(lin(toc['mau']), lin(toc.get('mau_ngon', toc['mau'])), .70 * ss(.08, .45, along) * (1 - .75 * ss(.55, .95, along)) * (.35 + 1.1 * own))
    c = mix(c, lin('b9b4ac') * .8, (own > 1 - toc.get('bac', 0)) * .85)
    c = c * ((.50 + .72 * own) * (.60 + .42 * high) * (1 - .12 * ss(.16, 0, along)) * (1 + toc.get('sang', .0) * np.exp(-((along - .40) / .13) ** 2)))[..., None]       # dải sáng ngang giữa lọn
    may = lin(nguoi['mau'].get('long_may', toc['mau'])) * (1.5 + .9 * own)[..., None] * (.8 + .2 * high)[..., None]
    c = np.where(brow[..., None], may, c)                                # sợi mày sát màu nền sơn trên da: nhìn xa tan vào nền, không thành chấm đen
    nm = fill(nm, solid) * 2 - 1
    nm[..., :2] *= [1.5, .6]
    nm = unit(nm)
    orm = np.stack([np.maximum(.45 + .55 * high, brow), np.where(brow, .68, .36 + .16 * (1 - own) + .12 * (1 - high)), 0 * a], -1)
    a = np.where(brow, a, np.clip(gaussian_filter(a, 1.3) * np.where(np.arange(SIZE)[None] >= O['ngan'][0][0], 1.2, 1.55), 0, 1))                          # dốc mềm và nở thêm: mip nhỏ vẫn giữ độ phủ quanh ngưỡng .5
    color = np.concatenate([srgb(np.clip(c, 0, 1)), a[..., None]], -1)
    color = Image.fromarray((np.clip(color, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    half = lambda m: (m if isinstance(m, Image.Image) else img(m)).resize((SIZE // 2, SIZE // 2), Image.BOX)
    return half(color), half(nm * .5 + .5), half(orm)


def build(P, N, tree, nguoi):
    """Thợ lặn. P, N: da đầu dày chưa nâng. tree: BVH da mặt (để đặt lông mày)."""
    return part(hair(P, N, nguoi['toc']) + brows(tree, nguoi['long_may']), nguoi)


def part(sets, nguoi, name='toc', parent='body'):
    """Gom các bộ thẻ thành một node, vật liệu MASK, gắn cứng vào xương đầu."""
    from build import Part
    count = [len(k[3]) for k in sets]
    off = np.cumsum([0] + [len(k[0]) for k in sets])
    P, N, UV = (np.concatenate([k[i] for k in sets]) for i in range(3))
    F = np.concatenate([k[3] + o for k, o in zip(sets, off)])
    W = B.head_only(len(P))
    J = np.argsort(-W, 1)[:, :4]
    print('thẻ tóc:', len(F), 'tam giác, từng lớp', count)
    return Part(name, P, N, UV, F, J, np.take_along_axis(W, J, 1), *paint(nguoi), True, parent, 'MASK')


if __name__ == '__main__' and sys.argv[1:] == ['nuong']:
    bake_strands()
