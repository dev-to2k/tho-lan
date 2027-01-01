"""Đầu, tóc, mắt, tay, chân của người ở bến. Màu và nếp da lấy từ bản đồ da của chân dung (skinmap.py).

Tóc gồm ba lớp: chỏm tóc dày lên ngay trên da đầu, thẻ tóc thon phủ lên trên, và vài lọn rời. Không dùng ảnh trong suốt
vì file GLB chưa có, nên thẻ nào cũng nhọn dần ở đầu.
"""
import numpy as np
from scipy.spatial import cKDTree
import body as B
import mhload
import skinmap
from bakelib import fbm, lin, mix, noise, ss
from body import BP, CEN, J, J_EYE, Mesh, arm_t, lerp, region, unit
from garments import neckline

HEAD_TRIS, EYE_TRIS, TAIL_TRIS, FACE_KEEP = 2350, 110, 230, .10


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
    if cfg['style'] == 'crop':
        return J_EYE + [-J_EYE[0], .115, -.085]
    x, up = cfg.get('tie_at', dict(bun=(0, -.030), ponytail=(0, .058), braids=(.050, -.040))[cfg['style']])
    y = J_EYE[1] + up
    b = BP[(B.W_HEAD > .2) & (np.abs(BP[:, 0] - x) < .02) & (np.abs(BP[:, 1] - y) < .02) & (BP[:, 2] < J_EYE[2] - .05)]
    back = (b[:, 2] + 1.5 * np.abs(b[:, 1] - y)).min()                                   # da gáy ở đúng độ cao này
    return np.array([x, y, back + dict(braids=.034, bun=.016, ponytail=-cfg['thick'])[cfg['style']]])


def hair_field(P, cfg):
    """-> góc quanh chỗ gom tóc và khoảng cách tới đó. Hai bím thì mỗi nửa đầu gom về một bên."""
    d = (P * [1, 1, 1] if cfg['style'] != 'braids' else np.abs(P) * [1, 0, 0] + P * [0, 1, 1]) - tie_point(cfg)
    if cfg['style'] == 'crop':
        return np.arctan2(d[:, 0], d[:, 2]), np.linalg.norm(d, axis=1)
    axis = unit(np.array([0, J_EYE[1] - .09, J_EYE[2]]) - tie_point(cfg))      # trục đâm ra dưới mũi để không có điểm xoáy trên trán
    return np.arctan2(d[:, 0], d @ np.cross(axis, [1, 0, 0])), np.linalg.norm(d, axis=1)


def part_line(P, cfg):
    """Khoảng cách ngang tới đường ngôi (mét, có dấu). Chỉ có ở phía trước đỉnh đầu."""
    return P[:, 0] - cfg['part'] + np.where(P[:, 2] > J_EYE[2] - .11, 0, 9)


def comb_field(P, cfg):
    """Như hair_field nhưng phần trước lượn sang hai bên đường ngôi. Sợi vẽ và thẻ tóc cùng theo góc này."""
    f, rad = hair_field(P, cfg)
    if 'part' in cfg:
        front = ss(J_EYE[2] - .17, J_EYE[2] - .07, P[:, 2])
        f = f - np.tanh((P[:, 0] - cfg['part']) / .06) * cfg.get('sweep', .24) * front * ss(.10, .20, rad)
    return f, rad


def face_first(T, k=.10):
    """Phóng vùng mặt trên UV: mặt được nhiều điểm ảnh nhất, da đầu và vai co lại."""
    a, z = cyl(REF[B.BF].mean(1))
    on = (B.W_HEAD[B.BF].mean(1) > .9) & (np.abs(a) < 20) & (np.abs(z - 6.35) < .25) & (REF[B.BF].mean(1)[:, 1] > .9)
    d = T - np.median(T[on].mean(1), 0)
    r = np.linalg.norm(d, axis=-1, keepdims=True)
    return d * np.arcsinh(r / k) / np.maximum(r / k, 1e-6)


def make_head(c):
    P = BP.copy()
    u = B.S.VT[B.BUV].mean(1)
    skin = ~((u[:, 0] < .16) & (u[:, 1] > .54) & (u[:, 1] < .64) | (u[:, 0] > .755) & (u[:, 1] < .142))
    near = (neckline(CEN, c.TOP) > -.05) & (np.abs(CEN[:, 0]) < J['upperarm_l'][0] * .85) & (CEN[:, 1] > J['chest'][1])
    full = Mesh(P, B.BF, face_first(B.S.VT[B.BUV], .065 if getattr(c, 'PORTRAIT', 0) else .10), W=B.BW, ref=REF)
    m = full.take(np.flatnonzero(skin & near))
    a, z = cyl(m.A['ref'])
    h = hair_line(a, z, c.HAIR) + .10 * (fbm(m.P * 38, 2, 31) - .5)
    out = np.hypot(m.A['ref'][:, 0], m.A['ref'][:, 1])
    ear = (np.abs(a) > 70) & (np.abs(a) < 98) & ((out > .738) & (z > 6.1) & (z < 6.88) | (np.abs(a) < 94) & (z > 6.2) & (z < 6.74))
    if c.SKIN['age'] < .7:                     # hạ cục u giữa hai lông mày, mặt đỡ cau
        flat = ss(15, 7, np.abs(a)) * ss(6.58, 6.70, z) * ss(6.97, 6.84, z) * (m.A['ref'][:, 1] > .5)
        m.P = lerp(m.P, m.smooth(m.P, 12), .8 * flat[:, None])
    m.P = close_lips(m, a, z)
    if getattr(c, 'PORTRAIT', 0):              # cổ bớt gân dọc
        m.P = lerp(m.P, m.smooth(m.P, 14), .7 * (ss(5.70, 5.50, z) * ss(4.9, 5.1, z))[:, None])
        corner = np.exp(-((np.abs(a) - 21) / 5) ** 4 - ((z - 5.95) / .11) ** 4) * (m.A['ref'][:, 1] > .4)           # nếp gập ngoài khoé miệng
        m.P = lerp(m.P, m.smooth(m.P, 6), .7 * corner[:, None])
    m.A['hair'] = np.where(ear, 0, m.smooth(ss(-.10, .16, h), 1)) * (m.P[:, 1] > J['head'][1] - .03)
    f, r = hair_field(m.P, c.HAIR)
    lump = fbm(np.stack([np.cos(f) * 5, np.sin(f) * 5, r * 12], 1), 2, 3) - .5
    thick = ss(.02, .55, h) * c.HAIR['thick'] * (1 + .5 * lump) * np.where(ear, 0, 1)
    if 'part' in c.HAIR:
        thick = thick * (1 - .55 * np.exp(-(part_line(m.P, c.HAIR) / .010) ** 2))
    m.P = m.P + m.normals() * m.smooth(thick, 2)[:, None]
    m = B.subdivide(m, 1)
    LIDS[c.__name__] = [eyelid(m, s, up) for s in (1, -1) for up in (True, False)]
    return m


