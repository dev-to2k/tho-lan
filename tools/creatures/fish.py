"""Static (no skeleton) fish, length 1.0, nose +Z. python3 fish.py fish_a|fish_b|grouper [tex]"""
import sys, numpy as np
from critlib import *
NAME = sys.argv[1]; SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 512
C = Creature(NAME); C.static = True
H = hexc
# body: z, half width, top, bottom, centre y
D = dict(
 fish_a=dict(body=[(.5, .0008, .001, .001, -.006), (.497, .006, .007, .006, -.005), (.48, .017, .021, .018, -.002), (.45, .030, .042, .036, 0), (.40, .045, .068, .060, 0), (.34, .056, .089, .081, 0), (.26, .065, .106, .099, 0), (.16, .068, .115, .110, 0),
    (.06, .066, .114, .110, 0), (-.04, .058, .104, .099, 0), (-.13, .046, .085, .080, 0), (-.21, .032, .061, .056, 0), (-.27, .0205, .041, .037, 0), (-.315, .0145, .031, .028, 0), (-.35, .0125, .030, .028, 0), (-.375, .005, .029, .027, 0), (-.385, .001, .02, .02, 0)],
    eye=(.425, .016, .0165), rows=46, sz=.0155, op=.315, mouth=(.5, .442, -.012)),
 fish_b=dict(body=[(.5, .0008, .001, .001, -.02), (.497, .008, .009, .008, -.019), (.48, .021, .030, .026, -.014), (.45, .037, .064, .052, -.006), (.40, .055, .112, .094, 0), (.34, .068, .158, .136, 0), (.26, .078, .202, .180, 0), (.17, .081, .226, .208, 0),
    (.07, .078, .230, .215, 0), (-.03, .068, .208, .197, 0), (-.12, .052, .162, .154, 0), (-.19, .036, .112, .106, 0), (-.235, .024, .078, .074, 0), (-.27, .0165, .064, .061, 0), (-.30, .013, .062, .059, 0), (-.325, .005, .059, .056, 0), (-.335, .001, .045, .045, 0)],
    eye=(.415, .035, .021), rows=34, sz=.026, op=.285, mouth=(.5, .46, -.026)),
 grouper=dict(body=[(.5, .002, .002, .002, -.030), (.497, .016, .010, .012, -.030), (.485, .034, .025, .030, -.026), (.46, .052, .046, .054, -.018), (.42, .070, .074, .082, -.008), (.37, .084, .099, .106, 0), (.30, .095, .124, .127, 0), (.22, .100, .142, .140, 0), (.13, .097, .150, .143, 0),
    (.04, .089, .146, .135, 0), (-.05, .076, .132, .120, 0), (-.13, .060, .111, .100, 0), (-.20, .044, .088, .079, 0), (-.26, .031, .068, .062, 0), (-.305, .022, .058, .054, 0), (-.335, .018, .056, .052, 0), (-.355, .007, .053, .050, 0), (-.365, .001, .04, .04, 0)],
    eye=(.385, .048, .0165), rows=74, sz=.0125, op=.235, mouth=(.5, .405, -.034)))[NAME]
B = np.array(D['body']); gro = NAME == 'grouper'
if gro:  # denser rings for the big fish
    t = np.linspace(0, 1, len(B)); t2 = np.sort(np.concatenate([t, (t[1:-1] + t[2:]) / 2])); B = PchipInterpolator(t, B, axis=0)(t2)
zs = B[:, 0]; body0 = loft([(0, 0, z, a, t, b) for z, a, t, b, y in B], n=1.9 if not gro else 2.1, nb=1.9 if not gro else 2.15)
cy = PchipInterpolator(-zs, B[:, 4]); I = [PchipInterpolator(-zs, B[:, k]) for k in range(5)]
hw = lambda z: I[1](-np.clip(z, zs[-1], .5)); top = lambda z: I[2](-np.clip(z, zs[-1], .5)) + I[4](-np.clip(z, zs[-1], .5)); bot = lambda z: -I[3](-np.clip(z, zs[-1], .5)) + I[4](-np.clip(z, zs[-1], .5))
def half(U, W):  # v 0..1 = belly -> back on the +X side
    P = body0(U, W * .5); P[..., 0] = np.abs(P[..., 0]); P[..., 1] += cy(-P[..., 2]); return P
