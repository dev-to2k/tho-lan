"""Kính lặn cũ của Bảy: node 'mask_old'. Một mặt kính, khung nhựa xanh tróc sơn, gioăng cao su bạc, dây vá thắt nút sau gáy.

Tấm kính trong suốt của 'mask_old' và của 'mask' (gear.py) cũng làm ở đây: node con 'mask_old_kinh', 'mask_kinh', vật liệu BLEND.
Cả ba node dùng chung một bộ ảnh 512, kênh alpha của ảnh màu là độ đục của kính.
"""
import numpy as np
from PIL import Image
import gear as G
import skeleton as sk
from bakelib import fbm, img, lin, mix, noise, ss

A, HEADW = np.array, G.HEADW
SIZE = 512
MID = .716                       # cao của tâm kính, ngang mắt
COLS = 30


# ---------- hình ----------
def face_tree():
    import bpy  # noqa: F401  (mang theo mathutils)
    from mathutils.bvhtree import BVHTree
    return BVHTree.FromPolygons(G.BODY.tolist(), G.body_mesh().tolist())


def angles():
    """Góc quanh kính, dày hơn ở sống mũi và các góc bo."""
    t = np.linspace(0, 2 * np.pi, 721)
    near = lambda c, w: np.exp(-(((t - np.radians(c) + np.pi) % (2 * np.pi) - np.pi) / w) ** 2)
    density = 1 + 1.9 * near(270, .30) + .5 * sum(near(c, .25) for c in (32, 148, 212, 328))
    s = np.r_[0, np.cumsum(density[1:] + density[:-1])]
    return np.interp(np.linspace(0, s[-1], COLS + 1)[:-1] + s[-1] * .013, s, t) % (2 * np.pi)


ANG = angles()
NOSE = (np.sin(ANG) < 0) * np.exp(-(np.cos(ANG) / .36) ** 4)


def outline(w, top, bottom, notch=0., n=2.9):
    """Chữ nhật bo tròn, mép dưới khuyết lên notch mét ở sống mũi. -> x, y"""
    c, s = np.cos(ANG), np.sin(ANG)
    x = w * np.sign(c) * np.abs(c) ** (2 / n)
    y = np.where(s > 0, top, bottom) * np.sign(s) * np.abs(s) ** (2 / n)
    return x * (1 - .06 * (s < 0) * np.abs(s)), MID + y + notch * np.exp(-(x / .021) ** 2) * (s < 0)


def bow(x, z):
    return z - 1.5 * x ** 2                                       # mặt kính hơi ôm theo mặt


FRONT = .1875


def ring(w, top, bottom, notch, z):
    x, y = outline(w, top, bottom, notch)
    return np.stack([x, y, bow(x, z)], -1)


def skirt():
    """Gioăng: mép áp mặt, thành ôm ra khung, túi mũi phồng ở giữa."""
    tree = face_tree()
    x, y = outline(.0665, .047, .052, 0, 2.6)
    touch = []
    for a, b in zip(x, y):
        hit = tree.ray_cast((a, b, 1.), (0, 0, -1))[0]
        touch.append(hit[2] if hit is not None and hit[2] > .08 else .108)
    touch = A(touch)
    touch = np.maximum(touch, G.gaussian_filter1d(touch, .9, mode='wrap')) + .0012
    face = np.stack([x, y, touch], -1)
    frame = ring(.0705, .0395, .0395, .0215, FRONT - .010)
    nose = {0: (.6555, .1745), .35: (.6625, .1905), .68: (.680, .1960), 1: (.6985, FRONT - .009)}

    def row(t, out):
        p = face * (1 - t) + frame * t
        d = p[:, :2] - [0, MID]
        p[:, :2] += d / np.linalg.norm(d, axis=1, keepdims=True) * out
        ys, zs = A(list(nose.values())).T
        k = list(nose)
        target = np.stack([p[:, 0] * (1 + .25 * np.sin(np.pi * t)), np.full(len(p), np.interp(t, k, ys)), np.interp(t, k, zs) - 14 * p[:, 0] ** 2], -1)
        return p * (1 - NOSE[:, None]) + target * NOSE[:, None]
    lip = face * [.93, 1, 1] + [0, 0, .003]
    lip[:, 1] = MID + (lip[:, 1] - MID) * .93
    outer = [lip * (1 - NOSE[:, None]) + (face + [0, .002, .002]) * NOSE[:, None], row(0, 0), row(.14, .0042), row(.35, .0015), row(.68, .001), row(1, 0)]
    inner = [row(1, -.003), row(.5, -.0025), row(.05, -.003)]
    return A(outer), A(inner)


