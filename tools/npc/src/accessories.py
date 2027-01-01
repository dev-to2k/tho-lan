"""Phần rời của bộ đồ: cổ áo lật, gấu xắn, khăn rằn, tạp dề túi tiền, dép. Mọi thứ dựng lúc tay buông rồi đưa về dáng gốc."""
import numpy as np
import body as B
import garments as G
from bakelib import fbm, lin, mix, noise, ss, worley
from body import J, Mesh, unit
from scipy.interpolate import PchipInterpolator
from scipy.spatial import ConvexHull


def grid(X, U, closed=False):
    """Tấm lưới ô vuông từ vị trí X (hàng, cột, 3) và toạ độ vải U (hàng, cột, 2)."""
    r, c = X.shape[:2]
    i, k = (x.ravel() for x in np.meshgrid(np.arange(r - 1), np.arange(c if closed else c - 1), indexing='ij'))
    Q = np.stack([i * c + k, i * c + (k + 1) % c, (i + 1) * c + (k + 1) % c, (i + 1) * c + k], 1)
    u = U.reshape(-1, 2)
    T = np.stack([u[Q[:, j]] for j in range(4)], 1)
    if closed:                                                            # cột cuối nối về cột đầu: toạ độ vải đi tiếp chứ không quay về 0
        T[k == c - 1, 1:3, 0] = u[:, 0].max() + np.abs(U[0, 1, 0] - U[0, 0, 0])
    return Mesh(X.reshape(-1, 3), Q, T)


def join(*ms):
    """Gộp nhiều lưới thành một."""
    off = np.cumsum([0] + [len(m.P) for m in ms])
    return Mesh(np.concatenate([m.P for m in ms]), np.concatenate([m.Q + k for m, k in zip(ms, off)]), np.concatenate([m.T for m in ms]),
                **{k: np.concatenate([m.A[k] for m in ms]) for k in ms[0].A})


def face_out(m, out):
    """Lật mặt cho pháp tuyến cùng phía với out (theo đỉnh)."""
    f = m.tri()[0]
    n = np.cross(m.P[f[:, 1]] - m.P[f[:, 0]], m.P[f[:, 2]] - m.P[f[:, 0]])
    if (n * out[f].mean(1)).sum() < 0:
        k = [2, 1, 0, 0] if (m.Q[:, 2] == m.Q[:, 3]).all() else [3, 2, 1, 0]
        m.Q, m.T = m.Q[:, k], m.T[:, k]
    return m


def triangles(m):
    """Chia ô vuông thành tam giác để thả vải."""
    f, t = m.tri()
    r = Mesh(m.P, f[:, [0, 1, 2, 2]], t[:, [0, 1, 2, 2]], **m.A)
    r.part, r.sheet = np.zeros(len(f), int), [0]
    return r


def wear_on(m, W):
    """m.P đang ở dáng buông tay: gắn trọng số W rồi đưa về dáng gốc."""
    m.A |= dict(W=W, hung=m.P)
    m.P = G.hang(m.P, W, back=True)
    return m


def hung(m):
    return Mesh(m.A['hung'], m.Q, m.T, W=m.A['W'])


def rim(m, *names):
    """Các đỉnh ở mép vải mang nhãn names, xếp theo thứ tự đi dọc mép. -> chỉ số đỉnh, khép kín hay không"""
    e, c = m.edges()
    on = sum(m.A[n] for n in names) > 0
    e = e[(c == 1) & on[e].all(1)]
    to = {}
    for a, b in e.tolist():
        to.setdefault(a, []).append(b), to.setdefault(b, []).append(a)
    ends = [v for v, x in to.items() if len(x) == 1]
    path = [max(ends, key=lambda v: m.P[v, 0]) if ends else min(to, key=lambda v: m.P[v, 1])]      # vòng kín thì bắt đầu ở điểm thấp nhất
    while True:
        nxt = [v for v in to[path[-1]] if v not in path[-3:] and v != path[0]]
        if not nxt or len(path) > len(to):
            return np.array(path), not ends
        path.append(nxt[0])


def even(P, n, closed):
    """Chia đều đường P thành n điểm."""
    P = np.concatenate([P, P[:1]]) if closed else P
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = np.linspace(0, d[-1], n, endpoint=not closed)
    return np.stack([np.interp(s, d, P[:, i]) for i in range(3)], 1), s