def close_lips(m, a, z):
    """Khép khe giữa hai môi: mép môi trên hạ xuống, mép môi dưới nhích lên, chạm nhau."""
    near = np.exp(-(a / 20) ** 6 - ((z - 5.915) / .045) ** 4) * (m.A['ref'][:, 1] > .5)
    return m.P + np.outer(.0011 * near * np.clip(m.normals()[:, 1] * 1.6, -1, 1), [0, 1, 0])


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
    """Lõi của búi tóc hoặc đuôi tóc, thẻ tóc phủ bên ngoài. Tóc ngắn thì không có."""
    if c.HAIR['style'] == 'crop' or hasattr(c, 'MANE'):
        return None
    if c.HAIR['style'] != 'braids':
        return tube(*tail_path(c.HAIR), 14)
    a, b = (tube(path * [s, 1, 1], r, 10) for path, r in [tail_path(c.HAIR)] for s in (1, -1))
    return Mesh(np.concatenate([a.P, b.P]), np.concatenate([a.Q, b.Q + len(a.P)]), np.concatenate([a.T, b.T]), **{k: np.concatenate([a.A[k], b.A[k]]) for k in a.A})


def tail_path(cfg):
    """-> đường giữa và bán kính (ngang, dày) của búi hoặc đuôi tóc"""
    o, u = tie_point(cfg), np.linspace(0, 1, 15)
    if cfg['style'] == 'bun':
        r = np.sqrt(np.clip(1 - (2 * u - 1) ** 2, 1e-5, 1))
        return o + np.stack([0 * u, .012 * u - .009, .002 - .056 * u], 1), np.stack([r * .050, r * .042], 1)
    if cfg['style'] == 'braids':                 # bím thả trước vai, phình thắt theo từng múi
        u = np.linspace(0, 1, 29)
        path = o + np.stack([.004 + .030 * np.sin(u * 1.7), -.150 * u, .006 + .022 * u], 1)
        r = np.interp(u, [0, .08, .6, .9, 1], [.007, .013, .012, .008, .003]) * (.80 + .28 * np.abs(np.sin(u * 7 * np.pi)))
        return path, np.stack([r * 1.15, r * .85], 1)
    path = o + np.stack([.012 * np.sin(u * 4), .016 * np.sin(u * np.pi) - .25 * u ** 1.25, -.050 * np.sin(np.clip(u * 1.9, 0, 1) * np.pi / 2) - .012 * u], 1)
    r = np.interp(u, [0, .06, .25, .6, .88, 1], [.011, .015, .026, .023, .013, .002])
    return path, np.stack([r * .9, r * 1.1], 1)


def make_hands(c):
    hands = []
    for s, sg in (('l', 1), ('r', -1)):
        on = (B.W_ARM[s][B.BF].mean(1) > .9) & (CEN[:, 0] * sg > 0) & (arm_t(CEN, s) > c.TOP['sleeve'] - .25)
        hands.append(region(on))
    return hands


def make_feet(c):
    return region((B.W_LEG[B.BF].mean(1) > .6) & (CEN[:, 1] < c.TROUSERS['hem'] + .08))


def make_eyes():
    global EYE_R
    m = B.eyeballs()
    EYE_R = np.linalg.norm(m.P - eye_centre(m.P), axis=1).max()
    return B.subdivide(m, 1)


def eye_centre(P):
    return J_EYE * np.where(P[:, :1] > 0, [1, 1, 1], [-1, 1, 1])


def eyelid(head, side, upper, n=15):
    """Mép mi nhìn từ trước: quét dọc từng cột tới chỗ mi bắt đầu che nhãn cầu. -> n điểm từ góc trong ra góc ngoài"""
    ball = B.eyeballs()
    skin, ball, c = B.bvh(head.P, head.tri()[0]), B.bvh(ball.P, ball.tri()[0]), J_EYE * [side, 1, 1]
    front = lambda tree, x, y: tree.ray_cast((c + [x * side, y, .1]).tolist(), (0, 0, -1), .2)[0]
    seen = lambda x, y: (b := front(ball, x, y)) is not None and ((k := front(skin, x, y)) is None or k[2] < b[2])
    line = []
    for x in np.linspace(-.022, .022, 60):
        ys = [y for y in np.arange(-.010, .010, .0003) if seen(x, y)]
        if ys:
            y = ys[-1] + .0004 if upper else ys[0] - .0004
            p = front(skin, x, y)
            line.append(np.array(p) if p is not None else c + [x * side, y, EYE_R])
    line = np.array(line)
    for _ in range(12):
        line[1:-1] = .5 * line[1:-1] + .25 * (line[2:] + line[:-2])
    u = np.linspace(0, len(line) - 1, n)
    return np.stack([np.interp(u, np.arange(len(line)), line[:, k]) for k in range(3)], 1)


# ---------- thẻ tóc ----------
STRIP_W, STRIP_H = .016, .085
HAIR_STRIPS, GREY, DARK, FLAT = (0, 1, 2), 3, 4, 5       # ô tóc, ô râu, ô mi, ô màu trơn (vàng, ngọc, dây buộc)


def hair_strips(c):
    """Mảnh UV riêng cho thẻ tóc: mỗi ô một kiểu, đứng cạnh nhau."""
    n = 6
    P = np.array([[i * STRIP_W, j * STRIP_H, 9.] for j in (0, 1) for i in range(n + 1)])
    Q = np.array([[i, i + 1, i + n + 2, i + n + 1] for i in range(n)])
    return Mesh(P, Q, P[Q][..., :2], W=B.head_only(len(P)), st=P[:, :2] / [STRIP_W, STRIP_H])


class Cards:
    """Gom các thẻ thành một bộ (P, N, UV, F, W, ké màu) như hem_lip của body.py."""
    def __init__(s, strips):
        s.cell, s.P, s.N, s.UV, s.F = strips.T, [], [], [], []

    def uv(s, kind, h, v):
        """h ngang 0..1, v dọc: 1 ở chân tóc, 0 ở ngọn"""
        a, b, d, e = s.cell[kind]
        h = .06 + .88 * h
        return (a * (1 - h) + b * h) * (1 - v) + (e * (1 - h) + d * h) * v

    def faces(s, P, N, UV, F, both=False):
        P, N, F = np.asarray(P), unit(np.asarray(N)), np.asarray(F)
        n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        bad = (n * N[F].mean(1)).sum(1) < 0
        F = np.where(bad[:, None], F[:, ::-1], F)
        for f, k in ((F, 1), (F[:, ::-1], -1))[:2 if both else 1]:
            s.F.append(f + sum(map(len, s.P)))
            s.P.append(P), s.N.append(N * k), s.UV.append(np.asarray(UV))

    def ribbon(s, path, nor, width, kind, rng, arch=.0016, both=False):
        """Dải cong thon dần. arch > 0: có sống giữa nên bắt sáng như lọn tóc thật. Điểm cuối chụm thành mũi nhọn."""
        path, nor = np.asarray(path), unit(np.asarray(nor))
        n = len(path)
        side, flip = unit(np.cross(nor, unit(np.gradient(path, axis=0)))), rng.choice([-1, 1])
        xs = (-1, 0, 1) if arch else (-1, 1)
        P, N, UV, F = [], [], [], []
        for k in range(n - 1):
            for x in xs:
                P.append(path[k] + side[k] * x * width[k] + nor[k] * (arch if x == 0 else -.4 * arch))
                N.append(nor[k] + side[k] * x * (.25 if arch else .06))
                UV.append(s.uv(kind, .5 + .5 * x * flip, 1 - k / (n - 1)))
        P.append(path[-1]), N.append(nor[-1]), UV.append(s.uv(kind, .5, 0))
        m = len(xs)
        for k in range(n - 2):
            for j in range(m - 1):
                a = k * m + j
                F += [[a, a + 1, a + m + 1], [a, a + m + 1, a + m]]
        F += [[(n - 2) * m + j, (n - 2) * m + j + 1, len(P) - 1] for j in range(m - 1)]
        s.faces(P, N, UV, F, both)

    def part(s):
        P = np.concatenate(s.P)
        return P, np.concatenate(s.N), np.concatenate(s.UV), np.concatenate(s.F), B.head_only(len(P)), True


