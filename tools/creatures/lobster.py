"""Spiny lobsters (Panulirus). python3 lobster.py spiny_lobster|blue_lobster [texsize]
spiny_lobster: rust/ochre P. argus type. blue_lobster: blue-green scalloped P. homarus (tom hum xanh)."""
import sys, numpy as np
from critlib import *
ST = dict(
 spiny_lobster=dict(seed=3, dark='3d1a12', mid='7d3a1e', light='b8703a', patch='4a3a20', belly='c9a77c', spot='f0e2b4', spB='7a3016', spM='d9852f', spT='2a100c',
    legA='6b3322', legB='c98d4a', legC='3f4a5c', ped='8a3a30', flag='5c2418', flagB='b9783e', tail1='6a2f1c', tail2='c07a35', tail3='33211f', rim='e0b46a', scal=0, speck=260, ocel=1),
 blue_lobster=dict(seed=11, dark='0c1f26', mid='1b4a50', light='42786f', patch='4a4226', belly='a89f78', spot='ddd6b0', spB='1b424a', spM='b9a878', spT='a8562c',
    legA='17353f', legB='5b8579', legC='0b1a22', ped='34545c', flag='2a2720', flagB='5f5238', tail1='1a464a', tail2='3a756c', tail3='0c1c24', rim='b5a878', scal=1, speck=1500, ocel=0))
NAME = sys.argv[1]; SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
S = {k: hexc(v) if isinstance(v, str) else v for k, v in ST[NAME].items()}; rng = np.random.default_rng(S['seed'])
C = Creature(NAME); lp = lambda f: dict(ulist=f.uu)

# ---------- shared pigment ----------
def pigment(P, a=0., sc=1.):
    n1 = fbm(P, 45 * sc, 4, 1); n2 = fbm(P, 170 * sc, 4, 5); n3 = fbm(P, 900, 3, 9)
    c = mix(S['dark'], S['mid'], sstep(.34, .6, n1 + a)); c = mix(c, S['light'], sstep(.55, .80, n2 + a * .5) * .5)
    c = mix(c, S['patch'], sstep(.50, .68, fbm(P, 60 * sc, 4, 21)) * .65); return c * (.66 + .68 * n3)[..., None]
def micro(P):  # pitted chitin
    return (fbm(P, 1600, 2, 31) - .5) * .00022 + (fbm(P, 380, 2, 33) - .5) * .0005
def chitin_rough(P, k=0.): return .41 + .3 * (fbm(P, 300, 3, 41) - .5) + .16 * sstep(.5, .7, fbm(P, 60, 3, 43)) + k
def surf_grid(sf, nu=300, nv=300):
    U, W = np.meshgrid(np.linspace(.01, .97, nu), np.linspace(0, 1, nv, endpoint=False), indexing='ij'); return sf.pos(U, W), sf.normals(U, W)