def lens_rows():
    c = A([0, MID + .008, FRONT - .003])
    edge = ring(.0675, .0365, .0365, .0215, FRONT - .003)
    rows = []
    for t in (1, .62, 0):
        p = c + (edge - c) * t
        p[:, 2] = bow(p[:, 0], FRONT - .003)
        rows.append(p)
    return A(rows)


def frame_rows():
    sec = [(.0735, .0425, .0425, .0205, -.0115), (.0765, .0455, .0455, .0195, -.0085), (.0765, .0455, .0455, .0195, .0010), (.0745, .0435, .0435, .0200, .0035), (.0700, .0390, .0390, .0210, .0030), (.0672, .0362, .0362, .0217, -.0025)]
    return A([ring(w, t, b, k, FRONT + z) for w, t, b, k, z in sec])


def strap_path():
    p, n = G.head_path(25, .0215)
    p = p + [0, MID - G.MASK_Y - .012, 0] + n * .0015
    a = np.degrees(np.arctan2(n[:, 2], n[:, 0]))
    near = lambda c, w: np.exp(-(((a - c + 180) % 360 - 180) / w) ** 2)
    p = p - n * (.0068 * near(-9, 20) + .0135 * near(-170, 18))[:, None]       # kéo dây áp vào tóc hai bên, tóc bên phải mỏng hơn
    lug = A([.0800, MID + .002, bow(.0765, FRONT) - .006])
    ends = lambda s: G.spline([lug * [s, 1, 1], A([s * .0865, MID + .001, .140]), p[0] * [s, 1, 1]], 5)
    path = np.vstack([ends(1)[:-1], p, ends(-1)[::-1][1:]])
    out = np.vstack([np.tile([1, 0, .1], (4, 1)), n, np.tile([-1, 0, .1], (4, 1))])
    return G.gaussian_filter1d(path, .8, axis=0, mode='nearest'), out, lug


def knot(path, out):
    """Nút thắt lệch sau gáy: hai vòng dây vắt chéo và hai đuôi thõng."""
    k = len(path) // 2 + 1
    c, n = path[k], out[k] / np.linalg.norm(out[k])
    t = path[k + 1] - path[k - 1]
    t /= np.linalg.norm(t)
    u = np.cross(t, n)
    u *= np.sign(u[1])
    at = lambda a, b, h: c + t * a + u * b + n * h
    mat = old_rubber(305, knot_pleat)
    parts = [G.tube([at(-.013, -.008, .001), at(-.006, -.005, .0075), at(.005, .004, .0085), at(.013, .008, .001)], .0062, mat, HEADW, sides=6, caps=False, flat=.7, density=1.3),
             G.tube([at(-.005, .013, .002), at(-.001, .008, .0120), at(.001, -.005, .0125), at(.004, -.013, .003)], .0060, mat, HEADW, sides=6, caps=False, flat=.7, density=1.3)]
    for s, L, seed in ((1, .046, 306), (-1, .036, 307)):
        p = G.spline([at(.002 * s, -.005, .006), at(.007 * s, -.018, .0085), at(.013 * s, -.032, .006), at(.016 * s, -.008 - L, .0075)], 6)
        parts.append(G.strap(p, np.tile(n + t * .25 * s, (6, 1)), .0125, .0026, old_rubber(seed, None), HEADW, bevel=.0008, density=1.2))
    return parts


