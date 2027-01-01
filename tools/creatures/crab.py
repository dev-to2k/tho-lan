"""Red king crab (Paralithodes camtschaticus). python3 crab.py king_crab [tex]
Khắc, vẽ, bake, xuất bằng Blender (blender_kit.py), một lệnh ra GLB chính, GLB nhẹ và file .blend."""
import sys, numpy as np
from pathlib import Path
from critlib import *
NAME = 'king_crab'; SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 1536
OUT = Path(__file__).resolve().parents[2] / 'public/assets/creatures'; BLEND = '/mnt/project-files/studio/creatures/blend'
C = Creature(NAME); rng = np.random.default_rng(5); lp = lambda f: dict(ulist=f.uu); H = hexc; TAU = 2 * np.pi; sin = np.sin
DARK, MID, LIGHT, BROWN, CREAM, TIP, ORG = H('270d13'), H('571a25'), H('7f2f2b'), H('43271f'), H('cdb08a'), H('1f0c0c'), H('b9603a')
def pigment(P, a=0.):
    n1 = fbm(P, 26, 4, 1); n2 = fbm(P, 95, 4, 5); n3 = fbm(P, 520, 3, 9)
    c = mix(DARK, MID, sstep(.32, .58, n1 + a)); c = mix(c, LIGHT, sstep(.52, .78, n2 + a * .6) * .6); c = mix(c, BROWN, sstep(.5, .68, fbm(P, 38, 4, 21)) * .55); return c * (.66 + .68 * n3)[..., None]
micro = lambda P: (fbm(P, 900, 2, 31) - .5) * .0005 + (fbm(P, 220, 3, 33) - .5) * .0011
def crough(P, k=0.): return .46 + .3 * (fbm(P, 180, 3, 41) - .5) + .14 * sstep(.5, .7, fbm(P, 36, 3, 43)) + k
YC = .128
LB = np.array([[0, .040, .036], [0, -.036, .027], [.060, -.030, .040], [-.060, -.030, .040], [.050, .030, .026], [-.050, .030, .026], [0, -.075, .020], [0, .080, .018]])
LH = (.0105, .0085, .0095, .0095, .006, .006, .004, .004)
body = loft([(0, YC, .100, .0005), (0, YC, .0992, .022, .012, .012), (0, YC, .094, .036, .021, .019), (0, YC, .083, .052, .031, .027), (0, YC, .069, .067, .040, .032), (0, YC, .053, .081, .046, .036), (0, YC, .036, .093, .050, .038), (0, YC, .018, .102, .053, .040),
  (0, YC, 0, .108, .054, .040), (0, YC, -.018, .110, .053, .040), (0, YC, -.036, .108, .050, .038), (0, YC, -.053, .101, .045, .035), (0, YC, -.068, .090, .038, .031), (0, YC, -.081, .074, .030, .026), (0, YC, -.091, .054, .021, .020), (0, YC, -.097, .034, .012, .013), (0, YC, -.0985, .0005)], n=1.85, nb=2.3, dense=.35)
def lobes(P):
    q = P[..., None, [0, 2]] - LB[:, :2]; r = np.hypot(q[..., 0], q[..., 1]) / LB[:, 2]; return r
def big(u, v, P):
    up = sstep(.0, .02, P[..., 1] - YC); r = lobes(P); s = np.sort(r, -1); return up * ((np.exp(-r ** 2 * 1.1) * LH).sum(-1) - .0035 * gauss(s[..., 1] - s[..., 0], .28) * (s[..., 0] < 1.6) * .8 + .0016 * (fbm(P, 30, 3, 50) - .5))
bs = C.add('carapace', body, 0, 30, big=big, res=1.1, **lp(body)); GR = surf_grid(bs); dors = lambda P: P[..., 1] > YC + .004
T1 = scatter(GR[0], 300, .0085, 1, dors); T2 = scatter(GR[0], 1500, .0036, 2)
def body_shade(u, v, P, N):
    up = sstep(-.016, .002, P[..., 1] - YC); r = np.sort(lobes(P), -1); g = gauss(r[..., 1] - r[..., 0], .10) * (r[..., 0] < 1.6) * up; b1, t1 = bumps(P, T1, .0044, .0030, 1, 1.3); b2, t2 = bumps(P, T2, .0021, .0010, 2)
    c = pigment(P); c = mix(c, c * .45, g * .7); c = mix(c, c * .55, gauss(t1 - .2, .2) * .5); c = mix(c, ORG, sstep(.45, .95, t1) * .8); c = mix(c, LIGHT * 1.2, sstep(.5, .9, t2) * .5)
    low = CREAM * (.6 + .6 * fbm(P, 90, 4, 3))[..., None]; c = mix(mix(low, MID, sstep(.52, .7, fbm(P, 60, 3, 8)) * .5), c, up); gr = (1 - up) * gauss(np.mod(P[..., 2], .034) - .017, .0016)
    return (b1 * up + b2 * (.4 + .6 * up)) - g * .0016 - gr * .002 + micro(P), mix(c, c * .5, gr), crough(P, .08 * (1 - up))
