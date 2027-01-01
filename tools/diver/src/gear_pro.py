"""Đồ lặn đắt tiền: fins_pro, tank_big, tank_twin, bag_crate, bag_lift, suit_dry, mỗi món một node trong gear-pro.glb, cùng bộ xương với diver.glb.

Chạy: gear_pro.py <file ra> [cạnh ảnh suit, mặc định 1536] [món,món]
Đồ cứng dùng công cụ lưới hàng x cột của gear.py, chung một atlas. Đồ khô cắt từ thân MakeHuman, mô phỏng vải bằng Blender
rồi nướng nếp nhăn sang lưới nhẹ như suit.py.
"""
import os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bags
import build
import gear as G
import skeleton as sk
from bakelib import GLB, fbm, img, lin, mix, noise, ss

A, bone, joint = np.array, G.bone, G.joint
ORANGE = 'e0601a'


# ---------- chất liệu đồ mới ----------
def over(mat, where, hexa, rough=None):
    """Sơn một màu lên vùng where(c) của chất liệu có sẵn."""
    def f(c):
        col, h, r, m = mat(c)
        w = where(c)
        return mix(col, lin(hexa) * (.9 + .2 * noise(c['P'] * 300)[..., None]), w), h, r if rough is None else r * (1 - w) + rough * w, m * (1 - w)
    return f


def new_rubber(base='202427', seed=201, rough=.5, height=None):
    def f(c):
        n = fbm(c['P'] * 30, 3, seed)
        col = lin(base) * (.8 + .4 * n)[..., None]
        col = mix(col, lin(base) * 2.2, c['edge'] * .35)
        h = .00006 * fbm(c['P'] * 420, 2, seed)
        if height:
            hh, dark = height(c)
            h, col = h + hh, col * (1 - .5 * np.clip(dark, 0, 1)[..., None])
        return col, h, rough + .12 * n, 0 * n
    return f


def polished(base='c4cacd', seed=211, rough=.2, metal=.8):
    """Thép đánh bóng: vân tiện ngang rất mảnh, vài vết xước nhỏ, mờ nhẹ từng mảng."""
    def f(c):
        y, n = c['P'][..., 1], fbm(c['P'] * 14, 3, seed)
        turned = noise(np.stack([y * 2600, c['U'] * 3, y * 0], -1), seed)
        s = G.scratches(c, 260, .10, seed + 1)
        col = lin(base) * (.90 + .10 * turned + .08 * n)[..., None]
        return mix(col, lin('e8ecee'), s * .3), .000012 * turned - .00006 * s, rough + .12 * n + .06 * turned + .12 * s, metal + 0 * n
    return f


def gloss(base, seed=221):
    """Sơn tĩnh điện mới, hơi da cam."""
    def f(c):
        n = fbm(c['P'] * 12, 3, seed)
        s = G.scratches(c, 260, .08, seed + 1)
        return mix(lin(base) * (.92 + .16 * n)[..., None], lin('d8dcdd'), s * .25), .00005 * noise(c['P'] * 260, seed), .24 + .08 * n + .2 * s, 0 * n
    return f


def cylinder(body, shoulder, y0):
    """Thân và vai bình hai màu, một viền trắng mảnh ở chỗ giáp."""
    def f(c):
        y = c['P'][..., 1]
        a, b, t = body(c), shoulder(c), ss(y0 - .001, y0 + .001, y)
        col, h, r, m = (mix(p, q, t) if p.ndim > t.ndim else p * (1 - t) + q * t for p, q in zip(a, b))
        line = ss(.0045, .0035, np.abs(y - y0 + .012))
        return mix(col, lin('eef0ee'), line), h + .0003 * t, r * (1 - line) + .35 * line, m * (1 - line)
    return f


def new_webbing(seed=231):
    """Dây dệt mới: đen đều, một sọc cam, hai đường chỉ."""
    def f(c):
        u, v = c['u'] * 1000, c['v'] * 1000
        weave = np.sin(v * np.pi / 2.4 + (np.floor(u / 2.4) % 2) * np.pi) * .5 + .5
        x = np.abs(c['U'] - .5)
        col = mix(lin('262b2e'), lin(ORANGE), ss(.075, .06, x))
        col = mix(col, lin('8b9192'), np.exp(-((x - .40) / .012) ** 2) * (np.sin(v * 1.9) > -.3) * .5)
        return col * (.7 + .4 * weave)[..., None] * (.9 + .2 * fbm(c['P'] * 40, 2, seed))[..., None], .0003 * weave, .74 + .08 * weave, 0 * u
    return f