def scatter(G, n, mind, seed, ok=None):
    P = G[0].reshape(-1, 3); r = np.random.default_rng(seed); P = P[r.permutation(len(P))[:n * 14]]
    if ok is not None: P = P[ok(P)]
    out = []; t = {}
    for p in P:
        k = tuple((p // mind).astype(int)); near = [q for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for q in t.get((k[0]+dx, k[1]+dy, k[2]+dz), ())]
        if all(((q - p) ** 2).sum() > mind ** 2 for q in near): out.append(p); t.setdefault(k, []).append(p)
        if len(out) >= n: break
    return np.array(out)
def bumps(P, pts, r, h, seed=0, sharp=1.5):
    d, i = cells(P, pts); R = r * (.6 + .8 * np.random.default_rng(seed).random(len(pts)))[i]; t = np.clip(1 - d / R, 0, 1)
    return h * (R / r) * t ** sharp, t

# ---------- carapace ----------
YC = .060
cara = loft([(0, YC+.002, .1515, .0002), (0, YC+.002, .151, .018, .012, .014), (0, YC+.001, .147, .026, .018, .021), (0, YC, .139, .0315, .0235, .025), (0, YC, .130, .0345, .0275, .027),
  (0, YC, .121, .037, .030, .028), (0, YC, .112, .0385, .032, .029), (0, YC, .104, .0395, .033, .029), (0, YC, .097, .0402, .0335, .0295), (0, YC, .090, .041, .034, .030), (0, YC, .083, .042, .0345, .030),
  (0, YC, .074, .043, .0355, .030), (0, YC, .064, .0435, .0358, .030), (0, YC, .054, .0432, .0355, .030), (0, YC, .044, .0424, .0348, .0295), (0, YC, .034, .041, .0338, .029), (0, YC, .026, .0395, .0325, .028),
  (0, YC, .0215, .0392, .0322, .0275), (0, YC, .0195, .0375, .0305, .026), (0, YC, .0185, .033, .027, .023)], n=2.25, nb=2.6, taper=.32, dense=.45)
phi = lambda P: np.arctan2(np.abs(P[..., 0]), P[..., 1] - YC)
zg = lambda ph: .086 + .030 * sstep(.15, 1.5, ph)
def cara_big(u, v, P):
    ph, z = phi(P), P[..., 2]; d = z - zg(ph); m = sstep(2.1, 1.6, ph)
    return m * (-.0024 * gauss(d, .0055) + .0012 * gauss(d - .012, .010) * sstep(0, .5, ph) - .0010 * gauss(ph - .62, .09) * sstep(.080, .070, z))
body = C.add('carapace', cara, 0, 26, big=cara_big, res=1.25, **lp(cara))
GR = surf_grid(body); dors = lambda P: phi(P) < 1.75
T1 = scatter(GR, 420, .0048, 1, dors); T2 = scatter(GR, 2600, .0019, 2, lambda P: phi(P) < 1.95)
def cara_shade(u, v, P, N):
    ph, z = phi(P), P[..., 2]; d = z - zg(ph); side = sstep(.7, 1.5, ph); bel = sstep(1.75, 2.15, ph) * (1 - .85 * sstep(.136, .146, z)); up = 1 - bel
    g = gauss(d, .0017) * up; b1, t1 = bumps(P, T1, .0021, .0015, 1); b2, t2 = bumps(P, T2, .0011, .0006, 2)
    back = gauss(z - .0245, .0012) * up; seg = bel * gauss((np.mod(z, .016) - .008), .0012)
    fork = gauss(P[..., 0], .0005) * sstep(.08, .07, z) * (ph < 1)
    disp = up * (b1 + b2 * (1 - .7 * g)) - g * .0013 - back * .0012 - seg * .0014 - fork * .0003 + micro(P)
    c = pigment(P, .06 * side - .05); c = mix(c, S['light'], side * .28); c = mix(c, c * .42, np.maximum(g, back) * .8)
    halo = np.clip(gauss(t1 - .28, .2), 0, 1); c = mix(c, c * .5, halo * .55 * up)
    c = mix(c, S['spM'], sstep(.5, .95, t1) * .85 * up); c = mix(c, S['light'] * 1.1, sstep(.55, .95, t2) * .5 * up)
    c = mix(c, S['belly'] * (.65 + .6 * fbm(P, 200, 3, 3))[..., None], bel * .9); c = mix(c, c * .5, seg * .7)
    return disp, c, chitin_rough(P, .12 * g + .1 * bel)
body.shade = cara_shade
# rows of forward spines
P0, N0 = GR; ph0 = np.arctan2(P0[..., 0], P0[..., 1] - YC)
def on_body(z, ph):
    i = np.unravel_index(((P0[..., 2] - z) ** 2 * 900 + (ph0 - ph) ** 2).argmin(), ph0.shape); return P0[i], N0[i]
def spine_shade(k):
    def f(u, v, P, N):
        q = np.stack([np.cos(2*np.pi*v), np.sin(2*np.pi*v), u * 5 + k * 9], -1); n = fbm(q, 2.2, 3, k)
        c = mix(S['spB'], S['spM'], sstep(.25, .6, u + .35 * (n - .5))); c = mix(c, S['spot'], gauss(u - .68, .1) * .55); c = mix(c, S['spT'], sstep(.78, .93, u + .1 * (n - .5)))
        return (n - .5) * .00022, c * (.8 + .4 * n)[..., None], .34 + .2 * (n - .5)
    return f
cnt = [0]
def spine(p, d, L, r, curl=V(0, 0, 0), nv=5, bone='root', mirror=False, fine=False):
    d = unit(d); q = lambda t: p - d * .15 * L * (1 - t) + d * L * t + curl * L * t * t
    ts = (0, .22, .5, .78, 1) if fine else (0, .35, .7, 1)
    pr = lambda t: r * (1 - t) ** .8 * (1 + .25 * (t < .1)) + r * .03
    f = loft([(*q(t), pr(t)) for t in ts], up=(1, .1, .05)); k = 'sp%d' % (cnt[0] % 3 + (3 if fine else 0)); cnt[0] += 1
    C.add('spine%d' % cnt[0], f, 0, nv, bone=bone, mirror=mirror, uvkey=k, shade=spine_shade(cnt[0]), res=2.2 if fine else 2.6, **lp(f))
rows = [(.1285, .46, 12.5), (.1145, .43, 9.5), (.1015, .44, 7.5), (.134, .9, 9), (.120, .88, 8), (.107, .86, 6.5), (.136, 1.35, 8), (.123, 1.32, 7.5), (.109, 1.28, 6),
        *[(z, p + .05 * (j % 2), L) for j, (z, L) in enumerate(((.079, 6.8), (.067, 6), (.055, 5.4), (.043, 4.8), (.032, 4.2))) for p in (.22, .55, .9, 1.25)]]
for z, ph, L in rows:
    for sg in (1, -1):
        p, n = on_body(z + rng.normal() * .0012, sg * (ph + rng.normal() * .03)); L2 = L * .001 * rng.uniform(.82, 1.18)
        spine(p, n * .62 + V(0, .05, .95), L2, L2 * .27 + .0006, V(0, .22, .05), 6 if L > 7 else 5)
for z, L in ((.1385, 6), (.124, 6), (.109, 5)):
    p, n = on_body(z, .0); spine(p, n * .6 + V(0, 0, .9), L * .001, .0019, V(0, .2, 0))

# ---------- orbital horns, eyes, antennular plate ----------
hk = bez(V(.0125, .074, .136), V(.0185, .100, .150), V(.0145, .1055, .181), 9); hr = np.array([1.12, 1.05, .93, .8, .66, .5, .34, .18, .02])
horn = loft([(*p, .0046 * r, .0076 * r, .0064 * r) for p, r in zip(hk, hr)])
def horn_shade(u, v, P, N):
    n = fbm(P, 300, 4, 3); c = pigment(P, .05); band = sstep(.02, .3, np.sin(u * 17 + 3 * (n - .5))) * sstep(.25, .4, u)
    c = mix(c, S['spM'], band * .6); c = mix(c, S['spot'], gauss(u - .42, .05) * .5); c = mix(c, S['spT'], sstep(.86, .95, u))
    b, t = bumps(P, HT, .0012, .0006, 4); return b * sstep(.6, .2, u) + micro(P), mix(c, S['light'], t * .5 * sstep(.6, .2, u)), .36 + .25 * (n - .5)
hs = C.add('horn', horn, 0, 10, mirror=True, shade=horn_shade, res=1.5, **lp(horn)); HT = scatter(surf_grid(hs, 120, 60), 160, .0016, 5)
C.bone('eye_L', 'root', V(.015, .074, .146)); C.bone('eye_R', 'root', V(-.015, .074, .146))
e0, e1 = V(.013, .0725, .144), V(.0235, .0785, .1555); ed = unit(e1 - e0)
eye = loft([(*(e0), .0038), (*(e0 + ed * .006), .0036), (*(e0 + ed * .0095), .0040), (*(e0 + ed * .0108), .0050), (*(e0 + ed * .0135), .0062), (*(e0 + ed * .0165), .0064), (*(e0 + ed * .0190), .0055), (*(e0 + ed * .0207), .0036), (*(e0 + ed * .0213), .0004)])
def eye_shade(u, v, P, N):
    s_ = (P - e0) @ ed; ball = sstep(.0104, .0112, s_); n = fbm(P, 500, 3, 8)
    c = mix(pigment(P, .1), np.array([.018, .014, .014]), ball); c = mix(c, S['spM'], gauss(s_ - .0102, .0006) * .8)
    fac = ball * .00005 * np.sin(u * 420) * np.sin(v * 2 * np.pi * 60); return fac + (1 - ball) * micro(P) - .0004 * gauss(s_ - .0104, .0005), c + (ball * .03 * n)[..., None], np.where(ball > .5, .09, .45)
C.add('eye', eye, 0, 12, mirror=True, bone='eye_L', shade=eye_shade, res=1.6, **lp(eye))
for sg in (1, -1):
    spine(V(sg * .0045, .0735, .148), V(sg * .1, .55, .8), .010, .0021, V(0, .15, .1), 6); spine(V(sg * .0065, .0665, .150), V(sg * .2, .35, .9), .0075, .0018)

# ---------- jointed tube ----------
def seg(p0, p1, r, flat=.82, r1=None, bend=V(0, 0, 0), up=(0, 1, 0), rim=1.14, n=2.2):
    r1 = r1 or r; ts = (0, .03, .12, .3, .55, .8, .92, .97, 1); k = (.2, .74, .86, .96, 1.02, 1.02, rim, rim * .96, .35)
    f = loft([(*(p0 + (p1 - p0) * t + bend * 4 * t * (1 - t)), m * (r + (r1 - r) * t), m * (r + (r1 - r) * t) * flat) for t, m in zip(ts, k)], up=up, n=n); return f

# ---------- antennae ----------
AB = [V(.0235, .0555, .137), V(.0315, .0585, .159), V(.0400, .0640, .181), V(.0455, .0725, .205)]
FL = PchipInterpolator([0, .2, .45, .72, 1], np.array([AB[3], [.064, .104, .262], [.112, .150, .328], [.188, .184, .345], [.285, .196, .300]]), axis=0)
for k, (h, t) in enumerate(((AB[0], 0), (AB[3], 0), (FL(.3), .3), (FL(.62), .62))):
    for s_, sd in (('L', 1), ('R', -1)): C.bone(f'ant{k+1}_{s_}', 'root' if k == 0 else f'ant{k}_{s_}', h * V(sd, 1, 1))
def ped_shade(u, v, P, N):
    b, t = bumps(P, PT, .0019, .0013, 6); c = mix(pigment(P, .05), S['ped'], .45); c = mix(c, S['spM'], sstep(.5, .9, t) * .8)
    rim = sstep(.84, .9, u); c = mix(c, S['rim'], rim * .5); c = mix(c, c * .45, gauss(u - .82, .025) * .8)
    return b * (1 - rim) - .0006 * gauss(u - .82, .02) + micro(P), c, chitin_rough(P)
pts = []
for i, r in enumerate((.0132, .0122, .0104)):
    f = seg(AB[i] - (AB[i+1] - AB[i]) * .12, AB[i+1] + (AB[i+1] - AB[i]) * .06, r, .92, r * .92); sf = C.add(f'ped{i}', f, 0, 14, mirror=True, bone='ant1_L', shade=ped_shade, res=1.3, **lp(f)); pts.append(scatter(surf_grid(sf, 120, 90), 110, .0036, 20 + i))
    U = np.array([.45, .8, .72, .5, .82, .78]); W = np.array([.38, .36, .5, .6, .64, .22]); pp, nn = sf.pos(U, W), sf.normals(U, W); ax = unit(AB[i+1] - AB[i])
    for a, b in zip(pp, nn): spine(a, b * .75 + ax * .7, rng.uniform(.0055, .0085), .0019, ax * .2, 5, 'ant1_L', True)
PT = np.concatenate(pts)
ts = np.linspace(0, 1, 34) ** 1.15; fr = lambda t: .0037 * (1 - t) ** .8 + .0004 + .0022 * np.exp(-t * 55)
fl = loft([(*FL(t), fr(t)) for t in ts], up=(0, 0, 1))
def fl_shade(u, v, P, N):
    s_ = u * fl.length; r = .5 + .5 * np.cos(2 * np.pi * s_ / .0022); th = 2 * np.pi * v; n = fbm(np.stack([np.cos(th), np.sin(th), s_ * 120], -1), 1.3, 3, 4)
    sp = np.clip(np.cos(th * 5 + np.floor(s_ / .0044) * 1.3), 0, 1) ** 4 * gauss(np.mod(s_, .0044) - .0022, .0008)
    c = mix(S['flag'], S['flagB'], sstep(.45, .75, vnoise(np.stack([s_ * 0, s_ * 0, s_ * 38], -1), 1, 3) + .4 * (n - .5))); c = mix(c * (.72 + .36 * r)[..., None], S['spM'], sp * .7)
    return .00013 * r + sp * .0007 * sstep(1, .3, u), c * (.7 + .6 * n)[..., None], .5 + .2 * (n - .5)
def chain_w(names, cuts, wd=.05):
    def w(u, P):
        out = []
        for i, nme in enumerate(names):
            lo = sstep(cuts[i-1] - wd, cuts[i-1] + wd, u) if i else 1.; hi = sstep(cuts[i] - wd, cuts[i] + wd, u) if i < len(cuts) else 0.
            out.append((nme, np.clip(lo - hi, 0, 1)))
        return out
    return w
C.add('flagellum', fl, 0, 7, mirror=True, weights=chain_w(['ant2_L', 'ant3_L', 'ant4_L'], [.3, .62]), shade=fl_shade, res=1.05, **lp(fl))
for k in range(46):  # real spinules on the basal part of the flagellum
    t = .012 + .5 * (k / 46) ** 1.15; a = k * 2.4; T = unit(FL(t + .004) - FL(t)); s1 = unit(np.cross(T, V(0, 0, 1))); n = s1 * np.cos(a) + np.cross(T, s1) * np.sin(a)
    f = loft([(*(FL(t) + n * fr(t) * .8), .0007), (*(FL(t) + n * (fr(t) + .0011) + T * .0006), .00045), (*(FL(t) + n * (fr(t) + .0020) + T * .0015), .00004)], up=(1, .1, .2))
    C.add(f'spl{k}', f, 0, 3, mirror=True, bone='ant2_L' if t < .3 else 'ant3_L', uvkey='spl', res=2.5, shade=lambda u, v, P, N: (0 * u, mix(S['spB'], S['spM'], u), .4), **lp(f))
# antennules
q = [V(.0055, .066, .147), V(.0085, .0725, .165), V(.0115, .0815, .180), V(.0140, .0930, .194)]
for s_, sd in (('L', 1), ('R', -1)): C.bone(f'anl1_{s_}', 'root', q[0] * V(sd, 1, 1)); C.bone(f'anl2_{s_}', f'anl1_{s_}', q[3] * V(sd, 1, 1))
def anl_shade(u, v, P, N):
    n = fbm(P, 400, 3, 2); r = .5 + .5 * np.cos(P[..., 2] * 6000); c = mix(S['flag'], S['flagB'], sstep(.3, .6, n)); return .00008 * r, mix(c, S['spot'], gauss(np.mod(P[..., 2], .03) - .01, .004) * .5), .45 + 0 * u
for i in range(3): f = seg(q[i], q[i+1], .0024 - .0003 * i, .95); C.add(f'anp{i}', f, 0, 6, mirror=True, bone='anl1_L', shade=anl_shade, **lp(f))
for i, (m, e) in enumerate(((V(.022, .135, .215), V(.050, .150, .262)), (V(.012, .140, .225), V(.020, .182, .240)))):
    b = bez(q[3], m, e, 13); f = loft([(*p, .0014 * (1 - k / 12) ** .8 + .00025) for k, p in enumerate(b)], up=(0, 0, 1)); C.add(f'anf{i}', f, 0, 5, mirror=True, bone='anl2_L', shade=anl_shade, res=.9, **lp(f))

# ---------- legs ----------
LEGS = []
def leg_shade(kind):
    def f(u, v, P, N):
        n = fbm(P, 220, 4, 3); th = 2 * np.pi * v; c = mix(S['legA'], S['legB'], sstep(.2, 1.0, np.cos(th * 2 + .8) + .5 * (n - .5)) * .55)
        c = mix(c, S['legC'], sstep(.45, 1., np.cos(th * 2 + 3.6) + .5 * (n - .5)) * .6); sp = sstep(.66, .76, fbm(P, 420, 2, 17)); c = mix(c, S['spot'], sp * .4)
        rim = gauss(u - .9, .035) if kind < 3 else 0 * u; c = mix(c, S['rim'], rim * .45); c = mix(c, c * .4, gauss(u - .82, .02) * .7 * (kind < 3)); d = micro(P) * .7 - .0003 * gauss(u - .82, .018) * (kind < 3)
        if kind >= 2:  # bristles on propodus end and dactyl
            hair = .75 * sstep(.45, 1.05, u) if kind == 2 else sstep(1.02, .75, u); st = vnoise(np.stack([np.cos(th) * 9, np.sin(th) * 9, u * 14], -1), 1.6, 5); c = mix(c, hexc('4a341e') * (.45 + st)[..., None], hair * .7); d = d + hair * (st - .5) * .0011
        if kind == 3: c = mix(c, hexc('1c120c'), sstep(.84, .93, u))
        fbmn = fbm(P, 700, 2, 6); return d, c * (.75 + .5 * fbmn)[..., None], chitin_rough(P, -.02 + (.2 if kind == 3 else 0))
    return f
for i, (az, zi, kr, ky, reach) in enumerate(((58, .117, .052, .070, .118), (28, .102, .064, .081, .146), (2, .086, .067, .084, .152), (-26, .070, .063, .080, .146), (-52, .055, .052, .070, .128))):
    a = np.radians(az); d = V(np.cos(a), 0, np.sin(a)); up = V(0, 1, 0); nn = np.cross(d, up); H = V(.0225, .0395, zi)
    K = H + d * kr + up * (ky - H[1]); cr = K + d * .0175 - up * .004; D = H + d * (reach - .010) + up * (.0215 - H[1]); F = H + d * reach - up * H[1]; sc = (.95, 1, 1, .95, .86)[i]
    b = [f'leg{i+1}{c}_L' for c in 'abc']
    for s_, sd in (('L', 1), ('R', -1)):
        m = V(sd, 1, 1); C.bone(f'leg{i+1}a_{s_}', 'root', H * m); C.bone(f'leg{i+1}b_{s_}', f'leg{i+1}a_{s_}', K * m); C.bone(f'leg{i+1}c_{s_}', f'leg{i+1}b_{s_}', D * m); LEGS.append((i, sd, f'leg{i+1}', s_, H * m, K * m, F * m))
    I0 = H + (K - H) * .22; lv = .0068 * sc
    parts = [(seg(H - d * .010 - up * .004, I0 + (K - H) * .05, .0078 * sc, .9, .0066 * sc, up=nn), 0, b[0], 10), (seg(I0, K, lv, .74, lv * .98, bend=up * .0025, up=nn), 0, b[0], 12),
             (seg(K - unit(cr - K) * .003, cr, .0056 * sc, .84, .0062 * sc, bend=up * .0016, up=nn, rim=1.06), 1, b[1], 10), (seg(cr - unit(D - cr) * .002, D, .0054 * sc, .74, .0040 * sc, bend=d * .004 + up * .002, up=nn), 2, b[1], 10)]
    for j, (f, kd, bn, nv) in enumerate(parts): C.add(f'leg{i}_{j}', f, 0, nv, mirror=True, bone=bn, shade=leg_shade(kd), **lp(f))
    dk = bez(D, D + (F - D) * .5 + d * .0045 + up * .001, F, 7); f = loft([(*p, .0038 * sc * r) for p, r in zip(dk, (.75, .92, .84, .72, .55, .33, .04))], up=nn); C.add(f'leg{i}_4', f, 0, 8, mirror=True, bone=b[2], shade=leg_shade(3), res=1.1, **lp(f))
    spine(K + up * .0052 * sc - d * .002, d * .8 + up * .6, .0062, .0017, V(0, .1, 0), 5, b[0], True); spine(cr + up * .0045 * sc - d * .001, d * .9 + up * .35, .0045, .0013, V(0, 0, 0), 4, b[1], True)
# third maxillipeds
mk = [V(.0110, .0365, .118), V(.0140, .0330, .141), V(.0115, .0420, .158), V(.0068, .0520, .1600)]
f = loft([(0, .052, .147, .010, .006), (0, .0515, .1515, .0125, .0065), (0, .0510, .1545, .0095, .0045), (0, .0505, .1555, .001)], n=2.6); C.add('epistome', f, 0, 12, shade=lambda u, v, P, N: (micro(P) + .0006 * np.sin(P[..., 0] * 1500), pigment(P, .1), chitin_rough(P)), **lp(f))
for z_, y_, r_ in ((.1475, .0455, .0062), (.139, .0385, .0066)):
    f = loft([(.0125, y_ + .004, z_, .002), (.0115, y_ + .003, z_ + .003, r_ * .8), (.006, y_, z_ + .005, r_), (.0015, y_ - .001, z_ + .006, r_ * .7), (.0005, y_ - .001, z_ + .0062, .0004)], up=(0, 1, 0)); C.add(f'mand{z_}', f, 0, 10, mirror=True, shade=lambda u, v, P, N: (micro(P), pigment(P, .12) * sstep(1.4, .3, u)[..., None], .4 + 0 * u), **lp(f))
for i in range(3): f = seg(mk[i], mk[i+1], .0056 - .0007 * i, .85, bend=V(.001, -.001, .001)); C.add(f'mxp{i}', f, 0, 8, mirror=True, shade=leg_shade(2), res=.9, **lp(f))

# ---------- abdomen ----------
Z = np.array([.0225, .0000, -.0225, -.0445, -.0660, -.0865, -.1060]); Y = np.array([.0585, .0580, .0560, .0525, .0480, .0430, .0385]); HW = (.0372, .0368, .0352, .0330, .0305, .0282); HTT = (.0305, .0305, .0292, .0272, .0247, .0222); HB = (.0225, .0215, .0200, .0185, .0170, .0150)
pv = 'root'; spotsP = []
def som_shade(i, f):
    def g(u, v, P, N):
        c0 = V(0, Y[i], Z[i]); ax = unit(V(0, Y[i+1] - Y[i], Z[i+1] - Z[i])); L = np.hypot(Y[i+1] - Y[i], Z[i+1] - Z[i]); s_ = ((P - c0) @ ax) / L
        ph = np.arctan2(np.abs(P[..., 0]), P[..., 1] - Y[i]); up = sstep(2.0, 1.7, ph); sgn = np.sign(P[..., 0])
        gs = .47 + S['scal'] * .05 * np.abs(np.cos(ph * 9 + .4 * (i % 2))) + .03 * (fbm(P, 90, 2, i) - .5); d = s_ - gs
        gr = np.where(d < 0, gauss(d, .035), gauss(d, .075)) * up * (sstep(.10, .22, ph) if not S['scal'] else 1); rim = gauss(s_ - .955, .035) * up
        ba, tb = bumps(P, SP, .00085, .00012, 7, 1.); k = (rng_spot[cells(P, SP)[1]] < .8)
        disp = -gr * .0015 + .0004 * rim - .0006 * gauss(s_ - .88, .03) * up + micro(P) * .8 + .0005 * gauss(P[..., 0], .0016) * up * sstep(.5, .7, s_)
        c = pigment(P, .03 - .04 * (s_ < gs)); c = mix(c, S['light'], sstep(1.0, 1.6, ph) * .35 * up); c = mix(c, S['dark'] * .8, gauss(s_ - .74, .11) * .55 * up); c = mix(c, hexc('54371d') * .8, gr * .8)
        c = mix(c, S['rim'], rim * .28); c = mix(c, S['spot'], sstep(.12, .45, tb) * k * up * .92)
        if S['ocel']:
            for (ii, pc, sc_, r) in ((1, 1.02, .66, .0042), (5, .98, .6, .0036), (0, 1.15, .68, .0020), (2, 1.1, .68, .0022), (3, 1.08, .68, .0020), (4, 1.05, .68, .0020)):
                if ii == i: dd = np.hypot((ph - pc) * HW[i], (s_ - sc_) * L) + .0006 * (fbm(P, 500, 2, 3) - .5); c = mix(c, S['dark'] * .5, gauss(dd - r, r * .35) * .8); c = mix(c, S['spot'], sstep(r, r * .8, dd))
        else:
            dd = np.hypot((ph - 1.5) * HW[i], (s_ - .70) * L) + .0012 * (fbm(P, 400, 2, 3) - .5); c = mix(c, S['spot'], sstep(.0030, .0021, dd) * .9)
        bel = 1 - up; c = mix(c, S['belly'] * (.6 + .6 * fbm(P, 200, 3, 3))[..., None], bel * .9); return disp, c, chitin_rough(P, -.04 + .2 * gr)
    return g
base_s = []
for i in range(6):
    c0, c1 = V(0, Y[i], Z[i]), V(0, Y[i+1], Z[i+1]); w, t, b = HW[i], HTT[i], HB[i]
    for ax_n in (1,): C.bone(f'abd{i+1}', pv, c0 + V(0, -.004, 0)); pv = f'abd{i+1}'
    e = (HW[min(i+1, 5)] / w - 1) * .5
    f = loft([(*(c0 + (c1 - c0) * s_), w * k, t * k, b * k) for s_, k in ((-.34, .70), (-.28, .84), (-.05, .925), (.10, .955), (.25, .975), (.40, .985), (.55, .992 + e*.3), (.72, 1.0 + e*.5), (.88, 1.004 + e*.8), (.985, 1.01 + e), (1.02, .985 + e), (1.03, .9 + e)) + (((1.05, .55), (1.06, .05)) if i == 5 else ())], n=2.15, nb=2.8, taper=.18, dense=.5)
    sf = C.add(f'som{i}', f, 0, 22, bone=pv, shade=som_shade(i, f), res=1.3, **lp(f)); base_s.append(surf_grid(sf, 90, 200)[0].reshape(-1, 3))
    # pleuron, swimmeret
    a = V(w * .90, Y[i] - .006, (Z[i] + Z[i+1]) / 2 + .002); tip = V(w * .99, Y[i] - b - .0125, Z[i+1] - .006); bk = bez(a, V(w * 1.10, Y[i] - b * .55, a[2] - .001), tip, 7)
    f = loft([(*p, .0102 * r, .0026 * np.sqrt(r)) for p, r in zip(bk, (.85, 1.0, 1.0, .88, .66, .38, .04))], up=(1, 0, 0), n=2.3)
    C.add(f'pleu{i}', f, 0, 10, bone=pv, mirror=True, shade=lambda u, v, P, N: (micro(P) + .0005 * np.cos(4 * np.pi * v), mix(mix(pigment(P, .1), S['rim'], sstep(.55, .95, np.abs(np.cos(2 * np.pi * v + np.pi / 2 * 0))) * .45), S['spM'], sstep(.75, .95, u) * .7), chitin_rough(P)), **lp(f))
    if 0 < i < 5:
        a = V(w * .55, Y[i] - b * .92, (Z[i] + Z[i+1]) / 2); bk = bez(a, a + V(.006, -.010, -.006), a + V(.000, -.013, -.021), 6)
        f = loft([(*p, .0075 * r, .0007) for p, r in zip(bk, (.3, .8, 1, .95, .65, .05))], up=(.3, 1, 0)); C.add(f'swim{i}', f, 0, 8, bone=pv, mirror=True, uvkey='swim', res=.8, shade=lambda u, v, P, N: (.0002 * np.sin(v * 200), mix(S['belly'], S['mid'], sstep(.6, 1, u) * .7), .5 + 0 * u), **lp(f))
allp = np.concatenate(base_s); allp = allp[np.random.default_rng(5).permutation(len(allp))][:S['speck'] * 6]; SP = scatter((allp,), S['speck'], .0021 if S['scal'] else .004, 8); rng_spot = np.random.default_rng(4).random(len(SP))

# ---------- tail fan ----------
C.bone('telson', 'abd6', V(0, .0385, -.1055)); C.bone('uro_L', 'abd6', V(.012, .0365, -.1055)); C.bone('uro_R', 'abd6', V(-.012, .0365, -.1055))
def blade(base, ang, L, hw, drop, roll):
    d = V(np.sin(ang), 0, -np.cos(ang)); ts = (0, .1, .24, .42, .6, .76, .88, .955, .99, 1); w = (.5, .62, .78, .93, 1, .98, .86, .64, .36, .05); th = (1.5, 1.4, 1.2, .9, .62, .45, .34, .27, .2, .1)
    g = loft([(*(base + d * L * t - V(0, 1, 0) * (drop * (t ** 1.5) * L)), hw * a, .0017 * b) for t, a, b in zip(ts, w, th)], up=V(np.sin(roll) * np.cos(ang), np.cos(roll), np.sin(roll) * np.sin(ang)), n=2.0)
    def f(U, W):
        P = g(U, W); x = (P - base) @ V(np.cos(ang), 0, np.sin(ang)); P[..., 1] -= x * x * 7; return P
    f.length, f.circ, f.uu = g.length, 4 * hw, g.uu; return f
def blade_shade(base, ang, hw):
    def f(u, v, P, N):
        d = V(np.sin(ang), 0, -np.cos(ang)); l = ((P - base) @ d) / .057; x = (P - base) @ V(np.cos(ang), 0, np.sin(ang)) / hw; soft = sstep(.34, .48, l + .10 * x * x); fan = x / np.maximum(.35 + l, .2)
        n = fbm(P, 160, 4, 3); c = mix(pigment(P, .06), mix(S['tail1'], S['tail2'], sstep(.35, .65, n)), soft * .85)
        r = .5 + .5 * np.cos(fan * 75 + 2 * n); c = c * (1 - .28 * soft * r)[..., None]; ed = np.maximum(l, 0) + .10 * np.clip(np.abs(x) - .6, 0, 1)
        c = mix(c, S['rim'], gauss(l - .46, .035) * .5); c = mix(c, S['tail3'], gauss(ed - .78, .10) * .75); c = mix(c, S['rim'], sstep(.90, .99, ed) * .7); rb = gauss(x, .07) * sstep(.95, .5, l)
        b, t = bumps(P, BT, .0013, .0008, 9); c = mix(c, S['spM'], sstep(.4, .9, t) * (1 - soft) * .8); sp = sstep(.1, .5, bumps(P, BS, .0011, .0001, 3)[1]) * (1 - sstep(.7, .9, l)); c = mix(c, S['spot'], sp * .7)
        return (r - .5) * .00035 * soft + b * (1 - soft) + rb * .0006 * (1 - .4 * soft) + micro(P) * .5, c, .38 + .1 * soft + .25 * (n - .5)
    return f
bl = [('telson', V(0, .0395, -.1045), 0, .058, .0165, .30, 0, 'telson', False), ('uroA', V(.0125, .0370, -.1040), .36, .056, .0165, .34, -.12, 'uro_L', True), ('uroB', V(.0175, .0345, -.1015), .82, .055, .0190, .36, -.20, 'uro_L', True)]
pts = []
for nme, b0, ang, L, hw, dr, ro, bn, mi in bl:
    f = blade(b0, ang, L, hw, dr, ro); sf = C.add(nme, f, 0, 16, bone=bn, mirror=mi, shade=blade_shade(b0, ang, hw), **lp(f)); pts.append(surf_grid(sf, 80, 80)[0].reshape(-1, 3))
pts = np.concatenate(pts); BT = scatter((pts,), 400, .0026, 3); BS = scatter((pts,), 300 if S['scal'] else 60, .004, 6)

# ---------- clips ----------
X, YY, ZZ = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1); TAU = 2 * np.pi; sin = np.sin
def ant(p, t, amp, sp=1, fwd=0., jit=0.):
    for s_, sd in (('L', 1), ('R', -1)):
        ph = .9 if sd > 0 else 2.7
        for k, a in enumerate((.5, .6, .5, .6)):
            w = TAU * t * sp + ph - k * .7; y = amp * a * sin(w) - fwd * (.35, .45, .4, .4)[k]; x = amp * a * .6 * sin(w * 1 + 1.1 + sd) + jit * sin(w * 2 + k)
            p[f'ant{k+1}_{s_}'] = qmul(quat(YY, sd * y), quat(X, x))
        p[f'anl1_{s_}'] = quat(X, .10 * sin(TAU * t * 2 * sp + sd)); p[f'anl2_{s_}'] = qmul(quat(X, .22 * sin(TAU * t * 3 * sp + sd * 2)), quat(ZZ, .12 * sin(TAU * t * 2 * sp + sd)))
def legs(p, off, fn):
    for i, sd, nme, s_, H, K, F in LEGS: leg_pose(p, f'{nme}a_{s_}', f'{nme}b_{s_}', H, K, F, fn(i, sd, H, F) - off)
def idle(t):
    p = {}; ant(p, t, .30); off = V(0, .0016 * sin(TAU * t), 0); p['root@t'] = off
    def ft(i, sd, H, F):
        g = F.copy(); c = (t * 1 - (.1 if sd > 0 else .6)) % 1
        if i == 0 and c < .3: g += V(-sd * .006, .010, .010) * sin(np.pi * c / .3)
        return g
    legs(p, off, ft)
    for k in range(6): p[f'abd{k+1}'] = quat(X, -.02 + .014 * sin(TAU * t - k * .5))
    f = .06 * sin(TAU * t); p['uro_L'] = quat(YY, -f); p['uro_R'] = quat(YY, f)
    for s_, sd in (('L', 1), ('R', -1)): p[f'eye_{s_}'] = quat(YY, .10 * sin(TAU * t + sd))
    return p
def walk(t):
    p = {}; ant(p, t, .13, 1); off = V(.0012 * sin(TAU * t), .0015 * sin(2 * TAU * t) + .001, 0); p['root@t'] = off; st = .046
    def ft(i, sd, H, F):
        c = (t + i * .21 + (.5 if sd > 0 else 0)) % 1; duty = .66; A = st * (1, 1.05, 1, .95, .85)[i]
        if c < duty: return F + V(0, 0, A * (.5 - c / duty))
        q_ = (c - duty) / (1 - duty); e = q_ * q_ * (3 - 2 * q_); return F + V(-sd * .004 * sin(np.pi * q_), .017 * sin(np.pi * q_), A * (e - .5))
    legs(p, off, ft)
    for k in range(6): p[f'abd{k+1}'] = qmul(quat(X, .012 * sin(2 * TAU * t - k * .6)), quat(YY, .018 * sin(TAU * t - k * .5)))
    return p
def flee(t):
    p = {}; c = sstep(0, .36, t) * sstep(1.0, .48, t); ant(p, t, .04, 1, fwd=.75, jit=.03)
    for k in range(6): p[f'abd{k+1}'] = quat(X, .05 - c * (.30, .46, .56, .60, .58, .50)[k])
    p['telson'] = quat(X, -.35 * c); f = .22 * (1 - c) - .05
    for s_, sd in (('L', 1), ('R', -1)): p[f'uro_{s_}'] = qmul(quat(YY, -sd * f), quat(X, -.35 * c))
    p['root@t'] = V(0, .004 * sin(TAU * t), 0); p['root'] = quat(X, -.10 * sin(TAU * t))
    legs(p, 0, lambda i, sd, H, F: V(H[0] + sd * (.046 + .008 * i), H[1] - .022 - .006 * i + .004 * sin(TAU * t + i), H[2] + .142 - .008 * i)); return p
def grabbed(t):
    p = {}; ant(p, t, .28, 1, jit=.10); c = .5 - .5 * np.cos(2 * TAU * t); c = c ** 1.6 * (1 if t < .5 else .6)
    for k in range(6): p[f'abd{k+1}'] = qmul(quat(X, .08 - c * .42), quat(YY, .05 * sin(TAU * t + k * .4)))
    p['telson'] = quat(X, -.3 * c); p['uro_L'] = quat(YY, -.15 * (1 - c)); p['uro_R'] = quat(YY, .15 * (1 - c)); p['root'] = qmul(quat(ZZ, .07 * sin(TAU * t)), quat(YY, .05 * sin(2 * TAU * t)))
    legs(p, 0, lambda i, sd, H, F: F + V(-sd * (.020 + .016 * sin(2 * TAU * t + i * 1.3 + sd)), .012 + .014 * sin(2 * TAU * t + i * 1.7 + sd * 2), .030 * sin(TAU * t * 2 + i * 2.1 + sd))); return p
C.clip('idle', 3.6, idle, 30); C.clip('walk', 1.0, walk, 20); C.clip('flee', .5, flee, 12); C.clip('grabbed', .8, grabbed, 20)
LOD = [('carapace', 10, 12), ('spine', 1, 3), ('horn', 4, 6), ('eye', 3, 6), ('ped', 3, 7), ('flagellum', 14, 3), ('spl', None), ('anp', 1, 3), ('anf', 5, 3), ('leg', 3, 5), ('mxp', 2, 5), ('mand', 2, 5), ('epistome', 2, 6),
  ('som', 6, 12), ('pleu', 3, 5), ('swim', 2, 4), ('telson', 5, 8), ('uro', 5, 8)]
if '--lod' in sys.argv:
    C.surfs = [s_ for s_ in C.surfs if not (s_.name.startswith('spine') and s_.bone != 'root')]; C.simplify(LOD); C.build(f'/root/w/tho-lan/public/assets/creatures/{NAME}_lod1.glb', 512, aod=.035, aosize=512, qn=84)
elif __name__ == '__main__': C.build(f'/root/w/tho-lan/public/assets/creatures/{NAME}.glb', SIZE, aod=.035, aosize=1024, qn=84, ormsize=min(1024, SIZE) if SIZE > 1024 else 768)
