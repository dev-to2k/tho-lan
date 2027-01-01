"""Tóc: vuốt ngược mềm, hai bên cạo sát. Khối đặc, không có ảnh trong suốt. Tham số lấy từ mục "toc" của mh/nguoi/<tên>.json.

Toạ độ tóc tính bằng dm theo tâm mắt: x ngang, d lên trên mắt, góc quanh đầu 0 = trước mặt, 180 = gáy.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import body as B
from bakelib import fbm, ss

EYE, unit = B.J_EYE, B.unit
AXIS = EYE[2] - .0904                                    # trục đứng giữa đầu (z, mét)


def around(P):
    """-> góc quanh đầu (độ), độ cao so với mắt (dm)"""
    return np.degrees(np.arctan2(P[:, 0], P[:, 2] - AXIS)), (P[:, 1] - EYE[1]) * 10


def crop(a, toc):
    """Mép trên phần cạo sát theo góc"""
    return PchipInterpolator(*toc['cao_sat'])(np.abs(a))


def margins(P, toc):
    """-> đã vào trong chân tóc bao xa, đã lên trên mép cắt bao xa (dm)"""
    a, d = around(P)
    return d - PchipInterpolator(*toc['chan'])(np.abs(a)) - .016 * np.sin(a * .31) - .05 * (fbm(P * 90, 3) - .5), d - crop(a, toc)


def zones(P, toc):
    """-> phần có tóc, phần tóc dài, độ nâng của khối nền; 0 tới 1"""
    over, side = margins(P, toc)
    hair = ss(-.02, .07, over)
    return hair, ss(.0, .06, over) * ss(-.03, .03, side), ss(.02, .48, over) * ss(-.03, .42, side)


def piece(P, N, F, t4, u, v):
    """Ghép thành bộ (P, N, UV, F, W, extra) với uv nằm trong một ô lọn tóc t4"""
    u, v = np.asarray(u)[:, None], np.asarray(v)[:, None]
    UV = (t4[0] * (1 - u) + t4[1] * u) * (1 - v) + (t4[3] * (1 - u) + t4[2] * u) * v
    P, N, F = np.asarray(P, float), unit(np.asarray(N, float)), np.asarray(F)
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = (n * N[F].mean(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]
    return P, N, UV, F, B.head_only(len(P)), True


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
    return .0045 + .0035 * top + .0112 * front ** 1.3 * ss(.050, .026, np.abs(P[:, 0]))


def flow(P):
    """Hướng chải: từ trán ra sau, hơi toả sang hai bên, xuôi xuống ở gáy"""
    x, back = P[:, 0], ss(.02, -.07, P[:, 2] - AXIS)
    return unit(np.stack([x * (4 + 9 * back) - .10 * (1 - back), -.05 - 1.3 * back, -np.ones(len(x))], 1))


def poisson(points, weight, radius, rng, tries):
    out = []
    for q in points[rng.choice(len(points), tries, p=weight / weight.sum())]:
        if not out or np.linalg.norm(np.array(out) - q, axis=1).min() > radius:
            out.append(q)
    return np.array(out)


def locks(toc, scalp, top, strips, radius, layer, length, width, seed, SEG=6, lift=0., tries=6000, hairline=False):
    """Một lớp lọn: mỗi lọn là dải cong 3 đỉnh ngang, chân rộng, ngọn thuôn, nằm xuôi theo tóc."""
    rng = np.random.default_rng(seed)
    a, d = around(scalp.P)
    edge = (top > .05) & (top < .6) & (np.abs(a) < 62)                          # hàng chân tóc trước trán dày hơn
    p = poisson(scalp.P, top * (top > .5) + 1e-9, radius, rng, tries)
    if hairline:
        q = poisson(scalp.P, edge + 1e-9, radius * .62, rng, 1500)
        p = np.concatenate([q, p[cKDTree(q).query(p)[0] > radius * .7]])
    n_, K = len(p), SEG + 1
    front = np.clip((p[:, 2] - AXIS) / .08, 0, 1)
    L = length * rng.uniform(.82, 1.12, n_) * (.78 + .30 * front)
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
        goal = np.maximum(H * min(1, (t / .30)) ** .7 * (1 - .45 * max(0, t - .5) / .5), volume(p) * layer * .70 * min(1, t / .3))
        rise = np.clip((goal - h) / (L / SEG), -1.3, 1.5)
        d = unit(d + n * rise[:, None])
        if prev is not None:
            d = unit(d + prev * .35)
        prev = d
        p = p + d * (L / SEG)[:, None]
        h, n = scalp.near(p)
        p = p + n * np.clip(.0015 - h, 0, None)[:, None]
        path.append(p)
        nor.append(n)
    path, nor = np.array(path), np.array(nor)                                  # (K, n, 3)
    a, d = around(path.reshape(-1, 3))
    low = (d - crop(a, toc) + .07).reshape(K, n_)                            # không phủ xuống phần cạo sát
    parts = []
    shape = np.interp(np.linspace(0, 1, K), [0, .18, .55, .82, 1], [.30, 1., .95, .60, .05])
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
                N.append(face[k] * .45 + n[k] * .55 + side[k] * x * .38)
                u.append(.5 + x * flip * .47)
                v.append(1 - k / SEG)
        for k in range(SEG):
            for x in (0, 1):
                b = k * 3 + x
                F += [[b, b + 1, b + 4], [b, b + 4, b + 3]]
        parts.append(piece(P, N, F, strips.T[rng.integers(len(strips.T))], u, v))
    return parts


def hair(P, N, strips, toc):
    """P, N: da đầu dày, trước khi nâng. -> danh sách mảnh, tổng dưới 6.000 tam giác"""
    _, top, _ = zones(P, toc)
    a, d = around(P)
    ear = (np.abs(a) > 60) & (np.abs(a) < 104) & (d < .17) & (np.abs(P[:, 0]) > .066)
    ok = ~ear & (d > -.9)
    scalp = Scalp(P[ok], N[ok])
    parts = locks(toc, scalp, top[ok], strips, .0155, .85, .098, .0120, 11, hairline=True) + locks(toc, scalp, top[ok], strips, .0205, 1.05, .115, .0070, 12, lift=.0012)
    print('tóc:', len(parts), 'lọn,', sum(len(p[3]) for p in parts), 'tam giác')
    return parts
