"""Quần áo may như thợ may: cắt rập phẳng theo số đo từng người, ráp các mảnh quanh người, rồi thả vải cho rủ.

Đơn vị mét. Toạ độ rập (x ngang, y dọc theo sợi) cũng là UV nên sợi vải, nẹp, túi, đường may vẽ thẳng trên rập và đi theo nếp vải.
Vải được thả lúc hai tay buông xuôi (dáng thường gặp nhất trong game) rồi mới đưa về dáng gốc của bộ xương.
"""
import numpy as np
import body as B
from bakelib import _h, fbm, lin, mix, noise, ss
from body import BP, CEN, J, Mesh, unit
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.interpolate import RegularGridInterpolator
from scipy.spatial import ConvexHull, Delaunay, cKDTree
from scipy.spatial.transform import Rotation

TAY_XUOI = 20           # độ: góc cánh tay so với phương thẳng đứng lúc thả vải


def neckline(P, cfg):
    """> 0 là chỗ cổ áo để hở da: vòng quanh cổ rộng neck, và cổ chữ V v = (sâu, nửa rộng) ở phía trước."""
    c, (deep, half) = J['neck'], cfg['v']
    ring = np.where(P[:, 1] > J['upperarm_l'][1], cfg.get('neck', .068) - np.hypot(P[:, 0], P[:, 2] - c[2] + .012), -1)
    x = np.abs(P[:, 0])
    vee = np.minimum(half - x, P[:, 1] - (c[1] - .045 - deep * (1 - x / half)))
    return np.maximum(ring, np.where(P[:, 2] > c[2], vee, -1))


# ---------- dáng buông tay ----------
def hang(P, W, back=False):
    """Hạ hai cánh tay từ dáng gốc chữ A xuống dáng buông; back=True thì đưa ngược trở lại."""
    M = np.tile(np.eye(4), (len(P), 1, 1))
    for s, sg in (('l', 1), ('r', -1)):
        a = unit(J['forearm_' + s] - J['upperarm_' + s])
        b = np.array([np.sin(np.radians(TAY_XUOI)) * sg, -np.cos(np.radians(TAY_XUOI)), 0])
        v = np.cross(a, b)
        R = Rotation.from_rotvec(unit(v) * np.arcsin(np.linalg.norm(v))).as_matrix()
        D = np.zeros((4, 4))
        D[:3, :3], D[:3, 3] = R - np.eye(3), J['upperarm_' + s] - R @ J['upperarm_' + s]
        M += W[:, [B.S.NAMES.index(n + s) for n in ('upperarm_', 'forearm_', 'hand_', 'fingers_')]].sum(1)[:, None, None] * D
    if back:
        M = np.linalg.inv(M)
    return np.einsum('nij,nj->ni', M[:, :3, :3], P) + M[:, :3, 3]


ARM = [B.S.NAMES.index(n + s) for n in ('upperarm_', 'forearm_', 'hand_', 'fingers_') for s in 'lr']
BODY = hang(BP, B.BW)


def padded():
    """Thân để vải tì lên: ngực làm tròn như có mặc áo lót, vải không hằn từng chi tiết của da."""
    f = np.concatenate([B.BF[:, :3], B.BF[:, [0, 2, 3]]])
    x, y, z = BODY.T
    near = np.flatnonzero((np.abs(x) < .22) & (y > .10) & (y < .48) & (z > -.02) & (B.W_HEAD < .1))
    area = np.linalg.norm(np.cross(BODY[f[:, 1]] - BODY[f[:, 0]], BODY[f[:, 2]] - BODY[f[:, 0]]), axis=1)
    size = sum(np.bincount(f[:, i], area, len(BODY)) for i in range(3))[near]
    zone = ss(.17, .12, np.abs(x)) * ss(.16, .23, y) * ss(.45, .39, y) * ss(.03, .06, z) * (B.W_HEAD < .1)
    out = BODY.copy()
    for i in np.flatnonzero(zone):
        w = size * np.exp(-((x[near] - x[i]) / .046) ** 2 - ((y[near] - y[i]) / .036) ** 2) * (z[near] > z[i] - .05)
        out[i, 2] = (w @ z[near]) / w.sum() + .006
    return B.lerp(BODY, out, zone[:, None])


def formed():
    """Thân phụ nữ trưởng thành dưới lớp áo: cả ngực là một khối liền thoai thoải, dưới ngực lấp đầy để áo rủ thẳng xuống bụng.
    Đo bán kính thân theo từng hướng và từng độ cao, làm mượt, rồi kéo mọi đỉnh thân về đúng bán kính đó."""
    o = np.array([0, 0, .02])
    k = np.flatnonzero((B.BW[:, ARM].sum(1) < .5) & (B.W_HEAD < .1) & (BODY[:, 1] > -.06) & (BODY[:, 1] < .50))
    d = (BODY[k] - o) * [1, 0, 1]
    th, r, y = np.arctan2(d[:, 0], d[:, 2]), np.linalg.norm(d, axis=1), BODY[k, 1]
    ang, ys = np.linspace(-np.pi, np.pi, 73)[:-1], np.linspace(-.05, .48, 54)
    R = np.array([[np.percentile(r[m], 88) if (m := (np.abs(np.angle(np.exp(1j * (th - a)))) < .11) & (np.abs(y - v) < .016)).sum() > 2 else np.nan for v in ys] for a in ang])
    good = ~np.isnan(R)
    R = R[tuple(ndi.distance_transform_edt(~good, return_distances=False, return_indices=True))]
    R = ndi.gaussian_filter(R, (2.2, 2.6), mode=('wrap', 'nearest'))
    low = ys < .36
    for i, a in enumerate(ang):                                           # căng một sợi dây dọc thân phía trước, từ ngực xuống bụng
        h = ConvexHull(np.r_[np.c_[ys[low], R[i, low]], [[ys[0], -1], [ys[low][-1], -1]]]).vertices
        h = np.sort(h[h < low.sum()])
        R[i, low] = B.lerp(R[i, low], np.interp(ys[low], ys[h], R[i, h]), .75 * ss(.1, .7, np.cos(a)))
    R = ndi.gaussian_filter(R, (1, 1.5), mode=('wrap', 'nearest'))
    full = RegularGridInterpolator((np.r_[ang, np.pi], ys), np.r_[R, R[:1]], bounds_error=False, fill_value=None)
    to = full(np.stack([th, y], 1)) + .003
    fade = ss(.0, .06, y) * ss(.43, .36, y) * ss(.45, .15, B.BW[k][:, ARM].sum(1))
    out = BODY.copy()
    out[k] += d / r[:, None] * ((to - r) * fade)[:, None]
    return out


PAD = padded()


class Surface:
    """Mặt để vải tì lên: rải điểm dày trên các lưới, tra điểm gần nhất cho nhanh."""
    def __init__(s, meshes, step=.004):
        P, N, W = [], [], []
        for V, F, skin in meshes:
            n = B.vnormals(V, F)
            k = max(int(np.ceil(np.median(np.linalg.norm(V[F[:, 1]] - V[F[:, 0]], axis=1)) / step)), 1)
            for i in range(k + 1):
                for j in range(k + 1 - i):
                    w = np.array([i, j, k - i - j]) / k
                    P.append(np.einsum('k,nkc->nc', w, V[F])), N.append(np.einsum('k,nkc->nc', w, n[F])), W.append(np.einsum('k,nkc->nc', w, skin[F]))
        s.P, s.N, s.W = np.concatenate(P), unit(np.concatenate(N)), np.concatenate(W)
        s.tree = cKDTree(s.P)

    def without_arms(s):
        """Chỉ giữ thân và chân: khăn và tạp dề không được bám theo tay."""
        k = s.W[:, [i for i, n in enumerate(B.S.NAMES) if n.startswith(('upperarm', 'forearm', 'hand', 'fingers'))]].sum(1) < .35
        s.P, s.N, s.W = s.P[k], s.N[k], s.W[k]
        s.tree = cKDTree(s.P)
        return s

    def near(s, x):
        d, i = s.tree.query(x, workers=-1)
        return s.P[i], s.N[i], d


def skin_layer():
    f = B.BF[B.W_HEAD[B.BF].mean(1) < .9]
    return [(PAD, np.concatenate([f[:, :3], f[:, [0, 2, 3]]]), B.BW)]


def body_surface(*layers):
    return Surface(skin_layer() + [(m.A['hung'], m.tri()[0], m.A['W']) for m in layers])


def skin(P, surface, allowed):
    """Trọng số xương của vải: lấy của da gần nhất trong vùng allowed."""
    ok = np.flatnonzero(allowed(surface.W))
    _, i = cKDTree(surface.P[ok]).query(P, k=6, workers=-1)
    return surface.W[ok][i].mean(1)


# ---------- rập ----------
def bend(*pts, n=40):
    """Đường cong Bézier qua các điểm điều khiển."""
    t = np.linspace(0, 1, n)[:, None]
    p = [np.tile(np.array(q, float), (n, 1)) for q in pts]
    while len(p) > 1:
        p = [a * (1 - t) + b * t for a, b in zip(p[:-1], p[1:])]
    return p[0]


def length(c):
    return np.linalg.norm(np.diff(c, axis=0), axis=1).sum()


