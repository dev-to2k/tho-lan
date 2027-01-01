"""Ghẹ xanh đực còn sống (Portunus pelagicus): khắc, vẽ, bake và xuất bằng Blender (blender_kit.py), bản chính và bản nhẹ.

python3 tools/creatures/blue_crab.py                     # xuất cả hai GLB và file .blend
python3 tools/creatures/blue_crab.py --tex 512 --out D   # thử nhanh, texture nhỏ, xuất ra thư mục D
python3 tools/creatures/blue_crab.py --check             # chỉ đo cử động và đếm tam giác, không xuất
"""
import json, struct, sys
from pathlib import Path
from scipy.ndimage import distance_transform_edt
sys.path.insert(0, str(Path(__file__).resolve().parent))
from critlib import *

ROOT = Path(__file__).resolve().parents[2]
OUT, BLEND = ROOT / 'public/assets/creatures', '/mnt/project-files/studio/creatures/blend'
TAU, sin, cos = 2 * np.pi, np.sin, np.cos
X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)


def line_dist(p, pts):
    """Khoảng cách phẳng tới một đường gấp khúc."""
    best = np.full(p.shape[:-1], 9.)
    for a, b in zip(pts[:-1], pts[1:]):
        a, b = np.array(a, float), np.array(b, float)
        t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        best = np.minimum(best, np.linalg.norm(p - a - t[..., None] * (b - a), axis=-1))
    return best


# ---------- hình mai ----------
YC = .0455  # cao độ mép mai
EDGE = np.array([(0, -.0330), (.014, -.0332), (.0255, -.0320), (.0315, -.0285), (.041, -.0215), (.0505, -.0125), (.0570, -.0040), (.0590, .0015),
                 (.0540, .0095), (.0450, .0190), (.0350, .0262), (.0245, .0305), (.0215, .0288), (.0178, .0268), (.0140, .0285), (.0112, .0328), (.0050, .0338), (0, .0336)])
_ring = np.concatenate([EDGE, (EDGE * [-1, 1])[-2:0:-1], EDGE[:1]])
_arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(_ring, axis=0), axis=1))])
_arc3 = np.concatenate([_arc[:-1] - _arc[-1], _arc[:-1], _arc + _arc[-1]]) / _arc[-1]
_edge = PchipInterpolator(_arc3, np.concatenate([_ring[:-1], _ring[:-1], _ring]), axis=0)
EDGE_V = _arc[:len(EDGE)] / _arc[-1]
PROFILE = np.array([(0, .0135), (.16, .0133), (.32, .0126), (.48, .0113), (.63, .0094), (.76, .0070), (.87, .0044), (.95, .0020), (1, 0),
                    (.992, -.0020), (.955, -.0050), (.87, -.0092), (.76, -.0138), (.62, -.0178), (.44, -.0200), (.22, -.0208), (0, -.0210)])
_rim = _arc[-1] / TAU
_pl = np.concatenate([[0], np.cumsum(np.hypot(np.diff(PROFILE[:, 0]) * _rim, np.diff(PROFILE[:, 1])))])
_pl /= _pl[-1]
_prof = PchipInterpolator(_pl, PROFILE, axis=0)


def shell(U, W):
    k = _prof(U); r, y = k[..., 0], k[..., 1]
    e = _edge(W % 1.)
    under = sstep(0, -.004, y)
    steep = np.maximum(.50 * gauss(e[..., 1] - .034, .016), .12 * gauss(e[..., 1] + .034, .012))
    r = r + under * steep * (1 - r) * sstep(.35, .72, r)
    return np.stack([e[..., 0] * r, YC + y, e[..., 1] * r], -1)


shell.length, shell.circ, shell.uu = .098, _arc[-1], _pl

CORNERS = [EDGE_V[2], EDGE_V[9]]  # góc sau và góc trước của tấm lưới


def polar(a, b):
    """a: sau ra trước, b: trái sang phải, trong 0..1; đổi sang (tỉ lệ bán kính, góc viền)."""
    s, t = 2 * b - 1, 2 * a - 1; r = np.maximum(np.abs(s), np.abs(t)); q = np.maximum(r, 1e-9); vr, vf = CORNERS
    side = vr + (vf - vr) * (t / q + 1) / 2; front = vf + (.5 - vf) * (1 - np.abs(s) / q); back = vr * np.abs(s) / q
    v = np.where(np.abs(s) >= np.abs(t), side, np.where(t > 0, front, back)); return r, np.where(s < 0, 1 - v, v) % 1.


_half = PchipInterpolator(PROFILE[:9, 0], _pl[:9]), PchipInterpolator(PROFILE[:7:-1, 0], _pl[:7:-1])


def sheet(k):
    def f(U, W):
        r, v = polar(U, W); return shell(_half[k](r), v)
    f.length, f.circ = .082, .118; return f


LOBES = [(0, .013, .012, .0017), (.0125, .0185, .008, .0013), (.034, .0140, .011, .0011), (.036, -.0045, .014, .0024), (.022, -.0160, .010, .0016), (0, -.0125, .0080, .0020), (0, -.0260, .010, .0007)]
CERVICAL = [(.033, .0215), (.0255, .0085), (.0150, -.0010), (.0055, -.0035), (0, -.0030)]
CARDIAC = [(.0115, -.0030), (.0085, -.0120), (.0120, -.0190), (.0135, -.0270)]
RIDGE = [(.0575, .0020), (.0440, .0075), (.0300, .0065), (.0215, .0020)]


def dorsal(P):
    return np.stack([np.abs(P[..., 0]), P[..., 2]], -1), sstep(-.001, .0025, P[..., 1] - YC)


def shell_big(u, v, P):
    q, up = dorsal(P); s = 0
    for x, z, r, h in LOBES: s = s + h * np.exp(-((q[..., 0] - x) ** 2 + (q[..., 1] - z) ** 2) / r ** 2)
    s = s - .0017 * gauss(line_dist(q, CERVICAL), .0030) - .0014 * gauss(line_dist(q, CARDIAC), .0024)
    y = P[..., 1] - YC; front = sstep(.020, .027, P[..., 2])
    brow = -.0032 * front * gauss(y + .0050, .0026) * sstep(.026, .016, q[..., 0])                 # hõm dưới trán, nơi râu và cuống mắt nằm
    cheek = .0014 * np.exp(-((q[..., 0] - .030) ** 2 / .010 ** 2 + (y + .0095) ** 2 / .0045 ** 2)) * sstep(0, .012, P[..., 2])
    seat = -.0010 * sstep(-.014, -.018, y) * gauss(q[..., 0], .0075) * sstep(.010, -.002, P[..., 2])  # lòng máng cho yếm
    return up * s + (1 - up) * (brow + cheek + seat)


def granules(cell, seed):
    """Hạt nhám đều trên lưng, tọa độ phẳng x z."""
    r = np.random.default_rng(seed); gx, gz = np.meshgrid(np.arange(-.066, .066, cell), np.arange(-.040, .040, cell * .87))
    gx = gx + cell * .5 * (np.arange(gx.shape[0]) % 2)[:, None]
    p = np.stack([gx, gz], -1).reshape(-1, 2) + r.uniform(-.34, .34, (gx.size, 2)) * cell
    return p, r.uniform(.45, 1., len(p))


G1, G2 = granules(.00175, 5), granules(.0042, 6)


def grain(P):
    q = P[..., [0, 2]]; d, i = cells2(q, G1[0]); D, j = cells2(q, G2[0])
    return np.clip(1 - d / .00085, 0, 1) ** .8 * G1[1][i], np.clip(1 - D / .00125, 0, 1) ** .8 * (G2[1][j] - .3)


def cells2(q, pts):
    d, i = cKDTree(pts).query(q.reshape(-1, 2), workers=-1)
    return d.reshape(q.shape[:-1]), i.reshape(q.shape[:-1])


SUTURES = [[(.012, .016), (.030, .020)], [(.0085, .006), (.036, .011)], [(.0075, -.004), (.038, .000)], [(.0075, -.013), (.035, -.0105)], [(.010, -.021), (.028, -.0205)]]


SUTURES = [[(.012, .016), (.030, .020)], [(.0085, .006), (.036, .011)], [(.0075, -.004), (.038, .000)], [(.0075, -.013), (.035, -.0105)], [(.010, -.021), (.028, -.0205)]]
RIDGES = [RIDGE, [(.0165, .0125), (.0035, .0150)], [(.0105, .0035), (.0020, .0030)], [(.0330, -.0115), (.0200, -.0150)]]
GP = np.random.default_rng(4).random((60000, 3)) * (.16, .07, .17)
around = lambda v, a: np.mod(v - a + .5, 1) - .5  # khoảng cách quanh vòng tới đường dọc a


