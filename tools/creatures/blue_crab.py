"""Ghẹ xanh đực còn sống (Portunus pelagicus), bản chính và bản nhẹ.

python3 tools/creatures/blue_crab.py            # xuất cả hai GLB
python3 tools/creatures/blue_crab.py --tex 512  # thử nhanh, texture nhỏ
python3 tools/creatures/blue_crab.py --check    # chỉ đo cử động, không xuất
"""
import json, struct, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from critlib import *

OUT = Path(__file__).resolve().parents[2] / 'public/assets/creatures'
H, TAU, sin, cos = hexc, 2 * np.pi, np.sin, np.cos
X, Y, Z = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)

# ---------- màu con sống ----------
INK, OLIVE, TEAL, AZURE = H('18242c'), H('3c4433'), H('1f4a60'), H('2b66a8')
WHITE, IVORY, MUD = H('dcdfd0'), H('efe8d8'), H('756a50')
BLUE, DEEP, SKY, VIOLET = H('2c5cbc'), H('1d3a7c'), H('8ba6d2'), H('5f449c')
PLUM, TIP, BROWN = H('8a2f6e'), H('74241f'), H('6b4a33')


def warp(P, amp, freq, seed):
    return P + amp * np.stack([fbm(P, freq, 3, seed + k * 11) - .5 for k in range(3)], -1)


def twin(P):
    """Vân hai bên gần đối xứng qua sống lưng, lệch nhẹ như con thật."""
    Q = np.array(P, float)
    Q[..., 0] = np.sqrt(Q[..., 0] ** 2 + 1e-6) + .0035 * (vnoise(P, 45, 77) - .5) * np.sign(P[..., 0])
    return Q


def _specks(cell, seed):
    """Tâm đốm rải đều trong khối hộp quanh con ghẹ, mỗi đốm to nhỏ khác nhau."""
    r = np.random.default_rng(seed); ax = [np.arange(a, b, cell) for a, b in ((-.145, .145), (-.01, .085), (-.10, .165))]
    p = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); p += r.uniform(-.48, .48, p.shape) * cell
    return cKDTree(p), r.uniform(.25, 1., len(p)) ** .8 * cell


SPECKS = {}


def blotch(P, cover=0., cell=.0060, seed=1):
    """Đốm trắng kem tròn méo, chỗ gần nhau thì chảy vào nhau thành mạng; 0..1."""
    if (cell, seed) not in SPECKS: SPECKS[cell, seed] = _specks(cell, seed)
    tree, rad = SPECKS[cell, seed]; Q = warp(warp(P, cell * 1.1, .55 / cell, 3), cell * .55, 1.7 / cell, 8)
    d, i = tree.query(Q.reshape(-1, 3), k=7, workers=-1); f = np.exp(-(d / (rad[i] * .62)) ** 2).sum(-1).reshape(P.shape[:-1])
    f = f + cover + .30 * (fbm(P, .22 / cell, 2, 19) - .5) * 2
    return sstep(.46, .66, f) * (.78 + .22 * sstep(.5, 1.0, f))


def micro(P):
    return (fbm(P, 1300, 2, 31) - .5) * .00022 + (fbm(P, 420, 2, 33) - .5) * .00030


def rough(P, k=0.):
    return .53 + .16 * (fbm(P, 260, 3, 41) - .5) + k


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


LOBES = [(0, .013, .013, .0011), (.0125, .0185, .009, .0009), (.034, .0140, .012, .0007), (.036, -.0045, .015, .0016), (.022, -.0160, .011, .0010), (0, -.0125, .0085, .0013), (0, -.0260, .010, .0005)]
CERVICAL = [(.033, .0215), (.0255, .0085), (.0150, -.0010), (.0055, -.0035), (0, -.0030)]
CARDIAC = [(.0115, -.0030), (.0085, -.0120), (.0120, -.0190), (.0135, -.0270)]
RIDGE = [(.0575, .0020), (.0440, .0075), (.0300, .0065), (.0215, .0020)]


def dorsal(P):
    return np.stack([np.abs(P[..., 0]), P[..., 2]], -1), sstep(-.001, .0025, P[..., 1] - YC)


def shell_big(u, v, P):
    q, up = dorsal(P); s = 0
    for x, z, r, h in LOBES: s = s + h * np.exp(-((q[..., 0] - x) ** 2 + (q[..., 1] - z) ** 2) / r ** 2)
    s = s - .0011 * gauss(line_dist(q, CERVICAL), .0030) - .0009 * gauss(line_dist(q, CARDIAC), .0024)
    y = P[..., 1] - YC; front = sstep(.020, .027, P[..., 2])
    brow = -.0032 * front * gauss(y + .0050, .0026) * sstep(.026, .016, q[..., 0])                 # hõm dưới trán, nơi râu và cuống mắt nằm
    cheek = .0014 * np.exp(-((q[..., 0] - .030) ** 2 / .010 ** 2 + (y + .0095) ** 2 / .0045 ** 2)) * sstep(0, .012, P[..., 2])
    seat = -.0010 * sstep(-.014, -.018, y) * gauss(q[..., 0], .0075) * sstep(.010, -.002, P[..., 2])  # lòng máng cho yếm
    return up * s + (1 - up) * (brow + cheek + seat)