def along(c, n):
    """Chia đều đường c thành n đoạn."""
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    s = np.linspace(0, d[-1], n + 1)
    return np.stack([np.interp(s, d, c[:, i]) for i in (0, 1)], 1)


def inside(p, poly):
    a, b = poly, np.roll(poly, -1, 0)
    cross = (a[:, 1] > p[:, [1]]) != (b[:, 1] > p[:, [1]])
    x = a[:, 0] + (p[:, [1]] - a[:, 1]) * (b[:, 0] - a[:, 0]) / np.where(a[:, 1] == b[:, 1], 1, b[:, 1] - a[:, 1])
    return (cross & (p[:, [0]] < x)).sum(1) % 2 == 1


def sew(panels, h):
    """Chia lưới từng mảnh rập và may lại. Mỗi mảnh: (cạnh, đặt) với cạnh = [(tên, đường)], tên có dấu - thì đi ngược chiều.
    Hai cạnh trùng tên được may dính. đặt(p) cho vị trí ban đầu quanh người. -> Mesh có T = rập, mark = nhãn cạnh."""
    count, pat, pos, Q, part, weld, mark = {}, [], [], [], [], {}, {}
    for edges, _ in panels:
        for name, c in edges:
            count.setdefault(name.lstrip('-'), max(round(length(c) / h), 1))
    off = 0
    for k, (edges, place) in enumerate(panels):
        rim = []
        for name, c in edges:
            n = count[name.lstrip('-')]
            ids = off + len(rim) + np.arange(n + 1)
            weld.setdefault(name.lstrip('-'), []).append((k, ids[::-1] if name[0] == '-' else ids, c))
            rim += along(c, n)[:-1].tolist()
        rim = np.array(rim)
        for name in {e[0].lstrip('-') for e in edges}:
            for pk, ids, _ in weld[name]:
                if pk == k:
                    ids[ids == off + len(rim)] = off
        lo, hi = rim.min(0), rim.max(0)
        g = np.stack(np.meshgrid(np.arange(lo[0], hi[0], h), np.arange(lo[1], hi[1], h * .866)), -1)
        g[1::2, :, 0] += h / 2
        g = g.reshape(-1, 2)
        g = g[inside(g, rim)]
        g = g[cKDTree(rim).query(g)[0] > h * .62]
        p = np.concatenate([rim, g])
        f = Delaunay(p).simplices
        f = f[inside(p[f].mean(1), rim)]
        a, b = p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]
        area = a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]
        f = np.where(area[:, None] < 0, f[:, ::-1], f)[np.abs(area) > 1e-7]
        x, out = place(p)
        n = np.cross(x[f[:, 1]] - x[f[:, 0]], x[f[:, 2]] - x[f[:, 0]])
        if (n * out[f].mean(1)).sum() < 0:
            f = f[:, ::-1]
        Q.append(f + off), pat.append(p), pos.append(x), part.append(np.full(len(f), k))
        off += len(p)
    pat, pos, Q, part = (np.concatenate(x) for x in (pat, pos, Q, part))
    pair = np.concatenate([np.stack([w[0][1], w[1][1]], 1) for name, w in weld.items() if len(w) == 2])
    _, same = connected_components(coo_matrix((np.ones(len(pair)), pair.T), shape=(off, off)), directed=False)
    P = np.stack([np.bincount(same, pos[:, i]) for i in range(3)], 1) / np.bincount(same)[:, None]
    for name, w in weld.items():
        m = np.zeros(len(P))
        for _, ids, _ in w:
            m[same[ids]] = 1
        mark[name] = m
    m = Mesh(P, same[Q][:, [0, 1, 2, 2]], pat[Q][:, [0, 1, 2, 2]], **mark)
    m.part = part
    m.cut = [(k, name.lstrip('-'), c) for k, (edges, _) in enumerate(panels) for name, c in edges]
    return m


def refine(m):
    """Chia mỗi tam giác làm bốn."""
    f, t = m.Q[:, :3], m.T[:, :3]
    e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
    u, k = np.unique(e, axis=0, return_inverse=True)
    k = k.reshape(3, -1).T + len(m.P)
    mid = (t + np.roll(t, -1, 1)) / 2
    F = np.concatenate([np.stack([f[:, i], k[:, i], k[:, i - 1]], 1) for i in range(3)] + [k])
    T = np.concatenate([np.stack([t[:, i], mid[:, i], mid[:, i - 1]], 1) for i in range(3)] + [mid])
    A = {n: np.concatenate([v, v[u].min(1)]) for n, v in m.A.items()}
    r = Mesh(np.concatenate([m.P, m.P[u].mean(1)]), F[:, [0, 1, 2, 2]], T[:, [0, 1, 2, 2]], **A)
    r.part, r.cut, r.sheet = np.tile(m.part, 4), m.cut, m.sheet
    return r


# ---------- thả vải ----------
def colours(e):
    """Chia các ràng buộc thành nhóm không chung đỉnh để tính song song."""
    used, c = {}, np.empty(len(e), int)
    for i, (a, b) in enumerate(e.tolist()):
        busy = used.get(a, 0) | used.get(b, 0)
        k = (~busy & (busy + 1)).bit_length() - 1
        c[i] = k
        used[a], used[b] = used.get(a, 0) | 1 << k, used.get(b, 0) | 1 << k
    return [np.flatnonzero(c == k) for k in range(c.max() + 1)]


def springs(m, tight=None):
    """Dây giữ chiều dài (cạnh lưới) và dây chống gập (hai đỉnh đối nhau qua một cạnh), độ dài lấy trên rập phẳng.
    Mảnh vốn cong (cổ áo) thì đặt m.shaped = True để lấy theo hình lúc đầu."""
    f = m.Q[:, :3]
    t = m.P[f] if getattr(m, 'shaped', False) else m.T[:, :3]
    half = np.concatenate([f[:, [i, (i + 1) % 3]] for i in range(3)])
    rest = np.concatenate([np.linalg.norm(t[:, i] - t[:, (i + 1) % 3], axis=1) for i in range(3)])
    opp = np.concatenate([f[:, (i + 2) % 3] for i in range(3)])
    key = np.sort(half, 1)
    e, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    inv = inv.ravel()
    L = np.bincount(inv, rest) / cnt
    if tight is not None:
        L = L * tight(e)
    look = {tuple(x): l for x, l in zip(e.tolist(), L)}
    order = np.argsort(inv, kind='stable')
    first = np.r_[0, np.cumsum(cnt)[:-1]][cnt == 2]
    i, j = order[first], order[first + 1]
    a, b, c, d = key[i, 0], key[i, 1], opp[i], opp[j]
    l = lambda x, y: np.array([look[tuple(sorted(k))] for k in zip(x.tolist(), y.tolist())])
    ab, ac, bc, ad, bd = l(a, b), l(a, c), l(b, c), l(a, d), l(b, d)
    x1, x2 = (ac ** 2 + ab ** 2 - bc ** 2) / (2 * ab), (ad ** 2 + ab ** 2 - bd ** 2) / (2 * ab)
    y = np.sqrt(np.maximum(ac ** 2 - x1 ** 2, 0)) + np.sqrt(np.maximum(ad ** 2 - x2 ** 2, 0))
    return (e, L), (np.stack([c, d], 1), np.hypot(x1 - x2, y))


def drape(m, surface, frames, stiff=.05, gravity=4., gap=.004, sub=10, hold=None, tight=None, friction=.35, damp=.985):
    """Thả vải (PBD): mỗi bước nhỏ kéo dây về đúng chiều dài, đẩy vải khỏi người, có ma sát. stiff 0..1: vải cứng thì nếp to."""
    (e, L), (e2, L2) = springs(m, tight)
    jobs = [(e[k], L[k], 1.) for k in colours(e)] + [(e2[k], L2[k], stiff) for k in colours(e2)]
    x, v, dt = m.P.copy(), np.zeros_like(m.P), 1 / 30 / sub
    for _ in range(frames):
        q, n, far = surface.near(x)
        close = np.flatnonzero(far < .05)
        q, n, room = q[close], n[close], np.broadcast_to(gap, len(x))[close]
        for _ in range(sub):
            v = v * damp + [0, -gravity * dt, 0]
            p = x + v * dt
            for c, l, k in jobs:
                a, b = c[:, 0], c[:, 1]
                d = p[b] - p[a]
                r = np.sqrt((d * d).sum(1)) + 1e-9
                d *= (.5 * k * (r - l) / r)[:, None]
                p[a] += d
                p[b] -= d
            depth = room - ((p[close] - q) * n).sum(1)
            hit = depth > 0
            i, ni = close[hit], n[hit]
            p[i] += ni * depth[hit][:, None]
            slide = p[i] - x[i]
            p[i] -= friction * (slide - ni * (slide * ni).sum(1)[:, None])
            if hold is not None:
                p = hold(p)
            v, x = np.clip((p - x) / dt, -2, 2), p
    m.P = x
    return m


def crease(m, amount, seed=1):
    """Vải cũ không phẳng: chỗ dư chỗ thiếu vài phần trăm nên tự nổi nếp nhàu. -> hệ số chiều dài theo cạnh"""
    x = fbm(m.P * [24, 15, 24], 2, seed) - .5
    return lambda e: 1 + amount * 4 * x[e].mean(1)


