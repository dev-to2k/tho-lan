"""Đồ lặn: kính, ống thở, chân vịt, đai chì, túi lưới, bình hơi. Mọi món dùng chung một atlas 1024 (ORM 512).

Cách dựng: mỗi mảnh là một lưới (hàng x cột) ốp theo thân người, có ô riêng trong atlas; chất liệu là hàm
nhận toạ độ thật (mét) của từng điểm ảnh và trả về màu, độ cao, độ nhám, độ kim loại.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.spatial import ConvexHull, cKDTree
import skeleton as sk
from bakelib import fbm, img, lin, mix, noise, srgb, ss, vnormals

ATLAS, PAD = 1024, 3
BODY = sk.body_vertices()
USED = np.unique(sk.FACES)
SKIN = sk.skin_weights()
BONE = SKIN.argmax(1)
bone = sk.NAMES.index
joint = lambda n: sk.JOINTS[bone(n)]
A = np.array


def points_of(*names):
    return BODY[USED[np.isin(BONE[USED], [bone(n) for n in names])]]


def body_mesh():
    f = np.concatenate([sk.FACES[:, :3], sk.FACES[:, [0, 2, 3]]])
    return f[(f[:, 0] != f[:, 2]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 1])]


# ---------- ốp vào thân ----------
BODY_N = vnormals(BODY, body_mesh())
TORSO = USED[np.isin(BONE[USED], [bone(n) for n in ('hips', 'spine', 'chest', 'neck', 'shoulder_l', 'shoulder_r', 'upperarm_l', 'upperarm_r')])]
TORSO_TREE, BODY_TREE = cKDTree(BODY[TORSO]), cKDTree(BODY[USED])


def hull_radius(points2, center, angles):
    """Khoảng cách từ tâm tới bao lồi theo từng góc."""
    eq = ConvexHull(points2).equations
    d = np.stack([np.cos(angles), np.sin(angles)], -1) @ eq[:, :2].T
    r = -(eq[:, 2] + eq[:, :2] @ center) / np.where(d > 1e-6, d, np.nan)
    return np.nanmin(r, 1)


def spline(points, n):
    p = A(points, float)
    q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(len(p) - 1):
        a, b, c, d = q[i:i + 4]
        t = np.linspace(0, 1, 24, endpoint=False)[:, None]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.vstack(out + [p[-1:]])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))]
    return np.stack([np.interp(np.linspace(0, s[-1], n), s, out[:, k]) for k in range(3)], -1)


def hug(path, offset):
    """Dán đường đi lên mặt thân, cách ra offset mét. Trả về (đường, hướng ra ngoài)."""
    d, k = TORSO_TREE.query(path, 6)
    w = 1 / (d + .004)
    w = (w / w.sum(1, keepdims=True))[..., None]
    near, out = (BODY[TORSO][k] * w).sum(1), (BODY_N[TORSO][k] * w).sum(1)
    out = gaussian_filter1d(out, 1.5, axis=0, mode='nearest')
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    return gaussian_filter1d(near + out * offset, 1, axis=0, mode='nearest'), out


def skin_near(p, allowed):
    d, k = BODY_TREE.query(p.reshape(-1, 3), 8)
    w = (SKIN[USED][k] * (1 / (d + .003))[..., None]).sum(1)
    w *= np.isin(np.arange(len(sk.NAMES)), [bone(a) for a in allowed])
    return (w / np.maximum(w.sum(1, keepdims=True), 1e-9)).reshape(*p.shape[:-1], -1)


def rigid(name):
    row = np.eye(len(sk.NAMES))[bone(name)]
    return lambda p: np.broadcast_to(row, (*p.shape[:-1], len(row)))


# ---------- lưới ----------
class Patch:
    """P (hàng, cột, 3). key trùng nhau thì dùng chung ô atlas."""
    def __init__(s, P, mat, weight, outward=None, density=1., key=None):
        P = A(P, float)
        m, n = P.shape[:2]
        i, j = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij')
        a = (i * n + j).ravel()
        F = np.concatenate([np.stack([a, a + 1, a + n + 1], -1), np.stack([a, a + n + 1, a + n], -1)])
        p = P.reshape(-1, 3)
        face = np.cross(p[F[:, 1]] - p[F[:, 0]], p[F[:, 2]] - p[F[:, 0]])
        keep = np.linalg.norm(face, axis=1) > 1e-10
        F, face = F[keep], face[keep]
        # hướng ra: cho sẵn, hoặc xa trục của từng hàng
        ref = (P - P[:, :-1].mean(1, keepdims=True)).reshape(-1, 3) if outward is None else np.broadcast_to(outward, P.shape).reshape(-1, 3)
        if (face * ref[F].mean(1)).sum() < 0:
            F = F[:, [0, 2, 1]]
        _, weld = np.unique((p / 2e-5).round().astype(int), axis=0, return_inverse=True)
        s.P, s.F, s.N = P, F, vnormals(p, F, weld.ravel()).reshape(P.shape)
        s.W = weight(P)
        s.mat, s.density, s.key = mat, density, key or id(s)
        su = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=-1).max(0))]
        sv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=-1).mean(1))]
        s.size = (max(su[-1], .004), max(sv[-1], .004))
        s.face = 1.
        s.u, s.v = su / max(su[-1], 1e-9), sv / max(sv[-1], 1e-9)

    def mirrored(s):
        q = object.__new__(Patch)
        q.__dict__.update(s.__dict__)
        q.P, q.N, q.F = s.P * [-1, 1, 1], s.N * [-1, 1, 1], s.F[:, [0, 2, 1]]
        swap = [bone(n[:-2] + {'_l': '_r', '_r': '_l'}[n[-2:]]) if n[-2:] in ('_l', '_r') else bone(n) for n in sk.NAMES]
        q.W = s.W[..., swap]
        return q


def close(ring):
    return np.concatenate([ring, ring[..., :1, :]], -2)


def tube(path, radius, mat, weight, sides=10, caps=True, flat=1., up=(0, 1, 0), **kw):
    """Ống theo đường đi; radius là số hoặc mảng theo đường."""
    p = A(path, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    r = np.broadcast_to(radius, len(p)).astype(float)
    x = np.cross(t[0], up)
    x = x / np.linalg.norm(x) if np.linalg.norm(x) > .1 else np.cross(t[0], (1, 0, .01))
    X = []
    for d in t:
        x = x - d * (x @ d)
        x /= np.linalg.norm(x)
        X.append(x)
    X = A(X)
    Y = np.cross(t, X)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = lambda k, c, q: c + q * (np.cos(a)[:, None] * X[k] + flat * np.sin(a)[:, None] * Y[k])
    rows = [ring(k, p[k], r[k]) for k in range(len(p))]
    if caps:
        b0, b1 = min(.003, r[0] * .3), min(.003, r[-1] * .3)
        rows = [ring(0, p[0] - t[0] * b0, 0), ring(0, p[0] - t[0] * b0, r[0] - b0)] + rows + [ring(-1, p[-1] + t[-1] * b1, r[-1] - b1), ring(-1, p[-1] + t[-1] * b1, 0)]
    return Patch(close(A(rows)), mat, weight, **kw)


def strap(path, out, width, thick, mat, weight, bevel=.0016, back=True, **kw):
    """Dây bản dẹt. out: hướng ra ngoài từng điểm. back=False: bỏ mặt trong (chỗ áp sát không ai thấy)."""
    p, n = A(path), A(out)
    t = np.gradient(p, axis=0)
    if np.allclose(p[0], p[-1]):
        t[0] = t[-1] = p[1] - p[-2]
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    n = n - t * (n * t).sum(1, keepdims=True)
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    side = np.cross(t, n)
    w = np.broadcast_to(width, len(p))[:, None] / 2
    prof = [(-1, 0, -thick / 2), (-1, bevel, thick / 2), (1, -bevel, thick / 2), (1, 0, -thick / 2)] + [(-1, 0, -thick / 2)] * back
    made = Patch(np.stack([p + side * (q * w + b) + n * h for q, b, h in prof], 1), mat, weight, outward=None if back else n[:, None], **kw)
    made.face = made.u[3]
    return made


def box(center, ax, half, mat, weight, bevel=.003, bend=None, small=False, **kw):
    """Hộp vát cạnh. ax: 3 trục (hàng), kéo theo trục 0. bend: cong theo trục 0 (mét ở đầu mút). small: bốn cạnh, cho chi tiết bé."""
    hx, hy, hz = half
    b = min(.0013 if small else bevel, hx * .6, hy * .6, hz * .6)
    sec = A([(-hy + b, -hz), (hy - b, -hz), (hy, -hz + b), (hy, hz - b), (hy - b, hz), (-hy + b, hz), (-hy, hz - b), (-hy, -hz + b)])
    if small:
        sec = A([(-hy, -hz), (hy, -hz), (hy, hz), (-hy, hz)])
    rows, x = [], [(-hx, 0), (-hx, 1)] + [(k, 2) for k in np.linspace(-hx + b, hx - b, 2 if bend is None else 3)] + [(hx, 1), (hx, 0)]
    for px, kind in x:
        q = sec * 0 if kind == 0 else sec * [(hy - b) / hy, (hz - b) / hz] if kind == 1 else sec
        z = q[:, 1] - (bend or 0) * (px / hx) ** 2
        rows.append(center + px * A(ax[0]) + q[:, :1] * A(ax[1]) + z[:, None] * A(ax[2]))
    return Patch(close(A(rows)), mat, weight, **kw)


# ---------- chất liệu: c -> màu tuyến tính, cao (m), nhám, kim loại ----------
def scratches(c, scale, amount, seed):
    """Vết xước mảnh: đường gần thẳng theo vài hướng, đứt quãng."""
    r = 0
    for k, ang in enumerate((.3, 1.2, 2.2, 2.9)):
        x = np.cos(ang) * c['u'] + np.sin(ang) * c['v']
        y = -np.sin(ang) * c['u'] + np.cos(ang) * c['v']
        q = np.stack([x * 9, y * scale, np.full_like(x, seed + k * 7.7)], -1)
        line = 1 - ss(0, .09, np.abs(noise(q, seed + k) - .5))
        r = np.maximum(r, line * ss(1 - amount, 1.08 - amount, noise(np.stack([x * 24, y * 60, x * 0 + k], -1), seed + 31)))
    return r


def salt(c, seed, amount=.5):
    return ss(1 - amount, 1.25 - amount, fbm(c['P'] * 150, 4, seed)) * ss(.4, .75, fbm(c['P'] * 12, 2, seed + 5))


def rubber(base='17191b', worn='5d6163', seed=1, rough=.62, height=None, salty=1.):
    """height(c) -> (cao, độ tối rãnh)."""
    def f(c):
        fade = ss(.3, .75, fbm(c['P'] * 11, 4, seed))
        col = mix(lin(base), lin(worn), .55 * fade + .12 * noise(c['P'] * 400, seed))
        edge = c['edge'] * ss(.2, .7, fbm(c['P'] * 60, 3, seed + 2))
        col = mix(col, lin(worn) * 1.25, np.clip(edge, 0, 1) * .8)
        s, sal = scratches(c, 210, .22, seed + 3), salty * salt(c, seed + 4)
        col = mix(mix(col, lin(worn) * 1.4, s * .35), lin('b9bdb6'), sal * .22)
        h = .00016 * fbm(c['P'] * 260, 3, seed) - .00018 * s
        if height:
            hh, dark = height(c)
            h, col = h + hh, col * (1 - .55 * np.clip(dark, 0, 1)[..., None])
        return col, h, rough + .2 * fade + .12 * sal - .1 * s, 0 * s
    return f


def webbing(base='2c3230', worn='7c8076', seed=11, stripe=None):
    def f(c):
        u, v = c['u'] * 1000, c['v'] * 1000
        weave = np.sin(v * np.pi / 2.6 + (np.floor(u / 2.6) % 2) * np.pi) * .5 + .5
        fade = ss(.25, .8, fbm(c['P'] * 16, 4, seed))
        edge = ss(.10, .0, np.minimum(c['U'], 1 - c['U']))
        col = mix(lin(base), lin(worn), np.clip(.15 + .5 * fade + .25 * edge * noise(c['P'] * 300, seed), 0, 1))
        if stripe:
            col = mix(col, lin(stripe) * (.55 + .45 * fade[..., None]), ss(.07, .05, np.abs(c['U'] - .5)))
        col = mix(col * (.62 + .5 * weave[..., None]), lin('b5b7ab'), salt(c, seed + 3, .48) * .25)
        return col, .00035 * weave, .88 + .08 * fade, 0 * fade
    return f


def lead(seed=21):
    def f(c):
        dents = sum(ss(.62, .8, noise(c['P'] * k + seed, seed + i)) * a for i, (k, a) in enumerate(((75, 1.), (140, .6), (38, 1.2))))
        oxide = ss(.42, .7, fbm(c['P'] * 42, 4, seed + 4))
        s = scratches(c, 130, .42, seed + 2)
        edge = c['edge'] * ss(.2, .6, fbm(c['P'] * 70, 2, seed + 6))
        col = mix(lin('5b6068'), lin('8d9290'), oxide * .8)
        col = mix(col, lin('a9aeb4'), np.clip(s * .7 + edge * .7, 0, 1))
        col = mix(col, lin('30343a'), np.clip(dents, 0, 1) * .45)
        return col, -.0011 * dents - .0003 * s + .0003 * fbm(c['P'] * 200, 3, seed), .52 + .3 * oxide - .2 * s, .85 - .65 * oxide
    return f


def steel(base='8d9294', seed=31, rust=.45, rough=.34):
    def f(c):
        r = ss(1 - rust, 1.25 - rust, fbm(c['P'] * 55, 4, seed))
        s = scratches(c, 150, .36, seed + 1)
        col = mix(lin(base) * (.75 + .5 * fbm(c['P'] * 30, 3, seed + 2)[..., None]), lin('5a3520'), r * .85)
        return mix(col, lin('c9cdd0'), s * .4 * (1 - r)), -.0002 * s + .0003 * r * noise(c['P'] * 600), rough + .5 * r + .12 * fbm(c['P'] * 90, 2, seed), 1 - .9 * r
    return f


def tank_paint(c):
    """Sơn vàng bạc màu, tróc xuống thép, gỉ chảy; đáy trần do kê đất."""
    P = c['P']
    y = P[..., 1]
    n = .62 * fbm(P * 20, 3, 41) + .38 * fbm(P * 75, 4, 42)
    band = np.exp(-((y - .315) / .024) ** 2) + np.exp(-((y - .175) / .024) ** 2)     # đai cọ sơn
    wear = .335 + .24 * ss(.35, .43, y) + .15 * ss(-.0, -.07, y) + .09 * band
    chip = ss(.0, .015, wear - n)
    rim = ss(-.035, .0, wear - n) * (1 - chip)
    s = scratches(c, 230, .30, 43)
    streak = ss(.5, .8, fbm(P * [60, 5, 60], 3, 44)) * ss(.40, .55, fbm(P * 9, 2, 45))
    paint = mix(lin('a87a1e'), lin('ae9458'), ss(.3, .7, fbm(P * 8, 3, 46)))
    bare = lin('84888a') * (.7 + .6 * fbm(P * 40, 3, 47)[..., None])
    rusty = ss(.52, .72, fbm(P * 50, 4, 48))
    bare = mix(bare, lin('6b3c20'), rusty * .8)
    col = mix(paint * (.8 + .3 * fbm(P * 90, 3, 49)[..., None]), bare, np.maximum(chip, s * .7))
    col = mix(mix(col, lin('5f3a1e'), rim * .55), lin('6e4526'), streak * .45 * (1 - chip))
    return col, .0005 * (1 - chip) - .0003 * s + .0002 * fbm(P * 130, 3, 50), mix(.5 + .15 * n, .36 + .45 * rusty, chip) + .1 * streak, chip * (1 - .85 * rusty)


def cord(base='3f8f6f', worn='a3b89b', seed=71):
    def f(c):
        twist = np.sin((c['v'] * 1000 / 5 + c['U'] * 2) * 2 * np.pi) * .5 + .5
        n = fbm(np.stack([c['U'] * 3, c['v'] * 120, c['U'] * 0 + seed], -1), 3, seed)
        return mix(lin(base), lin(worn), .25 + .6 * n) * (.5 + .6 * twist[..., None]), .0006 * twist, .85 + 0 * n, 0 * n
    return f


def snorkel_mat(c):
    col, h, r, m = rubber('1b2b33', '5f747b', 81, .45)(c)
    t = c['V'] * c['size'][1]
    top = c['size'][1] - t
    band = ss(.088, .086, top) * ss(.010, .012, top)
    paint = mix(lin('c24a1c'), lin('d98a5e'), ss(.3, .7, fbm(c['P'] * 40, 3, 82)))
    col = mix(col, paint, band * ss(.72, .62, fbm(c['P'] * 90, 4, 83)))
    tape = ss(.001, .0, np.abs(t - .235) - .016)          # quấn băng keo chỗ nứt
    wrap = np.sin((t * 1000 / 9 + c['U']) * 2 * np.pi)
    col = mix(col, lin('7d8083') * (.75 + .3 * noise(c['P'] * 90)[..., None]), tape)
    soft = ss(.13, .12, t) * ss(.03, .035, t)             # đoạn ống gân mềm gần miệng
    ribs = np.sin(t * 1000 / 7 * 2 * np.pi) * .5 + .5
    return col * (1 - .4 * soft * (1 - ribs))[..., None], h + .0009 * ribs * soft + tape * (.0006 + .0003 * ss(.6, .9, wrap)), r, m


def fin_blade(c):
    """Cao su cũ xanh đen, mép trắng vì cọ đá, gân chìm và lỗ thoát nước gần gốc."""
    L = c['V']
    col, h, r, m = rubber('122430', '4a636d', 91, .6, salty=.15)(c)
    side = np.abs((c['U'] * 2) % 1 * 2 - 1)               # 0 giữa lá, 1 mép, cho cả hai mặt
    groove = ss(.35, .0, np.abs(np.sin(side * np.pi * 7))) * ss(.2, .3, L) * ss(.97, .9, L) * ss(.86, .8, side)
    slot = ss(.055, .035, np.abs(side - .28)) * ss(.03, .022, np.abs(L - .335))
    tip = ss(.8, 1., L + .25 * (fbm(c['P'] * 40, 4, 92) - .5)) + .6 * ss(.9, 1., side) * ss(.4, .7, fbm(c['P'] * 50, 3, 93))
    col = mix(col * (1 - .35 * groove[..., None]), lin('8d9a9a'), np.clip(tip, 0, 1) * .3)
    return mix(col, lin('05080a'), slot * .9), h - .0007 * groove - .003 * slot, r + .1 * np.clip(tip, 0, 1), m


def pocket_rib(c):
    top = ss(.3, .42, c['U']) * ss(.95, .8, c['U']) * ss(.3, .4, c['V']) * ss(.85, .75, c['V'])
    bars = np.sin(c['V'] * 11 * 2 * np.pi) * .5 + .5
    return .0009 * bars * top, (1 - bars) * top * .7


# ---------- từng món ----------
HEAD = points_of('head')
HEADW = rigid('head')
MASK_Y = .703


def face_z(x, y):
    """Mặt trước của đầu tại (x, y)."""
    d = np.hypot(HEAD[:, 0] - x, HEAD[:, 1] - y)
    return HEAD[(d < .009) & (HEAD[:, 2] > .05), 2].max(initial=.09)


def head_path(n=27, hair=.0225):
    """Vòng dây quanh gáy, từ thái dương trái sang phải, nằm trên tai. Góc 90 độ = phía trước."""
    a = np.linspace(np.radians(38), np.radians(-218), n)
    near = HEAD[np.abs(HEAD[:, 1] - (MASK_Y + .012)) < .012][:, [0, 2]]
    c = A([0, .06])
    back = ss(.5, -.3, np.sin(a))
    r = hull_radius(near, c, a) + .005 + (hair - .005) * back
    side = lambda deg, w: np.exp(-(((np.degrees(a) - deg + 180) % 360 - 180) / w) ** 2)
    r = r - .0068 * side(-9, 20) - .0135 * side(-170, 18)          # kéo dây áp vào tóc hai bên, tóc bên phải mỏng hơn
    p = np.stack([r * np.cos(a), MASK_Y + .010 * ss(.6, 0, np.sin(a)) + .004 * back, c[1] + r * np.sin(a)], -1)
    return p, np.stack([np.cos(a), a * 0, np.sin(a)], -1)


def mask():
    a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    k = 2 / 2.35
    oval = lambda rx, ry, z: np.stack([rx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** k, MASK_Y + ry * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** k, np.broadcast_to(z, a.shape)], -1)
    z = A([face_z(x, y) for x, y, _ in oval(.066, .046, 0)])
    z = np.maximum(z, gaussian_filter1d(z, 1.2, mode='wrap')) + .0015
    front = .194
    between = lambda t: z * (1 - t) + (front - .012) * t
    skirt = [oval(.050, .038, z + .004), oval(.0675, .0475, z - .004), oval(.0715, .0505, z + .0005), oval(.0715, .0505, between(.12)), oval(.0665, .0465, between(.35)), oval(.0735, .049, between(.75)), oval(.0765, .0515, between(1.))]
    frame = close(A([oval(.0765, .0515, front - .013), oval(.0805, .0555, front - .0115), oval(.082, .057, front - .009), oval(.082, .057, front + .001), oval(.0795, .0545, front + .004), oval(.0745, .0495, front + .004), oval(.073, .048, front + .0015)]))
    wall = close(A([oval(.0735, .0485, front - .004), oval(.0645, .0445, between(.35)), oval(.064, .044, z + .002)]))      # thành trong, thấy qua kính
    parts = [Patch(close(A(skirt)), rubber('121415', '4a4e50', 101, .5), HEADW),
             Patch(frame, steel('7c8286', 102, .42), HEADW, outward=frame - [0, MASK_Y, front - .03]),
             Patch(wall, rubber('1a1c1d', '3c4041', 106, .6), HEADW, outward=[0, MASK_Y, .17] - wall, density=.5)]
    p, n = head_path()
    lug = A([.086, MASK_Y + .001, front - .014])
    ends = lambda s: spline([lug * [s, 1, 1], A([s * .0885, MASK_Y + .004, .135]), p[0] * [s, 1, 1]], 6)
    path = np.vstack([ends(1)[:-1], p, ends(-1)[::-1][1:]])
    out = np.vstack([np.tile([1, 0, .1], (5, 1)), n, np.tile([-1, 0, .1], (5, 1))])
    s = np.linspace(-1, 1, len(path))
    path = gaussian_filter1d(path, 1, axis=0, mode='nearest')

    def ridges(c):
        mid, along = np.abs(c['U'] - .5), np.abs(c['V'] - .5)
        slit = ss(.11, .07, mid) * ss(.19, .17, along)
        ridge = (np.sin(c['V'] * c['size'][1] * 1000 / 5 * 2 * np.pi) * .5 + .5) * ss(.3, .34, along)
        return .0006 * ridge - .0015 * slit + .0005 * ss(.06, .0, np.abs(mid - .36)) * ss(.40, .30, along), slit * 1.6 + .3 * ridge
    parts.append(strap(path, out, .020 + .022 * ss(.45, .12, np.abs(s)), .0034, rubber('151718', '565a5b', 103, .55, ridges), HEADW, density=1.15))
    for k in (1, -1):
        parts.append(box(lug * [k, 1, 1] + [k * .001, 0, -.002], [(0, 0, 1), (0, 1, 0), (k, 0, 0)], (.014, .0145, .0042), steel('888d90', 104, .5), HEADW, key='mask_lug'))
        parts.append(box(A([k * .0915, MASK_Y + .004, .140]), [(0, .05, 1), (0, 1, 0), (k, 0, 0)], (.005, .0135, .0035), steel('a0a4a6', 105, .4), HEADW, bevel=.0015, small=True, key='mask_loop'))
    return parts


def mask_lens():
    """Mặt kính của mask, từ mép vào giữa. Nướng trong suốt ở mask_old.py."""
    a = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    k, front = 2 / 2.35, .194
    ring = lambda rx, ry, z: np.stack([rx * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** k, MASK_Y + ry * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** k, np.full(len(a), z)], -1)
    return A([ring(.0735, .0485, front + .0015), ring(.05, .033, front + .002), ring(0, 0, front + .0022)])


def mouth():
    return A([0, .634, face_z(0, .634)])


def snorkel():
    m = mouth()
    path = spline([m + [0, 0, .014], m + [.018, -.004, .027], m + [.05, -.007, .016], (.090, .640, .128), (.1165, .672, .085), (.1215, .72, .060), (.120, .79, .042), (.114, .865, .018), (.106, .935, -.010)], 19)
    r = np.full(len(path), .0112)
    r[:3] = .0095, .0105, .0115
    parts = [tube(path, r, snorkel_mat, HEADW, sides=8, density=1.1),
             tube([m + [0, 0, -.004], m + [0, 0, .004], m + [0, 0, .016]], A([.026, .0265, .013]), rubber('1a1c1d', '55595a', 111, .55), HEADW, sides=10, flat=.56)]
    k = np.argmin(np.abs(path[:, 1] - .717) + (path[:, 1] < .66))
    c, d = path[k], path[k + 1] - path[k - 1]
    d /= np.linalg.norm(d)
    dark = rubber('0f1011', '4b4e50', 112, .6)
    parts.append(tube([c - d * .013, c - d * .009, c + d * .009, c + d * .013], A([.0128, .0148, .0148, .0128]), dark, HEADW, sides=8))
    parts.append(box(c - [.015, 0, 0], [(0, 0, 1), (0, 1, 0), (1, 0, 0)], (.009, .0135, .0035), dark, HEADW))
    return parts


def fins():
    d, o, foot = sk.FIN_DIR['l'], joint('fin1_l'), points_of('foot_l', 'shin_l')
    foot = foot[foot[:, 1] < -.80]
    f = A([d[0], 0, d[2]]) / np.hypot(d[0], d[2])
    side = A([f[2], 0, -f[0]])
    up = A([0, 1, 0]) - d * d[1]
    up /= np.linalg.norm(up)
    base = joint('foot_l') * [1, 0, 1]
    q = np.stack([(foot - base) @ side, foot[:, 1], (foot - base) @ f], -1)     # ngang, cao, dọc
    sole, toe = q[:, 1].min(), q[:, 2].max()

    def weight(p):
        a = (p - o) @ d
        one, two = ss(.02, .17, a), ss(.16, .38, a)
        w = np.zeros((*a.shape, len(sk.NAMES)))
        w[..., bone('foot_l')], w[..., bone('fin1_l')], w[..., bone('fin2_l')] = 1 - one, one * (1 - two), one * two
        return w
    world = lambda x, y, z: base + x[..., None] * side + y[..., None] * A([0, 1, 0]) + z[..., None] * f
    # hốc chân: tiết diện bao lồi của bàn chân, nới ra 6,5 mm
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, 18, endpoint=False)
    zs = np.linspace(-.03, toe - .012, 26)
    R, C = [], []
    for z in zs:
        s = q[(np.abs(q[:, 2] - z) < .014) & (q[:, 1] < sole + .085)]
        c = A([(s[:, 0].min() + s[:, 0].max()) / 2, sole + .024])
        R.append(hull_radius(s[:, :2], c, a))
        C.append(c[0])
    R, C = gaussian_filter1d(A(R), .8, axis=0), gaussian_filter1d(A(C), 1.2)
    topness = (np.sin(a) + 1) / 2
    start = -.004 + .068 * ss(.25, .95, topness)           # miệng hốc: dưới gan chân lùi về gót, trên mu bàn chân tiến ra

    def ring(t, off, squash=1.):
        z = start + (toe - .012 - start) * min(t, 1) + max(t - 1, 0)
        r = A([np.interp(zz, zs, R[:, k]) for k, zz in enumerate(z)]) + off
        x, y = np.interp(z, zs, C) + r * np.cos(a), sole + .024 + r * np.sin(a)
        blade = o[1] + (z - (o - base) @ f) * d[1] / np.hypot(d[0], d[2])
        mid = np.minimum(sole + .006, blade - .004)                # mũi hốc khép vào đúng mặt lá
        return world(x, mid + (y - mid) * squash, z)
    rows = [ring(.22, .0005), ring(0, .0015), ring(-.012, .005), ring(-.008, .0095), ring(.06, .0095)]
    rows += [ring(t, .0068) for t in (.25, .45, .65, .82, .95)] + [ring(1.011, .0066, .97), ring(1.022, .004, .80), ring(1.033, -.004, .52), ring(1.042, -.016, .22), ring(1.043, -.03, 0)]
    parts = [Patch(close(A(rows)), rubber('14222b', '475c65', 121, .6, pocket_rib, .3), weight, key='fin_pocket', density=1.1)]
    # lá: gờ hai bên, hai gân, màng dày 5 -> 3 mm
    us = A([-1, -.975, -.92, -.865, -.52, -.45, -.38, .38, .45, .52, .865, .92, .975, 1])
    au = np.abs(us)
    bump = lambda c: np.maximum(0, 1 - np.abs(au - c) / .07) ** .5
    rows = []
    stations = A([-.0551, -.055, .0, .06, .13, .21, .30, .39, .47, .53, .549])
    for x in stations:
        t = np.clip(x / .55, 0, 1)
        half = np.interp(x, [-.055, 0, .06, .13, .22, .36, .48, .55], [.034, .047, .067, .081, .094, .102, .102, .097])
        rail, rib, skin = .0135 * (1 - .72 * t) * ss(-.09, -.01, x), .0068 * (1 - .8 * t) * ss(.06, .12, x), .0027 - .0011 * t
        h = np.where(au > .87, np.maximum(rail * np.interp(au, [.865, .92, .975, 1], [.2, 1, .8, .0]), skin * (au < .99)), skin + rib * (bump(.45)))
        if x in stations[[0, -1]]:
            h = h * (.35 if x > 0 else 0)
        along = x - (.040 * au ** 4 + .016 * np.exp(-(us / .3) ** 2)) * t ** 3
        droop = -.010 * np.sin(np.pi * t) + .004 * us ** 2 * t    # lá hơi võng
        line = o + along[:, None] * d + (us * half)[:, None] * side + droop[:, None] * up
        rows.append(np.vstack([line + h[:, None] * up, (line - h[:, None] * up)[::-1][1:-1]]))
    parts.append(Patch(close(A(rows)), fin_blade, weight, key='fin_blade', density=.95))
    n = len(us)                                            # mép đầu lá: nắp mảnh
    top, bottom = rows[-1][:n], np.vstack([rows[-1][:1], rows[-1][n:][::-1], rows[-1][n - 1:n]])
    parts.append(Patch(A([top, bottom]), rubber('46565c', '8d9a9a', 122, .75), weight, outward=d, key='fin_tip'))
    # quai gót
    y0 = sole + .052
    s = q[np.abs(q[:, 1] - y0) < .016]
    c = A([(s[:, 0].min() + s[:, 0].max()) / 2, .02])
    b = np.linspace(np.radians(28), np.radians(-208), 16)
    r = hull_radius(s[:, [0, 2]], c, b) + .0045
    path = world(c[0] + r * np.cos(b), y0 - .014 * ss(0, 1, np.sin(b)) + .004 * ss(0, -1, np.sin(b)), c[1] + r * np.sin(b))
    out = np.cos(b)[:, None] * side + np.sin(b)[:, None] * f

    def grip(c):
        line = ss(.05, .02, np.abs(np.abs(c['U'] - .5) - .25))
        return .0007 * (np.sin(c['v'] * 1000 / 6 * 2 * np.pi) * .5 + .5) * ss(.28, .32, np.abs(c['V'] - .5)) - .0008 * line, .25 * line
    foot_w = rigid('foot_l')
    parts.append(strap(path, out, .019 + .007 * ss(.5, 0, np.abs(np.linspace(-1, 1, 16))), .0045, rubber('121517', '54595b', 123, .58, grip), foot_w, key='fin_strap', density=1.2))
    for k in (0, -1):
        t = path[1] - path[0] if k == 0 else path[-1] - path[-2]
        t /= np.linalg.norm(t)
        parts.append(box(path[k] + out[k] * .0035, [t, np.cross(t, out[k]), out[k]], (.0125, .0125, .0045), steel('83888a', 124, .55), foot_w, small=True, key='fin_buckle'))
    return parts + [p.mirrored() for p in parts]


BELT_Y = .056         # nằm trên cạp quần
CLEAR = .0085         # khoảng từ da tới giữa dây đai: đủ cho cạp quần và bộ đồ neoprene


def belt_ring(angles, offset):
    """Góc 0 = phía trước, dương sang trái (+X)."""
    torso = points_of('hips', 'spine', 'thigh_l', 'thigh_r')
    s = torso[np.abs(torso[:, 1] - BELT_Y) < .015][:, [0, 2]]
    c = A([0, .035])
    r = hull_radius(s, c, np.pi / 2 - angles) + offset
    out = np.stack([np.sin(angles), 0 * angles, np.cos(angles)], -1)
    return A([0, BELT_Y, c[1]]) + r[:, None] * out + np.stack([0 * angles, -.012 * np.cos(angles), 0 * angles], -1), out


def belt():
    waist = lambda p: skin_near(p, ('hips', 'spine'))

    def solid(p):                                          # món cứng: cả khối một trọng số
        return np.broadcast_to(waist(p.reshape(-1, 3).mean(0, keepdims=True))[0], (*p.shape[:-1], len(sk.NAMES)))
    a = np.linspace(-np.pi, np.pi, 37)
    path, out = belt_ring(a, CLEAR)
    path[-1] = path[0]
    parts = [strap(path, out, .046, .004, webbing('262b2b', '747a72', 131, 'a33a22'), waist, density=1.05)]
    for i, deg in enumerate((52, 132, -132, -52)):
        t = np.radians([deg - 4, deg, deg + 4])
        p, n = belt_ring(t, CLEAR + .008)
        tan = (p[2] - p[0]) / np.linalg.norm(p[2] - p[0])
        m = np.cross(tan, (0, 1, 0))
        m *= np.sign(m @ n[1]) / np.linalg.norm(m)
        parts.append(box(p[1] - m * .0025, [tan, np.cross(m, tan), m], (.036, .0315, .0115), lead(140 + i * 9), solid, bevel=.0055, bend=.006, density=1.1))
    # khoá trước: bản thép gập, đuôi dây thò ra
    p, n = belt_ring(A([-.1, 0., .1]), CLEAR + .005)
    axes = [(1, 0, 0), (0, 1, 0), (0, 0, 1)]
    parts.append(box(p[1], axes, (.031, .0285, .0035), steel('9a9fa2', 151, .35), solid, bevel=.002))
    parts.append(box(p[1] + [-.004, 0, .0055], axes, (.020, .0215, .0025), steel('adb1b3', 152, .3), solid, bevel=.0015, small=True))
    tail, n = belt_ring(np.linspace(.18, .52, 7), CLEAR + .005)
    tail[:, 1] -= np.linspace(0, .016, 7)
    parts.append(strap(tail, n, .044, .003, webbing('262b2b', '747a72', 153, 'a33a22'), waist))
    return parts


def bag():
    """Túi lưới treo hông phải: lưới là sợi thật (lăng trụ ba cạnh), miệng vòng thép quấn dây."""
    W = rigid('hips')
    top, c = -.030, A([-.222, 0, .020])
    n, m = 12, 10

    def surface(ang, t):
        prof = np.interp(t, [0, .12, .35, .62, .82, .94, 1], [1, .97, 1.06, 1.14, .92, .5, .14])
        rx, rz = .037 * (1 + .35 * np.sin(np.pi * t)) * prof, .088 * prof
        wob = 1 + .05 * np.sin(2 * ang + 5 * t + 1) + .04 * np.sin(3 * ang - 7 * t)
        return A([c[0] - .006 * np.sin(np.pi * t) + rx * np.cos(ang) * wob, top - .345 * t ** 1.03, c[2] - .02 * t + rz * np.sin(ang) * wob])
    parts, net, yellow = [], cord(), ('b08a2a', 'd6c48c')
    node = lambda i, j: surface((j + .5 * (i % 2)) * 2 * np.pi / n, i / (m - 1))
    for i in range(m - 1):
        for j in range(n):
            for k in ((0, -1) if i % 2 == 0 else (0, 1)):
                parts.append(tube([node(i, j), node(i + 1, j + k)], .00185, net, W, sides=3, caps=False, key='net', density=1.6))
    parts.append(tube([surface(a, 0) for a in np.linspace(0, 2 * np.pi, 17)], .0055, cord(*yellow, 72), W, sides=5, caps=False, density=1.1))
    foot = surface(0, 1) * .5 + surface(np.pi, 1) * .5
    parts.append(tube([foot + [0, .022, 0], foot + [0, .006, 0], foot + [0, -.006, 0], foot + [.002, -.03, -.004]], A([.010, .0115, .0105, .014]), cord('2f6f58', '9ab193', 73), W, sides=7))
    for ang, deg in ((.35 * np.pi, -62), (-.35 * np.pi, -106)):     # hai dây treo lên đai và móc thép
        hook, out = belt_ring(np.radians([deg]), CLEAR + .0055)
        hook, out, end = hook[0] + [0, -.020, 0], out[0], surface(ang, 0)
        parts.append(tube(spline([end, (end + hook) / 2 + [-.006, -.004, 0], hook], 5), .0032, cord(*yellow, 74), W, sides=5, key='bag_cord'))
        parts.append(box(hook + [0, .018, 0] + out * .002, [(0, 1, 0), np.cross(out, (0, 1, 0)), out], (.027, .0085, .0045), steel('9a9fa2', 75, .4), W, small=True, key='bag_hook'))
    return parts


def tank():
    W = rigid('chest')
    zc, R = -.212, .083
    turn = lambda prof, sides=18: close(A([[(r * np.sin(a), y, zc + r * np.cos(a)) for a in np.linspace(0, 2 * np.pi, sides, endpoint=False)] for y, r in prof]))
    body = [(-.085, R), (.12, R), (.335, R), (.362, .0805), (.385, .0735), (.404, .061), (.418, .045), (.427, .030), (.438, .0235), (.448, .0225), (.448, .0)]
    boot = [(-.112, 0), (-.112, .07), (-.109, .0815), (-.103, .0865), (-.066, .0865), (-.061, .083)]
    parts = [Patch(turn(body), tank_paint, W, density=.95), Patch(turn(boot), rubber('101213', '484c4d', 161, .7), W, density=.7)]
    y = A([0, 1, 0])
    brass, chrome = steel('a08a55', 162, .3, .4), steel('989da0', 163, .3)
    at = lambda x, h, z: A([x, h, zc + z])
    parts += [tube([at(0, h, 0) for h in (.444, .464, .466, .508)], A([.021, .021, .0155, .0155]), chrome, W, sides=8),
              tube([at(x, .485, 0) for x in (.012, .036, .038, .060)], A([.008, .008, .0165, .0165]), rubber('15181a', '4e5355', 164, .6), W, sides=8),
              tube([at(0, .487, z) for z in (-.030, -.012, .012, .045)], A([.019, .012, .018, .018]), brass, W, sides=8),
              tube([at(x, .487, -.026) for x in (-.006, -.044)], A([.0165, .015]), chrome, W, sides=8)]
    # tấm lưng nhựa: hai mặt, cong ôm lưng
    ys = A([.125, .125, .132, .20, .28, .40, .447, .452, .452])
    half = A([0, .088, .095, .118, .125, .108, .078, .070, 0])
    xs = np.linspace(-1, 1, 7)
    rows = []
    for k, (h, w) in enumerate(zip(ys, half)):
        x = xs * w
        z = -.1165 + 1.3 * x ** 2 + .010 * ss(.25, .12, h)
        th = (.0035 if 1 < k < 7 else .0015) * np.where(np.abs(xs) > .99, .3, 1)
        rows.append(np.vstack([np.stack([x, x * 0 + h, z - th], -1), np.stack([x, x * 0 + h, z + th], -1)[::-1]]))
    parts.append(Patch(close(A(rows)), rubber('1d2326', '5b6467', 165, .5), W, density=.6))
    for yb in (.315, .175):                                # đai ôm bình + khoá
        a = np.linspace(0, 2 * np.pi, 19)
        out = np.stack([np.sin(a), 0 * a, np.cos(a)], -1)
        parts.append(strap(A([0, yb, zc]) + out * (R + .0022), out, .040, .0035, webbing('22282a', '6c736f', 166), W, back=False, key='tank_band', density=.8))
        k = A([np.sin(2.55), 0, np.cos(2.55)])
        parts.append(box(A([0, yb, zc]) + k * (R + .0065), [np.cross(y, k), y, k], (.024, .0235, .0042), steel('93989b', 167, .45), W, small=True, key='tank_buckle'))
    # quai vai: theo áo ở vai nên lấy trọng số của thân gần đó, không chỉ xương ngực
    harness = lambda p: skin_near(p, ('chest', 'spine', 'shoulder_l', 'shoulder_r'))
    # ôm bộ đồ neoprene: cơ, bề dày vải và bề dày dây; hai đầu hở vì dây rời thân vào tấm lưng
    loose = A([22, 20, 18, 16, 15, 15, 15, 15, 15, 15, 15, 15, 16, 17, 18, 19, 20, 22, 24]) / 1000
    path, out = hug(spline([(.066, .47, -.085), (.090, .530, -.045), (.103, .540, .02), (.108, .49, .09), (.114, .42, .135), (.128, .33, .140), (.155, .255, .09), (.150, .215, .0), (.100, .175, -.060)], 19), loose[:, None])
    path[0], path[-1] = (.062, .425, -.110), (.080, .165, -.104)
    path = gaussian_filter1d(path, .6, axis=0, mode='nearest')
    web = strap(path, out, .042, .004, webbing('20262a', '6e7670', 168), harness, key='tank_strap', density=.95)
    t = path[9] - path[7]
    t /= np.linalg.norm(t)
    slide = box(path[8] + out[8] * .003, [t, np.cross(t, out[8]), out[8]], (.011, .0255, .0035), steel('8e9396', 169, .45), harness, bevel=.002, small=True, key='tank_slide')
    parts += [web, web.mirrored(), slide, slide.mirrored()]
    # ống dẫn khí vòng qua vai phải tới đầu ngậm; phần gần miệng đi theo đầu
    m = mouth()

    def breath(p):
        k = ss(-.05, .17, p[..., 2])[..., None]
        return rigid('chest')(p) * (1 - k) + HEADW(p) * k

    def purge(c):
        line = ss(.25, .0, np.abs(np.sin(c['U'] * 9 * np.pi))) * ss(.72, .78, c['V'])
        return -.0012 * line, .8 * line
    hose = spline([at(-.030, .487, -.040), at(-.085, .497, -.050), (-.150, .560, -.165), (-.172, .592, -.055), (-.165, .600, .06), (-.125, .607, .155), m + [-.032, -.008, .042]], 20)
    parts.append(tube(hose, .0062, rubber('101213', '45494b', 170, .5), breath, sides=6, density=.9))
    parts.append(tube([m + [0, -.003, k] for k in (.006, .022, .026, .046, .053, .056)], A([.012, .014, .030, .034, .029, .018]), rubber('15181a', '50565a', 171, .42, purge), HEADW, sides=12))
    # đồng hồ áp suất treo trước ngực trái
    gauge, go = hug(spline([(.07, .52, -.05), (.125, .50, .05), (.145, .40, .125), (.13, .30, .14), (.11, .25, .14)], 16), .028)
    parts.append(tube(spline(np.vstack([[at(.0, .475, -.032)], [at(.075, .50, -.01)], gauge[1:]]), 16), .0042, rubber('101213', '45494b', 172, .5), harness, sides=5, density=.9))
    parts.append(tube([gauge[-1] - go[-1] * .009, gauge[-1] + go[-1] * .009], .027, steel('7b8083', 173, .35), harness, sides=10))
    return parts


# ---------- atlas ----------
def occlusion(patch, tree):
    if tree is None:
        return np.ones(patch.P.shape[:2])
    from mathutils import Vector
    rays = 20
    k = np.arange(rays) + .5
    z, ph = np.sqrt(1 - k / rays), np.pi * (1 + 5 ** .5) * k
    dirs = np.stack([np.sqrt(1 - z * z) * np.cos(ph), np.sqrt(1 - z * z) * np.sin(ph), z], -1)
    out = []
    for p, n in zip(patch.P.reshape(-1, 3), patch.N.reshape(-1, 3)):
        x = np.cross(n, (0, 1, 0) if abs(n[1]) < .9 else (1, 0, 0))
        x /= np.linalg.norm(x) + 1e-9
        hits = 0
        for v in dirs @ A([x, np.cross(n, x), n]):
            hit = tree.ray_cast(Vector(p + n * .0015), Vector(v), .11)
            hits += 1 - min(1, hit[3] / .11) if hit[0] is not None else 0
        out.append(1 - hits / rays)
    return np.clip(A(out).reshape(patch.P.shape[:2]) ** 1.3, .15, 1)


def convexity(p):
    """Độ lồi 0..1, để mòn sáng ở cạnh."""
    P, r = p.P, 0
    same = np.allclose(P[:, 0], P[:, -1])
    for axis in (0, 1):
        q = np.pad(P, [(1, 1) if k == axis else (0, 0) for k in range(3)], mode='edge')
        if axis == 1 and same:
            q[:, 0], q[:, -1] = P[:, -2], P[:, 1]
        q, M, N = (np.moveaxis(x, axis, 0) for x in (q, P, p.N))
        unit = lambda e: e / np.maximum(np.linalg.norm(e, axis=-1, keepdims=True), 1e-5)
        bend = -((unit(q[:-2] - M) + unit(q[2:] - M)) * N).sum(-1)
        r = np.maximum(r, np.moveaxis(bend, 0, axis))
    return np.clip((r - .25) * 1.6, 0, 1)


def pack(items):
    """Xếp kệ: tìm tỉ lệ px/m lớn nhất vừa atlas. Trả về {key: (x, y, w, h, xoay)}."""
    def attempt(scale):
        rects = []
        for p in items:
            w, h = (max(6, int(round(s * p.density * scale))) for s in p.size)
            rects.append((p.key, *((h, w, True) if h > w else (w, h, False))))
        rects.sort(key=lambda r: -r[2])
        shelves, out, y = [], {}, 0
        for key, w, h, turn in rects:
            w, h = w + 2 * PAD, h + 2 * PAD
            if w > ATLAS:
                return None
            best = next((s for s in shelves if s[0] + w <= ATLAS and h <= s[2]), None)
            if best is None:
                best = [0, y, h]
                shelves.append(best)
                y += h
                if y > ATLAS:
                    return None
            out[key] = (best[0] + PAD, best[1] + PAD, w - 2 * PAD, h - 2 * PAD, turn)
            best[0] += w
        return out
    lo, hi = 100., 4000.
    for _ in range(22):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if attempt(mid) else (lo, mid)
    return attempt(lo)


def bake(patch, rect, ao, color, normal, orm):
    x, y, w, h, turn = rect
    W, H = (h, w) if turn else (w, h)
    U, V = np.meshgrid(np.linspace(0, 1, W), np.linspace(0, 1, H))
    iu, iv = np.interp(U, patch.u, np.arange(len(patch.u))), np.interp(V, patch.v, np.arange(len(patch.v)))
    get = lambda g: map_coordinates(g, [iv, iu], order=1, mode='nearest')
    if patch.face < 1:                                         # dây có mặt trong: U 0..1 chỉ tính mặt ngoài
        U = np.minimum(U / patch.face, 1)
    c = dict(U=U, V=V, u=U * patch.size[0], v=V * patch.size[1], size=patch.size, P=np.stack([get(patch.P[..., k]) for k in range(3)], -1), edge=get(convexity(patch)))
    col, height, rough, metal = patch.mat(c)
    height = gaussian_filter(height, .5)
    du = np.gradient(height, patch.size[0] / max(W - 1, 1), axis=1)
    dv = np.gradient(height, patch.size[1] / max(H - 1, 1), axis=0)
    shade = get(ao)
    col = col * (.55 + .45 * shade[..., None])                 # một ít bóng kẹt vào màu, phòng khi cảnh thiếu AO
    n = np.stack([-du, dv, np.ones_like(du)], -1)              # v ảnh đi xuống, v của UV đi lên
    o = np.stack([shade, np.clip(rough, .05, 1), np.clip(metal, 0, 1)], -1)
    if turn:                                                   # chuyển vị: cột ảnh = v của mảnh, hàng ảnh = u của mảnh
        col, o = col.transpose(1, 0, 2), o.transpose(1, 0, 2)
        n = np.stack([-dv, du, np.ones_like(du)], -1).transpose(1, 0, 2)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    for target, value in ((color, srgb(col)), (normal, n * .5 + .5), (orm, o)):
        target[y - PAD:y + h + PAD, x - PAD:x + w + PAD] = np.pad(value, ((PAD, PAD), (PAD, PAD), (0, 0)), mode='edge')


def patch_uv(p, rect):
    x, y, w, h, turn = rect
    U, V = np.meshgrid(p.u, p.v)
    if turn:
        U, V = V, U
    return np.stack([(x + .5 + U * (w - 1)) / ATLAS, 1 - (y + .5 + V * (h - 1)) / ATLAS], -1)


def build():
    from build import Part
    try:
        import bpy  # noqa: F401  (bpy mang theo mathutils)
        from mathutils.bvhtree import BVHTree
    except ImportError:
        BVHTree = None
    groups = dict(mask=mask(), snorkel=snorkel(), fins=fins(), belt=belt(), bag=bag(), tank=tank())
    unique = {}
    for ps in groups.values():
        for p in ps:
            unique.setdefault(p.key, p)
    rects = pack(list(unique.values()))
    color, normal, orm = np.full((ATLAS, ATLAS, 3), .12), np.tile([.5, .5, 1.], (ATLAS, ATLAS, 1)), np.tile([1., .8, 0.], (ATLAS, ATLAS, 1))
    near = body_mesh()
    done, parts = set(), []
    for name, ps in groups.items():
        offsets = np.cumsum([0] + [p.P.shape[0] * p.P.shape[1] for p in ps])
        P, F = np.vstack([p.P.reshape(-1, 3) for p in ps]), np.vstack([p.F + k for p, k in zip(ps, offsets)])
        tree = BVHTree and BVHTree.FromPolygons(np.vstack([P, BODY]).tolist(), np.vstack([F, near + len(P)]).tolist())
        for p in ps:
            if p.key not in done:
                done.add(p.key)
                bake(p, rects[p.key], np.ones(p.P.shape[:2]) if p.key == 'net' else occlusion(p, tree), color, normal, orm)
        W = np.vstack([p.W.reshape(-1, len(sk.NAMES)) for p in ps])
        J = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, J, 1)
        parts.append((name, P, np.vstack([p.N.reshape(-1, 3) for p in ps]), np.vstack([patch_uv(p, rects[p.key]).reshape(-1, 2) for p in ps]), F, J, w / w.sum(1, keepdims=True)))
    C, N, O = img(color), img(normal), img(orm).resize((ATLAS // 2, ATLAS // 2), Image.BOX)
    return [Part(*p, C, N, O) for p in parts]


if __name__ == '__main__':
    ps = build()
    for p in ps:
        print(f'{p.name:8} {len(p.F):5} tam giác {len(p.P):5} đỉnh')
    print('tổng', sum(len(p.F) for p in ps))