def hide(P, a=0.):
    """Nền lưng: xanh ô liu sẫm, ngả lam ra hai bên và phía sau."""
    n = fbm(P, 60, 4, 2); c = mix(INK, OLIVE, sstep(.34, .66, n))
    side = sstep(.018, .056, np.abs(P[..., 0])) * .8 + sstep(-.006, -.032, P[..., 2]) * .45
    c = mix(c, TEAL, sstep(.42, .62, fbm(P, 95, 3, 6)) * .55 + .25)
    c = mix(c, AZURE, np.clip(side + a, 0, 1) * sstep(.3, .6, fbm(P, 75, 3, 9)) * .75)
    return c * (.72 + .56 * fbm(P, 700, 3, 12))[..., None]


def cream(P, N=None):
    c = IVORY * (.94 + .22 * fbm(P, 120, 4, 3))[..., None]
    return mix(c, SKY * .9, sstep(.52, .72, fbm(P, 70, 3, 15)) * .22)


_g = np.random.default_rng(3)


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


def shell_shade(u, v, P, N):
    q, up = dorsal(P); T = twin(P)
    g1, g2 = grain(P)
    cerv, card, ridge = line_dist(q, CERVICAL), line_dist(q, CARDIAC), line_dist(q, RIDGE)
    groove = np.maximum(gauss(cerv, .0013), gauss(card, .0011) * .9)
    wob = .0006 * (fbm(P, 300, 2, 71) - .5)
    lines = np.maximum(gauss(ridge + wob, .0006), gauss(line_dist(q, [(.0165, .0125), (.0035, .0150)]) + wob, .0006))
    lines = np.maximum(lines, gauss(line_dist(q, [(.0105, .0035), (.0020, .0030)]) + wob, .0005) * .8)
    bias = -.16 + .16 * sstep(.010, .050, q[..., 0]) + .14 * sstep(.004, -.028, q[..., 1]) - .10 * sstep(.016, .032, q[..., 1])
    w = np.maximum(blotch(T, bias, .0066), .8 * blotch(T, bias - .12, .0034, 2))
    c = mix(hide(T), WHITE * (.80 + .30 * fbm(P, 500, 3, 44))[..., None], w * .88)
    c = mix(c, c * .62, np.clip(groove * .8, 0, 1)); c = mix(c, c * 1.28 + .03, np.clip(g1 * .45 + g2 * .6, 0, 1))
    silt = np.clip(groove * .55 + sstep(.58, .75, fbm(P, 85, 4, 52)) * .28 * sstep(.2, .7, N[..., 1]), 0, 1) * (1 - .6 * g1)
    c = mix(c, MUD, silt); c = mix(c, WHITE, lines * .35)
    # mặt bụng trắng ngà, rãnh giữa các tấm ức
    low = cream(P); sut = np.zeros(u.shape); under = sstep(-.014, -.0175, P[..., 1] - YC)
    for s in SUTURES: sut = np.maximum(sut, gauss(line_dist(q, s), .0006))
    sut = np.maximum(sut, gauss(q[..., 0], .0005) * (q[..., 1] > .004)) * under
    face = gauss(P[..., 2] - .034, .008) * sstep(-.003, -.008, P[..., 1] - YC)
    flank = (1 - under) * sstep(-.016, -.004, P[..., 1] - YC)
    low = mix(low, mix(TEAL, SKY, .35), flank * (.25 + .55 * sstep(.42, .62, fbm(P, 130, 3, 18)))); low = mix(low, WHITE, flank * blotch(T, -.05, .0040) * .7)
    fuzz = sstep(.50, .72, fbm(P * [1, .35, 1], 420, 3, 63)) * (1 - under) * sstep(-.0185, -.010, P[..., 1] - YC)
    low = mix(low, MUD * .9, fuzz * .45 + face * .18); low = mix(low, BROWN, sut * .6); low = low * (.88 + .30 * fbm(P, 380, 3, 64))[..., None]
    pter = gauss(np.mod(P[..., 1] * 1. + .3 * q[..., 0], .0052) - .0026, .0004) * (1 - up) * (1 - under) * sstep(.018, .03, q[..., 0])
    socket = gauss(np.hypot(q[..., 0] - .0172, (P[..., 1] - YC - .0005) * 1.3), .0046) * sstep(.022, .0262, q[..., 1])
    c = mix(low, c, up); c = mix(c, H('241f1c'), np.clip(socket * 1.15, 0, .92))
    d = up * (g1 * .00034 + g2 * .00060 + lines * (.0006 + .0005 * g1) - groove * .0007) - sut * .0006 - pter * .0003 - socket * .0016 + micro(P) * (1 + .8 * (1 - up)) + (1 - up) * g2 * .00022
    return d, c, np.clip(rough(P, .05 * (1 - up)) + .16 * silt - .05 * g1, .44, .72)


