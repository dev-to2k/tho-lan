"""Tóc, lông mày, lông mi của Bảy: tóc vuốt ngược mềm, hai bên cạo sát. Mọi thứ là khối đặc, không có ảnh trong suốt.

Toạ độ tóc tính bằng dm theo tâm mắt: x ngang, d lên trên mắt, góc quanh đầu 0 = trước mặt, 180 = gáy.
"""
import os
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import body as B
import skeleton as S
from bakelib import fbm, noise, ss

EYE, unit = B.J_EYE, B.unit
MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh')
AXIS = EYE[2] - .0904                                    # trục đứng giữa đầu (z, mét)
LINE = PchipInterpolator([0, 10, 20, 29, 36, 42, 47, 52, 56, 60, 68, 72, 97, 106, 122, 150, 180],
                         [.475, .485, .515, .535, .50, .41, .30, .20, .10, -.10, -.14, .0, .0, -.16, -.42, -.55, -.58])
CROP = PchipInterpolator([0, 35, 48, 60, 90, 140, 180], [.44, .46, .43, .44, .47, .36, .30])     # mép trên phần cạo sát


def around(P):
    """-> góc quanh đầu (độ), độ cao so với mắt (dm)"""
    return np.degrees(np.arctan2(P[:, 0], P[:, 2] - AXIS)), (P[:, 1] - EYE[1]) * 10


def zones(P):
    """-> phần có tóc và phần tóc dài, 0 tới 1"""
    a, d = around(P)
    over = d - LINE(np.abs(a)) - .014 * np.sin(a * .31) - .03 * (fbm(P * 90, 3) - .5)
    hair = ss(-.02, .07, over)
    return hair, ss(.0, .06, over) * ss(-.03, .03, d - CROP(np.abs(a)))


def group_faces(*names):
    group, faces = None, []
    for line in open(os.path.join(MH, 'base.obj')):
        if line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and group in names:
            f = [int(x.split('/')[0]) - 1 for x in line.split()[1:]]
            faces.append(f if len(f) == 4 else f + [f[-1]])
    return np.array(faces)


def near_lash(P):
    """1 ở mép mi trên, để tô viền mi"""
    out = np.zeros(len(P))
    for s in 'lr':
        root, _ = lash_rows(s)
        d, _ = cKDTree(root).query(P)
        out = np.maximum(out, np.exp(-(d / .0017) ** 2))
    return out


def lash_rows(side):
    """-> chân và ngọn hàng mi trên, 14 điểm từ khoé trong ra khoé ngoài"""
    p = B.BP[np.unique(group_faces(f'helper-{side}-eyelashes-2'))]
    x = np.abs(p[:, 0])
    at = np.linspace(x.min() + .0004, x.max() - .0004, 14)
    root, tip = [], []
    for a in at:
        q = p[np.argsort(np.abs(x - a))[:9]]
        q = q[np.argsort(q[:, 2])]
        root.append(q[:3].mean(0))
        tip.append(q[-3:].mean(0))
    flat = lambda r: np.stack([np.interp(at, at, np.convolve(np.pad(c, 1, 'edge'), [.25, .5, .25], 'valid')) for c in np.array(r).T], 1)
    return flat(root), flat(tip)