def spread(head, density, count, gap, rng):
    """Rải chân tóc lên mặt đầu theo mật độ từng đỉnh, không gần nhau hơn gap. -> điểm, pháp tuyến"""
    f = head.tri()[0]
    n = np.cross(head.P[f[:, 1]] - head.P[f[:, 0]], head.P[f[:, 2]] - head.P[f[:, 0]])
    p = np.linalg.norm(n, axis=1) * density[f].mean(1)
    P, N = np.empty((count, 3)), np.empty((count, 3))
    k = 0
    for i in rng.choice(len(f), count * 12, p=p / p.sum()):
        q = rng.dirichlet([1, 1, 1]) @ head.P[f[i]]
        if k < count and (k == 0 or np.linalg.norm(P[:k] - q, axis=1).min() > gap):
            P[k], N[k] = q, unit(n[i])
            k += 1
    return P[:k], N[:k]


def comb(tree, p, aim, length, steps, lift, rng):
    """Đi trên mặt đầu theo hướng aim(p). -> đường đi nằm trên mặt tóc một chút, pháp tuyến"""
    p, n, _, _ = tree.find_nearest(p.tolist())
    p, n, path, nor = np.array(p), np.array(n), [], []
    for k in range(steps + 1):
        path.append(p + n * (-.0022 * (k == 0) + .0015 * min(1, 2.5 * (1 - k / steps)) + lift * np.sin(np.pi * k / steps)))      # chân tóc chìm vào trong
        nor.append(n)
        d = aim(p)
        d = unit(d - n * (d @ n))
        q, m, _, _ = tree.find_nearest((p + d * length / steps).tolist())
        p, n = np.array(q), unit(n * .4 + np.array(m) * .6)
    return path, nor


def pulled_hair(c, cards, head, tree, rng):
    """Tóc chải về chỗ buộc: lớp một từ đường chân tóc, lớp hai từ giữa đầu."""
    cfg, tie = c.HAIR, tie_point(c.HAIR)
    a, z = cyl(head.A['ref'])
    h = hair_line(a, z, cfg)

    mirror = [[1, 1, 1], [-1, 1, 1]] if cfg['style'] == 'braids' else [[1, 1, 1]] * 2
    near, many = cKDTree(head.P), cfg.get('cards', 1.)
    soft = unit(head.smooth(head.normals(), 10))          # thẻ bắt sáng như cả khối tóc, không lộ từng tấm

    def aim(p):
        d = unit(tie * mirror[int(p[0] < 0)] - p)
        if 'part' not in cfg:
            return d
        d = d + unit(p - [0, J_EYE[1] - .09, J_EYE[2] + .03])                             # trên trán: đi lên rồi mới ra sau
        f = comb_field(p + np.concatenate([np.zeros((1, 3)), np.eye(3) * 5e-4]), cfg)[0]      # đi dọc đường đồng góc
        n = soft[near.query(p)[1]]
        g = (f[1:] - f[0] + np.pi) % (2 * np.pi) - np.pi
        g = unit(g - n * (g @ n))
        d = d - n * (d @ n)
        return d - g * (d @ g)
    solid = head.A['hair'] > .55
    # thẻ hẹp, một mặt phẳng, nhiều hơn là ít thẻ to: nhìn ra sợi chứ không ra tấm
    rows = (solid * np.exp(-((h - .08) / .07) ** 2), 62, .0060, .92), (solid * ss(.18, .4, h), 32, .0100, .92)
    for density, count, gap, share in rows:
        for p, _ in zip(*spread(head, density, int(count * many), gap / many ** .5, rng)):
            far = np.linalg.norm(p - tie * mirror[int(p[0] < 0)])
            if far < .05:
                continue
            path, nor = comb(tree, p, aim, far * share * rng.uniform(.8, 1.15), 5, 0., rng)
            at = near.query(np.array(path))[1]
            if head.A['hair'][at[1:]].min() < .30:      # lọn trượt xuống mặt hoặc vành tai thì bỏ
                continue
            cards.ribbon(path, soft[at], np.array([.10, .7, 1, 1, .5]) * rng.uniform(.0020, .0042), rng.choice(HAIR_STRIPS), rng, 0)
    P, N = spread(head, ss(.12, .25, head.A['hair']) * ss(.55, .35, head.A['hair']) * ss(6.72, 6.85, z), int(22 * many), .0042, rng)
    for p, n in zip(P, N):                      # tóc tơ so le ở chân tóc
        d = unit(unit(aim(p)) + [0, .10, 0] + rng.normal(0, .05, 3))
        d, u, L = unit(d - n * (d @ n)), np.linspace(0, 1, 4)[:, None], rng.uniform(.018, .034)
        cards.ribbon(p + d * L * u + n * (.0010 * np.sin(u * np.pi) - .0003), np.tile(n, (4, 1)), np.array([1, .8, .5]) * rng.uniform(.00015, .0003), rng.choice(HAIR_STRIPS), rng, 0)