# ---------- chi ----------
def limb_shade(kind, ax=None, top=None, L=1.):
    """kind: merus, carpus, prop, dact, paddle, arm, wrist, palm"""
    def f(u, v, P, N):
        n = fbm(P, 90, 4, 3); fine = (.74 + .52 * fbm(P, 650, 3, 12))[..., None]
        down = sstep(-.05, -.65, N[..., 1]); q = warp(P, .004, 120, 5); d = micro(P) * .8; ro = rough(P, -.03)
        blue = mix(DEEP, BLUE, sstep(.34, .6, n))
        if kind == 'coxa':
            c = mix(cream(P), mix(blue, VIOLET, .25), (1 - down) * (.45 + .45 * sstep(.4, .6, n) + .25 * sstep(.4, .9, u))); c = mix(c, WHITE, blotch(P, 0., .0046) * .5)
        elif kind == 'merus':
            c = mix(blue, SKY * .92, sstep(.62, .1, u + .45 * (n - .5)) * .5); w = blotch(P, .10 - .3 * sstep(.5, 1, u), .0042); c = mix(c, WHITE, w * .74); c = mix(c, cream(P), down * .85)
        elif kind == 'carpus':
            c = mix(blue, WHITE, blotch(P, -.10, .0040) * .7); c = mix(c, cream(P), down * .5)
        elif kind == 'prop':
            c = mix(blue * 1.08, WHITE, blotch(P, -.30, .0040) * .5); c = mix(c, VIOLET, sstep(.7, 1, u) * .3); c = mix(c, SKY, down * .35)
        elif kind == 'dact':
            c = mix(BLUE * 1.05, VIOLET, sstep(.25, .62, u + .2 * (n - .5))); c = mix(c, PLUM, sstep(.55, .84, u)); c = mix(c, TIP, sstep(.80, .95, u))
        elif kind == 'paddle':
            c = mix(blue, VIOLET, sstep(.45, .7, fbm(P, 110, 3, 27)) * .55); c = mix(c, WHITE, blotch(P, -.10, .0044) * .7); c = mix(c, c * .8 + SKY * .2, down * .4)
        elif kind in ('arm', 'wrist'):
            c = mix(mix(DEEP, VIOLET, .45), blue, sstep(.4, .62, n)); c = mix(c, TEAL * .9, sstep(.5, .68, fbm(P, 55, 3, 29)) * .5)
            c = mix(c, WHITE, np.maximum(blotch(P, -.04, .0050), .7 * blotch(P, -.2, .0030, 2)) * .84); c = mix(c, cream(P), down * .9)
        else:
            c = mix(mix(DEEP, VIOLET, .62), mix(BLUE, VIOLET, .3), sstep(.38, .62, n)); c = mix(c, WHITE, np.maximum(blotch(P, -.08, .0048), .7 * blotch(P, -.2, .0030, 2)) * .82)
            c = mix(c, mix(VIOLET, BLUE, .4) * 1.1, sstep(.80, .97, u) * .5); c = mix(c, cream(P), down * .88)
        if kind != 'coxa':  # viền sẫm quanh đốm và chấm li ti, cho vân có chiều sâu
            w = blotch(P, -.02, .0050); c = mix(c, c * .68, (4 * w * (1 - w)) * .55); c = mix(c, mix(INK, DEEP, .6), sstep(.60, .74, fbm(P, 330, 3, 81)) * .45 * (1 - down))
            c = mix(c, TEAL * .9, sstep(.5, .7, fbm(P, 60, 3, 82)) * .35 * (kind not in ('dact',)))
        c = c * fine
        if kind in ('merus', 'carpus', 'prop', 'dact', 'paddle'):
            ridge = sum(gauss(np.mod(v - a + .5, 1) - .5, .030) for a in (0., .5))      # gờ hai mặt chân
            groove = sum(gauss(np.mod(v - a + .5, 1) - .5, .020) for a in (.08, .42, .58, .92))
            mid = sstep(.08, .2, u) * sstep(1, .86, u)
            d = d + (ridge * .00035 - groove * .00040) * mid * (1.3 if kind == 'dact' else 1)
            c = mix(c, c * .62, groove * mid * .5); c = mix(c, c * 1.3, ridge * mid * .35)
            if kind in ('prop', 'dact', 'paddle'):  # viền lông nâu ở mép sau
                hair = gauss(v - .75, .045) if kind != 'paddle' else np.maximum(gauss(v - .25, .040), gauss(v - .75, .040))
                st = vnoise(np.stack([u * L / .00042, v * 9, 0 * u], -1), 1., 5)
                c = mix(c, BROWN * (.7 + .8 * st)[..., None], hair * sstep(.04, .15, u) * .72); d = d + hair * (st - .5) * .0005; ro = ro + .12 * hair
            if kind == 'paddle':
                vein = gauss(np.mod(v * 2 + .5, 1) - .5, .03); d = d + vein * .0004 * sstep(1, .75, u); c = mix(c, c * .7, vein * .3)
        else:
            g = np.clip(1 - cells(P, GP)[0] / .0010, 0, 1); d = d + g * .00032 * (1 - .7 * down); c = mix(c, c * 1.3 + .03, g * .5 * (1 - down))
            if kind == 'palm':  # gờ dọc có hạt
                for a in (.30, .42, .56, .70, .84, .08):
                    r = gauss(np.mod(v - a + .5, 1) - .5, .020) * sstep(.05, .14, u) * sstep(1.0, .86, u); d = d + r * (.00080 + .0004 * vnoise(P, 700, 9)); c = mix(c, c * 1.22 + .03, r * .55)
                    s = gauss(np.mod(v - a - .055 + .5, 1) - .5, .022) * sstep(.05, .14, u) * sstep(1, .86, u); d = d - s * .0004; c = mix(c, c * .66, s * .4)
        if kind not in ('dact', 'paddle'):  # vành khớp nhạt và khe khớp
            c = mix(c, WHITE * .8, gauss(u - .955, .022) * .55); c = mix(c, c * .42, gauss(u - .885, .012) * .55); d = d - gauss(u - .885, .012) * .00045
        c = mix(c, mix(MUD, BROWN, .4), sstep(.12, .0, u) * .45)
        return d, c, np.clip(ro + .06 * down, .42, .7)
    return f


GP = np.random.default_rng(8).random((1, 3))