# ---------- chất liệu ----------
def old_rubber(seed, height=None, base='4d5152', worn='8b8c84'):
    """Cao su xám bạc: chỗ hướng lên phai nhiều, nứt chân chim, muối đọng trong khe."""
    def f(c):
        P = c['P']
        n, m = fbm(P * 26, 4, seed), fbm(P * 90, 3, seed + 1)
        fade = np.clip(ss(.3, .75, n) * .75 + .55 * c['edge'] * ss(.3, .6, m), 0, 1)
        col = mix(lin(base), lin(worn), fade * .75)
        crack = ss(.035, .0, np.abs(fbm(P * 130, 3, seed + 2) - .5)) * ss(.52, .68, fbm(P * 30, 2, seed + 3))
        salty = ss(.55, .78, fbm(P * 60, 4, seed + 4)) * ss(.45, .65, n)
        h = .00014 * m - .0003 * crack
        if height:
            hh, dark = height(c)
            h, col = h + hh, col * (1 - .5 * np.clip(dark, 0, 1)[..., None])
        col = mix(mix(col, lin('26292a'), crack * .55), lin('c6c5b8'), salty * .35)
        return col, h, .56 + .22 * fade + .14 * salty - .10 * ss(.55, .8, m), 0 * n
    return f


def strap_ribs(c):
    """Gân chống trượt gần hai đầu, rãnh dọc hai mép, chỗ kéo căng bạc trắng."""
    along = np.abs(c['V'] - .5)
    ribs = (np.sin(c['v'] * 1000 / 4.5 * 2 * np.pi) * .5 + .5) * ss(.32, .35, along) * ss(.47, .45, along)
    line = ss(.05, .0, np.abs(np.abs(c['U'] - .5) - .36))
    return .0006 * ribs - .0006 * line, .25 * line + .3 * (1 - ribs) * ss(.32, .35, along) * ss(.47, .45, along)


def knot_pleat(c):
    r = np.sin(c['U'] * 7 * 2 * np.pi) * .5 + .5
    return .0006 * r, .6 * (1 - r)


def skirt_ribs(c):
    """Gờ đúc quanh gioăng và hai gờ bóp mũi."""
    v = c['V']
    bead = ss(.05, .0, np.abs(v - .84))
    nose = np.exp(-(c['P'][..., 0] / .016) ** 4) * (c['P'][..., 1] < .695)
    grip = (np.sin(c['P'][..., 1] * 1000 / 4 * 2 * np.pi) * .5 + .5) * nose * ss(.35, .45, v) * ss(.95, .85, v)
    return .0009 * bead + .0007 * grip, .35 * (1 - grip) * nose


def frame_paint(c):
    """Nhựa xanh phai nắng, sơn tróc ở cạnh và hai góc dưới hay quệt đá."""
    P = c['P']
    n = .6 * fbm(P * 42, 4, 311) + .4 * fbm(P * 150, 3, 312)
    low = ss(MID - .015, MID - .045, P[..., 1]) * ss(.02, .05, np.abs(P[..., 0]))
    wear = .315 + .10 * c['edge'] + .13 * low + .09 * ss(MID + .03, MID + .046, P[..., 1]) * ss(.0, .06, P[..., 0])
    chip = ss(.0, .018, wear - n)
    rim = ss(-.03, .0, wear - n) * (1 - chip)
    streak = fbm(P * [150, 14, 150], 3, 313)
    sun = ss(MID - .03, MID + .05, P[..., 1])
    paint = mix(lin('33728a'), lin('6f9dab'), np.clip(.20 + .45 * sun + .5 * (streak - .4), 0, 1))
    bare = lin('b4bcb6') * (.78 + .4 * fbm(P * 80, 3, 314))[..., None]
    s = G.scratches(c, 260, .20, 315)
    dirt = ss(.5, .75, fbm(P * 55, 3, 316)) * (1 - c['edge'])
    col = mix(mix(paint, lin('a9bcc0'), s * .5), bare, chip)
    col = mix(mix(col, lin('25495a'), rim * .5), lin('6d6a58'), dirt * .28)
    return col, .00042 * (1 - chip) - .00012 * s, mix(.34 + .18 * sun + .12 * dirt, .68, chip) + .1 * s, 0 * n