def tail_cards(c, cards, rng):
    """Lọn tóc phủ quanh đuôi tóc, hoặc cuộn quanh búi."""
    path, r = tail_path(c.HAIR)
    if c.HAIR['style'] == 'bun':
        o, size = path.mean(0), np.array([r[:, 0].max(), r[:, 1].max(), .028])
        for k in range(17):
            tilt, t = rng.uniform(-.9, .9), np.linspace(0, rng.uniform(2.4, 3.2), 8) + rng.uniform(0, 6.28)
            turn = unit(np.stack([np.cos(t) * np.cos(tilt), np.sin(t) * np.cos(tilt), np.sin(tilt) - .25 * np.sin(t * .5)], 1))
            cards.ribbon(o + turn * size, turn / size, np.array([.25, .8, 1, 1, 1, .8, .4]) * rng.uniform(.006, .009), rng.choice(HAIR_STRIPS), rng, 0)
        for s in (0, np.pi):                     # hai lọn cuộn xoắn ốc che tâm búi phía sau
            t = np.linspace(0, 1, 11)
            turn = unit(np.stack([t * np.cos(s + t * 6), t * np.sin(s + t * 6), -1.05 + .35 * t], 1))
            cards.ribbon(o + turn * size * 1.02, turn / size, np.interp(t[:-1], [0, .3, .8, 1], [.006, .010, .009, .004]), HAIR_STRIPS[0], rng, 0)
        return
    if c.HAIR['style'] == 'braids':
        for s in (1, -1):
            for k in (0, 24):
                ring(cards, path[k + 1] * [s, 1, 1], unit(path[k + 2] - path[k]) * [s, 1, 1], .0095, .0034, 2, 8)
        return
    u = np.linspace(0, 1, len(path))
    for k in range(13):
        a, end, start = k / 13 * 6.283 + rng.normal(0, .15), rng.uniform(.80, 1.06), rng.choice([.04, .04, .30])
        t = np.linspace(start, end, 6)
        mid = np.stack([np.interp(t, u, path[:, i]) for i in range(3)], 1) + np.outer(np.clip(t - 1, 0, 1), [0, -.27, 0])
        out = np.array([np.cos(a), .25 * np.sin(a), np.sin(a)]) * [1, 1, 1]
        ra = np.interp(t, u, r[:, 1])[:, None]
        sway = np.outer(np.sin(t * 3.1) * .006, rng.normal(0, 1, 3) * [1, 0, 1])
        cards.ribbon(mid + out * (ra * 1.02 + .0015) + sway * t[:, None], np.tile(out, (6, 1)), np.array([.5, 1, 1.05, .9, .6]) * rng.uniform(.007, .010), rng.choice(HAIR_STRIPS), rng)
    tie_ring(c, cards)


def tie_ring(c, cards):
    """Dây buộc đuôi tóc"""
    tie, path = tie_point(c.HAIR), tail_path(c.HAIR)[0]
    ring(cards, tie + (path[1] - path[0]) * .9, unit(path[2] - path[0]), .0155, .0052, 2, 10)


def ring(cards, o, axis, radius, thick, colour, n=8):
    """Vòng tròn nhỏ một màu trơn: dây buộc tóc, khuyên tai."""
    x = unit(np.cross(axis, [0, 1, .1]))
    y, k = np.cross(axis, x), 3
    P, N = [], []
    for a in np.arange(n) * 2 * np.pi / n:
        d = x * np.cos(a) + y * np.sin(a)
        for b in np.arange(k) * 2 * np.pi / k:
            N.append(d * np.cos(b) + axis * np.sin(b))
            P.append(o + d * radius + N[-1] * thick)
    F = []
    for i in range(n):
        for j in range(k):
            a, b, c_, d = i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j
            F += [[a, b, c_], [a, c_, d]]
    cards.faces(P, N, [cards.uv(FLAT, .5, (colour + .5) / 3)] * len(P), F)


def bead(cards, o, size, colour, n=8):
    t = np.linspace(.15, np.pi - .15, 5)
    a = np.arange(n) * 2 * np.pi / n
    N = np.array([[np.sin(x) * np.cos(y), np.cos(x), np.sin(x) * np.sin(y)] for x in t for y in a])
    F = [f for i in range(4) for j in range(n) for p, q in [(i * n + j, i * n + (j + 1) % n)] for f in ([p, q, q + n], [p, q + n, p + n])]
    cards.faces(o + N * size, N, [cards.uv(FLAT, .5, (colour + .5) / 3)] * len(N), F)


def earrings(cards, head):
    """Khuyên vàng đính hạt ngọc ở dái tai."""
    a, z = cyl(head.A['ref'])
    for s in (1, -1):
        lobe = np.abs(head.P[:, 2] - J_EYE[2] + .088) < .018
        k = np.flatnonzero(lobe & (head.P[:, 0] * s > .066) & (head.P[:, 1] < J_EYE[1] - .020) & (head.P[:, 1] > J_EYE[1] - .060) & (head.A['hair'] < .2))
        p = head.P[k[np.argmin(head.P[k, 1] - .6 * np.abs(head.P[k, 0]))]]
        ring(cards, p + [.0015 * s, .0005, 0], np.array([.35 * s, 0, 1.]) / 1.06, .0054, .0010, 0, 12)
        bead(cards, p + [.0015 * s, -.0095, 0], np.array([.0034, .0046, .0034]), 1)


def necklace(cards, head, tree, n=26):
    """Dây sẫm quanh cổ, một cái răng cá mập ở giữa trước."""
    o, t = J['neck'], np.arange(n + 1) * 2 * np.pi / n
    path = []
    for x, y, z in np.stack([.066 * np.sin(t), .002 - .030 * np.cos(t) - .010 * np.exp(-(np.minimum(t, 2 * np.pi - t) / .4) ** 2), .004 + .075 * np.cos(t)], 1):
        q, k, _, _ = tree.find_nearest((o + [x, y, z]).tolist())
        path.append(np.array(q) + np.array(k) * .0022)
    path = np.array(path)
    for _ in range(2):
        path[1:-1] = .5 * path[1:-1] + .25 * (path[2:] + path[:-2])
    out, flat = unit((path - o) * [1, 0, 1]), lambda v: cards.uv(FLAT, .5, (v + .5) / 3)
    k = np.arange(3) * 2 * np.pi / 3
    N = (out[:, None] * np.cos(k)[:, None] + np.array([0, 1, 0]) * np.sin(k)[:, None]).reshape(-1, 3)
    F = [f for i in range(n) for j in range(3) for a, b in [(i * 3 + j, i * 3 + (j + 1) % 3)] for f in ([a, b, b + 3], [a, b + 3, a + 3])]
    cards.faces(np.repeat(path, 3, 0) + N * .0016, N, [flat(2)] * len(N), F)
    u, ring_ = np.linspace(0, 1, 5), np.arange(6) * np.pi / 3
    wide = .0062 * (1 - u) ** .75 + .0002
    P = np.array([path[0] + [w * np.cos(b) + .004 * v * v, .001 - .022 * v, .0045 + .4 * w * np.sin(b) + .010 * v] for v, w in zip(u, wide) for b in ring_])
    F = [f for i in range(4) for j in range(6) for a, b in [(i * 6 + j, i * 6 + (j + 1) % 6)] for f in ([a, b, b + 6], [a, b + 6, a + 6])]
    cards.faces(P, np.tile(np.stack([np.cos(ring_), 0 * ring_, np.sin(ring_)], 1), (5, 1)), [flat(0)] * len(P), F)