def carbon(c):
    """Sợi carbon dệt chéo 2/2 dưới lớp nhựa bóng; gờ cao su hai mép; hai vạch chữ V cam gần đầu lá."""
    side, L = np.abs((c['U'] * 2) % 1 * 2 - 1), c['V']
    x, y = c['u'] / .0052, c['v'] / .0052
    i, j = np.floor(x), np.floor(y)
    warp = (i + j) % 4 < 2
    across = np.where(warp, x - i, y - j) - .5
    along = np.where(warp, y, x)
    fibre = noise(np.stack([across * 9 + i * 3.1, along * .6 + j * .2, warp * 9.], -1), 241)
    bright = np.where(warp, .060, .013) * (.75 + .5 * fibre) * (1 - 1.6 * across ** 2)
    col = bright[..., None] * A([.93, 1., 1.07])
    h = .00010 * (1 - 4 * across ** 2)
    rough = .17 + .10 * fibre + .10 * fbm(c['P'] * 18, 3, 242)
    chevron = sum(ss(.0045, .0035, np.abs(L - at + .10 * (1 - side) ** 1.3 * .35)) for at in (.865, .885))
    rail = ss(.875, .885, side) * ss(.86, .84, L)
    paint = np.clip(chevron, 0, 1) * (1 - rail)
    col = mix(col, lin(ORANGE), paint * .95)
    rim = ss(.985, .995, side) * (1 - rail)
    col = mix(mix(col, lin('33383b'), rim * .8), lin('1b1f22') * (.8 + .5 * fbm(c['P'] * 60, 2, 243))[..., None], rail)
    s = G.scratches(c, 240, .12, 244) * ss(.5, 1, L) * (1 - rail)
    return mix(col, lin('7d8588'), s * .35), h * (1 - rail) * (1 - paint), (rough + .2 * s) * (1 - rail) + .55 * rail, 0 * s


# ---------- chân vịt carbon ----------
BLADE = .80