half.length = body0.length; half.circ = body0.circ / 2; half.uu = body0.uu
ez, ey, er = D['eye']
def eye_x(z, y):
    c = I[4](-z); t = (y - c) / (top(z) - c if y > c else c - bot(z)); return hw(z) * (1 - abs(t) ** 1.9) ** (1 / 1.9)
_U, _W = np.meshgrid(np.linspace(.005, .6, 700), np.linspace(.1, .99, 300), indexing='ij'); _q = half(_U, _W); _i = np.unravel_index(((_q[..., 2] - ez) ** 2 + (_q[..., 1] - ey) ** 2).argmin(), _U.shape)
_n = np.cross(_q[_i[0] + 2, _i[1]] - _q[_i[0] - 2, _i[1]], _q[_i[0], _i[1] + 2] - _q[_i[0], _i[1] - 2]); fwd = unit(_n * np.sign(_n[0])); EC = _q[_i] - fwd * er * (.18 if not gro else -.06)
def scales(z, v):
    """overlapping scale field: height 0..1, per-scale random, edge mask"""
    a = -z / D['sz'] + 200; b = v * D['rows']; best = np.full(z.shape, 1e9); hgt = np.zeros(z.shape); rid = np.zeros(z.shape); ed = np.zeros(z.shape)
    for j in (-1, 0, 1):
        r = np.round(b) + j; off = .5 * np.mod(r, 2)
        for k in (0, -1, 1):
            cx = np.round(a - off) + k + off; dx, dy = a - cx, (b - r) * .78; d = np.hypot(dx, dy); ok = (d < .82) & (cx < best)
            best = np.where(ok, cx, best); hgt = np.where(ok, (dx + .82) / 1.64, hgt); ed = np.where(ok, sstep(.62, .82, d), ed); rid = np.where(ok, np.mod(np.sin(cx * 12.9898 + r * 78.233) * 43758.5453, 1), rid)
    return hgt, rid, ed