bs.shade = body_shade
def spine_shade(k):
    def f(u, v, P, N):
        q = np.stack([np.cos(TAU * v), np.sin(TAU * v), u * 4 + k * 9], -1); n = fbm(q, 2.4, 4, k); c = mix(MID * .8, ORG, sstep(.1, .55, u + .4 * (n - .5))); c = mix(c, H('e0b486'), sstep(.55, .8, u) * .6); c = mix(c, TIP, sstep(.84, .95, u))
        return (n - .5) * .0006, c * (.7 + .6 * n)[..., None], .42 + .2 * (n - .5)
    return f
cnt = [0]
def spine(p, d, L, r, curl=V(0, 0, 0), nv=5, bone='root', mirror=False):
    d = unit(d); pr = (1.18, .86, .46, .05); ts = (0, .22, .62, 1); q = lambda t: p - d * .1 * L + d * L * t + curl * L * t * t
    f = loft([(*q(t), r * m) for t, m in zip(ts, pr)], up=(.3, 1, .15) if abs(d[1]) < .8 else (1, .1, .1)); k = cnt[0] % 4; cnt[0] += 1
    C.add('spine%d' % cnt[0], f, 0, nv, bone=bone, mirror=mirror, uvkey='sp%d' % k, shade=spine_shade(k), res=1.6, **lp(f))
p, n = scatter(GR[0], 74, .0165, 9, lambda P: P[..., 1] > YC + .016, GR[1])
for a, b in zip(p, n): L = rng.uniform(.0075, .0125) * (1.15 if abs(a[0]) < .03 else 1); spine(a, b + V(0, .1, .25), L, L * .36 + .0006, V(0, 0, .12), 6)
for z in np.linspace(.084, -.084, 13):  # marginal spines
    for sd in (1, -1):
        d2 = (GR[0][..., 2] - z) ** 2 + (GR[0][..., 1] - YC - .003) ** 2 + 9 * (np.sign(GR[0][..., 0]) != sd); i = np.unravel_index(d2.argmin(), d2.shape); L = rng.uniform(.011, .016); spine(GR[0][i], V(sd * 1., .22, .35 + z * 3), L, .0042, V(0, .12, .12), 6)
spine(V(0, .137, .094), V(0, .22, 1), .024, .0052, V(0, .25, 0), 7)
for sd in (1, -1): spine(V(sd * .010, .146, .088), V(sd * .35, .7, .8), .015, .0040, V(0, 0, .2), 6); spine(V(sd * .024, .136, .093), V(sd * .35, .25, 1), .015, .0040, V(0, .2, 0), 6)
# ---------- limbs ----------
def limb_shade(kind):
    def f(u, v, P, N):
        n = fbm(P, 110, 4, 3); th = TAU * v; lower = sstep(.25, .95, np.cos(th)) ; c = pigment(P, .04); c = mix(c, CREAM * (.55 + .7 * n)[..., None], lower * (.55 if kind < 3 else .15))
        b, t = bumps(P, LT, .0034, .0019, 4, 1.3); c = mix(c, ORG, sstep(.5, 1., t) * .45); rim = gauss(u - .92, .04) * (kind < 3); c = mix(c, ORG * 1.1, rim * .45); gv = gauss(u - .84, .018) * (kind < 3); c = mix(c, c * .4, gv * .7)
        d = b + micro(P) * .8 - .0011 * gv
        if kind == 3:
            st = vnoise(np.stack([np.cos(th) * 7, np.sin(th) * 7, u * 9], -1), 1.6, 5); d = d * .4 + (st - .5) * .0012; c = mix(c, BROWN * 1.2, .35 + .3 * (st - .5)); c = mix(c, H('1a0f0d'), sstep(.84, .95, u)); c = mix(c, ORG, gauss(u - .3, .2) * .25)
        return d, c, crough(P)
    return f