def fins_pro():
    """Lá dài 0,8 m (đôi cũ 0,55 m), dẹt, đuôi én; hốc cao su kín gót, không quai."""
    d, o, foot = sk.FIN_DIR['l'], joint('fin1_l'), G.points_of('foot_l', 'shin_l')
    foot = foot[foot[:, 1] < -.78]
    f = A([d[0], 0, d[2]]) / np.hypot(d[0], d[2])
    side, up = A([f[2], 0, -f[0]]), A([0, 1, 0]) - d * d[1]
    up /= np.linalg.norm(up)
    base = joint('foot_l') * [1, 0, 1]
    q = np.stack([(foot - base) @ side, foot[:, 1], (foot - base) @ f], -1)
    sole, toe, heel = q[:, 1].min(), q[:, 2].max(), q[:, 2].min()

    def weight(p):
        a = (p - o) @ d
        one, two = ss(.03, .36, a), ss(.20, .66, a)
        w = np.zeros((*a.shape, len(sk.NAMES)))
        w[..., bone('foot_l')], w[..., bone('fin1_l')], w[..., bone('fin2_l')] = 1 - one, one * (1 - two), one * two
        return w
    world = lambda x, y, z: base + x[..., None] * side + y[..., None] * A([0, 1, 0]) + z[..., None] * f
    sink = lambda x: -.014 * ss(.09, -.02, x)                   # gốc lá lặn xuống dưới gan chân, không chọc ra hông bàn chân

    # hốc: các lát cắt ngang bàn chân từ gót tới mũi, lát phía gót bị cắt ngọn ở cổ giày
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, 18, endpoint=False)
    zs = np.linspace(heel + .004, toe - .010, 30)
    mid = sole + .026
    R, C = [], []
    for z in zs:
        s = q[(np.abs(q[:, 2] - z) < .013) & (q[:, 1] < sole + .10)]
        c = A([(s[:, 0].min() + s[:, 0].max()) / 2, mid])
        R.append(G.hull_radius(s[:, :2], c, a))
        C.append(c[0])
    R = A(R) + .001
    R, C = np.maximum(R, G.gaussian_filter1d(R, 1.2, axis=0)), G.gaussian_filter1d(A(C), 1.2)
    lo, hi = zs[0], zs[-1]
    instep = lo + .60 * (hi - lo)

    def ring(z, off, squash=1., lift=0., shrink=1.):
        z = np.full(len(a), z)
        zc = np.clip(z, lo, hi)
        r = (A([np.interp(zz, zs, R[:, k]) for k, zz in enumerate(zc)]) + off) * shrink
        x, y = np.interp(zc, zs, C) + r * np.cos(a), mid + r * np.sin(a)
        blade = o[1] + (z - (o - base) @ f) * d[1] / np.hypot(d[0], d[2])
        flat = np.minimum(sole + .006, blade - .004 + sink((z - (o - base) @ f) / np.hypot(d[0], d[2])))
        y = flat + (y - flat) * squash
        # cổ giày: mép hở dốc từ gót lên mu bàn chân
        t = (z - lo) / (instep - lo)
        brim = sole + .066 - .010 * np.sin(np.pi * np.clip(t, 0, 1)) + .05 * ss(.75, 1.15, t) + lift
        return x, np.where(z < instep, np.minimum(y, brim), y), z
    rows = [world(*ring(lo + z, k, shrink=w)) for z, k, w in ((-.010, 0, 0), (-.0095, 0, .5), (-.0065, .002, .80), (-.001, .0045, .95))]
    rows += [world(*ring(lo + (hi - lo) * t, .0064 + .003 * ss(.5, .62, t) * ss(1, .88, t))) for t in (.06, .18, .34, .48, .585, .64, .74, .86, .95)]
    rows += [world(*ring(hi + z, k, w)) for z, k, w in ((.009, .0064, .97), (.020, .004, .80), (.031, -.004, .52), (.040, -.016, .22), (.041, -.03, 0))]
    P = A(rows)
    parts = [G.Patch(G.close(P), over(new_rubber('23282b', 251, .5, sole_grip), pocket_stripe, ORANGE, .45), weight, key='pro_pocket', density=1.1)]
    # lá
    us = A([-1, -.985, -.945, -.885, -.45, 0, .45, .885, .945, .985, 1])
    au = np.abs(us)
    rows, stations = [], A([-.0301, -.03, .0, .05, .10, .16, .22, .29, .38, .48, .60, .72, .798, .80])
    for x in stations:
        t = np.clip(x / BLADE, 0, 1)
        half = np.interp(x, [-.03, 0, .07, .16, .30, .50, .70, .80], [.018, .040, .061, .075, .087, .096, .101, .100])
        rail = .0095 * ss(.86, .60, t) * ss(-.03, .03, x)
        skin = (.0022 - .0010 * t) * np.where(au > .99, .2, 1)
        h = np.maximum(skin, rail * np.interp(au, [.88, .945, .985, 1], [0, 1, .75, 0]))
        if x in stations[[0, -1]]:
            h = h * (.3 if x > 0 else 0)
        along = x - (.085 * np.exp(-(us / .42) ** 2) + .018 * au ** 8) * ss(.55, 1, t) ** 1.5
        arch = sink(x) - .020 * np.sin(np.pi * t) + .006 * (us ** 2) * t
        line = o + along[:, None] * d + (us * half)[:, None] * side + arch[:, None] * up
        rows.append(np.vstack([line + h[:, None] * up, (line - h[:, None] * up)[::-1][1:-1]]))
    parts.append(G.Patch(G.close(A(rows)), carbon, weight, key='pro_blade', density=1.15))
    n = len(us)
    parts.append(G.Patch(A([rows[-1][:n], np.vstack([rows[-1][:1], rows[-1][n:][::-1], rows[-1][n - 1:n]])]), new_rubber('3a4043', 252), weight, outward=d, key='pro_tip'))
    return parts + [p.mirrored() for p in parts]


def pocket_stripe(c):
    """Hai vệt cam chạy dọc hai bên mu hốc chân."""
    u = np.abs(c['U'] - .5)
    return ss(.010, .007, np.abs(u - .125 + .05 * ss(.5, .95, c['V']))) * ss(.50, .54, c['V']) * ss(.86, .80, c['V'])


def sole_grip(c):
    under = ss(.13, .10, np.minimum(c['U'], 1 - c['U'])) * ss(.04, .08, c['V']) * ss(.8, .7, c['V'])
    bars = np.sin(c['v'] * 1000 / 7 * 2 * np.pi) * .5 + .5
    top = ss(.14, .10, np.abs(c['U'] - .5)) * ss(.60, .64, c['V']) * ss(.9, .86, c['V'])
    ribs = np.sin(c['U'] * 42 * 2 * np.pi) * .5 + .5
    return .0010 * bars * under + .0006 * ribs * top, (1 - bars) * under * .8 + (1 - ribs) * top * .5