def export(C, path, size, ao, webp=0, **k):
    """Như Creature.build, nhưng AO có sàn để khớp không đen khi chi duỗi ra."""
    C.pack(size); C.textures(); C.bake_ao(C.mesh(), ao, dist=.022); C.tex['ao'] = .50 + .50 * C.tex['ao']; C.write(path, **k); compact(path, webp)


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
        if small and s.lite: return
        d = unit(d); s.n += 1; q = lambda a: p + d * L * a + curl * L * max(a, 0) ** 2
        f = loft([(*q(a), w * k, t * k) for a, k in ((-.30, 1.25), (.10, .96), (.50, .55), (.84, .20), (1, .03))], up=up)
        s.add(f'thorn{s.n}', f, nv, bone, shade, res, mirror, coarse=(2, 3))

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
            rows = [side(v) for v in EDGE_V[[2, 3, 4, 5, 6, 7, 8, 9]]] + [.5 + .5 * a for a in (-.95, .95, .30)] if not s.lite else [side(v) for v in EDGE_V[[2, 4, 6, 7, 9]]] + [.06, .94]
            us = sorted({round(float(a), 5) for a in rows})
            sf = s.C.add(name, sheet(k), 0, 4, big=None, shade=shell_shade, res=(1.45, .72)[k], wrap=False, ulist=us); sf.vs = np.array(vs); sf.flip = (1., -1.)[k]; sf.hull = whole; sf.half = _half[k]
            sf.base = (lambda g: lambda U, W: (lambda r, v: whole.pos(g(r), v))(*polar(U, W)))(_half[k])
            sf.normals = (lambda g: lambda U, W: (lambda r, v: whole.normals(g(np.minimum(r, .996)), v))(*polar(U, W)))(_half[k])
        arc = lambda v: _edge(v)
        def tooth_shade(u, v, P, N):
            d, c, r = shell_shade(u, v, P, N); tip = sstep(.45, .95, u); up = sstep(-.3, .2, N[..., 1])
            c = mix(cream(P), hide(twin(P), .3), up); c = mix(c, WHITE, blotch(twin(P), -.1, .0040) * .6 * up); c = mix(c, WHITE, tip * .55); return micro(P), c, r
        va, vb = EDGE_V[11], EDGE_V[8]  # từ răng ngoài hốc mắt tới trước gai bên
        for i in range(8):
            v = va + (vb - va) * (i / 7.) + (.0 if i else .001); p = arc(v); t = unit(arc(v + .002) - arc(v - .002)); n = V(t[1], -t[0]); n = n * np.sign(n @ p)
            fwd = t * np.sign(t[1]); d = unit(n + fwd * .55); L = (.0066, .0056, .0062, .0066, .0070, .0073, .0076, .0080)[i]
            s.thorn(V(p[0], YC + .0002, p[1]) - V(n[0], 0, n[1]) * .0008, V(d[0], .06, d[1]), L, .0033, .0017, shade=tooth_shade, nv=5)
        s.thorn(V(.0560, YC + .0002, .0018), V(1, .05, .02), .0225, .0052, .0030, shade=tooth_shade, curl=V(0, .02, .08), nv=8, res=1.3)
        for x, L, a in ((.0030, .0026, .05), (.0086, .0036, .22)):
            s.thorn(V(x, YC + .0006, .0325), V(a, .10, 1), L, .0021, .0013, shade=tooth_shade)
        wd = (.0150, .0205, .0222, .0205, .0155, .0100, .0076, .0066, .0058, .0048, .0034, .0012)
        m = [shell(np.array(a), np.array(0.)) for a in _pl[8] + (1 - _pl[8]) * np.linspace(.04, 1, 12)[:-1]] + [V(0, YC - .0212, .006)]
        m[0] = m[0] + V(0, 0, .0022); m[1] = m[1] + V(0, 0, .0006)
        f = loft([(*m[0], .0004)] + [(*q, w, .00125 if k > 2 else .0008) for k, (q, w) in enumerate(zip(m, wd))] + [(*(m[-1] + V(0, 0, .0008)), .0002)], up=(0, -1, -.4), n=2.)
        def abd(u, v, P, N):
            g = np.maximum.reduce([gauss(u - a, .008) for a in (.10, .20, .31, .44, .58, .76)]); c = mix(cream(P) * (.84 + .3 * fbm(P, 380, 3, 64))[..., None], mix(TEAL, SKY, .4), sstep(.30, .04, u) * .75); return micro(P) * 1.6 - g * .0007, mix(c, BROWN, g * .55), rough(P)
        s.add('abdomen', f, 12, shade=abd, mirror=False, res=.8)

    def face(s):
        C = s.C; e0 = V(.0135, YC + .0000, .0268); ed = unit(V(.62, .30, .62)); s.eye = e0 + ed * .0105
        s.bones('eye', 'root', e0, ed, Y)
        f = loft([(*(e0 + ed * a), r) for a, r in ((0, .0016), (.0030, .0018), (.0048, .0023), (.0060, .0032), (.0076, .0037), (.0094, .0036), (.0110, .0028), (.0120, .0015), (.0123, .0002))])
        def eye(u, v, P, N):
            t = (P - e0) @ ed; ball = sstep(.0052, .0060, t + .0006 * sin(v * TAU * 2)); band = gauss(N @ unit(V(.1, .1, 1)) - .55, .30)
            facet = vnoise(P, 2600, 4); c = mix(H('4f5a3c'), H('10130f'), np.clip(band + .35, 0, 1)) * (.75 + .5 * facet)[..., None]
            stalk = mix(mix(TEAL, WHITE, sstep(.45, .65, fbm(P, 400, 3, 4))), OLIVE, .3); return ball * 0, mix(stalk, c, ball), np.where(ball > .5, .17, .5)
        s.add('eye', f, 12, 'eye_L', eye, 1.7, coarse=(5, 6))
        s.bones('ant', 'root', V(.0118, YC - .0030, .0325), V(.5, .3, .8), Y)
        tone = lambda u, v, P, N: (.00012 * cos(u * 230), mix(mix(TEAL, SKY, .6), BROWN, .4 + .3 * sin(u * 60) * (u > .2)), .5 + 0 * u)
        b = bez(V(.0118, YC - .0030, .0315), V(.0200, YC + .0060, .0430), V(.0400, YC + .0080, .0520), 9)
        s.add('antenna', loft([(*p, .0012 * (1 - k / 8) ** 1.5 + .00028) for k, p in enumerate(b)], up=(0, 0, 1)), 5, 'ant_L', tone, coarse=(3, 3))
        b = bez(V(.0042, YC - .0025, .0325), V(.0050, YC + .0010, .0400), V(.0078, YC + .0070, .0415), 6)
        s.add('antennule', loft([(*p, .0010 * (1 - k / 6) + .0002) for k, p in enumerate(b)], up=(1, 0, 0)), 5, 'ant_L', tone, coarse=(2, 3))
        # hàm ngoài: hai tấm khép trước miệng và xúc biện
        s.bones('jaw', 'root', V(.0095, .0285, .0215), V(0, 1, .4), Z)
        def jaw(u, v, P, N): g = gauss(u - .56, .018); e = gauss(np.mod(v, .5) - .25, .05) ; c = mix(cream(P), mix(TEAL, SKY, .5), sstep(.45, .65, fbm(P, 180, 3, 2)) * .45); return micro(P) * 1.5 - g * .0007, mix(c, MUD * .8, np.clip(g * .7 + e * .35, 0, 1)), rough(P)
        zf = lambda y: float(np.interp(y, (.0235, .0270, .0310, .0350, .0390), (.0185, .0232, .0262, .0285, .0300)))
        f = loft([(*(x, y, zf(y) + .0006), w, t) for x, y, w, t in ((.0062, .0238, .0005, .0005), (.0062, .0246, .0034, .0014), (.0061, .0272, .0046, .0020), (.0060, .0305, .0049, .0022), (.0058, .0330, .0047, .0020), (.0058, .0345, .0050, .0022), (.0057, .0372, .0046, .0020), (.0054, .0390, .0032, .0014), (.0052, .0396, .0004, .0004))], up=(0, .55, 1), n=3.)
        s.add('mxp', f, 10, 'jaw_L', jaw, coarse=(4, 5))
        f = loft([(.0120, y, zf(y) - .0006 - .0008 * k, .0016 - .0002 * k, .0012) for k, y in enumerate((.0262, .0300, .0340, .0375))] + [(.0116, .0384, .0270, .0003)], up=(0, .55, 1))
        s.add('palp', f, 6, 'jaw_L', jaw, coarse=(2, 3))

    # --- ba đôi chân bò ---
    def walkers(s):
        for i, (az, hx, hz, k) in enumerate(((24, .0375, .0075, .97), (-4, .0385, -.0045, 1.), (-30, .0345, -.0165, .95))):
            a = np.radians(az); d = V(cos(a), 0, sin(a)); nn = np.cross(d, Y); h = V(hx, .0310, hz)
            K = h + d * .0450 * k + Y * .0260 * k; cr = K + d * .0155 * k - Y * .0030 * k; D = h + d * .0800 * k; D[1] = .0285; F = h + d * .0930 * k; F[1] = 0
            n = f'leg{i + 1}'; s.bones(n + 'a', 'root', h, K - h, Y); s.bones(n + 'b', n + 'a', K, F - K, Y); s.bones(n + 'c', n + 'b', D, F - D, Y)
            s.legs.append((i, n, h, K, F)); ax = unit(K - h); I0 = h + ax * .0095; up = nn
            r = lambda p0, p1, a0, a1, fl, **q: seg(p0, p1, a0 * k, fl, r1=a1 * k, up=up, **q)
            s.add(f'w{i}0', r(h - ax * .0130, I0 + ax * .0015, .0056, .0050, .80), 8, n + 'a_L', limb_shade('coxa'), .7, coarse=(3, 5))
            s.add(f'w{i}1', r(I0 - ax * .0008, K + ax * .0012, .0050, .0056, .56, bend=Y * .0022, rim=1.06), 10, n + 'a_L', limb_shade('merus'), coarse=(4, 6))
            s.add(f'w{i}2', r(K - unit(cr - K) * .0038, cr + unit(D - cr) * .001, .0045, .0050, .62, bend=Y * .0012, rim=1.05), 8, n + 'b_L', limb_shade('carpus'), coarse=(4, 6))
            s.add(f'w{i}3', r(cr - unit(D - cr) * .0026, D + unit(D - cr) * .0008, .0047, .0036, .50, bend=d * .0016, rim=1.05), 10, n + 'b_L', limb_shade('prop', L=.03), coarse=(4, 6))
            b = bez(D - unit(F - D) * .0024, (D + F) / 2 + d * .0036, F, 9); w = (.0024, .0035, .0038, .0036, .0031, .0024, .0016, .0008, .0001)
            s.add(f'w{i}4', loft([(*p, q * k, q * k * .48) for p, q in zip(b, w)], up=up), 8, n + 'c_L', limb_shade('dact', L=.03), coarse=(4, 5))

    # --- đôi chân bơi ---
    def swimmers(s):
        h = V(.0265, .0345, -.0225); K = V(.0480, .0405, -.0390); cr = V(.0585, .0425, -.0455); D = V(.0735, .0420, -.0560); T = V(.0985, .0385, -.0790)
        n1 = unit(V(.12, 1, .10)); s.bones('swima', 'root', h, K - h, n1); s.bones('swimb', 'swima', K, D - K, n1); s.bones('swimc', 'swimb', D, T - D, n1); s.swim = (h, K, D, T)
        ax = unit(K - h); g = lambda *a, **q: seg(*a, up=n1, **q)
        s.add('s0', g(h - ax * .0120, h + ax * .0085, .0060, .85, r1=.0054), 10, 'swima_L', limb_shade('coxa'), .7, coarse=(3, 5))
        s.add('s1', g(h + ax * .0065, K + ax * .0012, .0056, .74, r1=.0066, rim=1.05), 12, 'swima_L', limb_shade('merus'), coarse=(4, 6))
        s.add('s2', g(K - unit(cr - K) * .0040, cr + unit(D - cr) * .001, .0054, .62, r1=.0058, rim=1.05), 10, 'swimb_L', limb_shade('carpus'), coarse=(4, 6))
        s.add('s3', g(cr - unit(D - cr) * .0030, D + unit(D - cr) * .0010, .0062, .36, r1=.0066, rim=1.03), 12, 'swimb_L', limb_shade('prop', L=.02), coarse=(4, 6))
        q = lambda t: D + (T - D) * t + n1 * .0012 * sin(np.pi * t)
        w = ((-.085, .0022, .0014), (-.05, .0036, .0017), (.05, .0060, .0017), (.18, .0082, .0016), (.34, .0097, .0015), (.50, .0101, .0013), (.66, .0094, .0011), (.80, .0077, .0009), (.91, .0052, .0007), (.975, .0027, .0005), (1, .0003, .0002))
        s.add('s4', loft([(*q(t), a, b) for t, a, b in w], up=n1), 16, 'swimc_L', limb_shade('paddle', L=.034), 1.25, coarse=(6, 8))

    # --- hai càng ---
    def claws(s):
        global GP
        h = V(.0310, .0330, .0175); K = h + .0700 * unit(V(.74, .13, .66)); cr = K + .0155 * unit(V(-.10, .02, 1)); pd = unit(V(-.66, -.10, .74))
        un = V(.60, .62, .50); un = unit(un - pd * (un @ pd)); side = np.cross(un, pd); q = lambda a, b, c=0.: cr + pd * a + un * b + side * c
        hg = q(.0480, .0030)
        s.bones('clawa', 'root', h, K - h, Y); s.bones('clawb', 'clawa', K, cr - K, Y); s.bones('clawc', 'clawb', cr, pd, un); s.bones('clawd', 'clawc', hg, pd, un)
        ax = unit(K - h); I0 = h + ax * .0110
        t = np.random.default_rng(4).random((9000, 3)) * (.16, .07, .17) + (0, .0, 0); GP = t
        arm = seg(h - ax * .0140, I0 + ax * .002, .0070, .9, r1=.0066); s.add('c0', arm, 12, 'clawa_L', limb_shade('coxa'), .7, coarse=(3, 6))
        arm = seg(I0 - ax * .001, K + ax * .002, .0070, .84, r1=.0090, bend=V(.35, .3, -.35) * .006, rim=1.04, n=2.7); sf = s.add('c1', arm, 14, 'clawa_L', limb_shade('arm'), coarse=(5, 7))
        spine_tone = lambda base: (lambda u, v, P, N: (micro(P) * .5, mix(mix(base, WHITE, .35), mix(WHITE, TIP, .25), sstep(.25, .8, u)) * (.8 + .4 * fbm(P, 500, 2, 6))[..., None], .5 + 0 * u))
        inner = unit(np.cross(Y, ax)) * -1; inner = inner * np.sign(inner @ V(-1, 0, 1))
        for a, L in ((.34, .0062), (.58, .0074), (.82, .0078)):
            s.thorn(I0 + (K - I0) * a + inner * .0068 + V(.35, .3, -.35) * .024 * a * (1 - a), inner + ax * .55 + Y * .15, L, .0021, .0019, 'clawa_L', spine_tone(VIOLET))
        s.thorn(K - ax * .002 - inner * .0065 + Y * .002, -inner + ax * .7, .0050, .0019, .0017, 'clawa_L', spine_tone(VIOLET), small=True)
        ca = unit(cr - K); w = seg(K - ca * .0060, cr + ca * .0028, .0078, .95, r1=.0084, bend=V(1, 0, 0) * .0016, rim=1.03, n=2.5); s.add('c2', w, 12, 'clawb_L', limb_shade('wrist'), coarse=(4, 7))
        s.thorn(cr - ca * .004 - X * .0066 + Y * .002, V(-.8, .25, .6), .0064, .0021, .0018, 'clawb_L', spine_tone(VIOLET))
        s.thorn(cr - ca * .003 + X * .0076 + Y * .001, V(.9, .2, .5), .0052, .0020, .0017, 'clawb_L', spine_tone(VIOLET), small=True)
        palm = loft([(*q(a, b), x, y) for a, b, x, y in ((-.0040, 0, .0008, .0008), (-.0034, 0, .0046, .0052), (.0000, 0, .0062, .0074), (.0060, .0004, .0070, .0090), (.0150, .0008, .0074, .0099), (.0270, .0008, .0075, .0104), (.0380, .0004, .0070, .0102),
                     (.0450, -.0004, .0062, .0094), (.0492, -.0016, .0052, .0078), (.0520, -.0030, .0040, .0056), (.0532, -.0034, .0010, .0014))], up=un, n=2.5)
        s.add('palm', palm, 20, 'clawc_L', limb_shade('palm'), 1.2, coarse=(6, 9))
        s.thorn(q(.0035, .0072, .0035), pd * .5 + un + side * .3, .0060, .0021, .0018, 'clawc_L', spine_tone(VIOLET))
        for c_ in (.0042, -.0030): s.thorn(q(.0420, .0088, c_), pd * 1.1 + un, .0056, .0019, .0016, 'clawc_L', spine_tone(VIOLET), small=c_ < 0)
        # ngón: fix nằm dưới, mov mở lên
        fx = bez(q(.0440, -.0046), q(.0800, -.0098), q(.1020, .0030, -.0006), 13); mv = bez(q(.0455, .0042), q(.0800, .0140), q(.1010, .0018, .0008), 13)
        pr = np.array((.88, 1, 1, .97, .92, .86, .79, .70, .60, .48, .35, .20, .03))
        def finger(up_):
            sg = -1 if up_ else 1
            def g(u, v, P, N):
                n = fbm(P, 110, 4, 3); inn = sstep(.45, .9, sg * (N @ un)); down = sstep(-.1, -.7, N[..., 1])
                c = mix(mix(DEEP, VIOLET, .5), mix(BLUE, VIOLET, .35) * 1.1, sstep(.36, .62, n)); c = mix(c, WHITE, blotch(P, -.15, .0044) * .6 * sstep(.6, .3, u)); c = mix(c, SKY * .95, down * .55 * sstep(.75, .4, u))
                c = mix(c, PLUM, sstep(.46, .70, u + .12 * (n - .5)) * .85); c = mix(c, TIP, sstep(.64, .84, u + .1 * (n - .5))); c = mix(c, IVORY, inn * .8 * sstep(.95, .8, u))
                c = mix(c, H('6e241d'), gauss(u - .05, .05) * .7); c = c * (.76 + .48 * fbm(P, 600, 3, 12))[..., None]
                gr = sum(gauss(np.mod(v - a + .5, 1) - .5, .022) for a in (.30, .70, .42, .58)) * sstep(.08, .2, u) * sstep(.97, .8, u); c = mix(c, c * .62, gr * .5)
                return micro(P) * .7 - gr * .0005, c, np.clip(rough(P, -.07), .4, .6)
            return g
        for nm, k_, bn, r0, up_ in (('fix', fx, 'clawc_L', .0054, False), ('mov', mv, 'clawd_L', .0050, True)):
            f = loft([(*p, r0 * a * .74, r0 * a) for p, a in zip(k_, pr)], up=un); s.add(nm, f, 10, bn, finger(up_), 1.15, coarse=(6, 5)); sg = -1 if up_ else 1
            dl = np.linalg.norm(np.diff(k_, axis=0), axis=1); cu = np.concatenate([[0], np.cumsum(dl)]) / dl.sum()
            for j, a in enumerate(np.linspace(.16, .84, 11)):  # răng trắng, to nhỏ xen kẽ
                p = np.array([np.interp(a, cu, k_[:, m]) for m in range(3)]); rr = r0 * np.interp(a, cu, pr); big_ = (1.25 if j % 3 == 1 else .8) * (1.15 - .55 * a)
                s.thorn(p + un * sg * rr * .78, un * sg + pd * .12, .0036 * big_, .0019 * big_, .0017 * big_, bn, lambda u, v, P, N: (0 * u, mix(IVORY, WHITE, u) * (.88 + .2 * fbm(P, 400, 2, 3))[..., None], .42 + 0 * u), up=pd, nv=5, res=.7, small=j % 2 == 0)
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
            p = {}; w = TAU * t; s.root(p, V(0, -.0570 + .0005 * sin(w), 0), .60 + .006 * sin(w)); s.feelers(p, t, 2, 1.)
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