# ---------- khắc trên lưới dày ----------
def relief(sf, u, v, P, N):
    """Trả độ nhô (m) và mặt nạ cho node: ma hạt, mb gờ, mc rãnh, md riêng từng loại mảnh."""
    k = sf.shade
    if k == 'mai':
        q, up = dorsal(P); g1, g2 = grain(P); wob = .0006 * (fbm(P, 300, 2, 71) - .5); y = P[..., 1] - YC; under = sstep(-.014, -.0175, y)
        groove = np.maximum(gauss(line_dist(q, CERVICAL), .0013), gauss(line_dist(q, CARDIAC), .0011) * .9) * (.25 + .75 * sstep(.001, .009, q[..., 0]))
        ridge = np.maximum.reduce([gauss(line_dist(q, r) + wob, .0007) for r in RIDGES]); sut = np.maximum.reduce([gauss(line_dist(q, s), .0006) for s in SUTURES])
        sut = np.maximum(sut, gauss(q[..., 0], .0005) * (q[..., 1] > .004)) * under; socket = gauss(np.hypot(q[..., 0] - .0172, (y - .0005) * 1.3), .0046) * sstep(.022, .0262, q[..., 1])
        pter = gauss(np.mod(y + YC + .3 * q[..., 0], .0052) - .0026, .0004) * (1 - up) * (1 - under) * sstep(.018, .03, q[..., 0]); swell = fbm(P, 130, 3, 23) - .5
        d = up * (g1 * .00042 + g2 * .00085 + ridge * (.0007 + .0007 * g1) - groove * .0012 + swell * .0011) + (1 - up) * (g2 * .0003 + swell * .0006) - sut * .0009 - pter * .0005 - socket * .0016
        return d, dict(ma=np.clip(g1 * .55 + g2, 0, 1) * up, mb=ridge * up, mc=np.maximum.reduce([groove * up, sut, pter * .6, socket * 1.2]), md=1 - up)
    if k == 'yem': g = np.maximum.reduce([gauss(u - a, .009) for a in (.10, .20, .31, .44, .58, .76)]); return (fbm(P, 130, 3, 23) - .5) * .0006 - g * .0009, dict(mc=g)
    if k == 'ham': g = gauss(u - .56, .018); e = gauss(around(v * 2, .5), .06); return -g * .0009 - e * .0003, dict(mc=np.maximum(g, e * .5))
    if k == 'mat': e0 = V(.0135, YC, .0268); t = (P - e0) @ unit(V(.62, .30, .62)); ball = sstep(.0052, .0060, t + .0006 * sin(v * TAU * 2)); return -.0002 * gauss(t - .0054, .0004), dict(ma=ball, mb=gauss(N @ unit(V(.1, .1, 1)) - .55, .30))
    if k == 'rau': r = .5 + .5 * cos(u * sf.size[0] * TAU / .0011); return r * .00010, dict(mb=r)
    if k == 'ngon':
        sg = 1 if sf.name == 'fix' else -1; un = V(.60, .62, .50); pd = unit(V(-.66, -.10, .74)); un = unit(un - pd * (un @ pd)); w = sstep(.08, .2, u) * sstep(.97, .8, u)
        gr = sum(gauss(around(v, a), .020) for a in (.30, .70, .42, .58)) * w; rg = sum(gauss(around(v, a), .022) for a in (.25, .36, .64, .75)) * w
        return rg * .0004 - gr * .0007, dict(mb=rg, mc=gr, md=sstep(.45, .9, sg * (N @ un)))
    if k in ('coxa', 'merus', 'carpus', 'prop', 'dact', 'paddle', 'arm', 'wrist', 'palm'):
        mid = sstep(.08, .2, u) * sstep(1, .86, u); hair = 0 * u; d = (fbm(P, 210, 3, 23) - .5) * .0005
        g = np.clip(1 - cells(np.abs(P), GP)[0] / .0011, 0, 1) ** .8 * (1 if k in ('arm', 'wrist', 'palm') else .55) * (k not in ('dact', 'paddle')); d = d + g * .00042
        if k == 'palm':  # bảy gờ dọc nổi hạt, dấu riêng của càng ghẹ
            a_ = (.30, .42, .56, .70, .84, .08, .19); rg = sum(gauss(around(v, a), .019) for a in a_) * sstep(.05, .14, u) * sstep(1, .86, u); gr = sum(gauss(around(v, a + .052), .020) for a in a_) * sstep(.05, .14, u) * sstep(1, .86, u)
            d = d + rg * (.0009 + .0007 * vnoise(P, 800, 9)) - gr * .0006
        elif k in ('arm', 'wrist', 'coxa'): rg = gauss(around(v, .5), .03) * mid; gr = sum(gauss(around(v, a), .020) for a in (.43, .57)) * mid; d = d + rg * .0006 * (.6 + .8 * vnoise(P, 800, 9)) - gr * .0005
        else:
            rg = sum(gauss(around(v, a), .032) for a in (0., .5)) * mid; gr = sum(gauss(around(v, a), .020) for a in (.08, .42, .58, .92)) * mid; d = d + rg * .00050 - gr * .00060
            if k in ('prop', 'dact'): hair = gauss(around(v, .75), .050) * sstep(.04, .15, u)
            if k == 'paddle': hair = np.maximum(np.maximum(gauss(around(v, .25), .042), gauss(around(v, .75), .042)), sstep(.93, 1, u)) * sstep(.10, .25, u); vein = gauss(around(v * 2, 0.), .03) * sstep(1, .7, u) * mid; rg = np.maximum(rg, vein); d = d + vein * .0004
        if k not in ('dact', 'paddle'): j = gauss(u - .885, .013); d = d - j * .0007 + gauss(u - .925, .012) * .00025; gr = np.maximum(gr, j)
        return d, dict(ma=g, mb=np.clip(rg, 0, 1), mc=np.clip(gr, 0, 1), md=hair)
    return 0. * u, {}