# ---------- số đo ----------
TORSO = np.unique(B.BF[(B.ON_ARM < .45) & (B.W_HEAD[B.BF].mean(1) < .5)])


def girth(y, leg=None):
    """Vòng thân (hoặc vòng một đùi) ở độ cao y, đo bằng thước dây căng. -> chu vi, tâm, nửa rộng, nửa dày"""
    q = BODY[TORSO] if leg is None else BODY[TORSO][BODY[TORSO][:, 0] > 0]
    q = q[np.abs(q[:, 1] - y) < .022][:, [0, 2]]
    hull = q[ConvexHull(q).vertices]
    lo, hi = q.min(0), q.max(0)
    return np.linalg.norm(hull - np.roll(hull, 1, 0), axis=1).sum(), (lo + hi) / 2, *(hi - lo) / 2


def top_y(x):
    """Độ cao mặt vai tại khoảng cách x tính từ giữa cổ."""
    q = BODY[np.unique(B.BF[B.W_HEAD[B.BF].mean(1) < .5])]
    q = q[(np.abs(q[:, 0] - x) < .012)]
    return q[:, 1].max()


def ring_place(rows, front):
    """Đặt mảnh rập quanh thân: rows = [(y, tâm z, nửa rộng, nửa dày, nửa rộng rập)], nối nội suy theo y."""
    y, z, a, b, w = np.array(sorted(rows)).T

    def place(p):
        at = lambda v: np.interp(p[:, 1], y, v)
        th = p[:, 0] / at(w) * np.pi / 2
        out = np.stack([np.sin(th), 0 * th, np.cos(th) * front], 1)
        return np.stack([at(a) * np.sin(th), p[:, 1], at(z) + at(b) * np.cos(th) * front], 1), out
    return place


def shirt_pattern(c):
    """Rập áo: hai thân trước, thân sau, hai tay áo. Số đo lấy từ người, độ rộng lấy từ cấu hình c."""
    tip, axil = J['upperarm_l'], J['upperarm_l'][1] - c['armhole']
    nw, sw = c['neck'] + .012, tip[0] + c.get('drop', .012)
    ys = top_y(nw) + .008
    yt = min(top_y(sw - .02) + .008, ys - .025)
    levels = [(y, *girth(y)) for y in (axil, J['chest'][1] - .05, 0, -.08)]
    chest = max(girth(y)[0] for y in np.arange(J['chest'][1], axil, .02))
    wide = [chest / 4 * c['ease'], max(levels[1][1] / 4 * c.get('waist', c['ease']), chest / 4 * c.get('box', 0)), levels[3][1] / 4 * c.get('hip', c['ease'])]
    half = lambda y: np.interp(y, [c['hem'], -.08, J['chest'][1] - .05, axil], [wide[2] + c.get('flare', .006), wide[2], wide[1], wide[0]])
    deep, slit = c['v'][0], c['slit']
    yf = J['neck'][1] - .035 - deep                                     # đáy cổ trước
    side = np.array([(half(y), y) for y in np.linspace(axil, slit, 24)])
    vent = np.array([(half(y), y) for y in np.linspace(slit, c['hem'] + c.get('round', 0), 12)])
    last = c.get('last', c['hem'] + .11)                                 # dưới cúc cuối hai vạt rời nhau
    panels = []
    spread = [(y, t[0], t[1], t[2]) for y, t in ((l[0], l[2:]) for l in levels)]
    rows = [(y, mid[1], a * 1.10 + .012, b * 1.10 + .014, half(y)) for y, mid, a, b in spread]
    rows += [(c['hem'], rows[3][1], rows[3][2] + .01, rows[3][3] + .01, half(c['hem']))]
    rows += [(yt - .05, rows[0][1], sw + .01, rows[0][3] * .85, sw), (ys, top_z(nw), sw, .012, sw)]
    for s in (1, -1):
        L = 'l' if s > 0 else 'r'
        k = np.array([s, 1.])
        neck = bend((nw, ys), (nw - .004, ys - (ys - yf) * c.get('cut', .55)), (c.get('open', .012), yf + .015), (0, yf))
        edges = [('neck_f' + L, neck), ('cf', np.array([(0, yf), (0, last)])), ('gap' + L, np.array([(0, last), (0, c['hem'])])),
                 ('hem_f' + L, bend((0, c['hem']), (half(c['hem']) * .7, c['hem']), vent[-1])), ('vent_f' + L, vent[::-1]), ('-side' + L, side[::-1]),
                 ('-arm_f' + L, bend((half(axil), axil), (sw - .045, axil + .004), (sw - .018, axil + .09), (sw, yt))), ('-shoulder' + L, np.array([(sw, yt), (nw, ys)]))]
        panels.append(([(n, e * k) for n, e in edges], ring_place(rows, 1)))
    yb = ys - .022
    right = [('side', side), ('vent_b', vent), ('hem_b', bend(vent[-1], (half(c['hem']) * .7, c['hem']), (0, c['hem'])))]
    arm_b = bend((sw, yt), (sw - .008, axil + .08), (sw - .032, axil + .002), (half(axil), axil))
    back = [('shoulderl', np.array([(nw, ys), (sw, yt)])), ('arm_bl', arm_b)] + [(n + 'l', e) for n, e in right]
    back += [('-' + n + 'r', e[::-1] * [-1, 1]) for n, e in right[::-1]]
    back += [('-arm_br', arm_b[::-1] * [-1, 1]), ('-shoulderr', np.array([(-sw, yt), (-nw, ys)])), ('neck_b', bend((-nw, ys), (-nw * .7, yb), (nw * .7, yb), (nw, ys)))]
    panels.append((back, ring_place(rows, -1)))
    return panels + [sleeve_pattern(c, s, length(arm_b)) for s in 'lr']


def top_z(x):
    q = BODY[np.unique(B.BF[B.W_HEAD[B.BF].mean(1) < .5])]
    q = q[(np.abs(q[:, 0] - x) < .012)]
    return q[q[:, 1].argmax(), 2]


def arm_axis(s):
    """-> vai, khuỷu, cổ tay lúc buông tay"""
    P = np.array([J[k + s] for k in ('upperarm_', 'forearm_', 'hand_')])
    W = np.zeros((3, len(B.S.NAMES)))
    W[:, B.S.NAMES.index('forearm_' + s)] = 1
    return hang(P, W)


def sleeve_pattern(c, s, arm_len):
    """Rập tay áo: đầu tay hình chuông dài bằng vòng nách, bắp tay rộng bw, cửa tay rộng cw."""
    a, e, h = arm_axis(s)
    L1, L2 = np.linalg.norm(e - a), np.linalg.norm(h - e)
    long = np.interp(c['sleeve'], [0, 1, 2], [0, L1, L1 + L2])
    bw, cw = c['bicep'] / 2, c['cuff'] / 2
    cap = lambda h: bend((-bw, 0), (-bw * .45, 0), (-bw * .55, h), (0, h))
    hs = np.linspace(.01, .25, 60)
    high = hs[np.argmin([abs(length(cap(x)) - arm_len * 1.02) for x in hs])]
    back = cap(high)
    low = high * .75 + .02 - long                                          # cửa tay, tính từ đường ngang nách
    sg = 1 if s == 'l' else -1
    edges = [('-arm_b' + s, back), ('arm_f' + s, back[::-1] * [-1, 1]), ('under' + s, np.array([(bw, 0), (cw, low)])),
             ('cuff' + s, np.array([(cw, low), (-cw, low)])), ('-under' + s, np.array([(-cw, low), (-bw, 0)]))]

    def place(p):
        t = high * .75 + .02 - p[:, 1]
        u, v = np.clip(t / L1, -.3, 1)[:, None], np.clip((t - L1) / L2, 0, 1)[:, None]
        axis = a + (e - a) * u + (h - e) * v
        d = unit(e - a)
        out = unit(np.cross(d, [0, 0, 1.])) * sg
        out = out * np.sign(out[0] * sg)
        w = np.interp(p[:, 1], [low, 0], [cw, bw])
        th = p[:, 0] / w * np.pi
        n = out * np.cos(th)[:, None] + np.array([0, 0, 1.]) * np.sin(th)[:, None]
        return axis + n * (w / np.pi)[:, None], n
    return edges, place


def top(c, under=None):
    """Áo may từ rập. Trả về Mesh ở dáng gốc, A['hung'] là dáng lúc thả."""
    m = sew(shirt_pattern(c), c.get('h', .019))
    m.sheet = [0, 0, 1, 2, 3]                                            # hai vạt trước chung một mảnh UV để nẹp áo liền và thẳng
    near = body_surface()
    drape(m, near, 12, c['stiff'], gravity=.5, sub=16, hold=nape(m, near))
    drape(m, near, 60, c['stiff'], sub=16, hold=nape(m, near))
    m = refine(m)
    near = body_surface(*([under] if under is not None else []))
    drape(m, near, c.get('frames', 50), c['stiff'] * .6, sub=14, gap=.007, hold=nape(m, near, c.get('belt')), tight=crease(m, c.get('crease', .04)))
    m.P = B.smooth_border(m, 10)                                          # cổ áo, gấu lượn tròn, không gãy khúc theo cạnh rập
    stiff_placket(m)
    open_cuffs(m, near)
    return finish_sim(m, near, True)