def opercle(z, y): return z - (D['op'] + .030 * ((y + .01) / .09) ** 2 * (1 if not gro else .7))  # signed distance to gill edge
def body_shade(u, v, P, N):
    z, y = P[..., 2], P[..., 1]; n = fbm(P, 9, 4, 1); n2 = fbm(P, 40, 4, 2); h, rid, ed = scales(z, v); o = opercle(z, y); mid_ = sstep(.02, .12, v) * sstep(.99, .93, v)
    head = sstep(-.006, .010, o); cheek = head * sstep(.03, .07, o); sm = (1 - head) + head * (.55 - .35 * sstep(.05, .12, o)); sm = sm * sstep(.0, .1, v) * sstep(er * 1.15, er * 1.5, np.hypot(z - ez, y - ey)) * (1 - .9 * sstep(.455, .47, z))
    mz0, mz1, my = D['mouth']; mouth = gauss(y - (my - (mz0 - z) * (.18 if not gro else .22)), .0022 if not gro else .0042) * sstep(mz1 - .004, mz1 + .004, z); rel = (y - I[4](-z)) / np.where(y > I[4](-z), top(z) - I[4](-z), I[4](-z) - bot(z))
    amp = D['sz'] * .10; gill = gauss(np.minimum(o, 0), .010) * (o < 0) * sstep(1, .7, np.abs(rel)); gedge = sstep(.0, .004, o) * .0035 * sstep(1, .75, np.abs(rel))
    pre = gauss(o - .052, .003) * sstep(.9, .5, np.abs(rel)); lat = gauss(rel - (.42 - .30 * sstep(.3, -.25, z)), .022) * (1 - head)
    r_e = np.hypot(z - ez, y - ey); socket = gauss(r_e - er * 1.12, er * .16); nos = gauss(np.hypot(z - ez - er * 2.0, y - ey - er * .45), er * .17)
    disp = sm * (h - .5) * amp + gedge - pre * .0012 - mouth * (.0030 if not gro else .0075) - nos * .003 - socket * .0012 + (n2 - .5) * .0012 + lat * .0006
    if NAME == 'fish_a':  # yellowtail fusilier
        c = mix(H('cfd8d8'), H('7fa0b0'), sstep(-.45, .25, rel)); c = mix(c, H('2f6a8c'), sstep(.10, .5, rel)); c = mix(c, H('163c58'), sstep(.55, .95, rel)); c = mix(c, H('e6ddd6'), sstep(-.35, -.8, rel))
        yl = sstep(.06, .12, rel - .34 + .55 * sstep(.25, -.30, z) + .02 * (n - .5)) * sstep(.28, .12, z); c = mix(c, H('cf9412'), yl * .92); c = mix(c, H('c08a12'), sstep(-.24, -.30, z) * .95)
        st = gauss(rel - .16, .035) * sstep(.33, .2, z) * sstep(-.28, -.1, z); c = mix(c, H('27567c'), st * .35); c = mix(c, H('3d6076'), head * sstep(-.1, .4, rel) * .5); ir = .10
    elif NAME == 'fish_b':  # sergeant
        c = mix(H('cdd3c8'), H('93a7a2'), sstep(-.3, .4, rel)); c = mix(c, H('b89f24'), sstep(.30, .75, rel + .12 * (n - .5)) * sstep(-.28, -.1, z) * .9); c = mix(c, H('8a9a8c'), sstep(.8, 1, rel) * .6)
        for zc, w in ((.255, .026), (.135, .029), (.015, .029), (-.100, .026), (-.215, .022)): c = mix(c, H('10161c'), sstep(w, w - .010, np.abs(z - zc - .03 * (rel - .2) * np.sign(zc + .3) + .012 * (n2 - .5))) * sstep(-1.02, -.55, rel + .25 * (n - .5)) * .97)
        c = mix(c, H('47545a'), head * cheek * sstep(-.2, .6, rel) * .75); ir = .08
    else:  # brown-marbled grouper
        bl = sstep(.50, .62, fbm(P * V(1, 1, .8), 13, 4, 4)); c = mix(H('a48c66'), H('4a3524'), bl * .85); c = mix(c, H('cdbb96'), sstep(-.2, -.95, rel) * .75); c = mix(c, H('5c4630'), sstep(.5, 1, rel) * .5)
        for zc in (.17, .02, -.12, -.25): c = mix(c, H('32241a'), gauss(z - zc - .03 * rel, .034) * sstep(-.5, .3, rel + .8 * (n - .5)) * .6)
        d, _ = cells(P, GS); c = mix(c, H('2c1b10'), sstep(.0052, .0034, d + .002 * (n2 - .5)) * .85); d2, _ = cells(P, GS2); c = mix(c, H('e6dabc'), sstep(.007, .004, d2) * .35)
        for a in (-.55, .05, .6): q = (z - ez) * np.sin(a) - (y - ey) * np.cos(a) ; c = mix(c, H('33211a'), gauss(q, .004) * sstep(er * 1.1, er * 1.6, r_e) * sstep(.12, .07, r_e) * .5)
        ir = .05
    hp = head * (1 - sstep(.50, .62, fbm(P, 150, 2, 14))); c = c * (1 - .16 * head * sstep(.35, .7, fbm(P, 22, 4, 15)) - .10 * hp)[..., None]; c = mix(c, c * .62, head * sstep(.15, .9, rel) * .75)
    ang_ = np.arctan2(y - ey + .03, z - D['op'] - .06); c = c * (1 - .10 * head * (1 - cheek) * sstep(.2, 1, np.cos(ang_ * 34)))[..., None]; c = mix(c, H('a8a894'), head * sstep(.2, -.5, rel) * sstep(.5, .7, fbm(P, 30, 3, 19)) * .35)
    lip = gauss(y - (my - (mz0 - z) * .2), .010) * sstep(mz1, mz1 + .02, z); c = mix(c, c * .72 + np.array([.02, 0, 0]), lip * .8); c = c * (.80 + .30 * (fbm(P, 7, 3, 23) - .5))[..., None]
    c = c * (1 + sm * (.9 * ir * 2 * (rid - .5)) + sm * (h - .5) * .22 - sm * ed * (.26 if not gro else .18))[..., None] * (.88 + .24 * n2)[..., None]
    c = c + sm[..., None] * ir * np.stack([np.sin(rid * 20), np.sin(rid * 20 + 2), np.sin(rid * 20 + 4)], -1) * .25
    c = mix(c, c * .35, np.clip(gill * .75 + pre * .35 + mouth * .8 + nos + socket * .45, 0, 1)); c = mix(c, c * .72, lat * .5 * (np.mod(z / D['sz'], 1) > .35))
    return disp, c, (.30 if not gro else .48) + .16 * (n2 - .5) + .12 * ed * sm