LT = [np.zeros((1, 3))]; LEGS = []; U3 = V(0, 1, 0); pend = []
def limb(name, f, nv, bone, kind, mirror, res=1.): sf = C.add(name, f, 0, nv, mirror=mirror, bone=bone, shade=limb_shade(kind), res=res, **lp(f)); pend.append(surf_grid(sf, 80, 60)[0]); return sf
def limb_spines(sf, bone, mirror, us, vs, L, ax):
    for u_ in us:
        for v_ in vs:
            a, b = np.array([u_ + rng.normal() * .012]), np.array([v_ + rng.normal() * .015]); p_, n_ = sf.pos(a, b)[0], sf.normals(a, b)[0]; l = L * rng.uniform(.7, 1.2); spine(p_, n_ + ax * .45, l, l * .30 + .0005, V(0, 0, 0), 4, bone, mirror)
for i, (az, z0, s) in enumerate(((27, .036, .97), (-1, .000, 1.0), (-31, -.038, .94))):
    a = np.radians(az); d = V(np.cos(a), 0, np.sin(a)); nn = np.cross(d, U3); h = V(.082, .112, z0); K = h + d * .158 * s + U3 * .112 * s; cr = K + d * .058 * s - U3 * .018; D = h + d * .338 * s + U3 * (.070 - h[1]); F = h + d * .372 * s - U3 * h[1]
    b = [f'leg{i+1}{c}_L' for c in 'abc']
    for s_, sd in (('L', 1), ('R', -1)):
        m = V(sd, 1, 1); C.bone(f'leg{i+1}a_{s_}', 'root', h * m); C.bone(f'leg{i+1}b_{s_}', f'leg{i+1}a_{s_}', K * m); C.bone(f'leg{i+1}c_{s_}', f'leg{i+1}b_{s_}', D * m); LEGS.append((i, sd, f'leg{i+1}', s_, h * m, K * m, F * m))
    I0 = h + (K - h) * .17; ax = unit(K - I0); ax2 = unit(D - cr)
    limb(f'l{i}0', seg(h - d * .022 - U3 * .006, I0 + ax * .006, .0195 * s, .95, .0172 * s, up=nn), 10, b[0], 1, True)
    m_ = limb(f'l{i}1', seg(I0, K, .0176 * s, .76, .0194 * s, bend=U3 * .006, up=nn), 12, b[0], 0, True); limb_spines(m_, b[0], True, (.22, .36, .50, .64, .78, .91), (.33, .5, .67), .0105, ax)
    c_ = limb(f'l{i}2', seg(K - unit(cr - K) * .007, cr, .0158 * s, .84, .0174 * s, bend=U3 * .004, up=nn, rim=1.08), 10, b[1], 1, True); limb_spines(c_, b[1], True, (.35, .6, .88), (.36, .52, .68), .0095, unit(cr - K))
    q_ = limb(f'l{i}3', seg(cr - ax2 * .005, D, .0152 * s, .74, .0102 * s, bend=d * .008 + U3 * .004, up=nn), 10, b[1], 0, True); limb_spines(q_, b[1], True, (.18, .32, .46, .60, .74, .90), (.38, .62), .0080, ax2)
    dk = bez(D - ax2 * .003, D + (F - D) * .5 + d * .013 + U3 * .004, F, 8); f = loft([(*p, .0100 * s * r, .0080 * s * r) for p, r in zip(dk, (.8, 1, .92, .78, .62, .44, .22, .03))], up=nn); limb(f'l{i}4', f, 8, b[2], 3, True)