def open_cuffs(m, near, gap=.0105):
    """Cửa tay là ống có bề dày: đứng cách da gap; mép gấp vào trong dày 3,5 mm, lưới thưa ăn thêm 2 mm, còn hở chừng 5 mm."""
    edge = sum(v for k, v in m.A.items() if k.startswith('cuff')) > .5
    near_edge = ss(.06, .02, m.distance(edge))[:, None]
    for _ in range(3):
        q, n, _ = near.near(m.P)
        m.P = m.P + m.smooth(n * np.maximum(gap - ((m.P - q) * n).sum(1), 0)[:, None] * near_edge, 6)


def stiff_placket(m):
    """Nẹp cúc may hai lớp nên cứng: dải giữa ngực không nhàu, hàng cúc và đường chỉ mới thẳng."""
    x = np.full(len(m.P), 9.)
    front = m.part < 2
    x[m.Q[front].ravel()] = np.abs(m.T[front].reshape(-1, 2)[:, 0])
    m.P = mix(m.P, m.smooth(m.P, 40, m.border()), ss(.05, .02, x)[:, None])


def nape(m, near, belt=None):
    """Giữ mép cổ sau nằm yên trên gáy, như cổ áo thật đã may dựng. belt: độ cao dây lưng thắt ngoài áo."""
    k = np.flatnonzero(m.A['neck_b'])
    q, n, _ = near.near(m.P[k])
    at = q + n * .005

    def hold(p):
        p[k] += .5 * (at - p[k])
        if belt is not None:
            b = np.flatnonzero(np.abs(p[:, 1] - belt) < .024)
            b = b[np.abs(p[b, 0]) < .22]
            q, n, _ = near.near(p[b])
            p[b] -= .3 * n * np.maximum(((p[b] - q) * n).sum(1) - .006, 0)[:, None]
        return p
    return hold


def finish_sim(m, near, sleeves=False):
    """Gắn trọng số xương rồi đưa về dáng gốc."""
    arm = [B.S.NAMES.index(n + s) for n in ('upperarm_', 'forearm_', 'hand_', 'fingers_') for s in 'lr']
    W = skin(m.P, near, lambda w: w[:, arm].sum(1) < .6)
    if sleeves:
        on = np.zeros(len(m.P), bool)
        on[m.Q[m.part >= 3].ravel()] = True
        W[on] = skin(m.P[on], near, lambda w: w[:, arm].sum(1) > .25)
    m.A['W'] = W = m.smooth(W, 14)
    if sleeves:                                                          # khuỷu: trọng số chuyển từ từ hơn nên tay áo cong tròn lúc gập
        up, low = (W[:, [B.S.NAMES.index(n + s) for s in 'lr']].sum(1) for n in ('upperarm_', 'forearm_'))
        m.A['W'] = mix(W, m.smooth(W, 45), ss(0, .12, up) * ss(0, .12, low))
    m.A['hung'] = m.P
    m.P = hang(m.P, m.A['W'], back=True)
    return m


# ---------- quần ----------
def trouser_pattern(c):
    """Rập quần: mỗi ống hai mảnh trước, sau; đũng cong; cạp thun."""
    yw, yc, yh = c.get('top', .06), -.085, c['hem']
    hip, mid, a, b = girth(-.06)
    hw = hip / 4 * c['ease']
    ext = {1: .035, -1: .060}                                              # đũng sau sâu hơn đũng trước
    cw = c['leg'] / 2                                                     # nửa vòng ống quần ở gấu
    leg = lambda y: np.stack([np.interp(y, [J['foot_l'][1], J['shin_l'][1], 0], [J[k][i] for k in ('foot_l', 'shin_l', 'thigh_l')]) for i in (0, 2)], -1)
    panels = []
    for s in (1, -1):
        L, k = 'l' if s > 0 else 'r', np.array([s, 1.])
        for front in (1, -1):
            f, x0 = 'f' if front > 0 else 'b', -ext[front]
            cx = (hw + x0) / 2
            thigh = (hw - x0) / 2
            edges = [('rise' + f, bend((0, yw), (0, yc + .05), (-.004, yc + .004), (x0, yc))), ('in' + L, bend((x0, yc), (cx - cw / 2 - .25 * (thigh - cw / 2), yc - .16), (cx - cw / 2, yh))),
                     ('leg_' + f + L, np.array([(cx - cw / 2, yh), (cx + cw / 2, yh)])),
                     ('-out' + L, bend((cx + cw / 2, yh), (cx + cw / 2 + .7 * (hw - cx - cw / 2), yc - .16), (hw, yc), (hw, yw))), ('waist_' + f + L, np.array([(hw, yw), (0, yw)]))]

            def place(p, front=front, s=s, cx=cx, thigh=thigh):
                x, y = p[:, 0] * s, p[:, 1]
                c0 = leg(y)
                half = np.interp(y, [yh, yc - .1, yc], [cw / 2, thigh * .97, thigh])
                th = np.clip((x - cx) / half, -1.05, 1.05) * np.pi / 2
                r = half * 2 / np.pi
                low = np.stack([(c0[:, 0] + r * np.sin(th)) * s, y, c0[:, 1] + .012 + r * np.cos(th) * front], 1)
                up = np.stack([(a + .02) * np.sin(x / hw * np.pi / 2) * s, y, mid[1] + (b + .025) * np.cos(x / hw * np.pi / 2) * front], 1)
                t = ss(yc - .06, yc + .05, y)[:, None]
                return low * (1 - t) + up * t, np.stack([np.sin(th) * s, 0 * th, np.cos(th) * front], 1)
            panels.append(([(n, e * k) for n, e in edges], place))
    return panels


def trousers(c):
    """Quần may từ rập, cạp thun giữ ở hông."""
    m = sew(trouser_pattern(c), c.get('h', .019))
    m.sheet = range(4)
    near = body_surface()

    def belt(m):
        k = np.flatnonzero(sum(v for n, v in m.A.items() if n.startswith('waist')))

        def hold(p):
            q, n, _ = near.near(p[k])
            p[k] -= .2 * n * np.maximum(((p[k] - q) * n).sum(1) - .006, 0)[:, None]
            p[k, 1] = c.get('top', .06)
            return p
        on = np.zeros(len(m.P), bool)
        on[k] = True
        old = crease(m, c.get('crease', .03), 5)
        return dict(hold=hold, tight=lambda e: np.where(on[e].all(1), .62, old(e)))
    drape(m, near, 12, c['stiff'], gravity=.5, sub=16, **belt(m))
    drape(m, near, 50, c['stiff'], sub=16, **belt(m))
    m = refine(m)
    drape(m, near, c.get('frames', 50), c['stiff'] * .6, sub=14, gap=.005, **belt(m))
    return finish_sim(m, near)


def dress(c):
    """Mặc cả bộ cho một người theo TOP, TROUSERS, WEAR. -> {tên: Mesh}, UV còn là rập mét."""
    global PAD
    import accessories as X
    PAD = formed() if c.TOP.get('form') else padded()
    wear = dict(trousers=trousers(c.TROUSERS))
    if not c.TOP.get('bare'):
        wear['top'] = top(c.TOP, wear['trousers'])
        if 'apron' in c.WEAR:                                              # vạt áo không loe ra ngoài mép tạp dề
            hug(wear['top'], wear['trousers'])
    if 'collar' in c.WEAR and 'top' in wear:
        wear['collar'] = X.collar(c.WEAR['collar'], wear['top'])
    for s in 'lr':
        if 'roll_arm' in c.WEAR and 'top' in wear:
            wear['roll_arm_' + s] = X.roll(wear['top'], ['cuff' + s], c.WEAR['roll_arm'], seed=ord(s))
        if 'roll_leg' in c.WEAR:
            wear['roll_leg_' + s] = X.roll(wear['trousers'], ['leg_f' + s, 'leg_b' + s], c.WEAR['roll_leg'], seed=ord(s) + 3)
    over = [m for k, m in wear.items() if k in ('top', 'collar')]
    if 'scarf' in c.WEAR:
        wear['scarf'] = X.scarf(c.WEAR['scarf'], *over[:1])                     # chỉ tựa lên áo; lá cổ hai mặt làm khăn lật ngược
        if 'collar' in wear:
            tuck(wear['collar'], wear['scarf'], wear['top'])
    if 'apron' in c.WEAR:
        wear['apron'], wear['belt'] = X.apron(c.WEAR['apron'], *over)
    if 'shoes' in c.WEAR:
        wear['shoes'] = X.shoes(c.WEAR['shoes'])
    for m in wear.values():
        m.pat = m.T.copy()                                               # giữ toạ độ rập, vì xếp UV sẽ xoay từng mảnh
        if hasattr(m, 'part'):
            m.T = m.T + np.array(m.sheet)[m.part][:, None, None] * 5.       # thân trước và thân sau không được chồng lên nhau
    shade(wear, c)
    return wear


def hug(shirt, pants, gap=.014):
    """Ép vạt áo dưới eo về sát quần: vạt đi theo xương đùi, phồng xa quần bao nhiêu thì lúc ngồi vểnh lên bấy nhiêu."""
    near = cKDTree(pants.P).query(shirt.P, k=12)[1]
    out = unit(pants.normals()[near].mean(1) * [1, 0, 1])
    far = ((shirt.P - pants.P[near].mean(1)) * out).sum(1) - gap
    move = shirt.smooth(-out * (np.maximum(far, 0) * ss(.06, -.07, shirt.P[:, 1]))[:, None], 25)
    shirt.P, shirt.A['hung'] = shirt.P + move, shirt.A['hung'] + move       # dưới eo không dính tay nên hai dáng như nhau