# ---------- bình ----------
CHEST = G.rigid('chest')


def lathe(x, zc, prof, mat, sides, **kw):
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    return G.Patch(G.close(A([[(x + r * np.sin(t), y, zc + r * np.cos(t)) for t in a] for y, r in prof])), mat, CHEST, **kw)


def bottle(x, zc, R, bottom, top, mat, sides, key):
    """Bình trơn vai tròn, đế cao su."""
    k = R / .083
    body = [(bottom + .046, R), (top - .088, R), (top - .061 * k, .965 * R), (top - .038, .875 * R), (top - .019, .70 * R), (top - .005, .46 * R), (top + .004, .0265), (top + .022, .0235)]
    boot = [(bottom, 0), (bottom, .88 * R), (bottom + .007, R + .0036), (bottom + .040, R + .0036), (bottom + .045, R + .0003)]
    return [lathe(x, zc, body, mat, sides, key=key, density=1.), lathe(x, zc, boot, new_rubber('24282a', 261, .55, boot_ribs), sides, key=key + '_boot', density=.7)]


def boot_ribs(c):
    bars = ss(-.2, .4, np.sin(c['U'] * 30 * 2 * np.pi)) * ss(.60, .64, c['V']) * ss(.95, .92, c['V'])
    return .0012 * bars, bars * 0


def turned(path, radius, mat, weight=CHEST, sides=8, **kw):
    return G.tube(path, A(radius), mat, weight, sides=sides, caps=False, **kw)


def valve(x, zc, top, out):
    """Cổ van, núm xoay hướng out (+1 trái, -1 phải), bộ giảm áp phía trước."""
    at = lambda dx, h, z: A([x + dx, top + h, zc + z])
    chrome = polished('d4d9dc', 271, .16)
    return [turned([at(0, h, 0) for h in (.018, .034, .036, .070, .073)], (.0215, .0215, .0165, .0155, 0), chrome, key='post', density=1.2),
            turned([at(out * k, .051, 0) for k in (.012, .032, .034, .056, .059)], (.0085, .0085, .0175, .0165, 0), new_rubber('25292b', 272, .5, knob), key=f'knob{out}', density=1.1),
            turned([at(0, .053, z) for z in (-.031, -.028, -.012, .012, .044)], (0, .020, .0135, .0185, .0185), chrome, key='stage', density=1.1)]


def knob(c):
    bars = np.sin(c['U'] * 8 * 2 * np.pi) * .5 + .5
    on = ss(.45, .5, c['V']) * ss(.93, .9, c['V'])
    return .0012 * bars * on, (1 - bars) * on * .7


def stadium(half, zc, r, n):
    """Vòng ôm hai bình cạnh nhau (half = 0: một bình). -> đường, hướng ra"""
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, n)
    out = np.stack([np.cos(a), 0 * a, np.sin(a)], -1)
    shift = half * np.tanh(np.cos(a) * 9) if half else 0 * a
    return np.stack([shift + r * out[:, 0], 0 * a, zc + r * out[:, 2]], -1), out


def bands(half, zc, R, ys, n):
    parts, y = [], A([0, 1, 0])
    for h in ys:
        path, out = stadium(half, zc, R + .0022, n)
        path[-1] = path[0]
        parts.append(G.strap(path + [0, h, 0], out, .046, .0034, polished('b9bfc2', 273, .26), CHEST, back=False, key='pro_band', density=.8))
        back = A([0, h, zc - R - .006])
        parts.append(G.box(back, [(1, 0, 0), y, (0, 0, -1)], (.016, .019, .006), polished('d4d9dc', 274, .2), CHEST, small=True, key='pro_bolt'))
    return parts


def plate():
    """Tấm lưng thép cong, khoét cạnh, mép gấp."""
    ys = A([.125, .125, .135, .21, .30, .40, .447, .452, .452])
    half = A([0, .084, .094, .112, .104, .098, .078, .070, 0])
    xs, rows = np.linspace(-1, 1, 6), []
    for k, (h, w) in enumerate(zip(ys, half)):
        x = xs * w
        z = -.1165 + 1.3 * x ** 2 + .010 * ss(.25, .12, h)
        th = (.003 if 1 < k < 7 else .0015) * np.where(np.abs(xs) > .99, .3, 1)
        rows.append(np.vstack([np.stack([x, x * 0 + h, z - th], -1), np.stack([x, x * 0 + h, z + th], -1)[::-1]]))
    return G.Patch(G.close(A(rows)), polished('aab1b5', 275, .30), CHEST, density=.5, key='pro_plate')