CL = []
for sd, s_, s in ((-1, 'R', 1.0), (1, 'L', .70)):
    m = V(sd, 1, 1); h = V(.056, .108, .070) * m; K = V(.118, .142, .108) * m; cr = V(.126, .126, .152) * m; pd = unit(V(-.36, -.20, .90) * m); sdv = unit(np.cross(U3, pd)); un = np.cross(pd, sdv)
    for c_, pa, hd in (('a', 'root', h), ('b', f'clawa_{s_}', K), ('c', f'clawb_{s_}', cr + pd * .068 * s + un * .012 * s)): C.bone(f'claw{c_}_{s_}', pa, hd)
    A, Bn, Cn = (f'claw{c}_{s_}' for c in 'abc'); r = .0165 * (.45 + .55 * s); ax = unit(K - h)
    f = limb(f'c{s_}0', seg(h - ax * .02, K, r * .95, .9, r * 1.08, bend=U3 * .006), 12, A, 0, False); limb_spines(f, A, False, (.45, .65, .88), (.35, .5, .65), .011, ax)
    f = limb(f'c{s_}1', seg(K - unit(cr - K) * .009, cr + pd * .004, r * 1.02, .95, r * 1.15, rim=1.06), 12, Bn, 1, False); limb_spines(f, Bn, False, (.3, .55, .85), (.3, .43, .57, .7), .011, unit(cr - K))
    q_ = lambda a, b: cr + pd * a * s + un * b * s
    palm = loft([(*q_(t, y), w * s, hh * s) for t, y, w, hh in ((-.004, 0, .006, .006), (-.002, 0, .0125, .0135), (.008, .0005, .0165, .0195), (.024, .001, .0195, .0250), (.042, .000, .0195, .0262), (.058, -.002, .0172, .0245), (.068, -.006, .0135, .0185), (.074, -.008, .009, .012), (.076, -.008, .002, .002))], n=2.2)
    f = limb(f'c{s_}2', palm, 16, Bn, 1, False, 1.1); limb_spines(f, Bn, False, (.34, .48, .62, .76), (.34, .44, .56, .66), .0085 * (.4 + .6 * s), pd)
    fb = bez(q_(.060, -.011), q_(.098, -.020), q_(.117, .0045), 9); ft = bez(q_(.062, .0145), q_(.103, .0245), q_(.1185, .0025), 9); rr = (.85, 1, 1, .93, .82, .68, .5, .28, .03)
    def finger_shade(up_):
        def g(u, v, P, N):
            inner = sstep(.3, 1, (-1 if up_ else 1) * (N @ un)); n = fbm(P, 150, 4, 3); c = pigment(P, .02); c = mix(c, DARK * .7, sstep(.35, .9, u) * .6); tooth = .5 + .5 * np.cos(u * 62); c = mix(c, H('e3d3b4') * (.7 + .5 * n)[..., None], inner * sstep(.12, .3, u) * .9); c = mix(c, H('15090a'), sstep(.90, .97, u))
            b, t = bumps(P, LT, .003, .0016, 4); return b * (1 - inner) + inner * tooth * .0026 * s + micro(P) * .7, c, .38 + .2 * (n - .5)
        return g
    for nme, k_, bn, r0, up_ in (('fix', fb, Bn, .0118, False), ('mov', ft, Cn, .0108, True)): f = loft([(*p, r0 * s * a * .88, r0 * s * a) for p, a in zip(k_, rr)]); C.add(f'{nme}{s_}', f, 0, 10, bone=bn, shade=finger_shade(up_), **lp(f))
    CL.append((sd, s_, unit(sdv)))
LT = scatter(np.concatenate([a.reshape(-1, 3) for a in pend]), 2600, .0062, 12)
# ---------- face, antennae, abdomen ----------
e0, e1 = V(.010, .131, .091), V(.018, .1355, .107); ed = unit(e1 - e0); E = [(0, .0040), (.006, .0036), (.0095, .0042), (.0115, .0052), (.0145, .0056), (.0172, .0046), (.0188, .0026), (.0194, .0003)]
f = loft([(*(e0 + ed * a), r) for a, r in E]); C.add('eye', f, 0, 10, mirror=True, res=1.6, shade=lambda u, v, P, N: (0 * u, mix(pigment(P, .1), H('0a0807'), sstep(.0100, .0108, (P - e0) @ ed)), np.where((P - e0) @ ed > .0104, .10, .5)), **lp(f))
for s_, sd in (('L', 1), ('R', -1)): C.bone(f'ant_{s_}', 'root', V(sd * .027, .122, .093))
ashade = lambda u, v, P, N: (.0003 * np.cos(u * 160 * TAU / 2), mix(ORG, BROWN, sstep(.3, .7, fbm(P, 120, 3, 4))), .5 + 0 * u)
b = bez(V(.027, .122, .093), V(.050, .150, .165), V(.110, .175, .215), 14); f = loft([(*p, .0036 * (1 - k / 13) ** 1.2 + .0005 + .0018 * np.exp(-k)) for k, p in enumerate(b)], up=(0, 0, 1)); C.add('antenna', f, 0, 6, mirror=True, bone='ant_L', shade=ashade, **lp(f))
b = bez(V(.007, .119, .096), V(.009, .118, .125), V(.014, .137, .137), 8); f = loft([(*p, .0021 * (1 - k / 7) + .0004) for k, p in enumerate(b)], up=(1, 0, 0)); C.add('antennule', f, 0, 5, mirror=True, shade=ashade, **lp(f))
mk = [V(.026, .097, .060), V(.030, .096, .092), V(.021, .106, .110), V(.008, .113, .109)]
for i in range(3): f = seg(mk[i], mk[i+1], .0078 - .001 * i, .85); limb(f'mxp{i}', f, 8, 'root', 3 if i else 1, True, .9)
for y_, z_, r_ in ((.112, .093, .0085), (.103, .086, .0095)):
    f = loft([(.021, y_ + .002, z_ - .002, .003), (.018, y_ + .001, z_ + .004, r_ * .8), (.010, y_, z_ + .008, r_), (.003, y_, z_ + .009, r_ * .75), (.0008, y_, z_ + .009, .0005)]); C.add(f'mnd{z_}', f, 0, 10, mirror=True, shade=lambda u, v, P, N: (micro(P), mix(pigment(P), CREAM * .8, .45), crough(P)), **lp(f))