# ---------- vật liệu Blender ----------
def skins():
    """Nước của game hút đỏ và kéo mọi thứ về lục lam, nên nền ngả nâu ô liu, đốm kem ấm, khớp cam nhạt."""
    import blender_kit as bk
    K = dict(ink='10191a', olive='5f5426', umber='70431c', teal='1f5c5b', sea='3a8c8c', deep='1b3672', blue='2a5cba', azure='3f8bdc', sky='a3cdf0', violet='6747ad', lilac='c0a8dc',
             plum='a82c70', rust='98371c', tip='6c1b18', cream='ffdf9f', ivory='ffeabd', joint='f2c593', orange='e8863c', hair='a8703a', silt='ab986e')
    made = {}
    class Skin(bk.Tree):
        def __init__(s, name):
            super().__init__(name); s.u, s.v, s.ma, s.mb, s.mc, s.md = (s.attr(k) for k in ('u', 'v', 'ma', 'mb', 'mc', 'md')); s.down = s.step(.05, -.6, s.facing()); s.held = []
        def keep(s, e): s.held.append(e); return e
        def grain(s, k=1.):
            """hạt kitin: lỗ kim, gợn nhỏ"""
            pit = s.cells(1500)[0]; return (s.noise(2600, 2, 31) - .5) * (.00018 * k) + (s.noise(900, 3, 33) - .5) * (.00042 * k) - s.step(.00022, .00008, pit) * (.00009 * k)
        def mottle(s, freq, cover, vec=None, seed=0, soft=.024, bend=1.3):
            """đốm kem méo chảy vào nhau, kèm mạng vân mảnh và chấm nhỏ. Trả (đốm, viền sẫm quanh đốm)"""
            q = s.keep(s.warp(bend / freq, freq * .7, seed + 3, vec)); n = s.noise(freq, 3, seed, q, .36) + cover; blob = s.step(.538 - soft, .538 + soft, n); halo = s.step(.460, .512, n) * (1. - blob)
            net = s.step(.022, .008, s.abs(s.noise(freq * .7, 2, seed + 7, q) - .5)) * s.step(.42, .49, n); d, r = s.cells(freq * 2.6, q, seed + 2); dot = s.step(.36, .20, d * (freq * 2.6)) * s.step(.62, .66, r + cover)
            return s.max(s.max(blob, net * .9), dot * .9), halo
        def spots(s, c, m, k=1.):
            """đặt đốm lên nền: viền sẫm trước, lòng kem không đều sau"""
            w, halo = m; c = s.mix(c, K['ink'], halo * (.55 * k)); tone = s.scale(K['cream'], .72 + .56 * s.noise(700, 3, 44)); return s.mix(c, s.mix(tone, K['sky'], s.step(.56, .70, s.noise(160, 2, 46)) * .35), w * (.93 * k))
        def worn(s, c, ro, h, k=1.):
            """mép mòn lộ vỏ nhạt, khe đọng bùn, cát bám mặt ngửa"""
            e = s.edge(); f = s.noise(520, 3, 83) - .5; c = s.mix(c, K['ivory'], s.step(.515, .57, e + f * .05) * (.45 * k)); c = s.mix(c, K['ink'], s.step(.485, .43, e) * .6)
            d = s.step(.55, .68, s.noise(120, 4, 95) + f * .2) * s.step(.3, .9, s.facing()) * (.42 * k); return s.mix(c, s.scale(K['silt'], .6 + .8 * s.noise(1100, 2, 84)), d), ro + d * .22, h + d * (f * .0004)
        def wet(s, k=0.): return .42 + (s.noise(420, 3, 41) - .5) * .35 + k
        def belly(s): c = s.scale(K['ivory'], .55 + .75 * s.noise(300, 4, 3)); c = s.mix(c, K['joint'], s.step(.50, .66, s.noise(75, 3, 7)) * .5); return s.mix(c, K['lilac'], s.step(.52, .66, s.noise(60, 3, 15)) * .45)
        def bristle(s, k=1.): return s.noise(1., 2, 5, s.keep(s.xyz(s.u * (90. * k), s.v * 7., 0.)))
        def xyz(s, x, y, z): return bk.E(s, s.node('ShaderNodeCombineXYZ', x, y, z).outputs[0])

    def shell(t):
        ax = t.abs(t.x); q = t.keep(t.xyz(ax + (t.noise(45, 2, 77) - .5) * .008, t.y, t.z)); long = t.keep(t.xyz(ax * .55 + (t.noise(45, 2, 78) - .5) * .008, t.y, t.z))  # hai bên gần đối xứng, đốm kéo dài theo bề ngang
        side = t.step(.016, .054, ax); back = t.step(-.004, -.032, t.z); f = t.noise(330, 4, 5)
        c = t.mix(K['olive'], K['teal'], t.step(.46, .62, t.noise(58, 4, 1, q) + (f - .5) * .3 + side * .12)); c = t.mix(c, K['umber'], t.step(.46, .58, t.noise(72, 4, 21, q) + (f - .5) * .3) * (1. - side * .8) * .8)
        c = t.mix(c, K['sea'], t.step(.52, .62, t.noise(95, 3, 14, q)) * .6); c = t.mix(c, K['azure'], t.max(side * .85, back * .55) * t.step(.36, .54, t.noise(80, 3, 9, q))); c = t.mix(c, K['ink'], t.step(.58, .68, t.noise(420, 3, 61)) * .6); c = t.scale(c, .45 + 1.1 * t.noise(1400, 3, 9))
        front = t.step(.014, .030, t.z); c = t.spots(c, t.mottle(215, side * .020 + back * .024 - front * .022 - .018, long, 1)); c = t.mix(c, K['cream'], t.mb * (.35 + .5 * t.noise(500, 2, 8)))
        c, ro, h = t.worn(c, t.wet(), t.grain(), 1. - t.ma * .7); c = t.mix(c, K['ink'], t.gauss(t.ma - .10, .10) * .35); c = t.mix(c, K['cream'], t.step(.45, .95, t.ma) * .50); c = t.mix(c, K['orange'], t.step(.80, 1., t.ma) * t.step(.48, .60, t.noise(130, 2, 88)) * .5)
        y = t.y - YC; under = t.step(-.014, -.0175, y); flank = t.step(-.017, -.006, y) * (1. - under); b = t.belly(); b = t.mix(b, t.mix(K['sea'], K['azure'], t.step(.4, .6, t.noise(110, 3, 18))), flank * .55); w, halo = t.mottle(200, .01, None, 4); b = t.mix(b, K['cream'], flank * w * .8)
        fuzz = t.step(.48, .62, t.noise(300, 3, 63)) * t.step(-.0185, -.010, y); b = t.mix(b, t.scale(K['hair'], .5 + 1.1 * t.noise(1500, 2, 64)), fuzz * .55)
        c = t.mix(c, b, t.md); return t.mix(c, t.mix(K['umber'], K['ink'], t.step(.55, 1.1, t.mc) * (1. - under)), t.mc * .78), ro + t.mc * .18, h
    def rim_tooth(t):
        n = t.noise(420, 3, 4); w = t.u + (n - .5) * .35; c = t.mix(K['teal'], K['azure'], t.step(.35, .6, t.noise(150, 3, 6))); c = t.mix(c, K['cream'], t.step(.30, .62, w)); c = t.mix(c, K['orange'], t.gauss(w - .78, .10) * .8); c = t.mix(c, K['rust'], t.step(.90, 1.0, w) * .8)
        return t.scale(t.mix(c, K['ivory'], t.down * .5), .6 + .8 * n), .42 + (n - .5) * .3, t.grain(.8)
    def thorn(t): n = t.noise(420, 3, 4); w = t.u + (n - .5) * .3; c = t.mix(K['violet'], K['lilac'], t.step(.15, .40, w)); c = t.mix(c, K['cream'], t.step(.40, .62, w)); c = t.mix(c, K['rust'], t.step(.76, .95, w)); return t.scale(c, .55 + .9 * n), .42 + (n - .5) * .2, t.grain(.5)
    def tooth(t): n = t.noise(500, 3, 3); return t.scale(t.mix(K['joint'], K['ivory'], t.step(.2, .6, t.u)), .7 + .6 * n), .36 + (n - .5) * .2, None
    def abdomen(t): c = t.mix(t.belly(), K['sky'], t.step(.30, .04, t.u) * .6); return t.mix(c, K['umber'], t.mc * .75), t.wet(.04), t.grain()
    def jaw(t): c = t.mix(t.belly(), K['sea'], t.step(.48, .62, t.noise(220, 3, 2)) * .55); c = t.mix(c, K['hair'], t.step(.56, .66, t.noise(420, 3, 12)) * .6); return t.mix(c, K['umber'], t.mc * .85), t.wet(.05), t.grain()
    def eye(t):
        n = t.noise(900, 3, 4); stalk = t.mix(t.mix(K['teal'], K['cream'], t.step(.45, .6, n)), K['orange'], t.step(.35, .48, t.u) * .6); facet = t.cells(5200)[0]; ball = t.mix(t.scale(K['olive'], 1.5), '07090a', t.step(.1, .6, t.mb + .25)); ball = t.mix(ball, K['orange'], t.step(.985, 1., t.u) * .3)
        return t.mix(stalk, ball, t.ma), .46 - t.ma * .38, t.grain(.5) * (1. - t.ma) - facet * t.ma * .25
    def feeler(t): n = t.noise(500, 3, 4); c = t.mix(t.mix(K['umber'], K['orange'], n), K['cream'], t.mb * .55); return t.mix(c, K['sea'], t.step(.25, .0, t.u) * .6), .5 + (n - .5) * .2, None
    def fringe(t): st = t.bristle(1.1); return t.mix(t.scale(K['hair'], .45 + 1.5 * st), K['joint'], t.step(.52, .66, st) * .8), .72 + (st - .5) * .2, (st - .5) * .0005

    def joints(t, c, n, lo=.07):
        """vành khớp màng nhạt, chấm cam ở ổ khớp, rãnh sẫm trước khớp"""
        e = t.u + (n - .5) * .05; pale = t.scale(t.mix(K['joint'], K['ivory'], t.step(.4, .6, t.noise(300, 3, 52))), .6 + .8 * n); c = t.mix(c, K['umber'], t.mc * .45); c = t.mix(c, pale, t.max(t.step(.86, .945, e), t.step(lo * 1.6, lo * .3, e)) * .92); return t.mix(c, K['orange'], t.gauss(e - .955, .020) * t.step(.45, .6, t.noise(260, 2, 53)) * .8)
    def limb(kind):
        def f(t):
            n = t.noise(150, 4, 3); fine = .45 + 1.1 * t.noise(1300, 3, 12); w = t.u + (n - .5) * .35; c = t.mix(K['deep'], K['blue'], t.step(.36, .50, n)); c = t.mix(c, K['azure'], t.step(.47, .60, t.noise(85, 3, 9) + (n - .5) * .3)); pale = t.belly()
            if kind == 'coxa': c = t.mix(pale, t.mix(c, K['sky'], .4), t.step(.35, .6, n) * (1. - t.down) * .8)
            elif kind == 'merus': c = t.mix(c, t.mix(K['sea'], K['olive'], t.step(.45, .6, t.noise(120, 3, 22))), t.step(.85, .35, w) * .55); c = t.spots(c, t.mottle(210, .012 - t.u * .055, None, 2, .055, .7), .45); c = t.mix(c, pale, t.down * .85)
            elif kind == 'carpus': c = t.spots(c, t.mottle(230, -.040, None, 3, .055, .7), .45); c = t.mix(c, pale, t.down * .5)
            elif kind == 'prop': c = t.mix(c, K['sky'], t.step(.45, .10, w) * .55); c = t.spots(c, t.mottle(230, -.062, None, 4, .055, .7), .45); c = t.mix(c, K['sky'], t.down * .35)
            elif kind == 'dact': c = t.mix(t.mix(c, K['azure'], .45), K['violet'], t.step(.30, .55, w)); c = t.mix(c, K['plum'], t.step(.52, .76, w)); c = t.mix(c, K['tip'], t.step(.84, .97, w))
            elif kind == 'paddle': c = t.mix(c, K['azure'], .35); c = t.mix(c, K['violet'], t.step(.50, .62, t.noise(110, 3, 27)) * .6); c = t.spots(c, t.mottle(190, -.022, None, 5, .055, .7), .45); c = t.mix(c, K['sky'], t.down * .3)
            else:  # càng: lưng xanh tím loang kem, bụng ngà ngả tím
                c = t.mix(c, K['violet'], t.step(.46, .58, t.noise(75, 3, 28) + (n - .5) * .3) * .75); c = t.mix(c, t.mix(K['sea'], K['umber'], t.step(.48, .6, n)), t.step(.52, .62, t.noise(60, 3, 29)) * (.25 if kind == 'palm' else .55))
                c = t.spots(c, t.mottle(165, (-.020 if kind == 'palm' else -.008), None, 6, .055, .7), .45); c = t.mix(c, t.mix(pale, K['lilac'], .35), t.down * .9)
            c = t.mix(c, K['ink'], t.step(.58, .68, t.noise(520, 3, 81)) * (1. - t.down) * .5); c = t.scale(c, fine); c = t.mix(c, K['ink'], t.mc * (.5 if kind == 'palm' else .3)); c = t.mix(c, K['cream'] if kind in ('palm', 'arm', 'wrist') else K['sky'], t.mb * (.1 + .5 * t.noise(700, 2, 8)) * .7)
            c, ro, h = t.worn(c, t.wet(-.02), t.grain(.75), .55); c = t.mix(c, K['cream'], t.step(.5, .95, t.ma) * .55)
            if kind not in ('dact', 'paddle'): c = joints(t, c, n)
            else: c = t.mix(c, K['joint'], t.step(.10, .04, w) * .8)
            if kind in ('prop', 'dact', 'paddle'): st = t.bristle(); c = t.mix(c, t.scale(K['hair'], .25 + 1.5 * st), t.md * .88); h = h + t.md * (st - .5) * .0005; ro = ro + t.md * .2
            return c, ro, h
        return f
    def finger(t):
        n = t.noise(140, 4, 3); w = t.u + (n - .5) * .30; c = t.mix(K['blue'], K['violet'], t.step(.42, .56, n)); c = t.spots(c, t.mottle(210, .02 - t.u * .16, None, 8, .055, .7), .45); c = t.mix(c, K['lilac'], t.down * t.step(.75, .4, w) * .8); c = t.mix(c, K['plum'], t.step(.40, .62, w) * .92); c = t.mix(c, K['tip'], t.step(.66, .90, w))
        c = t.mix(c, K['rust'], t.gauss(t.u - .07, .05) * .75); c = t.scale(c, .5 + 1.0 * t.noise(1000, 3, 12)); c = t.mix(c, K['ink'], t.mc * .6); c = t.mix(c, K['lilac'], t.mb * .35 * t.step(.9, .6, t.u)); c = t.mix(c, t.scale(K['ivory'], .6 + .7 * n), t.md * t.step(.97, .86, t.u) * .88)
        c, ro, h = t.worn(c, t.wet(-.06), t.grain(.7), .5); return c, ro, h

    fixed = dict(mai=shell, rang_mai=rim_tooth, gai=thorn, rang=tooth, yem=abdomen, ham=jaw, mat=eye, rau=feeler, rua=fringe, ngon=finger)
    def pick(sf):
        k = sf.shade
        if k not in made: t = Skin(k); made[k] = t.out(*(fixed[k] if k in fixed else limb(k))(t))
        return made[k]
    return pick