def piece(P, N, F, t4, u, v):
    """Ghép thành bộ (P, N, UV, F, W, extra) với uv nằm trong một ô lọn tóc t4"""
    u, v = np.asarray(u)[:, None], np.asarray(v)[:, None]
    UV = (t4[0] * (1 - u) + t4[1] * u) * (1 - v) + (t4[3] * (1 - u) + t4[2] * u) * v
    P, N, F = np.asarray(P, float), unit(np.asarray(N, float)), np.asarray(F)
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = (n * N[F].mean(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]
    return P, N, UV, F, B.head_only(len(P)), True


def lashes(strips):
    """Mi trên: dải đen mảnh, mép ngoài răng cưa thành từng cụm"""
    out = []
    for side in 'lr':
        root, tip = lash_rows(side)
        n = len(root)
        u = np.linspace(0, 1, n)
        reach = (.34 + .50 * u) * ss(0, .12, u)[...]
        reach = reach * np.where(np.arange(n) % 2, 1.15, .62)
        out_ = unit(tip - root)
        edge = root + out_ * (np.linalg.norm(tip - root, axis=1) * reach)[:, None] + [0, .0004, 0]
        root = root - out_ * .0008
        P, F = np.concatenate([root, edge]), []
        for k in range(n - 1):
            F += [[k, k + 1, n + k + 1], [k, n + k + 1, n + k]]
        up = np.tile([0, .5, .85], (2 * n, 1))
        out.append(piece(P, up, F, strips.T[0], np.tile(u * .2 + .4, 2), np.r_[np.full(n, .5), np.full(n, .6)]))
    return out


BROW = dict(x=[.145, .245, .43, .58], d=[.135, .165, .222, .197], w=[.026, .034, .027, .012])      # dm: dọc mày, cao, nửa bề rộng


def brow_mask(P):
    """Nền mờ dưới lông mày"""
    x, d = np.abs(P[:, 0]) * 10, (P[:, 1] - EYE[1]) * 10
    c = np.clip(x, BROW['x'][0], BROW['x'][-1])
    mid, w = PchipInterpolator(BROW['x'], BROW['d'])(c), PchipInterpolator(BROW['x'], BROW['w'])(c)
    return np.exp(-np.abs((d - mid) / w) ** 2.4) * ss(.11, .22, x) * ss(.61, .50, x) * (P[:, 2] > EYE[2] - .04)


def brows(tree, strips, count=150):
    """Từng sợi lông mày: tam giác mảnh, đầu mày dựng lên, đuôi mày xuôi ra."""
    rng = np.random.default_rng(5)
    mid, wid = PchipInterpolator(BROW['x'], BROW['d']), PchipInterpolator(BROW['x'], BROW['w'])
    P, N, F = [], [], []
    for s in (1, -1):
        for x in rng.beta(1.15, 1.25, count) * (BROW['x'][-1] - BROW['x'][0]) + BROW['x'][0]:
            t = (x - BROW['x'][0]) / (BROW['x'][-1] - BROW['x'][0])
            r = np.clip(rng.normal(0, .48), -1, 1)
            at = lambda x, d: np.array([s * x * .1, EYE[1] + d * .1])
            slope = float(mid.derivative()(x))
            lean = np.array([s, max(0, 1.5 * (1 - t / .28)) + slope - r * .5 * min(1, 3 * t) + rng.normal(0, .12)])
            lean /= np.linalg.norm(lean)
            a = at(x, float(mid(x) + r * wid(x) * .9))
            L = rng.uniform(.0055, .0095) * (1 - .3 * t)
            side, w = np.array([-lean[1], lean[0]]), rng.uniform(.00030, .00042)
            ring = []
            for q, lift in ((a - side * w, .0002), (a + side * w, .0002), (a + lean * L, .0011)):
                hit = tree.ray_cast((q[0], q[1], 1.), (0, 0, -1))
                ring.append(np.array(hit[0]) + np.array(hit[1]) * lift)
                N.append(np.array(hit[1]))
            F.append([len(P), len(P) + 1, len(P) + 2])
            P += ring
    n = len(P)
    return [piece(P, N, F, strips.T[1], np.tile([.45, .55, .5], n // 3), np.tile([.5, .5, .55], n // 3))]


# ---------- lọn tóc ----------
class Scalp:
    """Da đầu và hướng ra ngoài, bỏ tai."""
    def __init__(s, P, N):
        s.P, s.N, s.tree = P, N, cKDTree(P)

    def near(s, p):
        d, i = s.tree.query(p, k=6)
        w = 1 / (d + 2e-4)
        w /= w.sum(1, keepdims=True)
        n = unit((s.N[i] * w[..., None]).sum(1))
        return (((p[:, None] - s.P[i]) * s.N[i]).sum(-1) * w).sum(1), n


def volume(P):
    """Độ bồng của tóc (mét): cao ở trán, xẹp dần về đỉnh và hai bên"""
    a, d = around(P)
    front = np.clip((P[:, 2] - AXIS + .01) / .075, 0, 1)
    top = ss(.45, .80, d)
    return .0045 + .0035 * top + .016 * front ** 1.3 * ss(.050, .026, np.abs(P[:, 0]))


def flow(P):
    """Hướng chải: từ trán ra sau, hơi toả sang hai bên, xuôi xuống ở gáy"""
    x = P[:, 0]
    return unit(np.stack([x * 4 - .10, -.05 - 0 * x, -np.ones(len(x))], 1))


def poisson(points, weight, radius, rng, tries):
    out = []
    for q in points[rng.choice(len(points), tries, p=weight / weight.sum())]:
        if not out or np.linalg.norm(np.array(out) - q, axis=1).min() > radius:
            out.append(q)
    return np.array(out)


def locks(scalp, top, strips, radius, layer, length, width, seed, SEG=7, lift=0., tries=6000):
    """Một lớp lọn: mỗi lọn là dải cong 3 đỉnh ngang, chân rộng, ngọn thuôn, nằm xuôi theo tóc."""
    rng = np.random.default_rng(seed)
    p = poisson(scalp.P, top + 1e-9, radius, rng, tries)
    n_, K = len(p), SEG + 1
    front = np.clip((p[:, 2] - AXIS) / .08, 0, 1)
    L = length * rng.uniform(.82, 1.12, n_) * (.72 + .38 * front)
    H = (volume(p) * layer + lift) * rng.uniform(.85, 1.12, n_)
    sway = rng.normal(0, .13, n_)
    path, nor = [p], []
    nor.append(scalp.near(p)[1])
    prev = None
    for k in range(1, K):
        t = k / SEG
        h, n = scalp.near(p)
        d = flow(p)
        d = unit(d + np.cross(n, d) * (sway * (1 - 1.4 * t))[:, None])
        d = unit(d - n * (d * n).sum(1, keepdims=True))
        goal = np.maximum(H * min(1, (t / .30)) ** .7 * (1 - .30 * max(0, t - .55) / .45), volume(p) * layer * .75 * min(1, t / .3))
        rise = np.clip((goal - h) / (L / SEG), -.55, 1.5)
        d = unit(d + n * rise[:, None])
        if prev is not None:
            d = unit(d + prev * .55)
        prev = d
        p = p + d * (L / SEG)[:, None]
        h, n = scalp.near(p)
        p = p + n * np.clip(.0015 - h, 0, None)[:, None]
        path.append(p)
        nor.append(n)
    path, nor = np.array(path), np.array(nor)                                  # (K, n, 3)
    a, d = around(path.reshape(-1, 3))
    low = (d - CROP(np.abs(a)) + .07).reshape(K, n_)                            # không phủ xuống phần cạo sát
    parts = []
    shape = np.interp(np.linspace(0, 1, K), [0, .18, .55, .82, 1], [.62, 1., .92, .55, .05])
    for i in range(n_):
        end = np.flatnonzero(low[1:, i] < 0)
        last = end[0] + 1 if len(end) else SEG
        if last < 3:
            continue
        s = np.linspace(0, last, K)
        j = np.minimum(s.astype(int), SEG - 1)
        f = (s - j)[:, None]
        q, n = path[j, i] * (1 - f) + path[j + 1, i] * f, unit(nor[j, i] * (1 - f) + nor[j + 1, i] * f)
        tan = unit(np.gradient(q, axis=0))
        side = unit(np.cross(n, tan))
        face = unit(np.cross(tan, side))
        w = shape * width * rng.uniform(.8, 1.2)
        P, N, F, u, v = [], [], [], [], []
        flip = rng.choice([-1, 1])
        for k in range(K):
            for x in (-1, 0, 1):
                P.append(q[k] + side[k] * x * w[k] + face[k] * (.22 * w[k] if x == 0 else -.20 * w[k]))
                N.append(face[k] * .55 + n[k] * .45 + side[k] * x * .55)
                u.append(.5 + x * flip * .47)
                v.append(1 - k / SEG)
        for k in range(SEG):
            for x in (0, 1):
                b = k * 3 + x
                F += [[b, b + 1, b + 4], [b, b + 4, b + 3]]
        parts.append(piece(P, N, F, strips.T[rng.integers(len(strips.T))], u, v))
    return parts


def hair(P, N, strips):
    """P, N: da đầu dày, trước khi nâng. -> danh sách mảnh, tổng dưới 6.000 tam giác"""
    hair_, top = zones(P)
    a, d = around(P)
    ear = (np.abs(a) > 60) & (np.abs(a) < 104) & (d < .17) & (np.abs(P[:, 0]) > .066)
    ok = ~ear & (d > -.9)
    scalp = Scalp(P[ok], N[ok])
    t = top[ok] * (top[ok] > .5)
    parts = locks(scalp, t, strips, .0098, .80, .072, .0088, 11) + locks(scalp, t, strips, .0150, 1.0, .085, .0070, 12, lift=.0008)
    print('tóc:', len(parts), 'lọn,', sum(len(p[3]) for p in parts), 'tam giác')
    return parts