b = bez(V(0, .116, -.097), V(0, .070, -.090), V(0, .0835, .004), 12); f = loft([(*p, w, .009 * np.sqrt(w / .05)) for p, w in zip(b, (.026, .038, .047, .052, .053, .051, .046, .040, .033, .025, .014, .002))], n=2.4)
def abd_shade(u, v, P, N):
    s_ = np.mod(u * 7 + .25 * np.abs(P[..., 0]) / .05, 1); g = gauss(s_ - .5, .07); b, t = bumps(P, AT, .003, .0015, 3); c = mix(pigment(P, .05), CREAM * .9, .35 + .3 * sstep(.4, .6, fbm(P, 50, 3, 7))); return b - g * .002 + micro(P), mix(mix(c, c * .45, g), ORG, sstep(.4, .9, t) * .5), crough(P)
a_ = C.add('abdomen', f, 0, 16, shade=abd_shade, **lp(f)); AT = scatter(surf_grid(a_, 100, 100)[0], 260, .006, 3)
# ---------- bản chi tiết và node Blender ----------
def relief(sf, u, v, P, N):
    """Độ nhô (m) và mặt nạ: ma mụn lớn, mb mụn nhỏ hoặc mặt trong càng, mc rãnh, md bụng hoặc răng càng."""
    k = sf.name; sharp = gauss(u - .84, .018)
    if k == 'carapace':
        up = sstep(-.016, .002, P[..., 1] - YC); r = np.sort(lobes(P), -1); g = gauss(r[..., 1] - r[..., 0], .10) * (r[..., 0] < 1.6) * up; b1, t1 = bumps(P, T1, .0046, .0034, 1, 1.3); b2, t2 = bumps(P, T2, .0021, .0011, 2); gr = (1 - up) * gauss(np.mod(P[..., 2], .034) - .017, .0016)
        return b1 * up + b2 * (.4 + .6 * up) - g * .0020 - gr * .0022, dict(ma=t1 * up, mb=t2, mc=np.maximum(g, gr), md=1 - up)
    if k == 'abdomen': s_ = np.mod(u * 7 + .25 * np.abs(P[..., 0]) / .05, 1); g = gauss(s_ - .5, .07); h, t = bumps(P, AT, .003, .0015, 3); return h - g * .002, dict(ma=t, mc=g)
    if k[:3] in ('fix', 'mov'):
        un = UN[k[3]]; inner = sstep(.3, 1, (-1 if k[0] == 'm' else 1) * (N @ un)); tooth = .5 + .5 * np.cos(u * 62); h, t = bumps(P, LT, .003, .0016, 4); return h * (1 - inner) + inner * tooth * .0026 * (1. if k[3] == 'R' else .7), dict(ma=t * (1 - inner), mb=inner, md=tooth)
    if k[0] in 'lc' or k.startswith('mxp'):
        tip = KIND(k) == 3; h, t = bumps(P, LT, .0036, .0023, 4, 1.3); w = sstep(.8, .3, u) * .6 if tip else 1.; return h * w - .0013 * sharp * (not tip), dict(ma=t * w, mc=sharp * (not tip))
    return 0. * u, {}
KIND = lambda k: (1, 0, 1, 0, 3)[int(k[2])] if k[0] == 'l' else (0, 1, 1)[int(k[2])] if k[0] == 'c' else 1 if k == 'mxp0' else 3
UN = {s_: np.cross(unit(V(-.36 * sd, -.20, .90)), d_) * 1. for sd, s_, d_ in CL}