class Crab:
    def __init__(s, lite):
        s.lite = lite; s.C = Creature('blue_crab_lod1' if lite else 'blue_crab'); s.rest = {}; s.legs = []; s.pend = []; s.n = 0
        s.body(); s.face(); s.walkers(); s.swimmers(); s.claws(); s.clips()

    # --- tiện ích ---
    def add(s, name, f, nv, bone='root', shade=None, res=1., mirror=True, coarse=None, us=None, **k):
        us = np.asarray(f.uu if us is None else us)
        if s.lite:
            n = coarse[0] if coarse else max(3, int(round((len(us) - 1) * .55))); nv = coarse[1] if coarse else max(4, int(round(nv * .5)))
            if n < len(us) - 1: us = us[np.unique(np.round(np.linspace(0, len(us) - 1, n + 1)).astype(int))]
        return s.C.add(name, f, 0, nv, bone=bone, shade=shade, res=res, mirror=mirror, ulist=us, **k)

    def bones(s, name, parent, head, d, up):
        for sd, m in (('L', V(1, 1, 1)), ('R', V(-1, 1, 1))):
            s.C.bone(f'{name}_{sd}', parent if parent == 'root' else f'{parent}_{sd}', head * m)
        s.rest[name] = (unit(d), unit(up))

    def thorn(s, p, d, L, w, t, bone='root', shade=None, curl=V(0, 0, 0), up=Y, nv=5, mirror=True, res=1.2, small=False):
        """Gai dẹt; w nửa bề ngang, t nửa bề dày."""
        s.n += 1; key = None if 'mai' in shade else f'{shade}_{s.n % 3}'
        if small and s.lite: return
        d = unit(d); q = lambda a: p + d * L * a + curl * L * max(a, 0) ** 2
        f = loft([(*q(a), w * k, t * k) for a, k in ((-.30, 1.25), (.10, .96), (.50, .55), (.84, .20), (1, .03))], up=up)
        s.add(f'thorn{s.n}', f, nv, bone, shade, res, mirror, coarse=(2, 3), uvkey=key)

    # --- thân ---
    def body(s):
        C = s.C
        side = lambda v: .5 + .5 * (2 * (v - CORNERS[0]) / (CORNERS[1] - CORNERS[0]) - 1); front = lambda v: .5 + .5 * (1 - (v - CORNERS[1]) / (.5 - CORNERS[1]))
        whole = Surf('hull', shell, 2, 2, (1, 1), big=shell_big)
        for k, name in enumerate(('carapace', 'belly')):
            cut = [front(v) for v in EDGE_V[[9, 10, 11, 12, 13, 14, 15, 16]]] + ([.5 + .5 * a for a in (.16, .0)] if k == 0 else [.5])
            if s.lite: cut = [front(v) for v in EDGE_V[[9, 11, 13, 15]]] + [.5 + .5 * a for a in ((.55, 0) if k == 0 else (.5,))]
            elif k: cut = [front(v) for v in EDGE_V[[9, 11, 13, 15]]] + [.95, .84, .70, .5]
            else: cut += [.5 + .5 * a for a in (.97, .76, .62)]
            vs = sorted({round(float(c), 5) for a in cut for c in (a, 1 - a)})
            rows = [side(v) for v in EDGE_V[[2, 3, 4, 5, 6, 7, 8, 9]]] + [.5 + .5 * a for a in (-.95, .95, .30, .05, -.20, -.55)] if not s.lite else [side(v) for v in EDGE_V[[2, 4, 6, 7, 9]]] + [.06, .94]
            if k and not s.lite: rows += [.94, .87]
            us = sorted({round(float(a), 5) for a in rows})
            sf = s.C.add(name, sheet(k), 0, 4, big=None, shade='mai', res=(1.45, 1.15)[k], wrap=False, ulist=us); sf.vs = np.array(vs); sf.flip = (1., -1.)[k]; sf.hull = whole; sf.half = _half[k]
            sf.base = (lambda g: lambda U, W: (lambda r, v: whole.pos(g(r), v))(*polar(U, W)))(_half[k])
            sf.normals = (lambda g: lambda U, W: (lambda r, v: whole.normals(g(np.minimum(r, .996)), v))(*polar(U, W)))(_half[k])
        arc = lambda v: _edge(v)
        va, vb = EDGE_V[11], EDGE_V[8]  # từ răng ngoài hốc mắt tới trước gai bên
        for i in range(8):
            v = va + (vb - va) * (i / 7.) + (.0 if i else .001); p = arc(v); t = unit(arc(v + .002) - arc(v - .002)); n = V(t[1], -t[0]); n = n * np.sign(n @ p)
            fwd = t * np.sign(t[1]); d = unit(n + fwd * .55); L = (.0074, .0064, .0071, .0076, .0081, .0085, .0089, .0094)[i]
            s.thorn(V(p[0], YC + .0002, p[1]) - V(n[0], 0, n[1]) * .0008, V(d[0], .06, d[1]), L, .0032, .0018, shade='rang_mai', nv=6)
        s.thorn(V(.0560, YC + .0002, .0018), V(1, .05, .02), .0225, .0052, .0030, shade='rang_mai', curl=V(0, .02, .08), nv=9, res=1.3)
        for x, L, a in ((.0030, .0026, .05), (.0086, .0036, .22)):
            s.thorn(V(x, YC + .0006, .0325), V(a, .10, 1), L, .0021, .0013, shade='rang_mai')
        wd = (.0150, .0205, .0222, .0205, .0155, .0100, .0076, .0066, .0058, .0048, .0034, .0012)
        m = [shell(np.array(a), np.array(0.)) for a in _pl[8] + (1 - _pl[8]) * np.linspace(.04, 1, 12)[:-1]] + [V(0, YC - .0212, .006)]
        m[0] = m[0] + V(0, 0, .0022); m[1] = m[1] + V(0, 0, .0006)
        f = loft([(*m[0], .0004)] + [(*q, w, .00125 if k > 2 else .0008) for k, (q, w) in enumerate(zip(m, wd))] + [(*(m[-1] + V(0, 0, .0008)), .0002)], up=(0, -1, -.4), n=2.)
        s.add('abdomen', f, 12, shade='yem', mirror=False, res=.8)

    def face(s):
        C = s.C; e0 = V(.0135, YC + .0000, .0268); ed = unit(V(.62, .30, .62)); s.eye = e0 + ed * .0105
        s.bones('eye', 'root', e0, ed, Y)
        f = loft([(*(e0 + ed * a), r) for a, r in ((0, .0016), (.0030, .0018), (.0048, .0023), (.0060, .0032), (.0076, .0037), (.0094, .0036), (.0110, .0028), (.0120, .0015), (.0123, .0002))])
        s.add('eye', f, 12, 'eye_L', 'mat', 1.7, coarse=(5, 6))
        s.bones('ant', 'root', V(.0118, YC - .0030, .0325), V(.5, .3, .8), Y)
        b = bez(V(.0118, YC - .0030, .0315), V(.0200, YC + .0060, .0430), V(.0400, YC + .0080, .0520), 9)
        s.add('antenna', loft([(*p, .0012 * (1 - k / 8) ** 1.5 + .00028) for k, p in enumerate(b)], up=(0, 0, 1)), 5, 'ant_L', 'rau', coarse=(3, 3))
        b = bez(V(.0042, YC - .0025, .0325), V(.0050, YC + .0010, .0400), V(.0078, YC + .0070, .0415), 6)
        s.add('antennule', loft([(*p, .0010 * (1 - k / 6) + .0002) for k, p in enumerate(b)], up=(1, 0, 0)), 5, 'ant_L', 'rau', coarse=(2, 3))
        # hàm ngoài: hai tấm khép trước miệng và xúc biện
        s.bones('jaw', 'root', V(.0095, .0285, .0215), V(0, 1, .4), Z)
        zf = lambda y: float(np.interp(y, (.0235, .0270, .0310, .0350, .0390), (.0185, .0232, .0262, .0285, .0300)))
        f = loft([(*(x, y, zf(y) + .0006), w, t) for x, y, w, t in ((.0062, .0238, .0005, .0005), (.0062, .0246, .0034, .0014), (.0061, .0272, .0046, .0020), (.0060, .0305, .0049, .0022), (.0058, .0330, .0047, .0020), (.0058, .0345, .0050, .0022), (.0057, .0372, .0046, .0020), (.0054, .0390, .0032, .0014), (.0052, .0396, .0004, .0004))], up=(0, .55, 1), n=3.)
        s.add('mxp', f, 10, 'jaw_L', 'ham', coarse=(4, 5))
        f = loft([(.0120, y, zf(y) - .0006 - .0008 * k, .0016 - .0002 * k, .0012) for k, y in enumerate((.0262, .0300, .0340, .0375))] + [(.0116, .0384, .0270, .0003)], up=(0, .55, 1))
        s.add('palp', f, 6, 'jaw_L', 'ham', coarse=(2, 3))

    # --- ba đôi chân bò ---
    def walkers(s):
        for i, (az, hx, hz, k) in enumerate(((24, .0375, .0075, .97), (-4, .0385, -.0045, 1.), (-30, .0345, -.0165, .95))):
            a = np.radians(az); d = V(cos(a), 0, sin(a)); nn = np.cross(d, Y); h = V(hx, .0310, hz)
            K = h + d * .0450 * k + Y * .0260 * k; cr = K + d * .0155 * k - Y * .0030 * k; D = h + d * .0800 * k; D[1] = .0285; F = h + d * .0930 * k; F[1] = 0
            n = f'leg{i + 1}'; s.bones(n + 'a', 'root', h, K - h, Y); s.bones(n + 'b', n + 'a', K, F - K, Y); s.bones(n + 'c', n + 'b', D, F - D, Y)
            s.legs.append((i, n, h, K, F)); ax = unit(K - h); I0 = h + ax * .0095; up = nn
            r = lambda p0, p1, a0, a1, fl, **q: seg(p0, p1, a0 * k, fl, r1=a1 * k, up=up, **q)
            s.add(f'w{i}0', r(h - ax * .0130, I0 + ax * .0015, .0056, .0050, .80), 8, n + 'a_L', 'coxa', .7, coarse=(3, 5))
            s.add(f'w{i}1', r(I0 - ax * .0008, K + ax * .0012, .0050, .0056, .56, bend=Y * .0022, rim=1.06), 10, n + 'a_L', 'merus', coarse=(4, 6))
            s.add(f'w{i}2', r(K - unit(cr - K) * .0038, cr + unit(D - cr) * .001, .0045, .0050, .62, bend=Y * .0012, rim=1.05), 8, n + 'b_L', 'carpus', coarse=(4, 6))
            s.add(f'w{i}3', leaf(cr - unit(D - cr) * .0026, D + unit(D - cr) * .0008, .0050 * k, .42, .0040 * k, up, d * .0016), 10, n + 'b_L', 'prop', coarse=(4, 6))
            b = bez(D - unit(F - D) * .0024, (D + F) / 2 + d * .0036, F, 9); w = (.0024, .0036, .0041, .0040, .0035, .0027, .0018, .0009, .0001)
            s.add(f'w{i}4', loft([(*p, q * k, q * k * .48) for p, q in zip(b, w)], up=up), 8, n + 'c_L', 'dact', coarse=(4, 5))

            if s.lite: continue
            for j, (a, c, e, b_) in enumerate(((cr, (cr + D) / 2 + d * .0016, D, 'b_L'), (D, (D + F) / 2 + d * .0036, F, 'c_L'))):  # rua lông ở mép trong
                p = bez(a, c, e, 9)[1:8]; o = np.cross(nn, unit(e - a)); o = -unit(o); f = (.0040, .0050, .0055, .0054, .0048, .0042, .0036) if j == 0 else (.0034, .0041, .0043, .0039, .0032, .0024, .0012)
                s.add(f'w{i}r{j}', loft([(*(q + o * m * k * .72), m * k * .62 * g, .00035) for q, m, g in zip(p, f, (.5, .9, 1, 1, 1, .9, .3))], up=up), 4, n + b_, 'rua', .6, uvkey='rua')

    # --- đôi chân bơi ---
    def swimmers(s):
        h = V(.0265, .0345, -.0225); K = V(.0480, .0405, -.0390); cr = V(.0585, .0425, -.0455); D = V(.0735, .0420, -.0560); T = V(.0985, .0385, -.0790)
        n1 = unit(V(.12, 1, .10)); s.bones('swima', 'root', h, K - h, n1); s.bones('swimb', 'swima', K, D - K, n1); s.bones('swimc', 'swimb', D, T - D, n1); s.swim = (h, K, D, T)
        ax = unit(K - h); g = lambda *a, **q: seg(*a, up=n1, **q)
        s.add('s0', g(h - ax * .0120, h + ax * .0085, .0060, .85, r1=.0054), 10, 'swima_L', 'coxa', .7, coarse=(3, 5))
        s.add('s1', g(h + ax * .0065, K + ax * .0012, .0056, .74, r1=.0066, rim=1.05), 12, 'swima_L', 'merus', coarse=(4, 6))
        s.add('s2', g(K - unit(cr - K) * .0040, cr + unit(D - cr) * .001, .0054, .62, r1=.0058, rim=1.05), 10, 'swimb_L', 'carpus', coarse=(4, 6))
        s.add('s3', g(cr - unit(D - cr) * .0030, D + unit(D - cr) * .0010, .0062, .36, r1=.0066, rim=1.03), 12, 'swimb_L', 'prop', coarse=(4, 6))
        q = lambda t: D + (T - D) * t + n1 * .0012 * sin(np.pi * t)
        w = ((-.085, .0022, .0014), (-.05, .0036, .0017), (.05, .0060, .0017), (.18, .0082, .0016), (.34, .0097, .0015), (.50, .0101, .0013), (.66, .0094, .0011), (.80, .0077, .0009), (.91, .0052, .0007), (.975, .0027, .0005), (1, .0003, .0002))
        s.add('s4', loft([(*q(t), a, b) for t, a, b in w], up=n1), 16, 'swimc_L', 'paddle', 1.25, coarse=(6, 8))

        s.add('s5', loft([(*q(.02 + t * 1.045), a * 1.05 + .0011, .0003) for t, a, b in w[2:-1]] + [(*q(1.058), .0004, .0002)], up=n1), 14, 'swimc_L', 'rua', .5, uvkey='rua2', coarse=(5, 6))

    # --- hai càng ---
    def claws(s):
        h = V(.0310, .0330, .0175); K = h + .0700 * unit(V(.74, .13, .66)); cr = K + .0155 * unit(V(-.10, .02, 1)); pd = unit(V(-.66, -.10, .74))
        un = V(.60, .62, .50); un = unit(un - pd * (un @ pd)); side = np.cross(un, pd); q = lambda a, b, c=0.: cr + pd * a + un * b + side * c
        hg = q(.0480, .0030)
        s.bones('clawa', 'root', h, K - h, Y); s.bones('clawb', 'clawa', K, cr - K, Y); s.bones('clawc', 'clawb', cr, pd, un); s.bones('clawd', 'clawc', hg, pd, un)
        ax = unit(K - h); I0 = h + ax * .0110
        arm = seg(h - ax * .0140, I0 + ax * .002, .0070, .9, r1=.0066); s.add('c0', arm, 12, 'clawa_L', 'coxa', .7, coarse=(3, 6))
        arm = seg(I0 - ax * .001, K + ax * .002, .0070, .84, r1=.0090, bend=V(.35, .3, -.35) * .006, rim=1.04, n=2.7); sf = s.add('c1', arm, 14, 'clawa_L', 'arm', coarse=(5, 7))
        inner = unit(np.cross(Y, ax)) * -1; inner = inner * np.sign(inner @ V(-1, 0, 1))
        for a, L in ((.34, .0062), (.58, .0074), (.82, .0078)):
            s.thorn(I0 + (K - I0) * a + inner * .0068 + V(.35, .3, -.35) * .024 * a * (1 - a), inner + ax * .55 + Y * .15, L, .0021, .0019, 'clawa_L', 'gai')
        s.thorn(K - ax * .002 - inner * .0065 + Y * .002, -inner + ax * .7, .0050, .0019, .0017, 'clawa_L', 'gai', small=True)
        ca = unit(cr - K); w = seg(K - ca * .0060, cr + ca * .0028, .0078, .95, r1=.0084, bend=V(1, 0, 0) * .0016, rim=1.03, n=2.5); s.add('c2', w, 12, 'clawb_L', 'wrist', coarse=(4, 7))
        s.thorn(cr - ca * .004 - X * .0066 + Y * .002, V(-.8, .25, .6), .0064, .0021, .0018, 'clawb_L', 'gai')
        s.thorn(cr - ca * .003 + X * .0076 + Y * .001, V(.9, .2, .5), .0052, .0020, .0017, 'clawb_L', 'gai', small=True)
        palm = loft([(*q(a, b), x, y) for a, b, x, y in ((-.0040, 0, .0008, .0008), (-.0034, 0, .0046, .0052), (.0000, 0, .0062, .0074), (.0060, .0004, .0070, .0090), (.0150, .0008, .0074, .0099), (.0270, .0008, .0075, .0104), (.0380, .0004, .0070, .0102),
                     (.0450, -.0004, .0062, .0094), (.0492, -.0016, .0052, .0078), (.0520, -.0030, .0040, .0056), (.0532, -.0034, .0010, .0014))], up=un, n=2.5)
        s.add('palm', palm, 20, 'clawc_L', 'palm', 1.2, coarse=(6, 9))
        s.thorn(q(.0035, .0072, .0035), pd * .5 + un + side * .3, .0060, .0021, .0018, 'clawc_L', 'gai')
        for c_ in (.0042, -.0030): s.thorn(q(.0420, .0088, c_), pd * 1.1 + un, .0056, .0019, .0016, 'clawc_L', 'gai', small=c_ < 0)
        # ngón: fix nằm dưới, mov mở lên
        fx = bez(q(.0440, -.0046), q(.0800, -.0098), q(.1020, .0030, -.0006), 13); mv = bez(q(.0455, .0042), q(.0800, .0140), q(.1010, .0018, .0008), 13)
        pr = np.array((.88, 1, 1, .97, .92, .86, .79, .70, .60, .48, .35, .20, .03))
        for nm, k_, bn, r0, up_ in (('fix', fx, 'clawc_L', .0054, False), ('mov', mv, 'clawd_L', .0050, True)):
            f = loft([(*p, r0 * a * .74, r0 * a) for p, a in zip(k_, pr)], up=un); s.add(nm, f, 10, bn, 'ngon', 1.15, coarse=(6, 5)); sg = -1 if up_ else 1
            dl = np.linalg.norm(np.diff(k_, axis=0), axis=1); cu = np.concatenate([[0], np.cumsum(dl)]) / dl.sum()
            for j, a in enumerate(np.linspace(.16, .84, 11)):  # răng trắng, to nhỏ xen kẽ
                p = np.array([np.interp(a, cu, k_[:, m]) for m in range(3)]); rr = r0 * np.interp(a, cu, pr); big_ = (1.25 if j % 3 == 1 else .8) * (1.15 - .55 * a)
                s.thorn(p + un * sg * rr * .78, un * sg + pd * .12, .0036 * big_, .0019 * big_, .0017 * big_, bn, 'rang', up=pd, nv=5, res=.7, small=j % 2 == 0)
        s.arm = (h, K, cr, pd, un)

    # ---------- cử động ----------
    def put(s, p, side, *chain):
        """chain: (tên xương, hướng, hướng trên) trong hệ con trái; cha của xương đầu là thân."""
        G = np.eye(3)
        for name, d, up in chain:
            A = frame(d, up) @ frame(*s.rest[name]).T; q = m2q(G.T @ A); G = A
            p[f'{name}_{side}'] = q if side == 'L' else q * (1, -1, -1, 1)

    def root(s, p, off=V(0, 0, 0), pitch=0., roll=0., yaw=0., c=V(0, .042, 0)):
        """pitch>0 ngẩng mặt, roll>0 mép +X chúi xuống; quay quanh tâm thân."""
        q = qmul(quat(Y, yaw), qmul(quat(X, -pitch), quat(Z, -roll))); R = q2m(q); T = off + c - R @ c; p['root'] = q; p['root@t'] = T
        return lambda w: R.T @ (w - T)

    def feet(s, p, loc, fn):
        for i, n, h, K, F in s.legs:
            for sd, m in (('L', V(1, 1, 1)), ('R', V(-1, 1, 1))): leg_pose(p, f'{n}a_{sd}', f'{n}b_{sd}', h * m, K * m, F * m, loc(fn(i, m[0], F * m)))

    def claw(s, p, side, arm, wrist, palm, un, gape):
        n = unit(np.cross(palm, un)); s.put(p, side, ('clawa', arm, Y), ('clawb', wrist, Y), ('clawc', palm, un), ('clawd', *(turn(w, n, gape) for w in (unit(palm), unit(un))))) if s.rest else None

    def paddles(s, p, side, a, b, twist):
        """a: hướng đùi, b: hướng cẳng, twist: xoay mái chèo quanh trục của nó."""
        up = V(.12, 1, .10); up_c = turn(unit(up - unit(b) * (up @ unit(b))), unit(b), twist); s.put(p, side, ('swima', a, up), ('swimb', b, up), ('swimc', b * 1. + V(.1, -.06, -.1), up_c))

    def feelers(s, p, t, k=1., a=1.):
        for sd, m in (('L', 1), ('R', -1)):
            o = .9 * (m < 0); w = TAU * t * k
            p[f'eye_{sd}'] = qmul(quat(Y, m * a * .10 * sin(w + o)), quat(X, a * .10 * sin(w + 2 + o)))
            p[f'ant_{sd}'] = qmul(quat(Y, a * .16 * sin(2 * w + o)), quat(X, a * .20 * sin(3 * w + o)))
            p[f'jaw_{sd}'] = quat(Y, m * a * (.07 + .07 * sin(3 * w + o)))

    def clips(s):
        h, K, cr, pd, un = s.arm; R_ARM, R_WR = unit(K - h), unit(cr - K); sh, sK, sD, sT = s.swim; SA, SB = unit(sK - sh), unit(sD - sK); sides = (('L', 1), ('R', -1))

        def idle(t):
            p = {}; w = TAU * t; loc = s.root(p, V(0, .0012 * sin(2 * w), 0), .012 * sin(w), .008 * sin(w + 1)); s.feelers(p, t, 2)
            hop = {(0, 1): .10, (2, -1): .46, (1, 1): .74}
            def ft(i, sd, F):
                c = (t - hop.get((i, sd), 9)) / .09
                return F + (V(0, .009, .003 * sd) * sin(np.pi * c) if 0 < c < 1 else 0)
            s.feet(p, loc, ft)
            for sd, m in sides:
                o = 1.3 * (m < 0); s.claw(p, sd, R_ARM + V(.03, .03, 0) * sin(w + o), R_WR + V(.06, .02, 0) * sin(w + o), pd + V(.06, .05, .03) * sin(w + 1 + o), un, .10 + .08 * sin(w + o))
                s.paddles(p, sd, SA + V(0, .04, .03) * sin(w + o), SB + V(0, .07, .05) * sin(w + o + 1), .08 * sin(w + o + 2))
            return p

        def walk(t):
            p = {}; w = TAU * t; loc = s.root(p, V(.0015 * sin(4 * w), .002 + .0013 * sin(4 * w), 0), .02, .025 + .012 * sin(2 * w), .02 * sin(w)); s.feelers(p, t, 1)
            def ft(i, sd, F):
                c = (2 * t + i * .36 + (.5 if sd < 0 else 0)) % 1
                if c < WALK_DUTY: return F + X * WALK_STROKE * (.5 - c / WALK_DUTY)
                q = (c - WALK_DUTY) / (1 - WALK_DUTY); e = q * q * (3 - 2 * q); return F + V(WALK_STROKE * (e - .5), .015 * sin(np.pi * q) ** .8, 0)
            s.feet(p, loc, ft)
            for sd, m in sides:
                o = np.pi * (m < 0); s.claw(p, sd, R_ARM + V(.05 * m, .06, 0) + V(.03, .03, 0) * sin(2 * w + o), R_WR, pd + V(.10 * m, .06, .04 * sin(w + o)), un, .10)
                s.paddles(p, sd, SA + V(0, .18 + .06 * sin(2 * w + o), 0), SB + V(0, .30 + .10 * sin(2 * w + o), .1), .12 * sin(2 * w + o))
            return p

        def threat(t):
            p = {}; w = TAU * t; loc = s.root(p, V(.004 * sin(w), .012 + .002 * sin(2 * w), -.006), .36 + .04 * sin(2 * w), .03 * sin(w)); s.feelers(p, t, 1, .6)
            s.feet(p, loc, lambda i, sd, F: F + V(sd * .004, 0, 0))
            for sd, m in sides:
                o = .6 * (m < 0); k = sin(w + o); s.claw(p, sd, V(.95, .26 + .05 * k, .14), V(.84, .45, .32), V(.74 + .06 * k, .58, .34), V(-.55, .74, .1), .62 + .10 * sin(2 * w + o))
                s.paddles(p, sd, SA + V(.1, .25, 0), SB + V(.15, .35 + .08 * k, 0), .2)
            return p

        def flee(t):
            p = {}; w = TAU * t * 2; s.root(p, V(0, .050 + .004 * sin(w * 2), 0), .06 + .03 * sin(w), .30 + .03 * sin(w * 2 + 1), .10); s.feelers(p, t, 1, .5)
            for sd, m in sides:
                lead = m > 0; o = np.pi * .55 * (not lead); k = .04 * sin(w + o)
                if lead: s.claw(p, sd, V(.96, .02 + k, .34), V(.92, .02, .40), V(.86, .03 + k, .30), V(-.30, .45, .86), .06)
                else: s.claw(p, sd, V(.92, .10 + k, .22), V(.98, .08, -.05), V(.95, .10 - k, -.22), V(.20, .45, .86), .06)
                for i, n, h_, K_, F_ in s.legs:
                    b = (.28, -.10, -.50)[i] + .05 * sin(w + i + o); out = V(cos(b), 0, sin(b))
                    if lead: s.put(p, sd, (n + 'a', out * .78 + V(0, .62, 0), Y), (n + 'b', out * -.30 + V(0, -.90 + k, -.18), Y), (n + 'c', out * -.62 + V(0, -.60, -.2), Y))
                    else: s.put(p, sd, (n + 'a', out + V(0, .16 + k, 0), Y), (n + 'b', out * .62 + V(0, -.66 + k, -.26), Y), (n + 'c', out * .30 + V(0, -.80, -.30), Y))
                a = w + o; s.paddles(p, sd, V(.60 + .12 * cos(a), .42 + .22 * sin(a), -.52), V(.70, .42 + .62 * sin(a - .5), -.62 + .30 * cos(a - .5)), .75 * cos(a - .5))
            return p

        def buried(t):
            p = {}; w = TAU * t; s.root(p, V(0, -.0300 + .0005 * sin(w), 0), .60 + .006 * sin(w)); s.feelers(p, t, 2, 1.)
            for sd, m in sides:
                s.claw(p, sd, V(.66, -.80, .52), V(-.35, -.70, .62), V(-.96, -.10, .05 + .01 * sin(w)), V(.05, .55, .83), .04)
                for i, n, h_, K_, F_ in s.legs:
                    b = (.10, -.30, -.70)[i]; out = V(cos(b), 0, sin(b)); s.put(p, sd, (n + 'a', out + V(0, -.05, 0), Y), (n + 'b', out * -.15 + V(0, -.92, -.30), Y), (n + 'c', out * -.5 + V(0, -.75, -.3), Y))
                s.paddles(p, sd, SA + V(-.25, -.45, 0), SB + V(-.45, -.45, 0), .1)
            return p

        def grabbed(t):
            p = {}; w = TAU * t; s.root(p, V(0, .002 * sin(2 * w), 0), .06 * sin(2 * w), .07 * sin(w)); s.feelers(p, t, 2, 1.3)
            for sd, m in sides:
                o = 1.9 * (m < 0); k, k2 = sin(w + o), sin(2 * w + o)
                s.claw(p, sd, V(.90, .46 + .14 * k, -.05 + .28 * k2), V(.62, .66, -.35), V(.10 + .22 * k, .72, -.72 + .16 * k2), V(-.55, .55, .45), .40 + .34 * sin(2 * w + o + 1))
                for i, n, h_, K_, F_ in s.legs:
                    f_ = 2 * w + i * 2.1 + o; b = (.45, -.05, -.55)[i] + .22 * sin(f_); out = V(cos(b), 0, sin(b)); e = .35 * sin(f_ + 1)
                    s.put(p, sd, (n + 'a', out + V(0, .22 + .45 * sin(f_ + .6), 0), Y), (n + 'b', out * (.35 + e) + V(0, -.85 + .3 * e, 0), Y), (n + 'c', out * (.05 + e) + V(0, -.95, 0), Y))
                a = 3 * w + o; s.paddles(p, sd, SA + V(0, .25 + .25 * sin(a), 0), V(.66, .40 + .60 * sin(a - .6), -.66 + .25 * cos(a)), .7 * cos(a - .6))
            return p

        k = .42 if s.lite else 1
        for name, dur, fn, n in (('idle', 5., idle, 60), ('walk', WALK_T * 2, walk, 32), ('threat', 2.4, threat, 20), ('flee', .64, flee, 24), ('buried', 6., buried, 36), ('grabbed', 1.2, grabbed, 36)):
            s.C.clip(name, dur, fn, int(round(n * (k if name != 'walk' else .75 if s.lite else 1) if name != 'flee' else n * (.67 if s.lite else 1))))