def loose_hair(c, cards, head, tree, rng):
    """Lọn rời buông theo mặt và con tóc ở gáy: (góc, cao, dài, cong ra trước)"""
    a, z = cyl(head.A['ref'])
    for ang, high, length, curl in c.HAIR.get('loose', ()):
        for k in range(3 if abs(ang) < 90 else 2):
            i = np.argmin(((a - ang - rng.normal(0, 3)) / 60) ** 2 + (z - high - rng.normal(0, .02)) ** 2)
            p, n, L, t = head.P[i], head.normals()[i], length * rng.uniform(.9, 1.1) * (1 - .15 * k), np.linspace(0, 1, 7)
            out = unit(n * [1, 0, 1])
            path = p + np.outer(t, [0, -L, 0]) + np.outer(.010 * np.sin(t * 2.6) + .005 * k * t * np.sin(t * 5 + k), out) + np.outer(curl * np.sin(t * (3.6 + .5 * k)) * (1 + .6 * k), [0, 0, 1])
            path[1:] = B.keep_out(path[1:], tree, .0030)
            for _ in range(6):
                path[1:-1] = .5 * path[1:-1] + .25 * (path[2:] + path[:-2])
            cards.ribbon(path, np.tile(unit(out + [0, 0, .3]), (7, 1)), np.array([.6, 1, .9, .75, .55, .35]) * (.0008, .0006, .0004)[k], rng.choice(HAIR_STRIPS), rng, 0, True)


def tufts(cards, P, N, aim, length, width, kind, rng, steps=1, drop=0.):
    """Túm ngắn mọc từ da: tóc húi, lông mày bạc, râu."""
    t = np.linspace(0, 1, steps + 1)[:, None]
    for p, n in zip(P, N):
        d, L = unit(aim(p, n) + rng.normal(0, .16, 3)), length * rng.uniform(.65, 1.3)
        path = p - n * .0008 + d * L * t + np.array([0, -drop, 0]) * L * t ** 2
        cards.ribbon(path, np.tile(unit(n + rng.normal(0, .18, 3)), (steps + 1, 1)), np.array([1., .8, .5])[:steps] * width * rng.uniform(.7, 1.3), kind, rng, 0)


def thinning(a, z):
    """Tóc ông già thưa ở trên trán, dày hai bên."""
    return .35 + .65 * np.clip((np.abs(a) - 25) / 35 + np.clip(7.5 - z, 0, .3), 0, 1)


def swept_hair(c, cards, head, rng):
    """Tóc ngắn dày của người trẻ: trên đầu từng lọn rẽ một bên rối nhẹ, hai bên húi sát."""
    a, z = cyl(head.A['ref'])
    hair, top, up = head.A['hair'], ss(6.95, 7.25, z), J_EYE[1] + .085
    swirl = lambda p: 1.1 * np.sin(p[0] * 70 + p[2] * 45) + .5 * np.sin(p[2] * 110)
    P, N = spread(head, ss(.45, .9, hair) * top, 250, .0058, rng)
    tufts(cards, P, N, lambda p, n: n * (.24 if p[1] > up else .20) + [.45 + .4 * swirl(p), .05 if p[1] > up else -.55, .55 - .25 * swirl(p)], .025, .0031, 0, rng, 3, .35)
    P, N = spread(head, ss(.45, .9, hair) * (1 - top), 300, .0038, rng)
    tufts(cards, P, N, lambda p, n: n * .16 + [0, -.85, -.25], .0095, .0015, 1, rng)


def cropped_hair(c, cards, head, rng):
    """Tóc húi cua chỉ vẽ trên da đầu, túm nhỏ trông như gai. Người già: mày rậm lởm chởm. Có BEARD: râu lún phún. goatee: chòm râu cằm."""
    if getattr(c, 'PORTRAIT', 0):                # mày, râu, tóc đã nướng từ chân dung, mịn hơn túm thẻ
        return
    a, z = cyl(head.A['ref'])
    aa, front, old = np.abs(a), np.abs(a) < 62, c.SKIN['age'] > .7
    if old:
        P, N = spread(head, brow_shape(c, a, z) * front, 70, .0018, rng)
        tufts(cards, P, N, lambda p, n: n * .45 + [np.sign(p[0]) * .9, .12, 0], .0085, .0007, GREY, rng)
    if not (old and getattr(c, 'BEARD', None)):
        return
    jaw = np.exp(-(a / 30) ** 2 - ((z - 5.73) / .10) ** 2) + .45 * np.exp(-((aa - 42) / 16) ** 2 - ((z - 5.90) / .15) ** 2)
    P, N = spread(head, jaw * front * (z < 5.84) + .8 * front * np.exp(-(a / 11) ** 2 - ((z - 6.075) / .03) ** 2), 300, .0024, rng)
    tufts(cards, P, N, lambda p, n: n * .42 + [0, -.9, 0], .0080, .00075, GREY, rng)
    if c.HAIR.get('goatee'):
        P, N = spread(head, np.exp(-(a / 10) ** 2 - ((z - 5.68) / .06) ** 2) * front, 62, .0020, rng)
        tufts(cards, P, N, lambda p, n: n * .34 + [-p[0] * 7, -1, 0], .025, .0011, GREY, rng, 3, .2)


def lashes(c, cards, head):
    """Mi trên: viền sẫm chạy theo mép mi, kèm túm mi cong vểnh ra ngoài, dài dần về đuôi mắt."""
    for s in (1, -1):
        line = LIDS[c.__name__][0 if s > 0 else 2]
        n, t = len(line), np.linspace(0, 1, len(line))
        out = unit(np.stack([s * (-.30 + 1.2 * t), .25 + 0 * t, 1 - .35 * t], 1))
        rim = line - out * .0004
        edge = rim + (out * .0005 + [0, .0001, 0]) * (.4 + .9 * t)[:, None] * min(1, c.LASH / .006)
        F = [x for k in range(n - 1) for x in ([k, k + 1, n + k + 1], [k, n + k + 1, n + k])]
        cards.faces(np.concatenate([rim, edge]), [[0, .5, .8]] * (2 * n), [cards.uv(DARK, .5, .5)] * (2 * n), F, True)
        for u in np.linspace(.10, 1, 17):
            o, d, w = [np.array([np.interp(u, t, a[:, i]) for i in range(3)]) for a in (rim, out, np.gradient(rim, axis=0))]
            size, w = c.LASH * (.35 + .75 * u), unit(w) * (.00028 + .00018 * u)
            mid, tip = o + d * size * .62 + [0, size * .04, 0], o + d * size * .95 + [s * size * .45 * u, size * .38, 0]
            cards.faces([o - w, o + w, mid + w * .45, mid - w * .45, tip], [[0, .8, .6]] * 5, [cards.uv(DARK, .5, .5)] * 5, [[0, 1, 2], [0, 2, 3], [3, 2, 4]], True)