def skins():
    import blender_kit as bk
    # Cua chỉ sống ở Vịnh Sương, đèn lặn rọi thẳng rất gắt: nền phải tối và no, chỉ gai với viền khớp được sáng.
    K = dict(ink='100507', wine='1e080b', red='38120f', fire='4e1a18', orange='95502c', ember='6c2413', brown='2f1812', cream='c8a878', bone='7c5a3c', violet='30141f', silt='4a4234', olive='332f1c')
    made = {}
    class Skin(bk.Tree):
        def __init__(s, name): super().__init__(name); s.u, s.v, s.ma, s.mb, s.mc, s.md = (s.attr(k) for k in ('u', 'v', 'ma', 'mb', 'mc', 'md'))
        def grain(s, k=1.):
            pit = s.cells(560, s.warp(.001, 250, 4))[0]; return (s.noise(900, 2, 31) - .5) * (.0006 * k) + (s.noise(300, 3, 33) - .5) * (.0014 * k) + (s.noise(85, 3, 35) - .5) * (.0019 * k) - s.step(.00055, .0002, pit) * (.00025 * k)
        def base(s, lit=0.):
            """nâu đỏ ngả tím như cua sống, loang rượu vang, lấm tấm"""
            q = s.warp(.020, 34, 3); f = s.noise(120, 4, 5); c = s.mix(K['wine'], K['red'], s.step(.36, .56, s.noise(26, 4, 1, q) + (f - .5) * .5 + lit)); c = s.mix(c, K['fire'], s.step(.52, .68, s.noise(42, 4, 21, q) + (f - .5) * .4 + lit) * .7)
            c = s.mix(c, K['brown'], s.step(.54, .66, s.noise(34, 4, 14, q)) * .6); c = s.mix(c, K['violet'], s.step(.46, .60, s.noise(22, 3, 17, q)) * .75); c = s.mix(c, K['ink'], s.step(.57, .67, s.noise(200, 3, 61)) * .65); c = s.mix(c, K['bone'], s.step(.64, .72, s.noise(260, 3, 71)) * .35)
            return s.scale(c, .40 + 1.2 * s.noise(560, 3, 9))
        def wet(s, k=0.): return .58 + (s.noise(180, 3, 41) - .5) * .3 + s.step(.48, .62, s.noise(36, 3, 43)) * .2 + k
        def worn(s, c, ro, h, k=1.):
            e = s.edge(); top = s.step(.35, .9, s.facing()) * k; f = s.noise(210, 3, 83) - .5; c = s.mix(c, K['orange'], s.step(.515, .56, e + f * .05) * .35); c = s.mix(c, K['ink'], s.step(.49, .44, e) * .7)
            w = s.step(.56, .63, s.noise(42, 4, 81, s.warp(.016, 55, 5)) + f * .25) * top; m = s.step(.55, .62, s.noise(32, 4, 91, s.warp(.025, 36, 9)) + f * .35) * top * (1 - w); tuft = s.noise(480, 2, 93)
            c = s.mix(c, s.scale(K['bone'], .5 + .9 * s.noise(420, 3, 84)), w * .22); c = s.mix(c, s.scale(K['olive'], .2 + 1.5 * tuft), m * .35); d = top * s.step(.48, .66, s.noise(50, 4, 95)) * .12; c = s.mix(c, K['silt'], d); return c, ro + m * .3 + w * .12 + d * .2, h + m * (tuft - .4) * .0013
        def knobs(s, c, t, k=1.):
            vary = .25 + s.step(.38, .64, s.noise(90, 2, 77)) * .75; c = s.mix(c, K['ink'], s.gauss(t - .14, .13) * .8); c = s.mix(c, K['orange'], s.step(.50, .85, t) * vary * (.7 * k)); return s.mix(c, K['cream'], s.step(.78, .98, t) * vary * k)
        def belly(s): return s.scale(s.mix(K['bone'], K['cream'], s.noise(50, 3, 7)), .15 + .60 * s.noise(130, 4, 3))
    def carapace(t):
        c, ro, h = t.worn(t.base(), t.wet(), t.grain(), 1 - t.ma); c = t.mix(c, K['orange'], t.step(.5, .9, t.mb) * .6); c = t.mix(c, K['ink'], t.mc * .8); c = t.knobs(c, t.ma)
        return t.mix(c, t.mix(t.belly(), K['fire'], t.step(.54, .68, t.noise(60, 3, 8)) * .45 + t.mc * .3), t.md), ro + t.mc * .12, h
    def thorn(k):
        def f(t):
            n = t.noise(170, 3, k + 2); w = t.u + (n - .5) * .25; c = t.mix(K['red'], K['ember'], t.step(.02, .22, w)); c = t.mix(c, K['orange'], t.step(.18, .36, w)); c = t.mix(c, K['cream'], t.step(.36, .58, w)); c = t.mix(c, K['brown'], t.step(.90, .98, w) * .7); return t.scale(c, .5 + .85 * n), .34 + (n - .5) * .3, t.grain(.4)
        return f
    def limb(kind):
        def f(t):
            n = t.noise(110, 4, 3); rag = (t.noise(60, 3, 15) - .5) * .9; low = t.step(-.40, -.90, t.facing() + rag * .4); c = t.base(.03); h = t.grain(.9)
            if kind < 3: c = t.mix(c, K['ink'], t.gauss(t.u - .62 + (n - .5) * .1, .05) * .35); c = t.mix(c, K['orange'], t.gauss(t.u - .46 + (n - .5) * .12, .07) * .18)
            c, ro, h = t.worn(c, t.wet(), h, .8); c = t.mix(c, t.belly(), low * (.7 if kind < 3 else .3))
            if kind < 3: e = t.u + (n - .5) * .05; c = t.mix(c, t.scale('80563a', .45 + .9 * n), t.max(t.step(.90, .925, e), t.step(.07, .04, e)) * .8); c = t.mix(c, K['ember'], t.gauss(e - .880, .018) * .8); c = t.mix(c, K['ink'], t.mc * .85)
            else: st = t.noise(6, 2, 5, bk.E(t, t.node('ShaderNodeCombineXYZ', t.cos(t.v * TAU) * 1.3, t.math('SINE', t.v * TAU) * 1.3, t.u * 1.8).outputs[0])); c = t.mix(c, t.scale(K['brown'], .3 + 1.5 * st), .45); h = h + (st - .5) * .0016; c = t.mix(c, K['ink'], t.step(.80, .93, t.u)); ro = ro + .1
            return t.knobs(c, t.ma, .35), ro, h
        return f
    def finger(t):
        n = t.noise(150, 4, 3); c = t.mix(t.base(.03), K['ink'], t.step(.45, .9, t.u) * .7); c = t.mix(c, t.scale(K['cream'], .45 + .5 * n + .25 * t.md), t.mb * t.step(.10, .26, t.u) * .95); c = t.mix(c, K['ink'], t.step(.91, .97, t.u)); return t.knobs(c, t.ma * t.step(.7, .4, t.u)), .34 + (n - .5) * .3, t.grain(.6)
    def eyes(t):
        s_ = (t.x - e0[0]) * ed[0] + (t.y - e0[1]) * ed[1] + (t.z - e0[2]) * ed[2]; ball = t.step(.0100, .0108, s_); return t.mix(t.mix(t.base(.1), K['orange'], t.gauss(s_ - .0095, .0009) * .9), '0a0807', ball), .5 - ball * .45, t.grain(.5) * (1 - ball)
    def feeler(t): n = t.noise(120, 3, 4); b = .5 + .5 * t.cos(t.u * 160 * np.pi); return t.scale(t.mix(t.mix(K['orange'], K['ember'], t.step(.35, .6, n)), K['cream'], t.step(.56, .62, t.noise(40, 2, 6)) * .6), .55 + .3 * b + .35 * n), .48 + (n - .5) * .2, b * .00025
    def mouth(t): return t.mix(t.base(.05), t.belly(), .55), t.wet(), t.grain(.8)
    def abdomen(t): c = t.mix(t.belly(), t.base(.06), .25 + t.step(.42, .6, t.noise(50, 3, 7)) * .5); return t.knobs(t.mix(c, K['ink'], t.mc * .7), t.ma * .9), t.wet(.05), t.grain()
    def pick(sf):
        k = sf.name
        if k.startswith('spine'): j = int(sf.uvkey[-1]); key, fn = f'gai_{j}', thorn(j)
        elif k.startswith('ant'): key, fn = 'rau', feeler
        elif k in ('carapace', 'eye', 'abdomen'): key, fn = k, dict(carapace=carapace, eye=eyes, abdomen=abdomen)[k]
        elif k[:3] in ('fix', 'mov'): key, fn = 'ngon_cang', finger
        elif k.startswith('mnd'): key, fn = 'mieng', mouth
        else: key, fn = f'chan_{KIND(k)}', limb(KIND(k))
        if key not in made: t = Skin(key); made[key] = t.out(*fn(t))
        return made[key]
    return pick