if gro:
    U, W = np.meshgrid(np.linspace(.01, .99, 300), np.linspace(0, 1, 120), indexing='ij'); q = half(U, W).reshape(-1, 3); r = np.random.default_rng(3); q = q[r.permutation(len(q))]
    def thin(q, n, m):
        o = []
        for p in q:
            if not o or ((np.array(o) - p) ** 2).sum(1).min() > m * m: o.append(p)
            if len(o) >= n: break
        return np.array(o)
    GS = thin(q, 620, .0125); GS2 = thin(q[::-1], 70, .035)
C.add('body', half, 0, 12 if not gro else 20, wrap=False, mirror=True, shade=body_shade, res=1.0, **dict(ulist=half.uu))
# eye
ek = [(0., 1.06), (.28, 1.0), (.52, .84), (.70, .60), (.80, .32), (.83, .02)]
e = loft([(*(EC + fwd * er * .62 * (a - .45)), er * b) for a, b in ek])
def eye_shade(u, v, P, N):
    r = np.linalg.norm(P - EC - fwd * ((P - EC) @ fwd)[..., None], axis=-1) / er; n = fbm(P, 400, 3, 1); ir = {'fish_a': H('8d9488'), 'fish_b': H('807a62'), 'grouper': H('8a5a26')}[NAME]
    c = mix(H('060708'), ir * (.6 + .7 * n)[..., None], sstep(.56, .62, r)); c = mix(c, H('c9ae5a'), gauss(r - .64, .035) * .55); c = mix(c, c * .35, sstep(.0, .5, ((P - EC)[..., 1]) / er) * .7); c = mix(c, H('15181a'), sstep(.74, .90, r)); return 0 * u, c, .08 + 0 * u
C.add('eye', e, 0, 10 if not gro else 14, mirror=True, shade=eye_shade, res=1.6, **dict(ulist=e.uu))
# ---------- fins: thin double sheets ----------
def fin(name, A, Bf, nu, nv, col, mid=True, normal=V(1, 0, 0), thick=.0045, rays=22, res=1., spiny=0, curve=None):
    """A(s), Bf(s): base and tip curves; s across rays. mid-line fins mirror across X, paired fins get two sheets each side."""
    nrm = unit(np.asarray(normal, float))
    def mk(sd):
        def f(U, W):
            a, b = A(W), Bf(W); p = a + (b - a) * U[..., None]
            if curve is not None: p = p + curve(U, W)
            return p + nrm * (sd * (thick * (1 - U) ** .8 * np.sqrt(np.clip(4 * W * (1 - W), 0, 1)) + .0003))[..., None]
        s = np.linspace(0, 1, 60); f.length = np.linalg.norm(Bf(s) - A(s), axis=1).max(); f.circ = max(np.linalg.norm(np.diff(Bf(s), axis=0), axis=1).sum(), np.linalg.norm(np.diff(A(s), axis=0), axis=1).sum()) * .8; return f
    def sh(u, v, P, N):
        n = fbm(P, 50, 3, 3); fr = v * rays; r = np.abs(np.mod(fr, 1) - .5) * 2; ray = sstep(.55, .9, 1 - r * .9); br = sstep(.35, .7, u) * (.5 + .5 * np.cos(fr * 2 * np.pi * 4)) * .5
        c = col(u, v, P, n); k = np.clip(ray + br, 0, 1); c = mix(c * .80, c * 1.08, k); seg_ = .5 + .5 * np.cos(u * 190); return k * .0016 * (1 - .6 * u) + seg_ * k * .0003, c * (.85 + .3 * n)[..., None], .5 + 0 * u
    for sd in ((1,) if mid else (1, -1)):
        f = mk(sd); e = 1e-3; U, W = np.array([.5]), np.array([.5]); n = np.cross(f(U + e, W) - f(U - e, W), f(U, W + e) - f(U, W - e))[0]
        C.add(f'{name}{sd}', f, nu, nv, wrap=False, mirror=True, uvkey=name, shade=sh, res=res, flip=float(np.sign(n @ nrm) * sd))