def hair_cards(c, head, strips):
    rng, cards, tree = np.random.default_rng(c.SKIN.get('seed', 5)), Cards(strips), B.bvh(head.P, head.tri()[0])
    lashes(c, cards, head)
    if c.HAIR['style'] == 'crop':
        if not hasattr(c, 'MANE'):
            (swept_hair if c.HAIR.get('swept') else cropped_hair)(c, cards, head, rng)
    else:
        if not hasattr(c, 'MANE'):
            pulled_hair(c, cards, head, tree, rng)
            tail_cards(c, cards, rng)
        elif c.HAIR['style'] == 'ponytail':
            tie_ring(c, cards)
        loose_hair(c, cards, head, tree, rng)
    if 'necklace' in getattr(c, 'WEAR', {}):
        necklace(cards, head, tree)
    if c.HAIR.get('earrings'):
        earrings(cards, head)
    return cards.part()


def lower_head(m, tris=0):
    """Giảm lưới đầu nhưng giữ mắt, mũi, miệng dày hơn da đầu và vai."""
    a, z = cyl(m.A['ref'])
    keep = ss(46, 24, np.abs(a)) * ss(5.45, 5.65, z) * ss(7.0, 6.85, z) * (m.A['ref'][:, 1] > .5)
    front = m.A['ref'][:, 1] > .5
    lips = np.exp(-(a / 15) ** 4 - ((z - 5.92) / .10) ** 4) * front
    lids = np.exp(-((np.abs(a) - 18) / 10) ** 4 - ((z - 6.66) / .10) ** 4) * front
    nose = np.exp(-(a / 9) ** 4 - ((z - 6.28) / .12) ** 4) * front
    ears = np.exp(-((np.abs(a) - 82) / 14) ** 4 - ((z - 6.48) / .32) ** 4)
    bust = ss(5.35, 5.05, z)                    # vai và ngực phần lớn nằm dưới áo
    o = B.to_bpy(m)
    g = o.vertex_groups.new(name='giam')
    for i, w in enumerate(np.clip(.62 - .18 * keep - .42 * lips - .30 * lids - .18 * nose - .24 * ears + .38 * bust - .06 * ss(6.9, 7.2, z), 0, 1)):
        g.add([i], float(w), 'REPLACE')
    md = o.modifiers.new('d', 'DECIMATE')
    md.vertex_group, md.vertex_group_factor, md.ratio = 'giam', FACE_KEEP, (tris or HEAD_TRIS) / len(m.tri()[0])
    lo = B.from_bpy(o)
    B.drop(o)
    W = B.transfer(lo.P, Mesh(m.P, m.Q, m.T, W=m.A['W']))['W']
    ix, uv, f = B.weld_split(lo)
    return lo.P[ix], lo.normals()[ix], uv, f, W[ix], False


def lower_skin(c, skin, count, head=None):
    """Giảm lưới cả bộ da: đầu, mắt, tóc theo ngân sách ở đây, tay chân theo count."""
    own = 'head' in skin                         # không có đầu: đầu đã là phần riêng, xem bake_face.py
    budget = dict(count, head=HEAD_TRIS, eyes=EYE_TRIS, tail=TAIL_TRIS * (2 if c.HAIR['style'] == 'braids' else 1))
    lows = [l for k, m in skin.items() if k not in ('strips', 'head') for l in B.lower(m, budget[k])] + ([lower_head(skin['head'])] if own else [])
    cards = hair_cards(c, skin['head'] if own else head, skin['strips'])
    print('đầu, mắt, tóc:', (HEAD_TRIS + EYE_TRIS) * own + budget['tail'] * ('tail' in skin) + len(cards[3]), 'tam giác, trong đó thẻ', len(cards[3]))
    return lows + [cards]


# ---------- màu ----------
MAPS, LIDS, EYE_R = {}, {}, .0


def paint(name, c, p, n, at, ao):
    if name == 'head':
        return paint_head(c, p, n, at, ao)
    if name == 'eyes':
        return paint_eye(c, p, ao)
    return paint_tail(c, at, ao) if name == 'tail' else paint_strips(c, at)


def skin_maps(c):
    if c.__name__ not in MAPS:
        MAPS[c.__name__] = skinmap.build(**{k: v for k, v in c.SKIN.items() if k != 'neck'})
    return MAPS[c.__name__]


def hair_color(s, c, u):
    return mix(lin(c.HAIR['dark']), lin(c.HAIR['light']), np.clip(s ** 1.5 * 1.1, 0, 1)) * (.8 + .3 * u)[:, None]


BROW_LINE = [5, 9, 14, 20, 26, 31, 35], [6.755, 6.785, 6.815, 6.838, 6.825, 6.785, 6.735], [.030, .040, .043, .036, .026, .016, .008]


def brow_shape(c, a, z):
    """Lông mày: cùng đường cong với chân dung (góc, cao, nửa dày), đầu mềm, đuôi thon."""
    aa, b = np.abs(a), c.BROW
    at, mid, wide = b.get('line', BROW_LINE)
    mid = mid + b.get('lift', 0) * ss(8, 24, np.array(at, float))
    mid, wide = np.interp(aa, at, mid), np.interp(aa, at, wide) * b['width']
    return np.exp(-(np.abs(z - mid) / wide) ** 2.6) * ss(5, 10, aa) * ss(35, 30, aa)


