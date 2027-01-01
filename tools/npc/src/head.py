"""Đầu, tóc, mắt, tay, chân của người ở bến. Màu và nếp da lấy từ bản đồ da của chân dung (skinmap.py)."""
import numpy as np
import body as B
import mhload
import skinmap
from bakelib import fbm, lin, mix, noise, ss
from body import BP, CEN, J, J_EYE, Mesh, arm_t, lerp, region, unit
from garments import neckline


def reference():
    """Toạ độ của từng đỉnh trên đầu chuẩn, đơn vị dm, để mọi khuôn mặt dùng chung một bản đồ."""
    V = mhload.original((('../../npc/mh/ref.target', 1.),))[0]
    return np.stack([V[:, 0], V[:, 2] - .2, V[:, 1]], 1)     # x, ra trước, lên trên


REF = reference()


def cyl(ref):
    return np.degrees(np.arctan2(ref[:, 0], ref[:, 1])), ref[:, 2]


def hair_line(a, z, cfg):
    return z - np.interp(np.abs(a), *cfg['line'])


def tie_point(cfg):
    """Nơi tóc gom về: xoáy trên đỉnh đầu (tóc ngắn) hoặc chỗ buộc sau gáy."""
    top = J_EYE + [-J_EYE[0], .115, -.085]
    return {'crop': top, 'bun': J_EYE + [-J_EYE[0], .028, -.185], 'ponytail': J_EYE + [-J_EYE[0], .055, -.185]}[cfg['style']]


def hair_field(P, cfg):
    d = P - tie_point(cfg)
    flat = np.arctan2(d[:, 0], d[:, 2]) if cfg['style'] == 'crop' else np.arctan2(d[:, 0], d[:, 1])
    return flat, np.linalg.norm(d, axis=1)


def make_head(c):
    P = BP.copy()
    u = B.S.VT[B.BUV].mean(1)
    skin = ~((u[:, 0] < .16) & (u[:, 1] > .54) & (u[:, 1] < .64) | (u[:, 0] > .755) & (u[:, 1] < .142))
    near = (neckline(CEN, c.TOP) > -.05) & (np.abs(CEN[:, 0]) < J['upperarm_l'][0] * .85) & (CEN[:, 1] > J['chest'][1])
    full = Mesh(P, B.BF, B.S.VT[B.BUV], W=B.BW, ref=REF)
    m = full.take(np.flatnonzero(skin & near))
    a, z = cyl(m.A['ref'])
    h = hair_line(a, z, c.HAIR) + .05 * (fbm(m.P * 90) - .5)
    q = np.abs(m.P - [0, J_EYE[1] - .008, J_EYE[2] - .095])
    ear = (q[:, 0] > .070) & (q[:, 1] < .038) & (q[:, 2] < .030)
    hair = np.where(ear, 0, m.smooth(ss(-.02, .10, h), 1)) * (m.P[:, 1] > J['head'][1] - .03)
    m.A['hair'] = hair
    f, r = hair_field(m.P, c.HAIR)
    lump = fbm(np.stack([np.cos(f) * 5, np.sin(f) * 5, r * 12], 1), 2, 3) - .5
    m.P = m.P + m.normals() * (hair * c.HAIR['thick'] * (1 + .7 * lump + .5 * ss(.1, .6, h)))[:, None]
    return B.subdivide(m, 1)