def tuck(collar, scarf, shirt):
    """Chỗ nào có khăn vắt qua thì lá cổ ép sát xuống áo, không để góc cổ đâm xuyên ra ngoài khăn."""
    x = collar.A['hung']
    far = cKDTree(scarf.A['hung']).query(x)[0]
    q, n, _ = Surface([(shirt.A['hung'], shirt.tri()[0], shirt.A['W'])]).near(x)
    flat = x - n * (((x - q) * n).sum(1) + .003)[:, None]
    x = mix(x, flat, collar.smooth(ss(.065, .045, far)[:, None], 4))
    collar.A['hung'] = x
    collar.P = hang(x, collar.A['W'], back=True)


def shade(wear, c):
    """Bóng trong khe (AO) tính ở dáng buông tay, trên thân đã làm tròn."""
    f = np.concatenate([B.BF[:, :3], B.BF[:, [0, 2, 3]]])
    hung_ = {k: Mesh(m.A['hung'], m.Q, m.T) for k, m in wear.items()}
    B.add_ao(list(hung_.items()), [B.bvh(m.P, m.tri()[0]) for m in hung_.values()] + [B.bvh(PAD, f)])
    for k, m in wear.items():
        m.A['ao'] = np.maximum(hung_[k].A['ao'], .8 if kind(k) == 'collar' else 0)           # khe giữa cổ áo và da rất hẹp, để nguyên thì đen kịt
    if 'top' in wear:                                                    # nách tối đen lúc buông tay thì giơ tay lên thành vệt bẩn
        wear['top'].A['ao'] = np.maximum(wear['top'].A['ao'], .5)
    if 'collar' in wear:                                                 # mép cổ thân áo bị lá cổ che nên đen, mà mặt trong lại lộ quanh cổ
        m = wear['top']
        m.A['ao'] = np.maximum(m.A['ao'], (.72 * ss(-.055, -.035, neckline(m.A['hung'], c.TOP))).reshape(m.A['ao'].shape))


DENSITY = dict(top=1.1, trousers=.85, collar=1.3, roll=.9, scarf=1.15, apron=1.05, belt=.9, shoes=1.0)      # chỗ dễ nhìn gần được nhiều điểm ảnh hơn
TRIANGLES = dict(trousers=820, collar=190, roll=100, scarf=540, apron=400, belt=999, shoes=480)
TOTAL = 4950                                                                                    # cả bộ; áo lấy hết phần còn lại


def kind(name):
    return name.split('_')[0]


def pack(wear):
    B.pack(list(wear.values()), [DENSITY[kind(k)] for k in wear], 'CONCAVE')


def decimate(m, target, free):
    """Giảm lưới tới target tam giác, chỉ đụng vào các đỉnh free."""
    o = B.to_bpy(m)
    g = o.vertex_groups.new(name='may')
    g.add(np.flatnonzero(free).tolist(), 1., 'REPLACE')
    mod = o.modifiers.new('d', 'DECIMATE')
    mod.ratio, mod.vertex_group, mod.vertex_group_factor = min(1, target / len(m.tri()[0])), 'may', 1.
    r = B.from_bpy(o)
    B.drop(o)
    return r


def on_seam(m):
    """Đỉnh nằm trên đường may: một đỉnh mà có nhiều toạ độ UV."""
    key = np.unique(np.concatenate([m.Q.reshape(-1, 1), np.round(m.T.reshape(-1, 2) * 1e5)], 1).astype(np.int64), axis=0)
    return np.bincount(key[:, 0], minlength=len(m.P)) > 1


def flip_slivers(m, bad=.10):
    """Tam giác quá mảnh hoặc bị lật trên UV làm normal map sai, thành vệt đen như rách: đổi đường chéo với mặt kề bên."""
    quad = m.Q[:, 2] != m.Q[:, 3]                                         # mặt bốn cạnh thì cắt đôi trước, không được bỏ đỉnh thứ tư
    F, T = (np.concatenate([x[:, :3], x[quad][:, [0, 2, 3]]]) for x in (m.Q, m.T))
    m = Mesh(m.P, F[:, [0, 1, 2, 2]], T[:, [0, 1, 2, 2]], **m.A)
    area = lambda t: (t[1, 0] - t[0, 0]) * (t[2, 1] - t[0, 1]) - (t[1, 1] - t[0, 1]) * (t[2, 0] - t[0, 0])
    lab = B.islands(m)
    sign = np.array([np.sign(sum(area(t) for t in T[lab == k])) for k in range(lab.max() + 1)])[lab]
    good = lambda t, sg: sg * area(t) / (max(((t - np.roll(t, 1, 0)) ** 2).sum(1)) + 1e-12)
    for _ in range(5):
        owner, done = {}, 0
        for k, f in enumerate(F.tolist()):
            for i in range(3):
                owner.setdefault(tuple(sorted((f[i], f[(i + 1) % 3]))), []).append((k, i))
        touched = set()
        for pair in owner.values():
            if len(pair) != 2 or {pair[0][0], pair[1][0]} & touched:
                continue
            (k, i), (l, j) = pair
            a, b, c = T[k][[i, (i + 1) % 3, (i + 2) % 3]]
            d = T[l][(j + 2) % 3]
            now = min(good(T[k], sign[k]), good(T[l], sign[k]))
            if lab[k] != lab[l] or now > bad or not np.allclose(T[l][(j + 1) % 3], a) or not np.allclose(T[l][j], b):
                continue
            t1, t2 = np.array([a, d, c]), np.array([d, b, c])
            if min(good(t1, sign[k]), good(t2, sign[k])) > now + .01:
                va, vb, vc, vd = F[k][i], F[k][(i + 1) % 3], F[k][(i + 2) % 3], F[l][(j + 2) % 3]
                F[k], F[l], T[k], T[l] = [va, vd, vc], [vd, vb, vc], t1, t2
                touched |= {k, l}
                done += 1
        if not done:
            break
    return Mesh(m.P, F[:, [0, 1, 2, 2]], T[:, [0, 1, 2, 2]], **m.A)


def true_uv(lo, hi):
    """Giảm lưới làm UV lệch khỏi chỗ thật trên áo nên nẹp và đường may bị lượn: lấy lại UV ở điểm gần nhất trên lưới dày."""
    f, t = hi.Q[:, :3], hi.T[:, :3]
    quad = hi.Q[:, 2] != hi.Q[:, 3]
    f, t = np.concatenate([f, hi.Q[quad][:, [0, 2, 3]]]), np.concatenate([t, hi.T[quad][:, [0, 2, 3]]])
    where = B.bvh(hi.P, f)
    fixed = on_seam(lo) | lo.border()
    new = np.full((len(lo.P), 2), np.nan)
    for v in np.flatnonzero(~fixed):
        q, _, k, _ = where.find_nearest(lo.P[v].tolist())
        a, b, c = hi.P[f[k]]
        w = np.linalg.lstsq(np.c_[b - a, c - a], np.array(q) - a, rcond=None)[0]
        new[v] = t[k, 0] + (t[k, 1] - t[k, 0]) * w[0] + (t[k, 2] - t[k, 0]) * w[1]
    T = lo.T.copy()
    near = np.linalg.norm(new[lo.Q] - T, axis=-1) < .03                    # xa quá là nhảy sang mép bên kia đường may: giữ số cũ
    T[near] = new[lo.Q][near]
    return Mesh(lo.P, lo.Q, T, **lo.A)


def arm_part(m):
    """-> trọng số [cánh tay trên, cẳng tay trở xuống] của từng đỉnh"""
    low = [i for i, n in enumerate(B.S.NAMES) if n.startswith(('forearm', 'hand', 'fingers'))]
    up = [i for i, n in enumerate(B.S.NAMES) if n.startswith('upperarm')]
    return np.stack([m.A['W'][:, up].sum(1), m.A['W'][:, low].sum(1)], 1)


def from_uv(lo, hi):
    """Đặt lại từng đỉnh của lo theo chỗ UV của nó trên hi. UV không mảnh nào chồng nhau nên không nhầm hai mặt vải đang áp sát."""
    f, t = hi.tri()
    where = B.bvh(np.c_[t.reshape(-1, 2), np.zeros(3 * len(t))], np.arange(3 * len(t)).reshape(-1, 3))
    uv = np.zeros((len(lo.P), 2))
    uv[lo.Q.ravel()] = lo.T.reshape(-1, 2)
    k, w = np.zeros(len(uv), int), np.zeros((len(uv), 3))
    for i, x in enumerate(uv):
        q, _, k[i], _ = where.find_nearest((*x, 0))
        a, b, c = t[k[i]]
        r = np.linalg.lstsq(np.c_[b - a, c - a], np.array(q)[:2] - a, rcond=None)[0]
        w[i] = 1 - r.sum(), *r
    at = lambda v: np.einsum('ni,ni...->n...', w, v[f[k]])
    return Mesh(at(hi.P), lo.Q, lo.T, **{n: at(v) for n, v in hi.A.items()})