def paint_head(c, p, n, at, ao):
    hm, cm, rm, lip = skin_maps(c)
    a, z = cyl(at['ref'])
    aa, face, age = np.abs(a), np.abs(a) < 60, min(c.SKIN['age'], 1)
    col = np.stack([skinmap.sample(cm[..., k], a, z) for k in range(3)], 1)
    h, r, lips = skinmap.sample(hm, a, z) * 100, skinmap.sample(rm, a, z), skinmap.sample(lip, a, z)       # dm -> mm
    away = np.maximum(ss(95, 108, aa), ss(5.24, 5.08, z))                                 # gáy và ngực không có trên bản đồ
    flat = np.array(c.SKIN['tan']) * (.92 + .16 * fbm(p * 40, 3, 4))[:, None]
    col, flat = (x * sunburn(c, ss(5.85, 5.45, z) * ss(4.75, 5.05, z)) for x in (col, flat))
    grain = (fbm(p * 300, 3, 9) - .5) * (.15 + .35 * age)
    col, h = mix(col, flat, away), lerp(h, grain, away)
    for lev, deep in ((-.118, .8), (-.134, 1.)):               # hai ngấn cổ, cong xuống ở giữa
        d = (p[:, 1] - J_EYE[1] - lev - 1.8 * p[:, 0] ** 2 - .0006 * np.sin(p[:, 0] * 90 + lev * 700)) / (.0012 + .0004 * np.sin(p[:, 0] * 160 + lev * 900))
        on = c.SKIN.get('neck', .25) * deep * ss(.050, .012, np.abs(p[:, 0] + .008 * np.sign(lev + .126))) * (p[:, 2] > J['neck'][2])
        h = h + on * .42 * (.45 * np.exp(-(np.abs(d) - 2) ** 2) - np.exp(-d * d))
        col = col * (1 - (on * .55 * np.exp(-d * d))[:, None] * [.35, .5, .5])
    f, rad = comb_field(p, c.HAIR)
    strand = hair_strand(f, rad, c.HAIR['style'] == 'crop')
    brow = brow_shape(c, a, z) * (.55 + .75 * noise(np.stack([aa * 2.6 - z * 55, z * 34, a * 0], 1), 61))
    col = mix(col, lin(c.BROW['color']), np.clip(brow * 1.25 * c.BROW['strength'], 0, .93))
    h = h + brow * .08
    col, h = paint_lids(c, p, col, h, face & (p[:, 2] > J_EYE[2]))
    if getattr(c, 'BEARD', None):
        st = np.exp(-(a / 30) ** 2 - ((z - 5.74) / .17) ** 2) + .8 * np.exp(-(a / 13) ** 2 - ((z - 6.07) / .05) ** 2) + .45 * np.exp(-((aa - 45) / 20) ** 2 - ((z - 5.95) / .25) ** 2)
        st = st * (1 - lips) * face * (.25 + 1.3 * noise(np.stack([a * 2.2, z * 14, a * 0] if age > .7 else [a * 1.5, z * 90, a * 0], 1), 67) ** 1.6)
        col = mix(col, lin(c.BEARD), np.clip(st, 0, .60))
        h = h + st * .3
    # khe kín của da ngả đỏ chứ không ngả xám, như ánh sáng đi qua da
    dark = (np.clip(1 - ao, 0, 1) * (1 - .92 * np.maximum(ss(.05, .4, lips), np.exp(-(a / 21) ** 4 - ((z - 5.925) / .09) ** 4) * face)))[:, None] * [.16, .36, .40]
    col = col * (1 - dark)
    hair = at['hair'][:, 0]
    col = mix(col, lin(c.HAIR['dark']) * 1.5 + np.array(c.SKIN['tan']) * .25, ss(.02, .60, hair) * .55)   # chân tóc lún phún
    # chân tóc mờ dần vào da: độ phủ tăng từ từ, sợi chỉ làm lệch nhẹ nên không thành đường cắt
    fine = noise(np.stack([np.cos(f) * 120, np.sin(f) * 120, rad * 22], 1), 77)
    edge = np.clip(ss(.10, .92, hair) + ((fine - .5) * .9 + (strand - .5) * .25) * 4 * hair * (1 - hair), 0, 1)
    if c.HAIR['style'] == 'crop' and age > .7:
        edge = edge * lerp(np.clip(thinning(a, z) + (strand - .5) * 1.2, 0, 1), 1, ss(7.3, 7.0, z))
    shine = np.exp(-((rad - c.HAIR.get('shine', .13)) / .022) ** 2) * (.3 + .7 * strand)
    tone = hair_color(strand, c, ao) * (.28 + .40 * ao)[:, None] * (1 + .35 * shine)[:, None]
    if 'part' in c.HAIR:
        gap = np.exp(-(part_line(p, c.HAIR) / .0006) ** 2) * ss(.5, .9, hair) * ss(.19, .16, np.abs(rad - .05)) * (.3 + .7 * fine)
        tone = mix(tone, np.array(c.SKIN['tan']) * .42, gap * .45)
    col = mix(col, tone, edge)
    return col, lerp(np.maximum(r, .85 * np.clip(brow, 0, 1)), .40 + .28 * (1 - strand), edge), lerp(h, strand * .8, edge)


def hair_strand(f, rad, short):
    """Sợi tóc toả từ chỗ gom: 0 khe, 1 sống lọn. Tóc húi (short) thì vệt ngắn."""
    w = f + (fbm(np.stack([np.cos(f) * 6, np.sin(f) * 6, rad * 14], 1), 2, 71) - .5) * .10
    return sum(k * noise(np.stack([np.cos(w) * q, np.sin(w) * q, rad * g * (7 if short else 1)], 1), 71 + q) for k, q, g in ((.30, 13, 4), (.35, 34, 5), (.35, 80, 6)))


def paint_lids(c, p, col, h, face):
    """Viền mi trên sẫm, bóng mờ ở bầu mắt, mép mi dưới ướt và hồng."""
    k = np.flatnonzero(face & (np.linalg.norm(p - eye_centre(p), axis=1) < .030))
    far = lambda lines: np.min([cKDTree(densify(x)).query(p[k])[0] for x in lines], 0)
    up, low = far(LIDS[c.__name__][::2]), far(LIDS[c.__name__][1::2])
    above = p[k, 1] > J_EYE[1] - .002
    q = mix(col[k], lin('5a2c20'), np.exp(-((up - .003) / .0035) ** 2) * above * .30 * c.LID)
    q = mix(q, lin('140c0a'), np.clip(ss(.0021, .0008, up) * c.LID, 0, .95))
    q = mix(q, lin('3a1c16'), ss(.0016, .0004, low) * .45 * c.LID)
    col[k] = mix(q, np.array([.40, .17, .14]), ss(.0030, .0016, low) * ss(.0008, .0016, low) * .35)
    return col, h


def densify(line, n=200):
    u = np.linspace(0, len(line) - 1, n)
    return np.stack([np.interp(u, np.arange(len(line)), line[:, k]) for k in range(3)], 1)


def paint_tail(c, at, ao):
    t, x, y = at['flow'].T
    bun = c.HAIR['style'] == 'bun'
    a = np.arctan2(y, x) + (4 if bun else .5) * t
    s = .5 * noise(np.stack([np.cos(a) * 9, np.sin(a) * 9, t * 3], 1), 5) + .5 * noise(np.stack([np.cos(a) * 20, np.sin(a) * 20, t * 5], 1), 6)
    return hair_color(s, c, ao) * (.35 + .65 * ao)[:, None], .52 + .2 * (1 - s), s * (.6 if bun else 1.2)


def paint_strips(c, at):
    """Ô thẻ tóc: sợi chạy dọc, chân sẫm, ngọn sáng hơn. Ô cuối là ba màu trơn."""
    u, v = at['st'].T
    kind, x = np.minimum(u.astype(int), 5), u % 1
    s = .5 * noise(np.stack([u * 9, v * 1.2, u * 0], 1), 5) + .5 * noise(np.stack([u * 23, v * 2.0, u * 0], 1), 6)
    shine = np.exp(-((v - .55) / .16) ** 2)
    col = hair_color(s, c, 1 - v) * ((.60 + .10 * ss(1.0, .7, v)) * (1 + .35 * shine * s))[:, None]
    grey = lin(getattr(c, 'BEARD', None) or c.HAIR['light']) * (.55 + .8 * s)[:, None]
    col = np.where((kind == GREY)[:, None], grey, np.where((kind == DARK)[:, None], lin('0d0807'), col))
    plain = np.stack([lin('b8a888' if 'necklace' in getattr(c, 'WEAR', {}) else 'c8902e'), lin('3f8f63'), lin(c.HAIR.get('tie', 'a8443c'))])[np.clip((v * 3).astype(int), 0, 2)]
    flat = kind == FLAT
    return np.where(flat[:, None], plain, col), np.where(flat, .28, .48 + .2 * (1 - s)), np.where(flat, 0, s * .5)