# ---------- clips ----------
X, YY, ZZ = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)
def legs(p, off, fn):
    for i, sd, nme, s_, h, K, F in LEGS: leg_pose(p, f'{nme}a_{s_}', f'{nme}b_{s_}', h, K, F, fn(i, sd, h, F) - off)
def claws(p, t, amp, open_, lift=0., sp=1):
    for sd, s_, _ in CL:
        w = TAU * t * sp + sd; p[f'clawa_{s_}'] = qmul(quat(YY, sd * amp * .5 * sin(w)), quat(X, -lift + amp * .4 * sin(w + 1))); p[f'clawb_{s_}'] = qmul(quat(YY, sd * amp * .6 * sin(w + .8)), quat(X, -lift * .6 + amp * .5 * sin(w + 2.)))
        p[f'clawc_{s_}'] = quat(X, -open_ * (.5 + .5 * sin(w * (2 if sp > 1 else 1) + sd)))
    for s_, sd in (('L', 1), ('R', -1)): p[f'ant_{s_}'] = qmul(quat(YY, .18 * sin(TAU * t * sp + sd)), quat(X, .14 * sin(TAU * t * 2 * sp + sd * 2)))
def idle(t):
    p = {}; off = V(0, .004 * sin(TAU * t), .0015 * sin(TAU * t + 1)); p['root@t'] = off; claws(p, t, .10, .28)
    def ft(i, sd, h, F):
        c = (t - (.15 if sd > 0 else .65)) % 1; return F + (V(-sd * .012, .022, .012) * sin(np.pi * c / .25) if i == 0 and c < .25 else 0)
    legs(p, off, ft); return p
