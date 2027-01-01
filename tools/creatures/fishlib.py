"""Khung dựng cá tĩnh: dài 1.0, mũi hướng +Z, tâm thân ở gốc. Mỗi loài là một dict, xem more_fish.py.

Phần vảy, nắp mang, mắt, vây theo cách của fish.py; tách ra để thêm loài chỉ cần thêm số liệu.
"""
from critlib import *
H = hexc


def curve(*points):
    """Đường cong mượt qua các điểm, tham số 0..1"""
    a = np.array(points, float); t = np.linspace(0, 1, len(a))
    if len(a) < 3: return lambda s: np.stack([np.interp(s, t, a[:, k]) for k in range(3)], -1)
    f = PchipInterpolator(t, a, axis=0); return lambda s: f(s)


def spiny(tip, count, amount, until=.62):
    """Mép vây răng cưa theo tia gai"""
    return lambda s: tip(s) - np.stack([0 * s, amount * sstep(until, until - .12, s) * np.abs(np.mod(s * count + .5, 1) - .5) * 2, 0 * s], -1)


class Fish:
    def __init__(s, name, spec):
        s.C = Creature(name); s.C.static = True; s.spec = spec; B = np.array(spec['body'], float)
        if spec.get('dense'):
            t = np.linspace(0, 1, len(B)); B = PchipInterpolator(t, B, axis=0)(np.sort(np.concatenate([t, (t[1:-1] + t[2:]) / 2])))
        s.zmin = B[-1, 0]; s.I = [PchipInterpolator(-B[:, 0], B[:, k]) for k in range(5)]; s.power = spec.get('power', 1.9)
        base = loft([(0, 0, z, a, t, b) for z, a, t, b, y in B], n=s.power, nb=s.power); cy = s.I[4]
        def half(U, W):
            P = base(U, W * .5); P[..., 0] = np.abs(P[..., 0]); P[..., 1] += cy(-P[..., 2]); return P
        half.length = base.length; half.circ = base.circ / 2; half.uu = base.uu; s.half = half
        s._eye(); s.C.add('body', half, 0, spec.get('around', 12), wrap=False, mirror=True, shade=s._skin, ulist=half.uu); s._eyeball(); spec['fins'](s); s._paired()

    def _z(s, z): return -np.clip(z, s.zmin, .5)
    def width(s, z): return s.I[1](s._z(z))
    def top(s, z): return s.I[2](s._z(z)) + s.I[4](s._z(z))
    def bottom(s, z): return s.I[4](s._z(z)) - s.I[3](s._z(z))
    def along(s, edge, z0, z1, d=0.):
        """Đường chân vây bám theo lưng (edge=top) hoặc bụng (edge=bottom)"""
        return lambda t: np.stack([0 * t, edge(z0 + (z1 - z0) * t) + d, z0 + (z1 - z0) * t], -1)

    def _eye(s):
        ez, ey, er = s.spec['eye']; U, W = np.meshgrid(np.linspace(.005, .6, 700), np.linspace(.1, .99, 300), indexing='ij'); q = s.half(U, W)
        i, j = np.unravel_index(((q[..., 2] - ez) ** 2 + (q[..., 1] - ey) ** 2).argmin(), U.shape); i = max(i, 2)
        n = np.cross(q[i + 2, j] - q[i - 2, j], q[i, j + 2] - q[i, j - 2]); s.look = unit(n * np.sign(n[0])); s.eyec = q[i, j] - s.look * er * .18

    def _eyeball(s):
        er = s.spec['eye'][2]; c, d = s.eyec, s.look; iris = H(s.spec.get('iris', '8d9488'))
        f = loft([(*(c + d * er * .62 * (a - .45)), er * b) for a, b in ((0., 1.06), (.28, 1.), (.52, .84), (.70, .60), (.80, .32), (.83, .02))])
        def shade(u, v, P, N):
            r = np.linalg.norm(P - c - d * ((P - c) @ d)[..., None], axis=-1) / er; n = fbm(P, 400, 3, 1)
            k = mix(H('060708'), iris * (.6 + .7 * n)[..., None], sstep(.56, .62, r)); k = mix(k, H('c9ae5a'), gauss(r - .64, .035) * .55)
            k = mix(k, k * .35, sstep(0, .5, (P - c)[..., 1] / er) * .7); return 0 * u, mix(k, H('15181a'), sstep(.74, .9, r)), .08 + 0 * u
        s.C.add('eye', f, 0, 10, mirror=True, shade=shade, res=1.6, ulist=f.uu)

    def _scales(s, z, v):
        sz, rows = s.spec['scale'], s.spec['rows']; a = -z / sz + 200; b = v * rows; best = np.full(z.shape, 1e9); hgt, rid, ed = (np.zeros(z.shape) for _ in range(3))
        for j in (-1, 0, 1):
            r = np.round(b) + j; off = .5 * np.mod(r, 2)
            for k in (0, -1, 1):
                cx = np.round(a - off) + k + off; dx, dy = a - cx, (b - r) * .78; d = np.hypot(dx, dy); ok = (d < .82) & (cx < best)
                best = np.where(ok, cx, best); hgt = np.where(ok, (dx + .82) / 1.64, hgt); ed = np.where(ok, sstep(.62, .82, d), ed); rid = np.where(ok, np.mod(np.sin(cx * 12.9898 + r * 78.233) * 43758.5453, 1), rid)
        return hgt, rid, ed

    def _skin(s, u, v, P, N):
        sp = s.spec; z, y = P[..., 2], P[..., 1]; ez, ey, er = sp['eye']; n, n2 = fbm(P, 9, 4, 1), fbm(P, 40, 4, 2); h, rid, ed = s._scales(z, v); mid = s.I[4](s._z(z))
        rel = (y - mid) / np.maximum(np.where(y > mid, s.top(z) - mid, mid - s.bottom(z)), 1e-4); o = z - (sp['gill'] + .030 * ((y + .01) / .09) ** 2 * sp.get('gillbow', 1))
        head = sstep(-.006, .010, o); r_e = np.hypot(z - ez, y - ey); relief = ((1 - head) + head * (.55 - .35 * sstep(.05, .12, o))) * sstep(0, .1, v) * sstep(er * 1.15, er * 1.5, r_e) * (1 - .9 * sstep(.455, .47, z)) * sp.get('relief', 1)
        m0, m1, my = sp['mouth']; slope = sp.get('mouthslope', .18); mouth = gauss(y - (my - (m0 - z) * slope), sp.get('mouthw', .0024)) * sstep(m1 - .004, m1 + .004, z)
        gill = gauss(np.minimum(o, 0), .010) * (o < 0) * sstep(1, .7, np.abs(rel)); pre = gauss(o - .052, .003) * sstep(.9, .5, np.abs(rel)); socket = gauss(r_e - er * 1.12, er * .16); nos = gauss(np.hypot(z - ez - er * 2., y - ey - er * .45), er * .17)
        line = sp['line'](z); lat = gauss(rel - line, .020) * (1 - head)
        disp = relief * (h - .5) * sp['scale'] * .10 + sstep(0, .004, o) * .0035 * sstep(1, .75, np.abs(rel)) - pre * .0012 - mouth * .004 - nos * .003 - socket * .0012 + (n2 - .5) * .0012 + lat * .0008
        c = sp['color'](s, dict(z=z, y=y, rel=rel, n=n, n2=n2, head=head, o=o, P=P, r_e=r_e, er=er, rid=rid, h=h, lat=lat)); shine = sp.get('shine', .08)
        c = c * (.82 + .28 * (fbm(P, 7, 3, 23) - .5))[..., None] * (1 + relief * 1.8 * shine * (rid - .5) + relief * (h - .5) * .22 - relief * ed * .22)[..., None] * (.88 + .24 * n2)[..., None]
        c = c + (relief * shine * .25)[..., None] * np.stack([np.sin(rid * 20 + k) for k in (0, 2, 4)], -1); c = mix(c, c * .35, np.clip(gill * .75 + pre * .3 + mouth * .85 + nos + socket * .45, 0, 1))
        return disp, c, sp.get('rough', .36) + .16 * (n2 - .5) + .12 * ed * relief

    def fin(s, name, root, tip, nu, nv, color, rays=18, thick=.0045, normal=(1, 0, 0), paired=False, res=1., bulge=None):
        """color(u, v, P, n): u từ chân tới mép vây, v dọc theo các tia"""
        nrm = unit(V(*normal))
        def sheet(sd):
            def f(U, W):
                a, b = root(W), tip(W); p = a + (b - a) * U[..., None]
                if bulge is not None: p = p + bulge(U, W)
                return p + nrm * (sd * (thick * (1 - U) ** .8 * np.sqrt(np.clip(4 * W * (1 - W), 0, 1)) + .0003))[..., None]
            t = np.linspace(0, 1, 60); span = lambda q: np.linalg.norm(np.diff(q(t), axis=0), axis=1).sum(); f.length = np.linalg.norm(tip(t) - root(t), axis=1).max(); f.circ = max(span(tip), span(root)) * .8; return f
        def shade(u, v, P, N):
            n = fbm(P, 50, 3, 3); fr = v * rays; ray = sstep(.55, .9, 1 - np.abs(np.mod(fr, 1) - .5) * 1.8); branch = sstep(.35, .7, u) * (.5 + .5 * np.cos(fr * 8 * np.pi)) * .5
            c = color(u, v, P, n); k = np.clip(ray + branch, 0, 1); c = mix(c * .8, c * 1.08, k); return k * .0016 * (1 - .6 * u), c * (.85 + .3 * n)[..., None], .5 + 0 * u
        for sd in ((1, -1) if paired else (1,)):
            f = sheet(sd); e = 1e-3; U, W = np.array([.5]), np.array([.5]); n = np.cross(f(U + e, W) - f(U - e, W), f(U, W + e) - f(U, W - e))[0]
            s.C.add(f'{name}{sd}', f, nu, nv, wrap=False, mirror=True, uvkey=name, shade=shade, res=res, flip=float(np.sign(n @ nrm) * sd))

    def _paired(s):
        sp = s.spec; pz, py, size, wide = sp['pectoral']; root = V(s.width(pz) * .93, py, pz); out = V(.55, -.28, -1.) * size; nrm = V(.85, .25, .45); dn = unit(np.cross(nrm, out)); tone = sp['fincolor']
        tip = lambda t: root + out * (1 - .55 * np.abs(2 * t - 1) ** 2.2 - .12 * t)[..., None] + dn * ((t * 2 - 1) * wide * (1.25 - .25 * np.abs(2 * t - 1)))[..., None]
        s.fin('pect', lambda t: root + dn * ((t * 2 - 1) * .011)[..., None], tip, 4, 8, tone, 14, .0018, nrm, True, bulge=lambda U, W: V(.02, 0, 0) * (np.sin(np.pi * U) * U)[..., None])
        vz, size = sp['pelvic']; root2 = V(.02, s.bottom(vz) + .016, vz); out2 = V(.22, -.62, -.80) * size; nrm2 = V(.95, .1, .2); dn2 = unit(np.cross(nrm2, out2))
        s.fin('pelv', lambda t: root2 + dn2 * ((t * 2 - 1) * .011)[..., None], lambda t: root2 + out2 * (1 - .5 * t)[..., None] + dn2 * ((t * 2 - 1) * .030)[..., None], 3, 6, tone, 7, .003, nrm2, True)