def sunburn(c, t):
    """Chỗ phơi nắng quanh năm (cổ, cẳng tay, mu bàn tay) rám hơn mặt và phần dưới áo."""
    return 1 - np.asarray(t)[:, None] * getattr(c, 'RAM', .7) * np.array([.24, .33, .38])


def paint_skin(c, p, n, ao):
    """Tay và chân: cẳng tay rám, gân, khớp và móng ở bàn tay, lòng bàn tay và gan chân nhạt hơn."""
    big, mid, fine = fbm(p * 11, 4, 41), fbm(p * 60, 4, 42), fbm(p * 420, 2, 43)
    age = min(c.SKIN['age'], 1)
    col = np.array(c.SKIN['tan']) * (.86 + .22 * big + .10 * mid)[:, None] * (1 - np.clip(1 - ao, 0, 1)[:, None] * [.20, .36, .40])
    hand = p[:, 1] > J['shin_l'][1]
    reach = np.where(p[:, 0] > 0, arm_t(p, 'l'), arm_t(p, 'r'))
    q = np.concatenate([np.abs(p[:, :1]), p[:, 1:]], 1)                                   # tay phải soi gương sang trái
    nl = n * np.stack([np.where(p[:, 0] > 0, 1, -1), 0 * reach + 1, 0 * reach + 1], 1)
    back = ss(-.05, .45, nl @ HAND['back'])
    palm = (1 - back) * np.where(hand, ss(1.95, 2.1, reach), ss(.2, .8, -n[:, 1]))
    col = col * sunburn(c, np.where(hand, ss(.55, 1.05, reach), .55 * ss(0, .6, n[:, 1])) * (1 - palm)) * (1 + .12 * palm[:, None])
    r, h = .52 + .12 * mid, (fine - .5) * .2 + (mid - .5) * (.3 + .6 * age)
    near = np.flatnonzero(hand & (reach > 1.85))
    if len(near):
        col[near], r[near], h[near] = paint_hand(c, q[near], back[near], col[near], r[near], h[near])
    return col, r, h


def hand_bones():
    """Khớp từng ngón của tay trái và hướng mu bàn tay, lấy từ xương MakeHuman."""
    at = lambda k, j, end=0: B.S.to_model(B.S.MH['finger%d-%d.L' % (k, j)][end])
    fingers = [np.array([at(k, 1), at(k, 2), at(k, 3), at(k, 3, 1)]) for k in range(1, 6)]
    out = unit(np.cross(fingers[2][0] - J['hand_l'], fingers[1][0] - fingers[4][0]))
    return dict(fingers=fingers, back=out * np.sign(out @ [.3, 1, 0]))


HAND = hand_bones()


def beside(q, a, b):
    """-> vị trí dọc đoạn a-b (0..1, tính cả ngoài đoạn), khoảng cách ngang theo mặt mu bàn tay"""
    d = b - a
    t = (q - a) @ d / (d @ d)
    return t, np.abs((q - a - t[:, None] * d) @ unit(np.cross(d, HAND['back'])))


def paint_hand(c, q, back, col, r, h):
    """Gân mu tay, nếp và ửng đỏ ở khớp, móng tay bóng có khe quanh móng."""
    age, wrist = .35 + .65 * min(c.SKIN['age'] * 1.5, 1), J['hand_l']
    for k, f in enumerate(HAND['fingers']):
        if k:
            t, side = beside(q, wrist + (f[0] - wrist) * .25, f[0])
            h = h + 1.3 * age * np.exp(-(side / .0026) ** 2) * ss(0, .35, t) * ss(1.08, .85, t) * back
            col = col * (1 - (.10 * np.exp(-((side - .006) / .003) ** 2) * ss(0, .3, t) * ss(1, .8, t) * back)[:, None])
        for j in range(3):
            along = unit(f[min(j + 1, 3)] - f[j - 1 if j else 0])
            s, far = (q - f[j]) @ along, np.linalg.norm(q - f[j], axis=1)
            on = ss(.017 if j == 0 else .0125, .006, far) * back
            col = col * (1 - (on * .9)[:, None] * [.03, .24, .22])
            if j:
                h = h - on * age * (.75 * np.exp(-(s / .0008) ** 2) + .5 * np.exp(-((np.abs(s) - .0026) / .0008) ** 2))
            else:
                h = h + on * .9 * age
        t, side = beside(q, f[2], f[3])
        size = np.linalg.norm(f[3] - f[2])
        wide = .0062 if k == 0 else .0050 if k < 4 else .0042
        edge = ((side / wide) ** 2.6 + (np.abs(t - .78) * size / (.0070 if k else .0082)) ** 2.6) ** (1 / 2.6)
        nail = ss(1.12, .84, edge) * ss(.2, .6, back)
        rim = .5 * np.exp(-((edge - 1.08) / .13) ** 2) * ss(.2, .6, back)
        tone = mix(np.array(c.SKIN['tan']) * [1.28, 1.16, 1.18], np.array([.62, .52, .44]), ss(.98, 1.12, t))
        col, r, h = mix(col * (1 - .35 * rim)[:, None], tone, nail * .7), lerp(r, .28, nail), lerp(h - .45 * rim, .25, nail)
    return col, r, h


EYE_R = .0


def paint_eye(c, p, ao):
    """Tròng mắt: viền sẫm, nửa dưới sáng hơn nửa trên, đốm sáng nhỏ; lòng trắng ngả ấm ở góc, tối dưới bóng mi."""
    q = (p - eye_centre(p)) / EYE_R
    x, y, size = q[:, 0], q[:, 1], c.IRIS_SIZE
    d, a = np.hypot(x, y), np.arctan2(y, x)
    fib = .5 + .5 * np.sin(a * 37 + 3 * np.sin(a * 5))
    glow = .55 + 1.5 * ss(.15, -.45, y / size) * ss(.35, .7, d / size)
    iris = np.array(c.IRIS) * 1.35 * (glow * (.75 + .5 * fib))[:, None] * (.18 + .82 * ss(size, size * .80, d))[:, None]
    white = np.array([.76, .64, .55]) * (1 - ss(.45, .95, np.abs(x))[:, None] * [.18, .36, .38])
    white = mix(white, np.array([.62, .27, .21]), ss(.24, .52, -x * np.sign(p[:, 0])))                  # cục lệ hồng ở khoé trong
    col = mix(white, iris, ss(size * 1.05, size * .94, d))
    col = mix(col, np.array([.002, .002, .002]), ss(size * .42, size * .36, d))
    lid = cKDTree(np.concatenate([densify(l) for l in LIDS[c.__name__][::2]])).query(p)[0]
    col = col * (1 - .30 * ss(.10, .55, y) - .45 * np.exp(-lid / .0022))[:, None]                   # bóng mí trên đổ lên mắt
    spark = ss(.11, .07, np.hypot(x + .17, y - .17)) + .35 * ss(.05, .02, np.hypot(x - .16, y + .17))
    return mix(col, np.array([.9, .9, .88]), np.clip(spark, 0, 1)), lerp(.42, .05, ss(size * 1.15, size * .95, d)), d * 0