def flexed(m, raise_=35, bend_=80):
    """Lưới ở dáng giơ tay và gập khuỷu: giảm lưới ở dáng này thì vòng lưới tự còn lại đúng chỗ áo gập."""
    up, low = arm_part(m).T[:, :, None]
    left = (m.P[:, :1] > 0)
    out = m.P * (1 - up - low)
    for s, sg, side in (('l', 1, left), ('r', -1, ~left)):
        a, e = J['upperarm_' + s], J['forearm_' + s]
        lift = Rotation.from_rotvec([0, 0, sg * np.radians(raise_)]).as_matrix()
        turn = Rotation.from_rotvec(unit(np.cross(unit(J['hand_' + s] - e), [0, 0, 1.])) * np.radians(bend_)).as_matrix()
        arm = (m.P - a) @ lift.T + a
        fore = ((m.P - e) @ turn.T + e - a) @ lift.T + a
        out = out + side * (up * arm + low * fore)
    return Mesh(out, m.Q, m.T, **m.A)


def thin(m, target, lip, inner=None):
    """Giảm lưới sau khi làm êm nếp gắt (nếp đã có trong normal map). inner: số tam giác dành cho thân áo dưới nách;
    thân áo phẳng nên giảm trước, phần còn lại dồn cho viền vai, tay áo, cổ; đường may giữ nguyên cho thẳng."""
    lo = Mesh(m.smooth(m.P, 5, m.border(), .5), m.Q, m.T, W=m.A['W'], **{k: v for k, v in m.A.items() if k.startswith('neck')})
    if inner:
        flat = lambda x: (x.P[:, 1] < J['upperarm_l'][1] - .13) & (arm_part(x).sum(1) < .2)

        def step(x, n, zone):
            """Giảm riêng vùng zone xuống n tam giác, đường may để yên."""
            here = zone(x)
            f = x.tri()[0]
            r = decimate(x, len(f) - here[f].all(1).sum() + n, here & ~on_seam(x))
            r.A = B.transfer(r.P, x)
            return r
        loose = lambda x: ~flat(x) & ~(sum(v for k, v in x.A.items() if k.startswith('neck')) > .5)
        last = flexed(step(lo, inner, flat))
        last = step(last, target - len(last.tri()[0]) + loose(last)[last.tri()[0]].all(1).sum(), loose)
        last = from_uv(last, lo)                                             # về lại dáng gốc
        lo, target = flip_slivers(last), 10 ** 9
    elif lip:                                                            # chỉ cho vải; giày dép là khối kín, đổi đường chéo sẽ rách
        last = decimate(lo, target, np.ones(len(lo.P), bool))
        last.A = B.transfer(last.P, lo)
        lo, target = flip_slivers(true_uv(last, m)), 10 ** 9
    return B.lower(lo, target, lip)


def bake_wear(c, wear, size=2048):
    """Nướng và giảm lưới cả bộ đồ thành một Part 'wear'. """
    old, B.SIZE = B.SIZE, size
    less = lambda k, n: thin(wear[k], n, kind(k) not in ('shoes', 'roll', 'belt'), 620 if k == 'top' else None)
    lows = [l for k in wear if k != 'top' for l in less(k, TRIANGLES[kind(k)])]
    if 'top' in wear:
        lows += less('top', TOTAL - 390 - sum(len(l[3]) for l in lows))                              # 390: mép gấp của gấu, cổ, cửa tay
    baked = B.bake(list(wear.items()), lambda name, p, n, at: paint(name, c, wear[name], p, n, at))
    part = B.finish('wear', lows, baked, True)
    B.SIZE = old
    return part


# ---------- màu và sợi ----------
def on_pattern(m, p, tri):
    """Điểm p trên mặt tam giác thứ tri -> toạ độ rập (mét) và số mảnh rập."""
    Q = np.concatenate([m.Q[:, :3], m.Q[:, [0, 2, 3]]])
    T = np.concatenate([m.pat[:, :3], m.pat[:, [0, 2, 3]]])
    ok = (Q[:, 0] != Q[:, 1]) & (Q[:, 1] != Q[:, 2]) & (Q[:, 0] != Q[:, 2])
    part = np.concatenate([m.part] * 2)[ok][tri] if hasattr(m, 'part') else np.zeros(len(p), int)
    a, b, c = (m.P[Q[ok][tri, i]] for i in range(3))
    t = T[ok][tri]
    u, v, w = b - a, c - a, p - a
    uu, vv, uv, wu, wv = ((x * y).sum(1) for x, y in ((u, u), (v, v), (u, v), (w, u), (w, v)))
    d = uu * vv - uv ** 2 + 1e-20
    s, r = (vv * wu - uv * wv) / d, (uu * wv - uv * wu) / d
    return t[:, 0] * (1 - s - r)[:, None] + t[:, 1] * s[:, None] + t[:, 2] * r[:, None], part


def to_edge(m, u, part, *names):
    """Khoảng cách trên rập tới các cạnh có tên bắt đầu bằng names, và chiều dài dọc cạnh tại đó."""
    dist, run = np.full(len(u), 9.), np.zeros(len(u))
    for k in set(part.tolist()):
        lines = [along(c, max(int(length(c) / .0008), 2)) for j, n, c in m.cut if j == k and n.startswith(names)]
        if lines:
            on = part == k
            pts = np.concatenate(lines)
            at = np.concatenate([np.linspace(0, length(l), len(l)) for l in lines])
            d, i = cKDTree(pts).query(u[on], workers=-1)
            dist[on], run[on] = d, at[i]
    return dist, run


def line(x, w):
    return np.exp(-(x / w) ** 2)


def stitch(d, at, run, pitch=.0042):
    """Mũi chỉ may chìm xuống vải ở khoảng cách at so với mép: từng mũi một. -> 0..1"""
    return line(d - at, .0009) * ss(.15, .45, np.abs((run / pitch) % 1 - .5) * 2)


def weave(u, size, seed):
    """Vải dệt trơn: sợi dọc và sợi ngang luồn nhau, sợi to sợi nhỏ không đều. -> cao 0..1, đậm nhạt từng sợi"""
    x, y = u[:, 0] / size, u[:, 1] / size
    warp, weft = np.abs(np.sin(np.pi * x)), np.abs(np.sin(np.pi * y))
    over = (np.floor(x) + np.floor(y)) % 2
    h = np.where(over > 0, warp * (.45 + .55 * weft), weft * (.45 + .55 * warp))
    z = 0 * x + seed
    slub = .5 * noise(np.stack([np.floor(x) * 1.7, y * .05, z], 1), 3) + .5 * noise(np.stack([x * .05, np.floor(y) * 1.7, z + 9], 1), 4)
    return h, slub - .5


def rumple(u, seed):
    """Nếp nhàu li ti của vải cũ: các đường gờ gấp khúc dài ngắn khác nhau."""
    q = np.c_[u, 0 * u[:, 0] + seed]
    bend_ = np.c_[fbm(q * 9, 2, seed), fbm(q * 9 + 5, 2, seed + 1), 0 * u[:, 0]] * .09
    ridge = lambda f, s: 1 - np.abs(noise((q + bend_) * f, s) * 2 - 1)
    soft = noise(q * [14, 10, 1] + 7, seed + 4)                            # chỗ nhàu chỗ phẳng
    return (.65 * ridge([38, 24, 1], seed) ** 2 + .35 * ridge([80, 60, 1], seed + 2) ** 2) * ss(.25, .8, soft)


def fabric(cfg, p, u, n, ao, seed):
    """Nền chung của mọi loại vải: sợi, nhàu, loang, sẫm trong khe, bạc nắng trên vai. -> màu, nhám, cao (mm), các lớp nhiễu"""
    big, mid = fbm(p * 7 + seed, 3, seed), fbm(p * 38, 3, seed + 1)
    h, slub = weave(u, cfg.get('thread', .0018), seed)
    fold = rumple(u, seed)
    col = lin(cfg['color']) * (.90 + .20 * mid + .09 * slub * cfg.get('slub', 1))[:, None] * (.84 + .22 * h)[:, None]
    col = col * (.55 + .50 * ss(.15, .95, ao))[:, None] * (.95 + .10 * fold)[:, None]
    sun = ss(.20, .85, n[:, 1] * .75 + .25 * big + .15 * mid) * cfg.get('fade', .5)
    col = mix(col, col * 1.20 + lin(cfg.get('faded', 'b9b39c')) * .26, sun)
    rough = cfg.get('rough', .88) + .08 * (mid - .5) - .05 * ss(.5, .8, big)
    return col, rough, h * cfg.get('relief', .20) + fold * cfg.get('rumple', .8), big, mid


def hemline(col, h, d, run, wide, rough=None):
    """Gấu gập: vải dày gấp đôi, hai đường chỉ, mép sờn bạc, vải nhăn li ti dọc đường may."""
    band = ss(wide + .0012, wide - .0012, d)
    st = stitch(d, wide - .002, run)
    pucker = noise(np.stack([run * 190, d * 60, 0 * d], 1), 8) - .5
    h = h + band * .9 - st * .8 + pucker * line(d - wide + .002, .007) * 1.1
    col = col * (1 - .10 * line(d - wide - .001, .0014) - .22 * st)[:, None]
    worn = ss(.0035, .0, d + .0025 * (noise(np.stack([run * 420, 0 * d, 0 * d], 1), 9) - .5))
    return mix(col, col * 1.5 + .03, worn * .7), h