def tube(path, radius, sides=14, turn=0.):
    """Ống cong theo path (n,3), bán kính (n,2) ngang và dày."""
    path, radius = np.asarray(path, float), np.asarray(radius, float)
    n, t = len(path), unit(np.gradient(path, axis=0))
    side = unit(np.cross(t, [1., 0, 0]) + 1e-6)
    up = np.cross(side, t)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    P = (path[:, None] + side[:, None] * (np.cos(a)[None, :, None] * radius[:, None, :1]) + up[:, None] * (np.sin(a)[None, :, None] * radius[:, None, 1:])).reshape(-1, 3)
    i, k = np.meshgrid(np.arange(n - 1), np.arange(sides), indexing='ij')
    i, k = i.ravel(), k.ravel()
    Q = np.stack([i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k], 1)
    T = np.stack([np.stack([x / sides * .1, y / n * .25], 1) for x, y in ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))], 1)
    flow = np.stack([np.repeat(np.linspace(0, 1, n), sides), np.tile(np.cos(a), n), np.tile(np.sin(a), n)], 1)
    m = Mesh(P, Q, T, W=B.head_only(len(P)), flow=flow)
    f = m.tri()[0]
    out = (np.cross(P[f[:, 1]] - P[f[:, 0]], P[f[:, 2]] - P[f[:, 0]]) * (P[f].mean(1) - path[f[:, 0] // sides])).sum()
    if out < 0:
        m.Q, m.T = m.Q[:, ::-1], m.T[:, ::-1]
    return m


def tied_hair(c):
    """Búi tóc hoặc đuôi tóc. Tóc ngắn thì không có."""
    if c.HAIR['style'] == 'crop':
        return None
    o, u = tie_point(c.HAIR), np.linspace(0, 1, 15)
    if c.HAIR['style'] == 'bun':
        r = .046 * np.sqrt(np.clip(1 - (2 * u - 1) ** 2, .004, 1))
        return tube(o + np.stack([0 * u, .012 - .030 * u, .006 - .062 * u], 1), np.stack([r, r * .92], 1), 18)
    path = o + np.stack([.012 * np.sin(u * 4), .016 * np.sin(u * np.pi) - .27 * u ** 1.25, -.050 * np.sin(np.clip(u * 1.9, 0, 1) * np.pi / 2) - .012 * u], 1)
    r = np.interp(u, [0, .06, .25, .6, .88, 1], [.012, .016, .030, .027, .015, .002])
    return tube(path, np.stack([r * .85, r * 1.1], 1), 14)


def make_hands(c):
    hands = []
    for s, sg in (('l', 1), ('r', -1)):
        on = (B.W_ARM[s][B.BF].mean(1) > .9) & (CEN[:, 0] * sg > 0) & (arm_t(CEN, s) > c.TOP['sleeve'] - .25)
        hands.append(region(on))
    return hands


def make_feet(c):
    return region((B.W_LEG[B.BF].mean(1) > .6) & (CEN[:, 1] < c.TROUSERS['hem'] + .08))


# ---------- màu ----------
MAPS = {}


def skin_maps(c):
    if c.__name__ not in MAPS:
        MAPS[c.__name__] = skinmap.build(**c.SKIN)
    return MAPS[c.__name__]


def hair_color(s, c, u):
    return mix(lin(c.HAIR['dark']), lin(c.HAIR['light']), np.clip(s ** 1.5 * 1.1, 0, 1)) * (.8 + .3 * u)[:, None]


def paint_head(c, p, n, at, ao):
    hm, cm, rm, lip = skin_maps(c)
    a, z = cyl(at['ref'])
    col = np.stack([skinmap.sample(cm[..., k], a, z) for k in range(3)], 1)
    h, r = skinmap.sample(hm, a, z) * 100, skinmap.sample(rm, a, z)                       # dm -> mm
    away = ss(95, 108, np.abs(a))                                                         # sau gáy không có trên bản đồ
    flat = np.array(c.SKIN['tan']) * (.92 + .16 * fbm(p * 40, 3, 4))[:, None]
    col, h = mix(col, flat, away), h * (1 - away)
    col = mix(col, flat, ss(4.75, 4.45, z))
    face = np.abs(a) < 60
    aa = np.abs(a)
    # lông mày: cùng đường cong với chân dung
    bc, bw = np.interp(aa, [6, 12, 20, 27, 33], [6.765, 6.80, 6.835, 6.815, 6.76]), np.interp(aa, [6, 12, 20, 27, 33], [.035, .05, .045, .033, .014])
    brow = np.exp(-((z - bc) / (bw * c.BROW['width'])) ** 2) * ss(5.5, 9, aa) * ss(34, 28, aa) * (.55 + .7 * noise(np.stack([a * 1.1 + z * 45, z * 22, a * 0], 1), 61))
    col = mix(col, lin(c.BROW['color']), np.clip(brow * 1.3 * c.BROW['strength'], 0, .95))
    h = h + brow * .5
    # viền mi: dải da sát nhãn cầu
    lid = np.linalg.norm(p - J_EYE * np.where(p[:, :1] > 0, [1, 1, 1], [-1, 1, 1]), axis=1) - EYE_R
    up = p[:, 1] - J_EYE[1]
    lash = ss(.0030, .0012, lid) * ss(-.004, .002, up) * face
    col = mix(col, lin('120b09'), np.clip(lash * .9 + ss(.0022, .0008, lid) * .35 * face, 0, .92))
    if getattr(c, 'BEARD', None):
        st = np.exp(-(a / 30) ** 2 - ((z - 5.74) / .17) ** 2) + .8 * np.exp(-(a / 13) ** 2 - ((z - 6.07) / .05) ** 2) + .45 * np.exp(-((aa - 45) / 20) ** 2 - ((z - 5.95) / .25) ** 2)
        st = st * (1 - skinmap.sample(lip, a, z)) * face * (.25 + 1.3 * noise(np.stack([a * 2.2, z * 14, a * 0], 1), 67) ** 1.6)
        col = mix(col, lin(c.BEARD), np.clip(st, 0, .85))
        h = h + st * .5
    f, rad = hair_field(p, c.HAIR)
    w = f + fbm(np.stack([np.cos(f) * 9, np.sin(f) * 9, rad * 30], 1), 2, 71) * .18
    s = sum(k * noise(np.stack([np.cos(w) * q, np.sin(w) * q, rad * g], 1), 71) for k, q, g in ((.45, 18, 10), (.3, 46, 14), (.25, 95, 18)))
    edge = ss(.2, .8, at['hair'][:, 0] + (s - .5) * .9)
    col = mix(col * (.72 + .28 * ao)[:, None], hair_color(s, c, ao), edge)
    return col, lerp(r, .42 + .2 * (1 - s), edge), lerp(h, s * 1.8, edge)


def paint_tail(c, at, ao):
    t, x, y = at['flow'].T
    a = np.arctan2(y, x) + .5 * t
    s = .5 * noise(np.stack([np.cos(a) * 9, np.sin(a) * 9, t * 3], 1), 5) + .5 * noise(np.stack([np.cos(a) * 26, np.sin(a) * 26, t * 5], 1), 6)
    return hair_color(s, c, ao), .42 + .2 * (1 - s), s * 2.5


def paint_skin(c, p, n, ao):
    big, mid, fine = fbm(p * 11, 4, 41), fbm(p * 60, 4, 42), fbm(p * 420, 2, 43)
    age = min(c.SKIN['age'], 1)
    col = np.array(c.SKIN['tan']) * (.86 + .22 * big + .10 * mid)[:, None] * (.72 + .28 * ao)[:, None]
    return col, .52 + .12 * mid, (fine - .5) * .2 + (mid - .5) * (.3 + .6 * age)


EYE_R = .0


def paint_eye(c, p):
    d = np.hypot(np.abs(p[:, 0]) - J_EYE[0], p[:, 1] - J_EYE[1]) / EYE_R
    a = np.arctan2(p[:, 1] - J_EYE[1], np.abs(p[:, 0]) - J_EYE[0])
    fib = .5 + .5 * np.sin(a * 37 + 3 * np.sin(a * 5))
    iris = np.array(c.IRIS) * 1.6 * (.6 + .8 * fib * (1 - np.abs(d / .47 - .65)))[:, None] * ss(.49, .40, d)[:, None]
    col = mix(np.array([.55, .47, .41]) * (1 - .25 * ss(.5, .95, d))[:, None], iris, ss(.49, .45, d))
    return mix(col, np.array([.002, .002, .002]), ss(.19, .16, d)), np.full(len(p), .12), d * 0


def make_eyes():
    global EYE_R
    m = B.eyeballs()
    EYE_R = np.linalg.norm(m.P - J_EYE * np.where(m.P[:, :1] > 0, [1, 1, 1], [-1, 1, 1]), axis=1).max()
    return B.subdivide(m, 1)


# ---------- thẻ tóc ----------
STRIP_W, STRIP_H = .018, .085


def hair_strips(c):
    """Mảnh UV riêng cho thẻ tóc: mỗi ô một kiểu, đứng cạnh nhau."""
    n = 6
    P = np.array([[i * STRIP_W, j * STRIP_H, 9.] for j in (0, 1) for i in range(n + 1)])
    Q = np.array([[i, i + 1, i + n + 2, i + n + 1] for i in range(n)])
    return Mesh(P, Q, P[Q][..., :2], W=B.head_only(len(P)), st=P[:, :2] / [STRIP_W, STRIP_H])


def paint(name, c, p, n, at, ao):
    if name == 'head':
        return paint_head(c, p, n, at, ao)
    if name == 'eyes':
        return paint_eye(c, p)
    if name == 'tail':
        return paint_tail(c, at, ao)
    u, v = at['st'].T
    s = .5 * noise(np.stack([u * 22, v * 1.5, u * 0], 1), 5) + .5 * noise(np.stack([u * 55, v * 2.5, u * 0], 1), 6)
    return hair_color(s, c, v), .46 + .2 * (1 - s), s * 1.5


def lower_skin(c, skin, count):
    """Giảm lưới cả bộ da: đầu, mắt, tóc theo ngân sách ở đây, tay chân theo count."""
    budget = dict(count, head=2600, eyes=140, tail=300)
    return [l for k, m in skin.items() if k != 'strips' for l in B.lower(m, budget[k])]