L = lambda *p: (lambda s, a=np.array(p, float): np.stack([np.interp(s, np.linspace(0, 1, len(a)), a[:, k]) if len(a) < 3 else PchipInterpolator(np.linspace(0, 1, len(a)), a[:, k])(s) for k in range(3)], -1))
def spines(f, n, amt):  # scalloped spiny margin
    return lambda s: f(s) - np.stack([0 * s, amt * sstep(.62, .5, s) * np.abs(np.mod(s * n + .5, 1) - .5) * 2, 0 * s], -1)
ln = lambda fn, z0, z1, d=0.: (lambda s: np.stack([0 * s, fn(z0 + (z1 - z0) * s) + d, z0 + (z1 - z0) * s], -1))
if NAME == 'fish_a':
    yel = lambda u, v, P, n: mix(H('c28a12'), H('a8730f'), u); blu = lambda u, v, P, n: mix(H('5f8fa8'), H('a9c0c4'), u); pale = lambda u, v, P, n: mix(H('d8d2c4'), H('cfd8d8'), u)
    fin('caud', L((0, .029, -.345), (0, .010, -.355), (0, 0, -.357), (0, -.010, -.355), (0, -.027, -.345)), L((0, .145, -.5), (0, .070, -.440), (0, 0, -.402), (0, -.068, -.440), (0, -.140, -.498)), 6, 14, lambda u, v, P, n: mix(yel(u, v, P, n), H('3a3a30'), sstep(.90, .99, u) * .4), rays=18, res=.9)
    fin('dors', ln(top, .175, -.235, -.006), L((0, .130, .15), (0, .156, .10), (0, .147, .0), (0, .121, -.12), (0, .088, -.215), (0, .060, -.275)), 3, 20, lambda u, v, P, n: mix(blu(u, v, P, n), yel(u, v, P, n), sstep(.15, .5, v)), rays=22)
    fin('anal', ln(bot, -.055, -.245, .006), L((0, -.115, -.075), (0, -.140, -.110), (0, -.102, -.185), (0, -.056, -.285)), 3, 10, pale, rays=12)
    PE, PL = (.062, -.022, .285), (.018, -.095, .19)
elif NAME == 'fish_b':
    dk = lambda u, v, P, n: mix(H('5c6a68'), H('8f9a94'), u); pale = dk
    fin('caud', L((0, .060, -.285), (0, .020, -.30), (0, 0, -.302), (0, -.02, -.30), (0, -.057, -.285)), L((0, .165, -.5), (0, .085, -.455), (0, 0, -.415), (0, -.082, -.455), (0, -.160, -.495)), 6, 14, lambda u, v, P, n: mix(dk(u, v, P, n), H('2a3236'), sstep(.25, 0, np.minimum(v, 1 - v)) * .7), rays=18, res=.9)
    d0 = L((0, .215, .215), (0, .282, .15), (0, .294, .04), (0, .276, -.06), (0, .292, -.15), (0, .225, -.245), (0, .100, -.27))
    fin('dors', ln(top, .215, -.245, -.008), spines(d0, 24, .022), 4, 24, lambda u, v, P, n: mix(mix(H('a9a24e'), H('6b7368'), sstep(.2, .8, u)), H('14191d'), sstep(.6, .9, np.cos((P[..., 2] - .135) * 2 * np.pi / .117)) * .55 * (1 - .5 * u)), rays=24)
    fin('anal', ln(bot, -.035, -.245, .008), L((0, -.235, -.07), (0, -.285, -.14), (0, -.225, -.235), (0, -.095, -.27)), 4, 12, lambda u, v, P, n: mix(H('9aa6a2'), H('4a5658'), u), rays=14)
    PE, PL = (.074, -.035, .262), (.025, -.175, .19)