def harness(hose_from, gauge_from, extra=.008):
    """Quai vai, ống thở, đồng hồ: cùng đường đi với bình cũ, nâng thêm extra cho lọt đồ khô."""
    hold = lambda p: G.skin_near(p, ('chest', 'spine', 'shoulder_l', 'shoulder_r'))
    loose = A([24, 24, 23, 23, 24, 27, 29, 28, 25, 21, 20, 20, 21, 23, 24]) / 1000 + extra
    path, out = G.hug(G.spline([(.066, .47, -.085), (.090, .530, -.045), (.103, .540, .02), (.108, .49, .09), (.114, .42, .135), (.128, .33, .140), (.155, .255, .09), (.150, .215, .0), (.100, .175, -.060)], 15), loose[:, None])
    path[0], path[-1] = (.062, .425, -.110), (.080, .165, -.104)
    path = G.gaussian_filter1d(path, .5, axis=0, mode='nearest')
    web = G.strap(path, out, .048, .005, new_webbing(), hold, key='pro_strap', density=.95)
    k = 6
    t = path[k + 1] - path[k - 1]
    t /= np.linalg.norm(t)
    ring = G.box(path[k] + out[k] * .004, [t, np.cross(t, out[k]), out[k]], (.012, .029, .004), polished('d4d9dc', 281, .18), hold, small=True, key='pro_ring')
    parts = [web, web.mirrored(), ring, ring.mirrored()]
    m = G.mouth()

    def breath(p):
        w = ss(-.05, .17, p[..., 2])[..., None]
        return CHEST(p) * (1 - w) + G.HEADW(p) * w

    def braid(c):
        x = np.sin((c['U'] * 6 + c['v'] * 160) * 2 * np.pi) * np.sin((c['U'] * 6 - c['v'] * 160) * 2 * np.pi)
        return .0004 * x, .5 - .5 * x
    hose = G.spline([hose_from, hose_from + [-.030, .022, .012], (-.150, .560, -.150), (-.172, .592, -.055), (-.165, .600, .06), (-.125, .607, .155), m + [-.032, -.008, .042]], 17)
    parts.append(G.tube(hose, .0068, new_rubber('2a2f32', 282, .45, braid), breath, sides=6, caps=False, density=.9))
    parts.append(G.tube([m + [0, -.003, z] for z in (.006, .022, .026, .046, .054, .056, .0565)], A([.012, .014, .031, .035, .029, .024, 0]), over(new_rubber('23282b', 283, .35, purge), lambda c: ss(.45, .46, c['V']) * ss(.56, .55, c['V']), ORANGE, .35), G.HEADW, sides=12, caps=False))
    gauge, go = G.hug(G.spline([(.07, .52, -.05), (.125, .50, .05), (.145, .40, .125), (.13, .30, .14), (.11, .25, .14)], 12), .030 + extra)
    parts.append(G.tube(G.spline(np.vstack([[gauge_from], [(.075, .50, -.19)], gauge[1:]]), 14), .0044, new_rubber('2a2f32', 284, .45, braid), hold, sides=4, caps=False, density=.8))
    n = go[-1]
    parts.append(G.tube([gauge[-1] - n * .009, gauge[-1] + n * .007, gauge[-1] + n * .011], A([.029, .029, .024]), dial, hold, sides=10, density=1.2))
    return parts


def purge(c):
    line = ss(.3, .05, np.abs(np.sin(c['U'] * 7 * np.pi))) * ss(.74, .76, c['V']) * ss(.95, .92, c['V'])
    return -.0012 * line, .9 * line


def dial(c):
    """Máy tính lặn: vỏ đen, mặt màn hình xanh."""
    face = ss(.80, .82, c['V'])
    col, h, r, m = new_rubber('25292b', 285, .4)(c)
    return mix(col, lin('2f7f86') * (.7 + .6 * (np.sin(c['V'] * 260) > .2))[..., None], face), h, r * (1 - face) + .12 * face, m


