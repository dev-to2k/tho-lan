"""Xac thuyen go nho 6,4 m: van ghep, suon lo, mat thuyen phai mau, nghieng mot ben, nua chim trong cat. python3 wreck_boat.py"""
from kit import *
reset(); rnd = np.random.default_rng(5); L = 6.4; H = []; LO = []
def smooths(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
def pt(t, u):
    """t: 0 lai, 1 mui. u: 0 song thuyen, 1 mep man. Tra ve nua ben phai."""
    beam = .98 * (1 - max(0, (t - .45) / .55) ** 2.4) * (1 - .30 * max(0, (.35 - t) / .35) ** 1.6)
    keel = -.10 + .62 * max(0, (t - .72) / .28) ** 2.2 + .10 * max(0, (.2 - t) / .2); sheer = .78 + .55 * smooths(.5, 1, t) ** 1.3 + .12 * smooths(.35, 0, t)
    p = 2.6 - 1.2 * smooths(.45, 1, t); x = beam * (1 - (1 - u) ** p) ** (1 / 1.45)
    return V((max(x, .025), L * (t - .5) + .50 * smooths(.78, 1, t) * u ** .9, keel + (sheer - keel) * u ** 1.08))
NS = 9                                                   # so hang van moi ben
def plank(a_t, b_t, j, sd, th, drop=0.0, warp=0.0, lo=False):
    """Mot tam van tu t=a toi t=b tren hang j, uon theo vo thuyen; drop: dau van bat ra ngoai."""
    n = max(3, int((b_t - a_t) * (22 if lo else 90))); m = 1 if lo else 4; u0, u1 = (j + .03) / NS, (j + .97) / NS; g = []
    for i in range(n + 1):
        t = a_t + (b_t - a_t) * i / n; row = []
        for k in range(m + 1):
            u = u0 + (u1 - u0) * k / m; p = pt(t, u); e = pt(t, min(1, u + .03)) - pt(t, max(0, u - .03)); f = pt(min(1, t + .01), u) - pt(max(0, t - .01), u); nn = f.cross(e).normalized(); nn = nn if nn.x > 0 else -nn
            s = i / n; out = drop * s ** 2 + warp * math.sin(s * 3.1) * .02; q = p + nn * (out + .006 * math.sin(j * 2.3 + 1)); q.z -= abs(drop) * .35 * s ** 2
            row.append((q, nn))
        g.append(row)
    v = [tuple(q + nn * th / 2) for r in g for q, nn in r] + [tuple(q - nn * th / 2) for r in g for q, nn in r]; w = m + 1; N0 = (n + 1) * w; f = []
    for i in range(n):
        for k in range(m): a = i * w + k; f += [(a, a + 1, a + w + 1, a + w), (N0 + a, N0 + a + w, N0 + a + w + 1, N0 + a + 1)]
        for k in (0, m): a = i * w + k; f.append((a, a + w, N0 + a + w, N0 + a))
    for i in (0, n):
        for k in range(m): a = i * w + k; f.append((a, a + 1, N0 + a + 1, N0 + a))
    o = obj('van', [(x * sd, y, z) for x, y, z in v], f); fix_normals(o); return o
# lo thung: man trai bi vo to o giua, man phai mat vai van gan lai
def gone(t, j, sd):
    c = (.43, 5.2, .17, 3.4) if sd < 0 else (.20, 7.4, .11, 2.3); d = math.hypot((t - c[0]) / c[2], (j - c[1]) / c[3]); return d + .28 * nz((t * 9, j * .7, sd), 1, 3) < 1
SPLIT = {}
for sd in (1, -1):
    for j in range(NS):
        cuts = [.005] + sorted(rnd.choice(np.linspace(.2, .8, 13), 2, replace=False).tolist()) + [.998]
        for a, b in zip(cuts, cuts[1:]):
            ts = np.linspace(a, b, int((b - a) * 46)); run = []
            for t in list(ts) + [None]:
                if t is not None and not gone(t, j, sd): run.append(t); continue
                if len(run) > 2:
                    broke = t is not None; drop = rnd.uniform(.02, .16) if broke and rnd.random() < .7 else 0; th = .030; e = (run[0] + .0015, run[-1] - .0015, j, sd, th, drop, rnd.uniform(-1, 1))
                    H.append(plank(*e)); LO.append(plank(*e, lo=True))
                run = []
HULL = len(H)
def both(pts, r, seg=8, lo_seg=4, step=1, **k): H.append(tube(pts, r, seg, **k)); LO.append(tube(pts[::step] if (len(pts) - 1) % step == 0 else pts[::step] + [pts[-1]], (np.array(r)[::step].tolist() if hasattr(r, '__len__') else r), lo_seg, **k))
def beam(pts, w, h, step=1, along=None):
    """Thanh go chu nhat quet theo duong, ban chi tiet duoc bo canh."""
    def mk(q, bev):
        v = []
        for i, p in enumerate(q):
            d = (q[min(i + 1, len(q) - 1)] - q[max(i - 1, 0)]).normalized(); side = along - d * along.dot(d) if along else d.cross(V((0, 0, 1))); side = side.normalized() if side.length > .05 else V((0, 1, 0)); up = side.cross(d).normalized()
            v += [tuple(p + side * a * w / 2 + up * b * h / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        f = [(i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j) for i in range(len(q) - 1) for j in range(4)] + [(3, 2, 1, 0), tuple(len(v) - 4 + k for k in range(4))]
        o = obj('dam', v, f); fix_normals(o)
        if bev: mod(o, 'BEVEL', width=.008, segments=2, limit_method='ANGLE')
        return o
    pts = [V(p) for p in pts]; H.append(mk(pts, True)); q = pts[::step]; q = q if (q[-1] - pts[-1]).length < 1e-6 else q + [pts[-1]]; LO.append(mk(q, False))
# suon cong, vai cai gay
for i, t in enumerate(np.linspace(.07, .90, 13)):
    for sd in (1, -1):
        top = .99
        if gone(t, 5.5, sd): top = rnd.choice([.62, .78, .99])
        q = [pt(t, u) for u in np.linspace(.02, top, 9)]; beam([V(((p.x - .052) * sd, p.y, p.z + .035)) for p in q], .055, .050, 2, V((0, 1, 0)))
beam([V((0, pt(t, 0).y, pt(t, 0).z - .045)) for t in np.linspace(0, 1, 17)], .085, .12, 4)      # song
stem = [pt(1, u) for u in np.linspace(0, 1, 9)]; beam([V((0, p.y + .020, p.z)) for p in stem] + [V((0, stem[-1].y + .11, stem[-1].z + .24))], .085, .11, 2)      # song mui nho cao
for sd in (1, -1):                                       # thanh mep man, gay o cho thung
    a = [t for t in np.linspace(.0, .985, 45) if not gone(t, 8.6, sd)]; runs = [[]]
    for t in a:
        if runs[-1] and t - runs[-1][-1] > .03: runs.append([])
        runs[-1].append(t)
    for r_ in runs:
        if len(r_) > 2: beam([V(((pt(t, 1).x + .012) * sd, pt(t, 1).y, pt(t, 1).z + .012)) for t in r_], .075, .045, 4)
# van lai, ghe ngang, san mui
def board(x0, x1, y, z, d, th, tilt=0):
    n = 5; beam([V((x0 + (x1 - x0) * k / n, y, z + tilt * k / n - .012 * math.sin(k / n * 3.14))) for k in range(n + 1)], d, th, n)
for k in range(5):                                       # van duoi lai
    z = .02 + .165 * k; u = [u for u in np.linspace(.05, 1, 40) if pt(0, u).z >= z]
    if u and k != 3: x = pt(0, u[0]).x - .03; beam([V((-x, -L / 2 + .02, z + .06)), V((0, -L / 2 + .01, z + .065)), V((x, -L / 2 + .02, z + .06))], .032, .155)
for t, tl in ((.24, 0), (.60, -.07)): x = pt(t, .72).x - .05; board(-x, x, pt(t, .72).y, pt(t, .72).z, .24, .034, tl)
x = pt(.42, .7).x - .06; board(-.10, x, pt(.42, .7).y - .06, .12, .22, .032, .42)            # ghe gay, mot dau roi xuong day
for k in range(4): t = .80 + k * .040; x = pt(t, .86).x - .03; board(-x, x, pt(t, .86).y, pt(t, .86).z + .03, .135, .028)
both([V((.05, 1.62, -.02)), V((.06, 1.63, .55)), V((.10, 1.66, 1.02))], [.055, .052, .046], 12, 6)      # cot buom gay
WOOD = len(H)
# may ham ri giua thuyen: khoi may nho, ong xa
eng = []
for s, loc in (((.30, .46, .26), (0, -1.55, .20)), ((.20, .30, .16), (0, -1.55, .40)), ((.36, .10, .08), (0, -1.40, .10)), ((.36, .10, .08), (0, -1.72, .10))):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = C.object; o.scale = s; apply(o); LO.append(dup(o)); mod(o, 'BEVEL', width=.022, segments=3); mod(o, 'SUBSURF', levels=2, subdivision_type='SIMPLE'); eng.append(o)
wheel = [V((.0, -1.28, .30)), V((0, -1.21, .30))]
for r_, sg, dst in ((.17, 32, eng), (.17, 10, LO)): dst.append(tube(wheel, r_, sg))
pp = [V((.06, -1.66, .46)), V((.07, -1.66, .62)), V((.10, -1.72, .74)), V((.22, -1.80, .80))]; eng.append(tube(pp, .030, 10)); LO.append(tube(pp, .032, 5))
# van roi tren cat canh lo thung
LOOSE = []
def flat(c, ln, w, yaw, roll, lean):
    R = Euler((roll, lean, yaw)).to_matrix()
    for hi_ in (1, 0):
        bpy.ops.mesh.primitive_cube_add(size=1); o = C.object; o.scale = (ln, w, .030); apply(o)
        if hi_: mod(o, 'SUBSURF', levels=4, subdivision_type='SIMPLE')
        deform(o, lambda p: R @ V((p.x, p.y + .03 * math.sin(p.x * 2), p.z + .03 * math.cos(p.x * 1.7))) + V(c)); (LOOSE if hi_ else LL).append(o)
LL = []; flat((-1.72, .15, .035), 1.5, .17, .5, .05, .02); flat((-1.50, -.75, .05), 1.1, .16, -.3, -.12, .05); flat((-2.15, -.35, .03), .8, .15, 1.9, .03, .0); flat((1.55, -2.1, .04), 1.0, .16, 1.2, .1, .03)
wood = join(H, 'go'); iron = join(eng, 'may'); low = join(LO, 'low')
mod(wood, 'SUBSURF', levels=1, subdivision_type='SIMPLE')
# mau son theo toa do vo thuyen, tinh truoc khi nghieng: luu vao thuoc tinh dinh
rest = wood.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT'); rest.data.foreach_set('vector', coords(wood).ravel())
POSE = Euler((math.radians(-5.5), math.radians(-19), 0)).to_matrix(); AT = V((.0, 0, .03))
for o in (wood, iron, low): deform(o, lambda p: POSE @ p + AT)
loose = join(LOOSE, 'roi'); ra = loose.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT'); a = coords(loose).copy(); a[:, 2] += -9; ra.data.foreach_set('vector', a.ravel())
wood = join([loose, wood], 'go'); low = join(LL + [low], 'low'); rough_up(wood, .010, 3.2, 1, 3)
def mat_wood():
    m = mat('go'); n = K(m); co = n.co(); rs = n.n('Attribute', attribute_name='rest').outputs[1]; x, y, z = n.xyz(rs)
    st = n.scaled(rs, (16, 1.1, 16)); g = n.noise(1.6, st, 7, .62, 1); g2 = n.noise(5.5, st, 6, .7, 2); blot = n.noise(1.6, rs, 6, .6, 3)
    c = n.mix((.190, .135, .085), (.400, .310, .205), n.ss(.34, .66, g)); c = n.mix(c, (.075, .052, .035), n.mul(n.ss(.56, .70, g2), .8)); c = n.mix(c, (.48, .42, .32), n.mul(n.ss(.52, .70, blot), .55))
    # lop son cu: xanh duoi, do o hai hang tren; con lai tung mang
    ax = n.math('ABSOLUTE', x); sheer = n.add(.78, n.mul(n.ss(0, 3.2, y), .50)); top = n.sub(z, sheer); ch = n.add(n.noise(3.2, rs, 7, .68, 5), n.mul(n.sub(g, .5), .30)); out = n.ss(.02, .05, n.sub(ax, .30))
    paint = n.mix((.060, .215, .330), (.420, .110, .065), n.ss(-.215, -.205, top)); paint = n.mix(paint, (.58, .55, .46), n.mul(n.ss(-.235, -.228, top), n.ss(-.195, -.202, top)))
    keep = n.mul(n.mul(n.ss(.455, .52, ch), n.ss(.10, .30, z)), n.ss(-5, -4, z))
    # mat thuyen: bau duc trang, trong den, vien do
    ey, ez = n.sub(y, 2.42), n.sub(z, 1.02); rot = n.add(n.mul(ez, .97), n.mul(ey, -.24)); along = n.add(n.mul(ey, .97), n.mul(ez, .24))
    def oval(a, b, off=0.): q = n.add(n.math('POWER', n.math('ABSOLUTE', n.mul(n.sub(along, off), 1 / a)), 2.), n.math('POWER', n.math('ABSOLUTE', n.mul(rot, 1 / b)), 2.)); return n.ss(1.06, .94, q)
    eye = n.mix(paint, (.34, .06, .04), oval(.285, .155)); eye = n.mix(eye, (.62, .59, .50), oval(.255, .128)); eye = n.mix(eye, (.016, .015, .018), oval(.098, .098, .03)); eye = n.mix(eye, (.62, .59, .5), oval(.026, .026, .065))
    side = n.math('GREATER_THAN', ax, .03); keep2 = n.math('MAXIMUM', keep, n.mul(oval(.285, .155), n.ss(.33, .40, ch))); c = n.mix(c, eye, n.mul(n.mul(keep2, side), .92))
    grow(m, c, co, 1.25, 7, .62, .88, n.add(n.mul(g, 1.5), n.mul(keep, .25)), .62, (.150, .150, .080)); return m
put(wood, mat_wood())
m = mat('sat'); n = K(m); co = n.co(); a_ = n.noise(7, co, 7, .65, 1); c = n.mix((.120, .055, .030), (.27, .115, .050), n.ss(.36, .62, a_)); c = n.mix(c, (.050, .035, .028), n.ss(.52, .68, n.noise(19, co, 6, .7, 2))); grow(m, c, co, .6, 3, .7, .9, a_, .75); rough_up(iron, .02, 8, 4); put(iron, m)
bn = put(barnacles(wood, 1500, .020, 4, lambda p, q: (.3 + .7 * (abs(q.z) < .6)) * (p.z > .05)), mat_barnacle(1, .45))
print('tris low', tris(low), 'hi', tris(wood), flush=True)
if NHAP: low.hide_render = True
else: L_ = build('wreck_boat', [wood, iron, bn], low, 2048, ext=.035, angle=50, margin=.0012, lods=(.35, .12), nsize=1024, osize=512); export(L_, 'wreck_boat.glb', 52); [setattr(o, 'hide_render', True) for o in L_[1:]]
pics('wreck_boat', [((-4.6, 4.4, 2.3), (-.1, .3, .45), 30), ((4.3, 4.6, 1.5), (.3, .8, .55), 32), ((-3.2, -.6, 1.3), (.3, -.3, .3), 26), ((1.6, 5.6, .8), (.35, 2.3, 1.0), 40)], samples=24)
if not NHAP: report('wreck_boat.glb')