def mellow(x, k, closed):
    for _ in range(k):
        y = (np.roll(x, 1, 0) + np.roll(x, -1, 0)) / 2
        if not closed:
            y[[0, -1]] = x[[0, -1]]
        x = (x + y) / 2
    return x


def collar(c, shirt):
    """Cổ áo lật: chân cổ đứng stand, lá cổ rộng fall, hai đầu nhọn dài thêm point."""
    s = hung(shirt)
    ids, closed = rim(shirt, 'neck_fl', 'neck_b', 'neck_fr')
    e, t = even(mellow(s.P[np.r_[ids, ids[0]] if closed else ids], 4, False), 400, False)
    k = c.get('from', 0)                                                  # hai đầu lá cổ cách đáy cổ áo một đoạn
    e, t = even(e[(t >= k) & (t <= t[-1] - k)], 72, False)
    u = t / t[-1]
    axis = J['neck'] + [0, 0, .01]
    out = unit((e - axis) * [1, 0, 1])
    lie = ss(.0, .30, np.minimum(u, 1 - u))                                # phía trước lá cổ nằm phẳng, sau gáy thì dựng
    stand = c['stand'] * (.25 + .75 * lie)
    up = unit(np.array([0, 1., 0]) - out * .25)
    fall = c['fall'] + c['point'] * ss(.10, .0, np.minimum(u, 1 - u))
    ahead = np.gradient(e, axis=0)
    ahead = unit(ahead) * np.where(u < .5, -1, 1)[:, None] * (c['point'] * .5 * ss(.12, 0, np.minimum(u, 1 - u)))[:, None]
    rows, prof = [], []
    for k in np.linspace(0, 1, 4):
        rows.append(e - out * .001 + up * (stand * k)[:, None])
        prof.append(stand * k)
    for k in np.linspace(0, 1, 9)[1:]:
        side = unit(out * .75 - np.array([0, 1., 0]) * (.35 + .55 * lie)[:, None])
        rows.append(rows[3] + out * (.007 * min(k * 4, 1)) + side * (fall * k)[:, None] + ahead * k)
        prof.append(stand + fall * k)
    X = np.array(rows)
    m = triangles(grid(X, np.stack([np.broadcast_to(t, (len(rows), len(t))), np.array(prof)], -1)))
    m.shaped = True
    m.A['edge'] = np.minimum(np.broadcast_to((prof[-1] - np.array(prof)), X.shape[:2]), np.minimum(t, t[-1] - t)).ravel()
    under = G.Surface([(s.P, s.tri()[0], s.A['W']), *G.skin_layer()])
    skin, n, step = G.Surface(G.skin_layer()), len(t), (fall / 8)[:, None]
    leaf = m.P.reshape(len(rows), n, 3)

    def clear(x, surface, gap):
        q, nq, _ = surface.near(x)
        return x + nq * np.maximum(gap - ((x - q) * nq).sum(1), 0)[:, None]
    for k in range(4):                                                     # chân cổ đứng ngoài da, không đâm vào cổ
        leaf[k] = mellow(clear(leaf[k], skin, .004), 6, False)
    for _ in range(14):                                                    # lá cổ có lót cứng: trải đều từ sống cổ xuống rồi nằm lên áo, không để vải tự co
        for k in range(4, len(rows)):
            x = mellow(clear(leaf[k], under, .0055), 3, False)
            if k < 8:                                                     # lưng lá cổ không cắt qua chân cổ
                x = x + out * np.maximum(.0045 - ((x - leaf[max(7 - k, 0)]) * out).sum(1), 0)[:, None]
            leaf[k] = leaf[k - 1] + unit(x - leaf[k - 1]) * step
    leaf[4:] = clear(leaf[4:].reshape(-1, 3), under, .0035).reshape(-1, n, 3)
    m = face_out(m, np.tile(np.concatenate([-out] * 4 + [out] * 8), (1, 1)))
    W = B.transfer(m.P, Mesh(s.P, s.Q, s.T, W=s.A['W']))['W']
    return wear_on(m, m.smooth(W, 6))