def tank_big():
    """Một bình to, vỏ thép xước mịn mới, vai sơn xanh."""
    zc, R, top = -.214, .0925, .424
    steel = cylinder(polished('ccd2d5', 291, .30), gloss('1f6fa8', 292), .332)
    parts = bottle(0, zc, R, -.135, top, steel, 20, 'big')
    parts += valve(0, zc, top, 1) + bands(0, zc, R, (.315, .165), 18) + [plate()]
    return parts + harness(A([-.008, top + .053, zc - .012]), A([.016, top + .046, zc - .022]))


def tank_twin():
    """Hai bình thép đánh bóng, vai cam, cầu nối có van cách ly."""
    half, zc, R, top = .0795, -.198, .0745, .416
    steel = cylinder(polished('d2d7da', 301, .15), gloss(ORANGE, 302), .336)
    left = bottle(half, zc, R, -.105, top, steel, 16, 'twin') + valve(half, zc, top, 1)
    parts = left + [p.mirrored() for p in left]
    chrome, y = polished('d4d9dc', 303, .16), top + .051
    parts += [G.tube([(x, y, zc) for x in (-.066, -.020, -.018, .018, .020, .066)], A([.0085, .0085, .015, .015, .0085, .0085]), chrome, CHEST, sides=8, caps=False),
              turned([(0, y, zc - z) for z in (.010, .030, .032, .050, .053)], (.007, .007, .0165, .0155, 0), new_rubber(ORANGE, 304, .45, knob))]
    parts += bands(half, zc, R, (.315, .165), 21) + [plate()]
    return parts + harness(A([-half - .006, top + .053, zc - .012]), A([half, top + .046, zc - .030]))


# ---------- atlas đồ cứng ----------
def hard(groups, size):
    import bpy  # noqa: F401  (mang theo mathutils)
    from mathutils.bvhtree import BVHTree
    G.ATLAS = size
    unique = {}
    for ps in groups.values():
        for p in ps:
            unique.setdefault(p.key, p)
    rects = G.pack(list(unique.values()))
    color, normal, orm = np.full((size, size, 3), .12), np.tile([.5, .5, 1.], (size, size, 1)), np.tile([1., .6, 0.], (size, size, 1))
    near, done, parts = G.body_mesh(), set(), []
    for name, ps in groups.items():
        offsets = np.cumsum([0] + [p.P.shape[0] * p.P.shape[1] for p in ps])
        P, F = np.vstack([p.P.reshape(-1, 3) for p in ps]), np.vstack([p.F + k for p, k in zip(ps, offsets)])
        tree = BVHTree.FromPolygons(np.vstack([P, G.BODY]).tolist(), np.vstack([F, near + len(P)]).tolist())
        for p in ps:
            if p.key not in done:
                done.add(p.key)
                G.bake(p, rects[p.key], np.maximum(G.occlusion(p, tree), .35), color, normal, orm)
        W = np.vstack([p.W.reshape(-1, len(sk.NAMES)) for p in ps])
        J = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, J, 1)
        parts.append((name, P, np.vstack([p.N.reshape(-1, 3) for p in ps]), np.vstack([G.patch_uv(p, rects[p.key]).reshape(-1, 2) for p in ps]), F, J, w / w.sum(1, keepdims=True)))
        print(name, len(F), 'tam giác')
    images = img(color), img(normal), img(orm).resize((size // 2, size // 2), Image.BOX)
    return [build.Part(*p, *images) for p in parts]


HARD = dict(fins_pro=fins_pro, tank_big=tank_big, tank_twin=tank_twin, bag_crate=bags.bag_crate, bag_lift=bags.bag_lift)


class NoClips(GLB):
    """Chuyển động nằm trong diver.glb, file này không có clip: bỏ mảng animations rỗng cho đúng chuẩn glTF."""
    def __init__(s, _):
        super().__init__('gear-pro - tools/diver/src/gear_pro.py')

    def save(s, path):
        if not s.j['animations']:
            del s.j['animations']
        super().save(path)


if __name__ == '__main__':
    out, size = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 1536
    names = sys.argv[3].split(',') if len(sys.argv) > 3 else [*HARD, 'suit_dry']
    parts = []
    if 'suit_dry' in names:
        import suit_dry
        parts.append(suit_dry.build(size))
    groups = {n: HARD[n]() for n in HARD if n in names}
    if groups:
        parts = hard(groups, min(2048, 1024 if size < 1024 else 2048)) + parts
    build.GLB = NoClips
    build.build(out, parts, {})