WALK_T, WALK_DUTY, WALK_SPEED = .34, .56, .25
WALK_STROKE = WALK_SPEED * WALK_DUTY * WALK_T


def frame(d, up):
    d = unit(d); a = unit(np.cross(up, d)); return np.stack([a, np.cross(d, a), d], 1)


def turn(v, axis, a):
    return v * cos(a) + np.cross(axis, v) * sin(a) + axis * (axis @ v) * (1 - cos(a))


def q2m(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def m2q(m):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(m).as_quat()


def seg(p0, p1, r, flat=.82, r1=None, bend=V(0, 0, 0), up=(0, 1, 0), rim=1.14, n=2.2):
    """như critlib.seg, nhưng gốc đốt bịt kín để nhìn từ dưới không thấy lỗ"""
    r1 = r1 or r; ts = (0, .03, .12, .3, .55, .8, .92, .97, 1); k = (.02, .74, .86, .96, 1.02, 1.02, rim, rim * .96, .35)
    return loft([(*(p0 + (p1 - p0) * t + bend * 4 * t * (1 - t)), m * (r + (r1 - r) * t), m * (r + (r1 - r) * t) * flat) for t, m in zip(ts, k)], up=up, n=n)


def leaf(p0, p1, r, flat, r1, up, bend=V(0, 0, 0), n=2.3):
    """đốt chân dẹt hình lá, thắt lại ở hai đầu khớp"""
    ts = (0, .03, .10, .24, .44, .64, .82, .92, .97, 1); k = (.2, .60, .74, 1.0, 1.15, 1.08, .88, .84, .80, .3)
    return loft([(*(p0 + (p1 - p0) * t + bend * 4 * t * (1 - t)), m * (r + (r1 - r) * t), (r + (r1 - r) * t) * flat * (1 if .1 < t < .9 else min(1, m * 1.25))) for t, m in zip(ts, k)], up=up, n=n)


# ---------- đo cử động ----------
def posed(C, M, fn, t):
    p = fn(t % 1.); G = {}; A = []; heads = {b[0]: b[2] for b in C.bones}
    for n, par, hd in C.bones:
        R = q2m(p.get(n, V(0, 0, 0, 1))); T = hd - (heads[par] if par else 0) + p.get(n + '@t', 0)
        if par: Rp, Tp = G[par]; R, T = Rp @ R, Rp @ T + Tp
        G[n] = (R, T); A.append((R, T - R @ hd))
    Rs, Ts = np.stack([a[0] for a in A]), np.stack([a[1] for a in A]); j = M['J'][:, 0]
    return np.einsum('nij,nj->ni', Rs[j], M['P']) + Ts[j]


def check(crab):
    C = crab.C; C.pack(1024); M = C.mesh(); B = C.bidx(); ids = np.array([b[0] for b in C.bones])[M['J'][:, 0]]
    print('tam giác', len(M['F']), 'đỉnh', len(M['P']), 'xương', len(C.bones))
    for name, dur, fn, n in C.clips:
        Q = np.array([posed(C, M, fn, t) for t in np.linspace(0, 1, 25)]); eye = Q[:, np.char.startswith(ids, 'eye')]; top = Q[:, ids == 'root']
        low = {k: round(float(Q[:, np.char.startswith(ids, k)][..., 1].min()) * 1e3, 1) for k in ('leg', 'claw', 'swim', 'root')}
        span = np.ptp(Q[:, np.char.startswith(ids, 'claw')][..., 0], axis=1).max()
        print(f"{name:8s} thấp nhất (mm) {low} mắt cao nhất {eye[..., 1].max()*1e3:.1f} lưng cao nhất {top[..., 1].max()*1e3:.1f} lưng sau {top[:, M['P'][ids == 'root'][:, 2] < -.01][..., 1].max()*1e3:.1f} sải càng {span:.3f}")
    fn = next(c[2] for c in C.clips if c[0] == 'walk'); d = WALK_SPEED * WALK_T * 2; slip = 0; ts = np.linspace(0, 1, 33)
    Q = np.array([posed(C, M, fn, t) + X * d * t for t in ts])
    for i, n, h, K, F in crab.legs:
        for sd in 'LR':
            idx = np.where(ids == f'{n}c_{sd}')[0]; tip = idx[np.argmin(M['P'][idx, 1])]; q = Q[:, tip]; on = (q[1:, 1] < .0012) & (q[:-1, 1] < .0012); slip = max(slip, np.abs(np.diff(q[:, 0]))[on].max())
    print(f'walk: {d:.3f} m mỗi vòng, trượt lớn nhất mỗi khung {slip*1e3:.2f} mm')


# ---------- bake và xuất ----------
def build(size, out, blend):
    """Khắc và vẽ một lần; bản nhẹ dùng chung xương, ô UV và bộ ảnh thu nhỏ, nên vẫn giữ gờ, hạt, đốm."""
    import blender_kit as bk
    main, lite = Crab(False), Crab(True); check(main); check(lite); C = main.C; bk.fresh(); C.pack(size, pad=4)
    maps = bk.bake_creature(C, relief, skins(), size, step=.00028, ao=.022, reach=.003)
    miss = maps['color'].max(-1) < .004  # chỗ tia bake bắn trượt: lấy điểm ảnh gần nhất
    near = tuple(distance_transform_edt(miss, return_indices=True)[1]); print('vá', sum(int(miss[y:y + h, x:x + w].sum()) for x, y, w, h in C.rects.values()), 'điểm ảnh bake trượt')
    for k in ('color', 'normal', 'rough'): maps[k] = maps[k][near]
    def thin(): C.surfs, C.clips = lite.C.surfs, lite.C.clips
    def tidy(path):
        """bỏ chữ thừa trong phần JSON của GLB"""
        raw = Path(path).read_bytes(); n = struct.unpack('<I', raw[12:16])[0]; g = json.loads(raw[20:20 + n]); rest = raw[20 + n:]
        for a in g['animations']:
            for s_ in a['samplers']: s_.pop('interpolation', 0)
        for nd in g['nodes']:
            if 'translation' in nd: nd['translation'] = [round(x, 6) for x in nd['translation']]
        j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 20 + len(j) + len(rest)) + struct.pack('<I4s', len(j), b'JSON') + j + rest)
        print(path, Path(path).stat().st_size, 'byte')
    bk.ship(C, maps, out, blend, thin, dict(size=size, orm=min(size, 768), q=(78, 70, 70), nsize=min(size, 1280), ao_color=.45, ao_floor=.52), dict(size=512, orm=256, q=(42, 40, 45), ao_color=.45, ao_floor=.52))
    for tail in ('', '_lod1'): tidy(f'{out}/blue_crab{tail}.glb')


if __name__ == '__main__':
    arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
    if '--check' in sys.argv: check(Crab(False)); check(Crab(True))
    else: build(int(arg('--tex', 1536)), arg('--out', OUT), arg('--out', BLEND))