def roll(shirt, names, wide, thick=.0042, seed=0):
    """Gấu xắn lên: vành vải dày thick, cao wide, ôm mép names."""
    s = hung(shirt)
    ids, closed = rim(shirt, *names)
    e, t = even(s.P[ids], 48, closed)
    e = mellow(e, 6, closed)
    f = s.tri()[0]
    n = B.vnormals(s.P, f)[ids]
    ctr = e.mean(0)
    along = unit(s.P[ids].mean(0) - s.P[np.flatnonzero(s.distance(np.isin(np.arange(len(s.P)), ids)) < .09)].mean(0))
    out = unit((e - ctr) - ((e - ctr) @ along)[:, None] * along)
    wob = fbm(e * 30 + seed, 2, 9) - .5
    X, v = [], []
    for o, h, w in ((-.3, .0, 0), (.3, -.10, .004), (1., -.02, .010), (1.15, .25, .02), (1.0, .55, .03), (1.1, .85, .04), (.8, 1., .046), (.2, 1.02, .050), (-.5, .97, .054)):
        X.append(e + out * (thick * o + .002 * wob * (h > .2))[:, None] - along * (wide * h * (1 + .25 * wob))[:, None])
        v.append(np.full(len(t), w * wide / .046))
    m = grid(np.array(X), np.stack([np.broadcast_to(t, (len(X), len(t))), np.array(v)], -1), closed)
    tree = G.Surface([(s.P, f, s.A['W'])])
    q, nq, _ = tree.near(m.P)
    lift = np.repeat([0, .2, 1, 1.15, 1, 1.1, .8, .2, -.3], len(t)) * thick
    d = ((m.P - q) * nq).sum(1)
    m.P = m.P + nq * np.where(np.repeat(np.arange(9) > 2, len(t)), lift - d, 0)[:, None]
    m.P = m.smooth(m.P, 1)
    m = face_out(m, np.tile(out, (9, 1)))
    return wear_on(m, B.transfer(m.P, s)['W'])


def scarf(c, *layers):
    """Khăn rằn vắt cổ, hai đầu buông trước ngực. Khăn gấp nếp dọc: mỗi lớp nằm cao hơn lớp dưới một chút."""
    under = G.Surface([(x.P, x.tri()[0], x.A['W']) for x in map(hung, layers)] + G.skin_layer()).without_arms()
    nw, y0 = .070, G.top_y(.070)
    zn = J['neck'][2]
    path = np.array([(.085, c['low'][0], .17), (.085, .30, .17), (.078, y0 - .05, .10), (.072, y0 + .022, zn + .035), (.060, y0 + .045, zn - .045), (0, y0 + .050, zn - .085),
                     (-.060, y0 + .045, zn - .045), (-.072, y0 + .022, zn + .035), (-.078, y0 - .05, .10), (-.085, .30, .17), (-.085, c['low'][1], .17)])
    n, k = 96, 30
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    s = np.linspace(0, d[-1], n)
    mid = mellow(PchipInterpolator(d, path)(s), 6, False)
    t = unit(np.gradient(mid, axis=0))
    face = np.array([(.1, .1, 1), (.1, .2, 1), (.25, .55, .8), (.6, .75, .25), (.55, .65, -.5), (0, .55, -.85)])      # mặt ngoài khăn: trước ngực nhìn ra trước, qua vai ngửa lên, sau gáy nhìn ra sau
    face = np.concatenate([face, face[-2::-1] * [-1, 1, 1]])
    nor = unit(mellow(PchipInterpolator(d, face)(s), 6, False))
    nor = unit(nor - t * (nor * t).sum(1)[:, None])
    across = unit(np.cross(t, nor))
    w = np.linspace(-.5, .5, k)
    narrow = c['wide'] * np.interp(s / s[-1], [0, .2, .42, .58, .8, 1], [.62, .50, .30, .30, .50, .62])
    wave = np.cos(w * 2 * np.pi * c.get('folds', 4) + .8 * np.sin(s * 5)[:, None]) * (1 - .6 * np.abs(w))
    X = mid[:, None] + across[:, None] * (w[None] * narrow[:, None])[..., None] + nor[:, None] * (.018 + .010 * wave)[..., None]
    m = triangles(grid(X, np.stack(np.broadcast_arrays(w[None] * c['wide'], s[:, None]), -1)))
    m.A['end'] = np.repeat(np.minimum(s, s[-1] - s), k)
    start, neck = m.P.copy(), np.repeat(ss(.16, .06, np.abs(s - s[-1] / 2)), k)[:, None]      # đoạn vòng qua gáy

    def hold(p):
        return p + .02 * neck * (start - p)                                # khăn cũ đã quen nếp quanh cổ, không trôi lên gáy
    G.drape(m, under, 40, .15, gravity=3, sub=12, gap=.007 + .006 * neck[:, 0], friction=.6, hold=hold)
    m = face_out(m, np.repeat(nor, k, 0))
    W = under.W[under.tree.query(m.P, k=8)[1]].mean(1)
    return wear_on(m, m.smooth(W, 25))