def rusty(seed):
    return G.steel('8d9294', seed, .55, .42)


def old_glass(c):
    """Kính cũ: trong ở trước mắt, xước lăn tăn, muối và ố quanh viền. Kênh thứ tư là độ đục."""
    P, V = c['P'], 1 - c['V']                                     # V: 0 giữa, 1 mép
    haze = ss(.62, 1.02, V + .30 * (fbm(P * 45, 4, 321) - .5))
    fine, deep = G.scratches(c_flat(c, 1.), 170, .30, 322), G.scratches(c_flat(c, .6), 120, .16, 331)
    s = np.clip(.55 * fine + .9 * deep, 0, 1)
    drop = ss(.80, .86, noise(P * 330, 325)) * ss(.45, .6, fbm(P * 30, 2, 326))
    slant = P[..., 0] * .75 + P[..., 1] - MID
    shine = ss(.004, .008, slant + .028) * ss(.030, .026, slant + .028) + .7 * ss(.0, .003, slant + .038) * ss(-.032, -.035, slant)
    alpha = np.clip(.07 + .42 * haze + .42 * s + .16 * drop + .07 * np.clip(shine, 0, 1), 0, .8)
    col = mix(mix(lin('9cc0c6'), lin('b9bfae'), haze * .8), lin('e2eaea'), np.maximum(s, drop) * .8)
    return np.concatenate([col, alpha[..., None]], -1), -.00002 * s, .10 + .40 * haze + .25 * s, 0 * s


def new_glass(c):
    """Kính của mặt nạ tốt: gần như trong hẳn, chỉ mờ nhẹ sát viền."""
    P, V = c['P'], 1 - c['V']
    haze = ss(.80, 1.02, V + .15 * (fbm(P * 45, 3, 341) - .5))
    s = G.scratches(c_flat(c, 1.), 230, .10, 342)
    slant = P[..., 0] * .75 + P[..., 1] - G.MASK_Y
    shine = ss(.004, .010, slant + .024) * ss(.030, .024, slant + .024)
    alpha = np.clip(.06 + .22 * haze + .22 * s + .08 * shine, 0, .6)
    return np.concatenate([mix(lin('8fb8c0'), lin('d6e2e4'), np.maximum(s, shine)), alpha[..., None]], -1), 0 * s, .06 + .2 * haze + .1 * s, 0 * s


def c_flat(c, k):
    """Toạ độ phẳng cho vết xước: mảnh kính trải theo vòng nên u, v của nó bị cong."""
    return dict(u=c['P'][..., 0] * k, v=c['P'][..., 1] * k)


# ---------- ráp ----------
def frame_parts():
    outer, inner = skirt()
    path, out, lug = strap_path()
    frame = G.close(frame_rows())
    parts = [G.Patch(G.close(outer), old_rubber(301, skirt_ribs), HEADW, density=1.05),
             G.Patch(frame, frame_paint, HEADW, outward=frame - [0, MID, FRONT - .006], density=1.5)]
    wall = G.close(inner)
    parts.append(G.Patch(wall, old_rubber(302, None, '3c4041', '6c6f6b'), HEADW, outward=[0, MID, .17] - wall, density=.6))
    s = np.linspace(-1, 1, len(path))
    parts.append(G.strap(path, out, .0165 + .0055 * ss(.6, .1, np.abs(s)), .0030, old_rubber(303, strap_ribs), HEADW, bevel=.0009, density=1.1))
    for k in (1, -1):
        parts.append(G.box(lug * [k, 1, 1] - [k * .0020, 0, 0], [(-.12 * k, 0, 1), (0, 1, 0), (k, 0, .12)], (.0095, .0120, .0042), frame_paint, HEADW, bevel=.002, key=f'old_lug{k}', density=1.3))
        parts.append(G.box(A([k * .0845, MID + .002, .1535]), [(-.25 * k, 0, 1), (0, 1, 0), (k, 0, .25)], (.0036, .0112, .0030), rusty(304), HEADW, small=True, key='old_loop', density=1.3))
    return parts + knot(path, out)