def seam(col, h, d, run):
    """Đường ráp hai mảnh: rãnh ở giữa, chỉ diễu một bên."""
    g, st = line(d, .0014), stitch(d, .006, run)
    return col * (1 - .35 * g - .18 * st)[:, None], h - 1.1 * g + .5 * line(d - .003, .003) - .6 * st


def button(u, x, y, r=.0058):
    """Cúc nhựa bốn lỗ tại (x, y) trên rập. -> phủ, cao (mm), bóng quanh cúc, lỗ"""
    d = np.hypot(u[:, 0] - x, u[:, 1] - y)
    hole = sum(line(np.hypot(u[:, 0] - x - a * .0016, u[:, 1] - y - b * .0016), .0007) for a in (1, -1) for b in (1, -1))
    return ss(r + .0005, r - .0005, d), 1.6 + .6 * line(d - r * .82, r * .16), line(np.maximum(d - r, 0), .0022), np.clip(hole, 0, 1)


def pocket(col, h, u, x, y, w, t, flap=.016):
    """Túi vá: góc dưới bo, miệng túi viền, chỉ may sát mép. Tâm (x, y), nửa rộng w, nửa cao t."""
    q = np.abs(u - [x, y]) - [w - .014, t - .014]
    low = u[:, 1] < y
    round_ = np.hypot(np.maximum(q[:, 0], 0), np.maximum(q[:, 1], 0)) + np.minimum(q.max(1), 0) - .014
    d = np.where(low, round_, (np.abs(u - [x, y]) - [w, t]).max(1))
    on = ss(.0008, -.0008, d)
    run = u.sum(1)
    st = stitch(-d, .003, run) * on
    top_ = y + t - u[:, 1]
    st = np.maximum(st, stitch(top_, flap, u[:, 0]) * on)
    mouth = line(top_ + .002, .0035) * ss(w + .001, w - .004, np.abs(u[:, 0] - x))
    h = h + on * (1.0 + .5 * ss(flap + .001, flap - .001, top_)) - st * .8
    col = col * (1 - .30 * line(np.maximum(d, 0), .0016) * (1 - on) - .22 * st - .45 * mouth * (1 - on))[:, None]
    return mix(col, col * 1.18, on * .25 * ss(.02, .0, top_)), h


def patch(col, h, u, x, y, w, t, color, turn):
    """Miếng vá khác màu, khâu tay mũi thưa."""
    a = np.radians(turn)
    q = (u - [x, y]) @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
    d = (np.abs(q) - [w, t]).max(1) + .0012 * (noise(np.c_[q * 160, 0 * a + q[:, 0]], 6) - .5)
    on = ss(.0006, -.0006, d)
    st = stitch(-d, .0045, np.where(np.abs(q[:, 0]) / w > np.abs(q[:, 1]) / t, q[:, 1], q[:, 0]), .0085)
    shade = (col / lin('6d6c52')).mean(1, keepdims=True)
    col = mix(col, lin(color) * np.clip(shade, .4, 1.6), on * .9)
    return mix(col, lin('2e2c26'), st * .75) * (1 - .25 * line(d, .0015))[:, None], h + on * 1.0 - st * .6


def salt(col, p, mid, where):
    """Vệt muối: chỗ nước biển khô để lại mảng trắng mờ, mép trên đậm hơn rồi tan dần."""
    x = fbm(p * 13 + 3, 4, 21) + where * .5
    tide = ss(.70, .80, x) * (1 - .75 * ss(.80, 1.02, x))
    grain = ss(.35, .75, fbm(p * 120, 3, 22))
    return mix(col, lin('bdb9a9'), tide * (.25 + .75 * grain) * (.3 + .7 * mid) * ss(.05, .5, where) * .30)


def flowers(u, part, cfg, seed=5):
    """Vải hoa: bông năm cánh trắng, cam rải so le, mỗi bông hai lá. cfg: (màu cánh...), bước, nửa cỡ. -> màu, phủ"""
    colors, step, size = cfg
    col, cover = np.zeros((len(u), 3)), np.zeros(len(u))
    q = u / step + part[:, None] * 17.
    row = np.floor(q[:, 1])
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            j = row + dy
            shift = (j % 2) * .5
            i = np.floor(q[:, 0] - shift) + dx
            rnd = lambda k: _h(i.astype(np.int64), j.astype(np.int64), np.full(len(u), k), seed)
            c = np.stack([i + .5 + shift + (rnd(1) - .5) * .60, j + .5 + (rnd(2) - .5) * .80], 1)
            d = (q - c) * step / (size * (.55 + .6 * rnd(3)))[:, None]
            a, r_ = np.arctan2(d[:, 1], d[:, 0]) + rnd(4) * 6.28, np.hypot(d[:, 0], d[:, 1])
            petal = ss(1.04, .96, r_ / (.62 + .38 * np.abs(np.cos(2.5 * a)) ** .7))
            turn = rnd(6) * 6.28
            lx, ly = d[:, 0] * np.cos(turn) + d[:, 1] * np.sin(turn), d[:, 1] * np.cos(turn) - d[:, 0] * np.sin(turn)
            leaf = ss(1.06, .94, np.hypot((np.abs(lx) - 1.0) / .46, ly / .24)) * (1 - petal)
            kind_ = (rnd(5) * len(colors)).astype(int)
            tone = np.array([lin(x) for x in colors])[kind_] * (.78 + .30 * ss(.1, .9, r_))[:, None]
            heart = ss(.26, .18, r_)
            tone = mix(tone, lin('c9913a'), heart)
            col = np.where((petal > .01)[:, None], tone, np.where((leaf > .01)[:, None], lin('3f5a38'), col))
            cover = np.maximum(cover, np.maximum(petal, leaf))
    return col, cover


def ridge(q, seed):
    """Gờ nếp mềm: sống nếp tròn, khe hẹp. -> 0..1"""
    return ss(.15, .95, 1 - np.abs(noise(q, seed) * 2 - 1))


def fan(u, at, count, reach, seed):
    """Nếp kéo xòe ra từ một điểm căng (vai, nách). -> 0..1, mạnh yếu theo khoảng cách"""
    d = u - at
    r = np.hypot(d[:, 0], d[:, 1])
    turn = np.arctan2(d[:, 0], -d[:, 1])
    return ridge(np.stack([turn * count + 20, r * 5, 0 * r], 1), seed), ss(.01, .05, r) * ss(reach, reach * .25, r)


def folds(m, u, part):
    """Nếp lớn của áo mặc lâu: kéo từ đầu vai và nách, dồn xuống trên thắt lưng, gãy chéo ở khuỷu tay. -> -1..1, mm khi nhân 2"""
    out = np.zeros(len(u))
    for k in set(part.tolist()):
        on = part == k
        q, arm = u[on], np.concatenate([c for j, n, c in m.cut if j == k and n.startswith('arm')])
        tip, pit = arm[arm[:, 1].argmax()], arm[arm[:, 1].argmin()]
        side = np.sign(q[:, 0]) if k == 2 else 1
        z = 0 * q[:, 0] + k * 3.1
        layers = []
        if k < 3:
            q1 = np.c_[np.abs(q[:, 0]), q[:, 1]]
            layers = [(*fan(q1, np.abs(pit) * [1, 1], 3.4, .26, 61 + k), 1.), (*fan(q1, [abs(tip[0]), tip[1]], 4.2, .24, 71 + k), .7)]
            bend_ = .35 * noise(np.c_[q * 9, z], 81)
            layers.append((ridge(np.c_[q[:, 0] * 17 + bend_ + side * 5, q[:, 1] * 3.2, z], 82), ss(.24, .07, q[:, 1]), 1.))
        else:
            elbow = pit[1] + (tip[1] - pit[1]) * -.25 + .02 - ARM_LONG
            layers = [(ridge(np.c_[q[:, 0] * 9, q[:, 1] * 30 + np.abs(q[:, 0]) * 14, z], 91), line(q[:, 1] - elbow, .075), 1.),
                      (ridge(np.c_[q[:, 0] * 20, q[:, 1] * 5, z], 92), ss(elbow - .02, pit[1] + .02, q[:, 1]) * ss(tip[1], pit[1], q[:, 1]), .8)]
        out[on] = sum((r - .5) * 2 * w * k_ for r, w, k_ in layers)
    return np.clip(out, -1.3, 1.3)


ARM_LONG = np.linalg.norm(J['forearm_l'] - J['upperarm_l'])