else:
    br = lambda u, v, P, n: mix(mix(H('6e5436'), H('3a291b'), sstep(.35, .7, fbm(P, 28, 3, 8))), H('c9b88e'), sstep(.94, .99, u) * .6); pale = br
    fin('caud', L((0, .054, -.325), (0, .02, -.34), (0, 0, -.342), (0, -.02, -.34), (0, -.050, -.325)), L((0, .100, -.455), (0, .070, -.487), (0, 0, -.5), (0, -.066, -.487), (0, -.094, -.455)), 8, 20, br, rays=17)
    d0 = L((0, .165, .185), (0, .212, .12), (0, .214, .03), (0, .196, -.06), (0, .208, -.15), (0, .168, -.265), (0, .070, -.275))
    fin('dors', ln(top, .195, -.245, -.008), spines(d0, 22, .026), 5, 44, br, rays=22, thick=.007)
    fin('anal', ln(bot, -.095, -.240, .008), L((0, -.135, -.115), (0, -.185, -.175), (0, -.155, -.275), (0, -.062, -.270)), 5, 16, br, rays=11, thick=.007)
    PE, PL = (.090, -.045, .225), (.040, -.125, .20)
# paired fins
pe = V(*PE); k = dict(fish_a=(1., .30), fish_b=(1.05, .36), grouper=(1.05, .55))[NAME]; out = V(.55, -.28, -1.) * .17 * k[0]; n_ = V(.85, .25, .45)
dn = unit(np.cross(n_, out)); w0 = .011 * (1.6 if gro else 1); w1 = .17 * k[1] * .5
tipf = lambda s: pe + out * (np.array([1 - .55 * abs(2 * x - 1) ** 2.2 - .12 * x for x in np.ravel(s)]).reshape(np.shape(s)))[..., None] + dn * ((s * 2 - 1) * w1 * (1.25 - .25 * np.abs(2 * s - 1)))[..., None]
pc = (lambda u, v, P, n: mix(H('a8a08a'), H('93a09e'), u)) if NAME == 'fish_a' else (lambda u, v, P, n: mix(H('a3a58c'), H('7e8a86'), u)) if NAME == 'fish_b' else (lambda u, v, P, n: mix(pale(u, v, P, n), H('8b6f45'), .4))
fin('pect', lambda s: pe + dn * ((s * 2 - 1) * w0)[..., None], tipf, 4, 8 if not gro else 12, pc, mid=False, normal=n_, thick=.0018, rays=14, curve=lambda U, W: V(.02, 0, 0) * (np.sin(np.pi * U) * U)[..., None])
pl = V(*PL); o2 = V(.22, -.62, -.80) * .115 * (1.1 if gro else 1); n2_ = V(.95, .1, .2); d2 = unit(np.cross(n2_, o2))
fin('pelv', lambda s: pl + d2 * ((s * 2 - 1) * .011)[..., None], lambda s: pl + o2 * (1 - .5 * s)[..., None] + d2 * ((s * 2 - 1) * .030)[..., None], 3, 6, pale, mid=False, normal=n2_, thick=.003, rays=7)
LOD = [('body', 6, 4), ('eye', 1, 6), ('caud', 1, 4), ('dors', 1, 5), ('anal', 1, 3), ('pect', 1, 2), ('pelv', None)]
if __name__ == '__main__':
    C.build(f'/root/w/tho-lan/public/assets/creatures/{NAME}.glb', SIZE, aod=.12, aosize=512, aomul=.3, qn=88, lod=LOD if '--lod' in sys.argv else None)