def build():
    from build import Part
    from mathutils.bvhtree import BVHTree
    near = G.body_mesh()
    parts = frame_parts()
    old = G.Patch(G.close(lens_rows()), old_glass, HEADW, outward=A([0, 0, 1.]), density=1.5)
    new = G.Patch(G.close(G.mask_lens()), new_glass, HEADW, outward=A([0, 0, 1.]), density=.9)
    groups = [('mask_old', parts, None), ('mask_old_kinh', [old], 'mask_old'), ('mask_kinh', [new], 'mask')]
    unique = {p.key: p for _, ps, _ in groups for p in ps}
    keep, G.ATLAS = G.ATLAS, SIZE
    try:
        rects = G.pack(list(unique.values()))
    finally:
        G.ATLAS = keep
    color, normal, orm = np.full((SIZE, SIZE, 4), .3), np.tile([.5, .5, 1.], (SIZE, SIZE, 1)), np.tile([1., .7, 0.], (SIZE, SIZE, 1))
    color[..., 3] = 1
    offsets = np.cumsum([0] + [p.P.shape[0] * p.P.shape[1] for p in parts])
    P, F = np.vstack([p.P.reshape(-1, 3) for p in parts]), np.vstack([p.F + k for p, k in zip(parts, offsets)])
    tree = BVHTree.FromPolygons(np.vstack([P, G.BODY]).tolist(), np.vstack([F, near + len(P)]).tolist())
    for p in unique.values():
        if p in (old, new):
            bake_glass(p, rects[p.key], color, normal, orm)
        else:
            G.bake(p, rects[p.key], np.maximum(G.occlusion(p, tree), .35), color[..., :3], normal, orm)
    C = Image.fromarray(np.clip(color * 255 + .5, 0, 255).astype(np.uint8), 'RGBA')
    images = C, img(normal), img(orm)
    made = []
    for name, ps, parent in groups:
        offsets = np.cumsum([0] + [p.P.shape[0] * p.P.shape[1] for p in ps])
        P, N = (np.vstack([getattr(p, k).reshape(-1, 3) for p in ps]) for k in 'PN')
        F = np.vstack([p.F + k for p, k in zip(ps, offsets)])
        keep, G.ATLAS = G.ATLAS, SIZE
        UV = np.vstack([G.patch_uv(p, rects[p.key]).reshape(-1, 2) for p in ps])
        G.ATLAS = keep
        J, W = np.zeros((len(P), 4), int), np.tile([1., 0, 0, 0], (len(P), 1))
        J[:, 0] = G.bone('head')
        made.append(Part(name, P, N, UV, F, J, W, *images, parent=parent, blend=parent is not None))
        print(name, len(F), 'tam giác')
    return made


def bake_glass(p, rect, color, normal, orm):
    """Như gear.bake, thêm độ đục vào kênh alpha."""
    alpha = {}

    def mat(c):
        rgba, h, r, m = p.mat(c)
        alpha['a'] = rgba[..., 3]
        return rgba[..., :3], h, r, m
    q = object.__new__(G.Patch)
    q.__dict__.update(p.__dict__, mat=mat)
    G.bake(q, rect, np.ones(p.P.shape[:2]), color[..., :3], normal, orm)
    x, y, w, h, turn = rect
    a = alpha['a'].T if turn else alpha['a']
    color[y - G.PAD:y + h + G.PAD, x - G.PAD:x + w + G.PAD, 3] = np.pad(a, G.PAD, mode='edge')