def apron(c, *layers):
    """Tạp dề ngang hông có túi tiền: dây lưng quấn quanh áo, tấm vải treo phía trước."""
    under = G.Surface([(x.P, x.tri()[0], x.A['W']) for x in map(hung, layers)] + G.skin_layer()).without_arms()
    y, n = c['waist'], 120
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)
    ring = np.stack([np.sin(th) * .24, 0 * th + y, np.cos(th) * .22 + .01], 1)
    for _ in range(4):                                                   # rút dây lưng ôm vào áo
        q, nq, _ = under.near(ring)
        ring = mellow(np.stack([q[:, 0], 0 * th + y, q[:, 2]], 1) + nq * [1, 0, 1] * .003, 5, True)
    out = unit(ring - [0, y, .01])
    ring[:, 1] += -.007 * np.cos(th) + .0025 * np.sin(th * 3 + 1) + .0015 * np.sin(th * 7)      # dây vải thật trễ trước bụng, không thẳng như vòng thép
    seg = np.linalg.norm(np.roll(ring, -1, 0) - ring, axis=1)
    s = np.r_[0, np.cumsum(seg)[:-1]]
    rows = [(-.001, .015, 0), (.0045, .013, .004), (.0045, -.013, .031), (-.001, -.015, .036)]
    few = np.arange(0, n, 3)                                              # dây lưng thưa sẵn, không cần giảm lưới
    band = grid(np.array([ring[few] + out[few] * o + [0, h, 0] for o, h, _ in rows]),
                np.stack([np.broadcast_to(s[few], (4, len(few))), np.broadcast_to([[v + 2.] for *_, v in rows], (4, len(few)))], -1), True)
    for _ in range(2):                                                    # mép dưới dây lưng loe theo áo, không chìm vào vải
        q, nq, _ = under.near(band.P)
        band.P = band.P + nq * np.maximum(np.repeat([.003, .0085, .0095, .005], len(few)) - ((band.P - q) * nq).sum(1), 0)[:, None]
    band = face_out(band, np.tile(out[few], (4, 1)))
    half, cols, rws = c['wide'] / 2, 62, 36
    arc = np.linspace(-half, half, cols)
    total = s[-1] + seg[-1]
    near = lambda a: np.stack([np.interp(a % total, np.r_[s, total], np.r_[v, v[:1]]) for v in ring.T], 1)
    pleat = c.get('gather', 1.08)                                        # vải nhiều hơn dây lưng nên rút lại thành nếp
    base, h = near(arc / pleat), np.linspace(0, 1, rws) * c['tall']
    o = unit(base - [0, y, .01])
    flat = np.stack(np.broadcast_arrays(arc[None], -h[:, None]), -1)
    corner = ss(half - .05, half, np.abs(arc)) ** 2 * .035               # hai góc dưới bo tròn
    flat = flat + np.stack([0 * flat[..., 0], (h / c['tall'])[:, None] ** 3 * corner], -1)
    wave = (.003 + .018 * h[:, None]) * np.sin(arc * 2 * np.pi / .062 + 1.5 * np.sin(arc * 23)) * ss(.004, .04, h)[:, None]     # nếp rút, càng xuống càng phồng
    X = base[None] + o[None] * (.005 + .03 * h[:, None] + wave)[..., None] + np.stack([0 * flat[..., 0], flat[..., 1], 0 * flat[..., 0]], -1)
    m = triangles(grid(X, flat))
    top = m.P[:cols] + [0, .005, 0]

    start = m.P.copy()

    def hold(p):
        p += .03 * (start - p)                                              # vải dày, viền may chắc: chỉ xê dịch quanh dáng treo, không tự cuộn
        p[:cols] = top
        return p
    G.drape(m, under, 45, .12, gravity=3, sub=10, gap=.006, hold=hold, tight=G.crease(m, .03, 7))
    m = face_out(m, np.tile(o, (rws, 1)))
    bulge = pocket_bulge(flat.reshape(-1, 2), c)
    m.P = m.P + m.normals() * bulge[:, None]
    band = triangles(join(band, *bow(under, ring[n // 2])))
    band.part = band.part + 1                                             # 0 tấm tạp dề, 1 dây lưng
    band.sheet = [0, 0]
    for x in (m, band):
        wear_on(x, x.smooth(under.W[under.tree.query(x.P, k=8)[1]].mean(1), 12))
    return m, band


def bow(under, knot):
    """Dây tạp dề thắt nơ sau lưng: hai vòng nơ, hai đuôi dây buông."""
    knot = knot - [0, 0, .006]
    path = lambda *q: [knot + [x, v, -d] for x, v, d in q]
    return [strap(under, path((0, 0, .003), (.028 * k, .012, .008), (.056 * k, -.006, .006), (.050 * k, -.030, .003), (.006 * k, -.008, .005)), (.010, .012), .0025, 8, .006) for k in (1, -1)] + [
        strap(under, path((.004 * k, -.005, .002), (.016 * k, -.075, 0), (.022 * k + .008, -.15 - .02 * k, 0)), (.011, .018), .002, 6, .004) for k in (1, -1)]


def pocket_bulge(u, c):
    """Túi tiền phồng lên vì nhét đầy giấy bạc và khăn."""
    x, y = np.abs(u[:, 0]) - .085, -u[:, 1] - c['tall'] * .52
    return .014 * np.exp(-(x / .050) ** 4 - (y / .050) ** 4)


# ---------- dép ----------
def foot(side):
    """-> mặt bàn chân, gốc, hướng mũi, hướng ngang, độ cao mặt đất"""
    f = B.BF[(B.W_LEG[B.BF].mean(1) > .6) & (B.CEN[:, 1] < J['foot_' + side][1] + .03) & (B.CEN[:, 0] * (1 if side == 'l' else -1) > 0)]
    f = np.concatenate([f[:, :3], f[:, [0, 2, 3]]])
    near = G.Surface([(G.BODY, f, B.BW)], .003)
    d = unit((J['fin1_' + side] - J['foot_' + side]) * [1, 0, 1])
    return near, J['foot_' + side] * [1, 0, 1], d, np.cross([0, 1., 0], d), near.P[:, 1].min()


def sole(near, o, d, side, ground, c):
    """Đế dép theo viền bàn chân, mép bo, dày c['sole']."""
    q = near.P[near.P[:, 1] < ground + .035]
    flat = np.stack([(q - o) @ d, (q - o) @ side], 1)
    for grow in (.002, .004):                                             # viền đế là bao lồi của bàn chân, nới đều ra 6 mm
        flat = flat[ConvexHull(flat).vertices]
        ring = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        flat = (flat[:, None] + grow * np.stack([np.cos(ring), np.sin(ring)], 1)).reshape(-1, 2)
    flat = flat[ConvexHull(flat).vertices]
    line = even(np.c_[flat, 0 * flat[:, 0]], 30, True)[0]
    line = mellow(line, 2, True)
    along, across = line[:, 0], line[:, 1]
    waist = np.exp(-((along - along.mean() + .02) / .045) ** 2)            # thắt nhẹ ở lòng bàn chân phía trong
    across = across + waist * .009 * (across * np.sign(side[0] * o[0]) < np.median(across) * np.sign(side[0] * o[0]))
    h, ca, cb = c['sole'], along.mean(), across.mean()
    ring = lambda k, y: o + d * (ca + (along - ca) * k)[:, None] + side * (cb + (across - cb) * k)[:, None] + [0, ground + y, 0]
    flat = lambda k: np.stack([(along - ca) * k, (across - cb) * k], -1)
    top = [(.02, 0., .02), (.5, 0., .5), (.94, 0., .94), (1., -.003, 1.), (1.015, -h * .5, 1.08), (1., -h, 1.16)]
    m = grid(np.array([ring(k, y) for k, y, _ in top]), np.stack([flat(u) for _, _, u in top]), True)
    under = grid(np.array([ring(k, -h) for k in (1., .5, .02)]), np.stack([flat(k) for k in (1., .5, .02)]), True)
    for x in (m, under):
        u = np.zeros((len(x.P), 2))
        u[x.Q[:, 0]] = x.T[:, 0]
        u[x.Q[:, 3]] = x.T[:, 3]
        x.T = u[x.Q]
    return face_out(join(m, under), np.concatenate([np.tile([0, 1., 0], (90, 1)), m.P[90:] - m.P[90:].mean(0), np.tile([0, -1., 0], (90, 1))]))


def strap(near, pts, wide, thick, n=11, lift=.0015):
    """Quai dép bắc qua các điểm pts, nằm sát mu bàn chân. wide là (đầu, cuối)."""
    pts = np.array(pts)
    x = PchipInterpolator(np.linspace(0, 1, len(pts)), pts)(np.linspace(0, 1, n))
    for _ in range(8):
        q, nq, _ = near.near(x)
        d = ((x - q) * nq).sum(1)
        x = x + nq * np.maximum(lift - d, 0)[:, None]
        x[1:-1] = mellow(x, 1, False)[1:-1]
    q, nq, _ = near.near(x)
    x[1:-1] += (nq * np.maximum(lift + .001 - ((x - q) * nq).sum(1), 0)[:, None])[1:-1]
    t = unit(np.gradient(x, axis=0))
    nq = unit(mellow(nq, 3, False))
    nq = unit(nq - t * (nq * t).sum(1)[:, None])
    a, w = np.cross(t, nq), np.linspace(*wide, n)[:, None] / 2
    X = np.array([x - a * w - nq * .001, x - a * w * .96 + nq * thick * .7, x - a * w * .6 + nq * thick, x + a * w * .6 + nq * thick, x + a * w * .96 + nq * thick * .7, x + a * w - nq * .001])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(x, axis=0), axis=1))]
    U = np.stack(np.broadcast_arrays(s[None], np.array([0, .003, .006, .015, .018, .021])[:, None] + 1), -1)
    return face_out(grid(X, U), np.tile(nq, (6, 1)))


def shoes(c):
    """Đôi dép: 'lao' dép lào quai chữ Y, 'nhua' dép nhựa hai quai ngang có quai hậu."""
    pair = []
    for side, sg in (('l', 1), ('r', -1)):
        near, o, d, a, g = foot(side)
        a = a * sg                                                       # a luôn hướng ra ngoài
        at = lambda along, across, up: o + d * along + a * across + [0, g + up, 0]
        reach = ((near.P - o) @ d).max()
        over = lambda f, x: near.P[np.argmax(near.P[:, 1] - 40 * (((near.P - at(f, x, 0)) * [1, 0, 1]) ** 2).sum(1) * 25)]
        edge = lambda f, sgn: f_edge(near, o, d, a, g, f, sgn)
        parts = [sole(near, o, d, a, g, c)]
        if c['kind'] == 'lao':
            toe = at(reach - .045, c.get('gap', -.023), .001)
            knot = at(reach - .060, c.get('gap', -.023), .030)
            for sgn in (1, -1):
                parts.append(strap(near, [toe, knot, over(reach - .095, .018 * sgn), edge(reach - .15, sgn)], (.008, .015), .0035))
        else:
            for f, w in ((reach - .060, .024), (reach - .105, .026)):
                parts.append(strap(near, [edge(f, 1), over(f, .022), over(f, -.015), edge(f, -1)], (w, w), .0028, 12))
            heel = ((near.P - o) @ d).min()
            parts.append(strap(near, [edge(reach - .125, 1), at(.0, .032, .050), at(heel, .0, .058), at(.0, -.032, .050), edge(reach - .125, -1)], (.014, .014), .0028, 12))
        m = join(*parts)
        W = np.zeros((len(m.P), len(B.S.NAMES)))
        W[:, B.S.NAMES.index('foot_' + side)] = 1
        m.part = np.repeat(np.minimum(np.arange(len(parts)), 1), [len(p.Q) for p in parts])      # 0 đế, 1 quai
        m.A |= dict(W=W, hung=m.P)
        pair.append(m)
    both = join(*pair)
    both.part, both.sheet = np.concatenate([m.part for m in pair]), [0, 0]
    return both


def f_edge(near, o, d, a, g, f, sgn):
    """Điểm mép đế ở chỗ cách gót f, phía ngoài (1) hay trong (-1)."""
    q = near.P[(np.abs((near.P - o) @ d - f) < .012) & (near.P[:, 1] < g + .03)]
    b = (q - o) @ a
    return o + d * f + a * ((b * sgn).max() * sgn + sgn * .001) + [0, g + .001, 0]


# ---------- màu ----------
def paint(name, c, m, p, n, at, ao):
    u, part = G.on_pattern(m, p, at['tri'])
    if name == 'collar':
        return paint_collar(c, u, p, n, at, ao)
    if name.startswith('roll'):
        return paint_roll(c.TOP if 'arm' in name else c.TROUSERS, u, p, n, ao)
    return dict(scarf=paint_scarf, apron=paint_apron, belt=paint_apron, shoes=paint_shoes)[name](c, u, part, p, n, at, ao)


def paint_collar(c, u, p, n, at, ao):
    col, rough, h, big, mid = G.fabric(c.TOP, p, u, n, ao, 11)
    col, h = G.hemline(col, h, at['edge'][:, 0], u[:, 0] + u[:, 1], .0075)
    crest = G.line(u[:, 1] - c.WEAR['collar']['stand'], .004)                                   # gờ gập cổ áo cọ vào gáy nên bạc
    return mix(col, col * 1.45 + .02, crest * .5), rough, h


def paint_roll(cfg, u, p, n, ao):
    """Mặt trái của vải nên nhạt hơn, có vết hai lớp gập."""
    col, rough, h, big, mid = G.fabric(cfg, p, u, n, ao, 17)
    v = (u[:, 1] - .2 * u[:, 1].min()) / (u[:, 1].max() + 1e-9)
    step = G.line(v - .55 - .06 * (fbm(p * 30, 2, 4) - .5), .02)
    col = mix(col, col * 1.3 + lin('a8a493') * .05, .55)
    return col * (1 - .4 * step)[:, None], rough, h - 1.2 * step


def paint_scarf(c, u, part, p, n, at, ao):
    """Khăn rằn: sợi dọc và sợi ngang mỗi thứ đen trắng xen kẽ; đen gặp trắng thì ra xám."""
    cfg = c.WEAR['scarf']
    col, rough, h, big, mid = G.fabric(dict(color='ffffff', thread=.0019, relief=.28, rumple=.8, fade=0), p, u, n, ao, 31)
    s = cfg.get('check', .0125)
    wob = .0006 * (noise(np.c_[u * 260, 0 * part], 3) - .5)
    dark = lambda x: ss(.46, .54, np.abs(((x + wob) / (2 * s)) % 1 - .5) * 2)
    a, b = dark(u[:, 0]), dark(u[:, 1])
    fine = ((np.floor(u[:, 0] / .0019) + np.floor(u[:, 1] / .0019)) % 2)                         # chỗ xám vẫn thấy từng sợi đen trắng
    grey = a * (.35 + .3 * fine) + b * (.65 - .3 * fine)
    t = np.where(a * b > .5, 1, np.where(a + b < .5, 0, grey))
    t = np.maximum(t, ss(.006, .0045, np.abs(at['end'][:, 0] - .030)))                           # hai sọc ở đầu khăn
    ink, white = lin('25262a'), lin('c9c1ab')
    worn = ss(.35, .75, big) * .35
    col = mix(white * (.80 + .35 * mid)[:, None], mix(ink, lin('5b5c5e'), worn), t) * col / .95
    col = mix(col, lin('a08a63') * .6, ss(.52, .75, fbm(p * 19, 4, 33)) * .28)                   # ngả vàng vì mồ hôi
    d = np.minimum(cfg['wide'] / 2 - np.abs(u[:, 0]), 9)
    col, h = G.hemline(col, h, d, u[:, 1], .004)
    return col, rough + .02, h


def paint_apron(c, u, part, p, n, at, ao):
    cfg = c.WEAR['apron']
    col, rough, h, big, mid = G.fabric(dict(color=cfg.get('color', '35595c'), thread=.0021, relief=.32, rumple=.9, fade=.35, slub=1.2), p, u, n, ao, 37)
    x, y, cloth_ = u[:, 0], u[:, 1], part == 0
    half, tall = cfg['wide'] / 2, cfg['tall']
    d = np.minimum(half - np.abs(x), y + tall)
    a, b = G.hemline(col, h, d, x + y, .012)
    col, h = np.where(cloth_[:, None], a, col), np.where(cloth_, b, h)
    k = cloth_
    for x0 in (-.085, .085):                                                                    # hai ngăn đựng tiền
        col[k], h[k] = G.pocket(col[k], h[k], u[k], x0, -tall * .52, .078, .070, .020)
    zip_ = G.line(y + tall * .52 - .040, .0022) * (np.abs(np.abs(x) - .085) < .066) * k        # dây kéo ngang ngăn tiền
    teeth = .5 + .5 * np.sin(x * 2 * np.pi / .0032)
    col, rough = mix(col, lin('4b4f49') * (.6 + .5 * teeth)[:, None], zip_), B.lerp(rough, .42, zip_)
    h = h + zip_ * (.8 + .5 * teeth)
    col = mix(col, col * 1.25 + lin('a9b0a2') * .10, ss(.40, .75, big * .6 + .4 * mid) * k * .45)        # giặt nhiều nên bạc từng mảng
    wet = fbm(p * 9 + 2, 4, 43) + ss(-.02, -.25, y) * .30                                         # nước cá loang: trong sẫm, mép có ngấn nâu
    grime, tide = ss(.60, .66, wet) * k, (G.line(wet - .60, .014) + .6 * G.line(wet - .74, .010)) * k
    hand = G.line(y + tall * .27, .030) * G.line(np.abs(x) - .085, .05) * k
    col = mix(col, col * [.66, .58, .46], np.clip(grime * .38 + hand * .35, 0, 1))
    col, rough = mix(col, lin('5d5138') * .8, tide * .28), rough - .18 * grime - .12 * hand
    mouth, side_ = y + tall * .52 - .070, np.abs(np.abs(x) - .085)
    corner = G.line(mouth, .010) * G.line(side_ - .078, .008) * k                                # góc túi chịu lực nên hơi bạc
    col = mix(col, col * 1.35, corner * .5)
    d1, _, chance = worley(np.c_[u * [85, 110], 0 * x + .5], 47)
    scale = ss(.28, .22, d1) * (chance > .93) * ss(-.04, -.16, y + .06 * big) * k
    col, rough = mix(col, lin('c3c9c8') * (.7 + .5 * chance[:, None]), scale * .40), B.lerp(rough, .25, scale)      # vảy cá dính
    belt = ~k
    st = (G.stitch(y, 2.007, x) + G.stitch(y, 2.029, x)) * belt
    return col * (1 - .25 * st)[:, None], rough, h - .7 * st


def paint_shoes(c, u, part, p, n, at, ao):
    """Dép nhựa hoặc cao su cũ: đế mòn in dấu gót và ức bàn chân, quai bạc, bùn bám mép."""
    cfg = c.WEAR['shoes']
    big, mid, fine = fbm(p * 15, 3, 51), fbm(p * 70, 3, 52), noise(p * 900, 53)
    strap_ = part == 1
    flat = (n[:, 1] > .8) & ~strap_
    col = np.where(strap_[:, None], lin(cfg['strap']), np.where((n[:, 1] > .6)[:, None], lin(cfg['top']), lin(cfg['side'])))
    col = col * (.82 + .30 * mid)[:, None] * (.5 + .55 * ao)[:, None]
    tread = np.exp(-((u[:, 0] - .065) / .045) ** 2 - (u[:, 1] / .036) ** 2) + np.exp(-((u[:, 0] + .085) / .034) ** 2 - (u[:, 1] / .027) ** 2)
    col = mix(col, lin('4a4238') * .8, np.clip(tread * flat * (.5 + .6 * mid), 0, .8))
    dots = np.cos(u[:, 0] * 2 * np.pi / .006) * np.cos(u[:, 1] * 2 * np.pi / .006)
    h = flat * ss(.1, .6, dots) * .5 * (1 - np.clip(tread, 0, 1) * .8) + (fine - .5) * .08
    mud = np.clip(ss(.45, .75, fbm(p * 45, 3, 57)) * (~strap_) * (.35 + .5 * (n[:, 1] < .6)), 0, 1)
    col = mix(col, lin('7d6c52') * .8, mud * .7)
    scuff = ss(.62, .72, noise(p * [500, 120, 120], 59)) * .35
    col = mix(col, col * 1.5 + .05, scuff)
    rough = cfg.get('rough', .55) + .25 * mud - .14 * np.clip(tread, 0, 1) * flat + .10 * scuff
    rib = strap_ * .25 * np.sin((u[:, 1] - 1) * 2 * np.pi / .0045)
    return col, rough, h + rib