def printed(u, part, cfg, top):
    """Kiểu vải in. cfg: dict(kind=plain|stripe|check|floral|tee, color=màu hoặc các màu, size=bước lặp mét), hoặc bộ ba của flowers().
    top: độ cao đáy cổ trên rập. -> màu, phủ"""
    if not isinstance(cfg, dict):
        return flowers(u, part, cfg)
    colors = cfg.get('color', 'd8d2c0')
    colors = (colors,) if isinstance(colors, str) else tuple(colors)
    kind_, size = cfg['kind'], cfg.get('size', .03)
    x, y = u[:, 0], u[:, 1]
    if kind_ == 'floral':
        return flowers(u, part, (colors, size, size * .2))
    ink, on = np.broadcast_to(lin(colors[0]), (len(u), 3)), np.zeros(len(u))
    band = lambda t, w: ss(w + .03, w - .03, np.abs((t / size) % 1 - .5))
    if kind_ == 'stripe':
        on = band(x, .16)
        if len(colors) > 1:                                                # sọc mảnh màu thứ hai nằm giữa hai sọc lớn
            thin_ = band(x + size / 2, .05)
            ink, on = mix(ink, lin(colors[1]), thin_), np.maximum(on, thin_)
    elif kind_ == 'check':                                                # sọc ngang chồng sọc dọc, chỗ giao đậm hơn
        on = .5 * band(x, .25) + .5 * band(y, .25)
    elif kind_ == 'tee':                                                  # hình in giữa ngực: mặt trời trên ba lớp sóng, đã bong lỗ chỗ
        q = np.c_[x, y - top + .13] / cfg.get('size', .07)
        sun = ss(.03, -.03, np.hypot(q[:, 0], q[:, 1] - .15) - .6) * (q[:, 1] > -.1)
        sea = ss(.07, .03, np.abs((q[:, 1] + .06 * np.sin(q[:, 0] * 9)) * 4 % 1 - .5) - .2) * (q[:, 1] < -.12) * (q[:, 1] > -.87) * (np.abs(q[:, 0]) < .9)
        ink = mix(ink, lin(colors[-1]), sea)
        on = np.maximum(sun, sea) * (part < 2) * ss(.25, .40, fbm(np.c_[u * 160, 0 * x], 3, 97))
    return ink, on


def paint_top(c, m, p, n, at, ao):
    cfg = c.TOP
    u, part = on_pattern(m, p, at['tri'])
    col, rough, h, big, mid = fabric(cfg, p, u, n, ao, 11)
    deep = folds(m, u, part) * cfg.get('folds', 1) * (1 - .6 * ss(.022, .012, np.abs(u[:, 0])) * (part < 2))     # nẹp cúc dày nên ít nhăn
    yf = max(k[2][:, 1].max() for k in m.cut if k[1] == 'cf')
    if 'print' in cfg:
        ink, on = printed(u, np.where(part < 2, 0, part), cfg['print'], yf)
        shade_ = col.mean(1) / np.maximum(lin(cfg['color']).mean(), 1e-3)
        col = mix(col, ink * np.clip(.25 + .62 * shade_, .2, 1.2)[:, None] * (.72 + .30 * ao)[:, None], on * (.78 + .15 * mid))
    body_ = part < 3
    low = ss(.10, cfg['hem'], p[:, 1]) * body_
    col = salt(col, p, mid, low * cfg.get('salt', .8))
    dirt = ss(.50, .70, fbm(p * 21, 4, 31)) * np.maximum(ss(.12, -.05, p[:, 1]) * (n[:, 2] > .2) * body_, ss(1.1, 1.5, part / 3) * 0)
    col = mix(col, col * [.62, .55, .46], dirt * cfg.get('dirt', .5))                            # tay lau vào vạt trước
    for names, wide in ((('hem', 'vent'), .016), (('cuff',), .020)):
        col, h = hemline(col, h, *to_edge(m, u, part, *names), wide)
    for names in (('arm',), ('shoulder',), ('side', 'under')):
        col, h = seam(col, h, *to_edge(m, u, part, *names))
    d, run = to_edge(m, u, part, 'neck')
    col, h = hemline(col, h, d, run, .011)
    if 'piping' in c.WEAR:
        edge = ss(.0066, .0058, d)                                                             # viền cổ bọc vải sẫm, tròn nổi lên
        col, h = mix(col, lin(cfg['color']) * .62, edge * .95), h + np.sqrt(np.clip(1 - ((d - .0033) / .0036) ** 2, 0, 1)) * 2.2
    front = (part < 2) & (not isinstance(cfg.get('print'), dict) or cfg['print']['kind'] != 'tee')       # áo thun không có nẹp và cúc
    x, y = u[:, 0], u[:, 1]
    lap = ss(-.0130, -.0122, x) * ss(.0135, .0125, x) * front * (y < yf + .01)                 # nẹp áo: vạt trái đè vạt phải
    st = (stitch(x, .0095, y) + stitch(x, -.0095, y)) * front
    col = col * (1 - .40 * line(x + .0135, .0012) * front - .2 * st)[:, None]
    h = h + lap * .9 - st * .7
    if 'chi' in cfg:                                                                             # chỉ may khác màu ở cổ và nẹp
        col = mix(col, lin(cfg['chi']), np.maximum(stitch(d, .009, run), st) * .8)
    for y0 in np.arange(yf - .018, cfg['hem'] + .07, -cfg.get('gap', .085)):
        near_ = np.abs(y - y0) < .02
        on, up, ring, hole = button(u, .0, y0)
        pull = line(y - y0, .003) * line(np.abs(x) - .017, .010) * near_                        # vải rúm về phía cúc
        col = col * (1 - .5 * ring * front * near_)[:, None] * (1 - .12 * pull * front)[:, None]
        on = on * front * near_
        col = mix(col, mix(lin(cfg.get('button', 'cfc6ae')) * (.85 + .3 * mid)[:, None], lin('2a251e'), hole * .85), on)
        h, rough = h * (1 - on) + on * up - pull * front * .5, B.lerp(rough, .38, on)
    for x0, y0, w, t, on_part in cfg.get('pockets', ()):
        k = part == on_part
        col[k], h[k] = pocket(col[k], h[k], u[k], x0, y0, w, t)
    for x0, y0, w, t, on_part, color, turn in cfg.get('patches', ()):
        k = part == on_part
        col[k], h[k] = patch(col[k], h[k], u[k], x0, y0, w, t, color, turn)
    col = col * (1 + np.where(deep > 0, .12, .30) * deep)[:, None]                              # khe nếp tối, sống nếp cọ nhiều nên sáng và bóng hơn
    return col, rough - .05 * deep, h + deep * 5


def paint_trousers(c, m, p, n, at, ao):
    cfg = c.TROUSERS
    u, part = on_pattern(m, p, at['tri'])
    col, rough, h, big, mid = fabric(cfg, p, u, n, ao, 23)
    if 'print' in cfg:
        ink, on = printed(u, part, cfg['print'], 0)
        col = mix(col, ink * (.55 + .45 * ao)[:, None], on * .8)
    knee = line(p[:, 1] - J['shin_l'][1] - .03, .075) * ss(0, .7, n[:, 2]) + .7 * line(p[:, 1] + .10, .07) * ss(0, .8, -n[:, 2])
    col = mix(col, col * 1.5 + .012, np.clip(knee * (.5 + mid), 0, 1) * cfg.get('fade', .5))      # bạc ở gối và mông
    col = salt(col, p, mid, ss(-.30, cfg['hem'], p[:, 1]) * cfg.get('salt', .9))
    mud = ss(cfg['hem'] + .10, cfg['hem'], p[:, 1]) * ss(.35, .65, fbm(p * 30, 4, 41))
    col = mix(col, lin('6b5c45') * .8, mud * cfg.get('mud', .45))
    col, h = hemline(col, h, *to_edge(m, u, part, 'leg'), .022)
    for names in (('out',), ('in',), ('rise',)):
        col, h = seam(col, h, *to_edge(m, u, part, *names))
    for x0, y0, w, t, on_part, color, turn in cfg.get('patches', ()):
        k = part == on_part
        col[k], h[k] = patch(col[k], h[k], u[k], x0, y0, w, t, color, turn)
    return col, rough, h


def paint(name, c, m, p, n, at):
    """-> màu tuyến tính, độ nhám, cao (mm) tại từng điểm ảnh của món name."""
    import accessories as X
    ao = at['ao'][:, 0]
    if kind(name) in ('top', 'trousers'):
        return dict(top=paint_top, trousers=paint_trousers)[name](c, m, p, n, at, ao)
    return X.paint(name, c, m, p, n, at, ao)


def weave_tile(size=256, threads=16):
    """Ô vải lặp lại được (cao 0..1) cho lớp chi tiết trong game: ảnh nướng chỉ 1 điểm ảnh mỗi mm nên không đủ cho sợi thật.
    Lặp DETAIL lần trên UV thì sợi rộng khoảng 0,9 mm; UV luôn thẳng sợi nên không cần xoay."""
    x, y = np.meshgrid((np.arange(size) + .5) / size * threads, (np.arange(size) + .5) / size * threads)
    h, _ = weave(np.stack([x.ravel(), y.ravel()], 1), 1., 1)
    row = np.random.default_rng(3).uniform(.75, 1, (2, threads))
    return (h * row[0][x.ravel().astype(int)] * row[1][y.ravel().astype(int)]).reshape(size, size)


def weave_normal(deep=.00010, **kw):
    """weave_tile() dưới dạng normal map lặp được (trục Y hướng lên), deep: độ sâu sợi tính bằng mét."""
    from bakelib import img
    h = weave_tile(**kw)
    px = 1.86 / DETAIL / len(h)                                          # cả tấm UV rộng khoảng 1,86 m vải
    dx, dy = ((np.roll(h, -1, a) - np.roll(h, 1, a)) * deep / (2 * px) for a in (1, 0))
    return img(unit(np.stack([-dx, dy, np.ones_like(h)], -1)) * .5 + .5)


DETAIL = 130