def gait(t, st, lift, duty, bob):
    p = {}; off = V(.002 * sin(TAU * t), bob * sin(2 * TAU * t), 0); p['root@t'] = off; p['root'] = quat(ZZ, 0)
    def ft(i, sd, h, F):
        c = (t + i * .30 + (.5 if sd > 0 else 0)) % 1
        if c < duty: return F + V(0, 0, st * (.5 - c / duty))
        q = (c - duty) / (1 - duty); e = q * q * (3 - 2 * q); return F + V(-sd * .010 * sin(np.pi * q), lift * sin(np.pi * q), st * (e - .5))
    legs(p, off, ft); return p
def walk(t): p = gait(t, .085, .034, .64, .0025); claws(p, t, .07, .12); return p
def flee(t):
    p = gait(t, .135, .040, .55, .005); p['root@t'] = p['root@t']; claws(p, t, .10, .5, .12); return p
def grabbed(t):
    p = {}; claws(p, t, .30, .75, .18, 2); p['root'] = qmul(quat(ZZ, .05 * sin(TAU * t)), quat(X, .05 * sin(TAU * t * 2)))
    legs(p, 0, lambda i, sd, h, F: F + V(-sd * (.055 + .050 * sin(2 * TAU * t + i * 1.4 + sd)), .030 + .045 * sin(2 * TAU * t + i * 1.8 + sd * 2), .060 * sin(TAU * t * 2 + i * 2.1 + sd))); return p
C.clip('idle', 4.0, idle, 30); C.clip('walk', 1.1, walk, 22); C.clip('flee', .5, flee, 14); C.clip('grabbed', .8, grabbed, 20)
LOD = [('carapace', 11, 18), ('spine', 1, 3), ('l', 5, 7), ('c', 5, 8), ('fix', 4, 6), ('mov', 4, 6), ('eye', 3, 6), ('antennule', 3, 3), ('antenna', 5, 3), ('mxp', 2, 5), ('mnd', 2, 5), ('abdomen', 5, 8)]
k_ = [0]
def keep(s_):
    if not (s_.name.startswith('spine') and s_.bone.startswith('leg')): return True
    k_[0] += 1; return k_[0] % 2 == 0
def thin(): C.surfs = [s_ for s_ in C.surfs if keep(s_)]; C.simplify(LOD)
if __name__ == '__main__':
    import blender_kit as bk
    bk.fresh(); C.pack(SIZE, pad=5); maps = bk.bake_creature(C, relief, skins(), SIZE, step=.0011, ao=.07, reach=.003)
    bk.ship(C, maps, OUT, BLEND, thin, dict(size=SIZE, orm=768, q=(80, 74, 75)), dict(size=640, orm=320, q=(70, 74, 60)))