# ---------- nén GLB ----------
def compact(path, webp=0):
    """Pháp tuyến 8 bit, UV và góc quay 16 bit, gộp khung hình trùng nhau; webp>0 thì nén lại cả ảnh pháp tuyến và ORM."""
    raw = Path(path).read_bytes(); jl = struct.unpack('<I', raw[12:16])[0]; g = json.loads(raw[20:20 + jl]); b = raw[28 + jl:]
    acc, bv = g['accessors'], g['bufferViews']; data = [b[v['byteOffset']:v['byteOffset'] + v['byteLength']] for v in bv]; f = lambda a, n: np.frombuffer(data[a['bufferView']], np.float32).reshape(-1, n)
    at = g['meshes'][0]['primitives'][0]['attributes']; seen = set()
    def put(a, arr, ct, stride=None):
        data[a['bufferView']] = arr.tobytes(); a.update(componentType=ct, normalized=True); a.pop('min', 0); a.pop('max', 0)
        if stride: bv[a['bufferView']]['byteStride'] = stride
    n = acc[at['NORMAL']]; v = np.round(f(n, 3) * 127).astype(np.int8); put(n, np.pad(v, ((0, 0), (0, 1))), 5120, 4)
    t = acc[at['TEXCOORD_0']]; put(t, np.round(np.clip(f(t, 2), 0, 1) * 65535).astype(np.uint16), 5123)
    for an in g['animations']:
        for c in an['channels']:
            if c['target']['path'] != 'rotation': continue
            sm = an['samplers'][c['sampler']]; i = sm['output']
            if i in seen: continue
            seen.add(i); q = f(acc[i], 4)
            if np.abs(q - q[0]).max() < 1e-5:  # xương đứng yên chỉ cần hai khung
                ti = acc[sm['input']]; key = ('hold', sm['input'])
                if key not in seen:
                    seen.add(key); g.setdefault('_hold', {})[sm['input']] = len(acc); acc.append(dict(bufferView=len(bv), componentType=5126, count=2, type='SCALAR', min=ti['min'], max=ti['max'])); bv.append(dict(buffer=0)); data.append(np.array([ti['min'][0], ti['max'][0]], np.float32).tobytes())
                sm['input'] = g['_hold'][sm['input']]; q = q[[0, -1]]; acc[i]['count'] = 2
            put(acc[i], np.round(q * 32767).astype(np.int16), 5122)
    g.pop('_hold', 0)
    # dồn mọi khung hình vào một bufferView để phần JSON gọn lại
    used = {i for an in g['animations'] for sm in an['samplers'] for i in (sm['input'], sm['output'])}; blob = bytearray(); moved = set()
    for i, a in enumerate(acc):
        if i not in used: continue
        blob.extend(b'\0' * (-len(blob) % 4)); moved.add(a['bufferView']); a['byteOffset'] = len(blob); blob.extend(data[a['bufferView']]); a['bufferView'] = -1
    keep = [i for i in range(len(bv)) if i not in moved]; new = {o: k for k, o in enumerate(keep)}; new[-1] = len(keep)
    for a in acc: a['bufferView'] = new[a['bufferView']]
    for im in g['images']: im['bufferView'] = new[im['bufferView']]
    same, twin_of = {}, {}  # kênh đứng yên trùng nhau dùng chung một accessor
    for i in sorted(used):
        a = acc[i]; n_ = a['count'] * dict(SCALAR=1, VEC3=3, VEC4=4)[a['type']] * (2 if a['componentType'] == 5122 else 4)
        twin_of[i] = same.setdefault((a['type'], a['componentType'], bytes(blob[a['byteOffset']:a['byteOffset'] + n_])), i)
    for an in g['animations']:
        for sm in an['samplers']: sm.update(input=twin_of[sm['input']], output=twin_of[sm['output']])
    used = set(twin_of.values())
    for nd in g['nodes']:
        if 'translation' in nd: nd['translation'] = [round(x, 6) for x in nd['translation']]
    if webp:
        for k, im in enumerate(g['images']):
            if im['mimeType'] == 'image/webp': continue
            o = io.BytesIO(); i = im['bufferView']; Image.open(io.BytesIO(data[keep[i]])).save(o, 'WEBP', quality=webp, method=6)
            data[keep[i]] = o.getvalue(); im['mimeType'] = 'image/webp'; g['textures'][k] = dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=k)))
    live = sorted({*used, *at.values(), g['meshes'][0]['primitives'][0]['indices'], g['skins'][0]['inverseBindMatrices']}); idx = {o: k for k, o in enumerate(live)}
    for an in g['animations']:
        for sm in an['samplers']: sm.update(input=idx[sm['input']], output=idx[sm['output']]); sm.pop('interpolation', 0)
    for k in at: at[k] = idx[at[k]]
    g['meshes'][0]['primitives'][0]['indices'] = idx[g['meshes'][0]['primitives'][0]['indices']]; g['skins'][0]['inverseBindMatrices'] = idx[g['skins'][0]['inverseBindMatrices']]
    acc = g['accessors'] = [acc[i] for i in live]; bv = g['bufferViews'] = [bv[i] for i in keep] + [dict(buffer=0)]; data = [data[i] for i in keep] + [bytes(blob)]
    print('KB: khung hình', len(blob) // 1024, 'JSON', len(json.dumps(g, separators=(',', ':'))) // 1024)
    for k in ('extensionsUsed', 'extensionsRequired'): g[k] = [*g[k], 'KHR_mesh_quantization']
    buf = bytearray()
    for v, d in zip(bv, data):
        buf.extend(b'\0' * (-len(buf) % 4)); v.update(byteOffset=len(buf), byteLength=len(d)); buf.extend(d)
    buf.extend(b'\0' * (-len(buf) % 4)); g['buffers'] = [dict(byteLength=len(buf))]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    Path(path).write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
    print(f'{path}: {Path(path).stat().st_size / 1024:.0f} KB')


if __name__ == '__main__':
    tex = int(sys.argv[sys.argv.index('--tex') + 1]) if '--tex' in sys.argv else 1024; main = Crab(False); check(main)
    if '--check' not in sys.argv:
        export(main.C, str(OUT / 'blue_crab.glb'), tex, min(tex, 1024), ormsize=512, q=86, qn=86, aomul=.55)
        if '--main' not in sys.argv:
            small = Crab(True); check(small); export(small.C, str(OUT / 'blue_crab_lod1.glb'), 512, 512, webp=70, ormsize=256, q=68, qn=92, aomul=.55)
