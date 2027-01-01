"""Tôm hùm bông sống, Panulirus ornatus. Xuất cả hai bản:

    python3 tools/creatures/ornate_lobster.py            # bản chính + bản nhẹ
    python3 tools/creatures/ornate_lobster.py 512 main   # thử nhanh: cỡ texture, chỉ một bản (main|lite)

Mét, +Y lên, mặt nhìn +Z, gốc dưới chân. Dựng ở cỡ 0,315 m rồi nhân SC lên 0,35 m lúc xuất.
Clip walk: WALK_STRIDE mét mỗi sải, WALK_CYCLES sải mỗi vòng (quãng đường mỗi vòng = tích hai số).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = os.path.join(ROOT, 'public/assets/creatures'); BLEND = '/mnt/project-files/studio/creatures/blend'
NAME = 'ornate_lobster'
SC = 1.11                                  # cỡ xuất / cỡ dựng
WALK_STRIDE, WALK_CYCLES, WALK_TIME = .20, 4, 1.0
TAU = 2 * np.pi; sin, cos = np.sin, np.cos
X, Y_, Z_ = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)


class Lobster(Creature):
    """Creature của critlib, thêm: râu bảy xương, nhân tỉ lệ lúc xuất, bộ xương rút gọn cho bản nhẹ."""
    def mesh(s):
        """critlib chỉ nhận 4 xương mỗi mặt; râu có 7 xương nên gán trọng số lại theo từng đỉnh."""
        M = super().mesh(); B = s.bidx(); off = 0
        for sf in s.surfs:
            n = len(sf.us) * len(sf.vs)
            for sd in ('L', 'R')[:1 + sf.mirror]:
                if sf.name == 'flagellum':
                    sl = slice(off, off + n); G = np.array([g for _, g in flag_w(None, M['P'][sl] * V(1 if sd == 'L' else -1, 1, 1))]).T; o = np.argsort(-G, 1, kind='stable')[:, :4]
                    M['W'][sl] = np.take_along_axis(G, o, 1); M['J'][sl] = np.array([B[f'whip{k+2}_{sd}'] for k in range(NF)])[o]; M['J'][sl][M['W'][sl] == 0] = 0
                off += n
        return M

    def write(s, path, rate=None):
        """GLB thô cho Blender nhập: lưới, xương, clip ở cỡ thật. rate: số khung mỗi clip của bản nhẹ, khi đó bỏ xương mắt, chân bụng và nửa ngoài râu con."""
        M = s.mesh(); M['P'] = M['P'] * SC; B = s.bidx(); bones, clips, size = s.bones, s.clips, s.size
        if rate:
            for n, pa, _ in bones:
                if n.startswith('eye') or n.startswith('anf') and n[4] == 'b': M['J'][M['J'] == B[n]] = B[pa]
        names = [b[0] for b in bones]; par = {b[0]: b[1] for b in bones}; keep = {'root'}
        for i in set(M['J'][M['W'] > 0].ravel()) if rate else range(len(names)):
            n = names[i]
            while n: keep.add(n); n = par[n]
        s.bones = [(n, p, h * SC) for n, p, h in bones if n in keep]; new = s.bidx(); M['J'] = np.array([new.get(n, 0) for n in names])[M['J']]; s.clips = []
        for name, dur, fn, n in clips:
            n = rate[name] if rate else n; poses = [{k: v * SC if '@' in k else v for k, v in fn(i / n).items()} for i in range(n)]
            # mọi clip đều ghi đủ xương có cử động, để chuyển clip không kẹt tư thế cũ; bản nhẹ bỏ xương lệch dưới 2,5 độ so với tư thế gốc
            live = [k for k in MOVING if k in keep and not (rate and all(abs(p.get(k, (0, 0, 0, 1))[3]) > cos(.022) for p in poses))]
            poses = [{**{k: p.get(k, V(0, 0, 0, 1)) for k in live}, 'root@t': p['root@t']} for p in poses]; s.clips.append((name, dur, lambda t, P=poses, n=n: P[int(round(t * n)) % n], n))
        s.mesh = lambda: M; s.size = 4; s.tex = dict(col=np.ones((4, 4, 3)), nor=np.ones((4, 4, 3)), rough=np.ones((4, 4)))
        super().write(path); del s.mesh, s.tex; s.bones, s.clips, s.size = bones, clips, size


C = Lobster(NAME); rng = np.random.default_rng(5)
lp = lambda f: dict(ulist=f.uu)


def podo(p0, p1, r, flat, r1, bend, up, rim=1.14):
    """đốt chân gọn hơn critlib.seg: 7 vòng"""
    k = ((0, .2), (.035, .78), (.16, .90), (.5, 1.02), (.84, 1.0), (.94, rim), (1, .38))
    return loft([(*(p0 + (p1 - p0) * t + bend * 4 * t * (1 - t)), m * (r + (r1 - r) * t), m * (r + (r1 - r) * t) * flat) for t, m in k], up=up, n=2.2)

# ---------- giáp đầu ngực ----------
YC = .060
cara = loft([(0, YC+.002, .1515, .0002), (0, YC+.002, .151, .018, .012, .014), (0, YC+.001, .147, .026, .018, .021), (0, YC, .139, .0315, .0235, .025), (0, YC, .130, .0345, .0275, .027),
  (0, YC, .121, .037, .030, .028), (0, YC, .112, .0385, .032, .029), (0, YC, .104, .0395, .033, .029), (0, YC, .097, .0402, .0335, .0295), (0, YC, .090, .041, .034, .030), (0, YC, .083, .042, .0345, .030),
  (0, YC, .074, .043, .0355, .030), (0, YC, .060, .0435, .0358, .030), (0, YC, .046, .0426, .035, .0295), (0, YC, .034, .041, .0338, .029),
  (0, YC, .0235, .0392, .0325, .0275), (0, YC, .0195, .0375, .0305, .026), (0, YC, .0185, .033, .027, .023)], n=2.25, nb=2.6, taper=.32, dense=.45)
phi = lambda P: np.arctan2(np.abs(P[..., 0]), P[..., 1] - YC)
zg = lambda ph: .086 + .030 * sstep(.15, 1.5, ph)
def cara_big(u, v, P):
    ph, z = phi(P), P[..., 2]; d = z - zg(ph); m = sstep(2.1, 1.6, ph)
    return m * (-.0026 * gauss(d, .0055) + .0013 * gauss(d - .012, .010) * sstep(0, .5, ph) - .0011 * gauss(ph - .62, .09) * sstep(.080, .070, z))
body = C.add('carapace', cara, 0, 26, big=cara_big, res=1.25, **lp(cara))
GR = surf_grid(body); G0, N0 = GR; ph0 = np.arctan2(G0[..., 0], G0[..., 1] - YC)
T1 = scatter(G0, 270, .0060, 1, lambda P: phi(P) < 1.75); T2 = scatter(G0, 2600, .0019, 2, lambda P: phi(P) < 1.95)
HORN = V(.0145, .088, .136)
def on_body(z, ph):
    i = np.unravel_index(((G0[..., 2] - z) ** 2 * 900 + (ph0 - ph) ** 2).argmin(), ph0.shape); return G0[i], N0[i]

# ---------- gai ----------
cnt = [0]
def spine(p, d, L, r, curl=V(0, 0, 0), nv=5, bone='root', mirror=False, small=False):
    d = unit(d); q = lambda t: p - d * .15 * L * (1 - t) + d * L * t + curl * L * t * t
    pr = lambda t: r * (1 - t) ** .8 * (1 + .3 * (t < .1)) + r * .03
    f = loft([(*q(t), pr(t)) for t in ((0, .5, 1) if small else (0, .35, .7, 1))], up=(1, .1, .05)); cnt[0] += 1; k = cnt[0] % 4
    C.add(('tiny%d' if small else 'spine%d') % cnt[0], f, 0, nv, bone=bone, mirror=mirror, uvkey='sp%d' % k, res=2.4, **lp(f))
rows = [(.1285, .46, 12.5), (.1145, .43, 9.5), (.1015, .44, 7.5), (.134, .9, 9), (.120, .88, 8), (.107, .86, 6.5), (.136, 1.35, 8), (.123, 1.32, 7.5), (.109, 1.28, 6),
        *[(z, p + .05 * (j % 2), L) for j, (z, L) in enumerate(((.079, 6.8), (.067, 6), (.055, 5.4), (.043, 4.8), (.032, 4.2))) for p in (.22, .55, .9, 1.25)]]
for z, ph, L in rows:
    for sg in (1, -1):
        p, n = on_body(z + rng.normal() * .0012, sg * (ph + rng.normal() * .03)); L2 = L * .001 * rng.uniform(.82, 1.18)
        spine(p, n * .62 + V(0, .05, .95), L2, L2 * .27 + .0006, V(0, .22, .05), 5, small=L < 5.6)

# ---------- hai sừng, mắt, tấm gốc râu ----------
hk = bez(V(.0125, .0745, .129), V(.0172, .0985, .138), V(.0150, .1080, .1715), 9); hr = np.array([1.5, 1.22, 1.02, .88, .74, .57, .39, .2, .02])
horn = loft([(*p, .0045 * r, .0078 * r, .0066 * r) for p, r in zip(hk, hr)])
hs = C.add('horn', horn, 0, 10, mirror=True, res=1.7, **lp(horn)); HT = scatter(surf_grid(hs, 120, 60)[0], 160, .0016, 5)
e0, e1 = V(.0150, .0710, .140), V(.0285, .0770, .1515); ed = unit(e1 - e0)
for s_, sd in (('L', 1), ('R', -1)): C.bone(f'eye_{s_}', 'root', (e0 + ed * .004) * V(sd, 1, 1))
eye = loft([(*(e0 + ed * a), b) for a, b in ((0, .0042), (.006, .0038), (.0098, .0041), (.0110, .0050), (.0137, .0063), (.0167, .0066), (.0192, .0056), (.0209, .0036), (.0215, .0004))])
C.add('eye', eye, 0, 11, mirror=True, bone='eye_L', res=1.5, **lp(eye))
# bốn gai tấm gốc râu, xếp hình vuông, không gai li ti
plate = loft([(0, .0700, .146, .0135, .0095), (0, .0705, .1535, .0125, .0085), (0, .0700, .1580, .0095, .0062), (0, .0700, .1595, .0030, .0020)], n=2.7)
C.add('plate', plate, 0, 12, **lp(plate))
spine(V(.0062, .0765, .1530), V(.12, .62, .8), .0115, .0023, V(0, .12, .1), 6, mirror=True); spine(V(.0070, .0690, .1570), V(.2, .30, .95), .0090, .0020, mirror=True)

# ---------- hai râu lớn ----------
pdir = lambda az, el: V(sin(az) * cos(el), sin(el), cos(az) * cos(el))
AZ0, EL0 = .42, .26; D0 = pdir(AZ0, EL0)
AB = [V(.0225, .0575, .134)]; [AB.append(AB[-1] + D0 * L) for L in (.0240, .0235, .0250)]
LF = .435; CUT = np.array([0, .09, .20, .33, .48, .64, .81]); FB = AB[3] - D0 * .004; NF = len(CUT); NA = NF + 2
for s_, sd in (('L', 1), ('R', -1)):
    m = V(sd, 1, 1)
    for k in range(NA): C.bone(f'whip{k}_{s_}', f'whip{k-1}_{s_}' if k else 'root', (AB[0] if k == 0 else AB[2] if k == 1 else FB + D0 * LF * CUT[k - 2]) * m)
pts = []
for i, r in enumerate((.0148, .0136, .0114)):
    f = podo(AB[i] - (AB[i+1] - AB[i]) * .16, AB[i+1] + (AB[i+1] - AB[i]) * .06, r, .90, r * .93, V(0, 0, 0), Y_); bn = 'whip0_L' if i < 2 else 'whip1_L'
    sf = C.add(f'ped{i}', f, 0, 14, mirror=True, bone=bn, res=1.3, **lp(f)); pts.append(scatter(surf_grid(sf, 120, 90)[0], 100, .0040, 20 + i))
    U = np.array([.45, .8, .72, .5, .82, .78]); W = np.array([.38, .36, .5, .6, .64, .22]); pp, nn = sf.pos(U, W), sf.normals(U, W)
    for a, b in zip(pp, nn): spine(a, b * .75 + D0 * .7, rng.uniform(.0060, .0095), .0021, D0 * .2, 5, bn, True)
PT = np.concatenate(pts)
fr = lambda t: .0042 * (1 - t) ** .85 + .00045 + .0024 * np.exp(-t * 55)
ts = np.linspace(0, 1, 30) ** 1.1
fl = loft([(*(FB + D0 * LF * t), fr(t)) for t in ts], up=(0, 1, 0))
def flag_w(u, P):
    s_ = np.clip((P - FB) @ D0 / LF, 0, 1); mid = (CUT + np.append(CUT[1:], 1.)) / 2; x = np.interp(s_, mid, np.arange(NF))
    return [(f'whip{k+2}_L', np.clip(1 - np.abs(x - k), 0, 1)) for k in range(NF)]
C.add('flagellum', fl, 0, 10, mirror=True, bone='whip2_L', res=1.25, **lp(fl))
for k in range(14):
    t = .02 + .42 * (k / 14) ** 1.1; a = k * 2.4; s1 = unit(np.cross(D0, Y_)); n = s1 * cos(a) + np.cross(D0, s1) * sin(a); p = FB + D0 * LF * t
    f = loft([(*(p + n * fr(t) * .8), .0008), (*(p + n * (fr(t) + .0023) + D0 * .0019), .00005)], up=(1, .1, .2)); j = int(np.searchsorted(CUT, t) - 1)
    C.add(f'tinyf{k}', f, 0, 3, mirror=True, bone=f'whip{j+2}_L', uvkey='spl', res=2.5, **lp(f))

# ---------- râu con ----------
q = [V(.0052, .0680, .152), V(.0080, .0750, .170), V(.0100, .0850, .186), V(.0115, .0970, .200)]
ANT2 = ((V(.018, .124, .224), V(.040, .140, .262)), (V(.0125, .132, .218), V(.016, .168, .246)))
bzs = [bez(q[3], m, e, 9) for m, e in ANT2]
for s_, sd in (('L', 1), ('R', -1)):
    m = V(sd, 1, 1); C.bone(f'anl_{s_}', 'root', q[0] * m)
    for i, b in enumerate(bzs): C.bone(f'anf{i}a_{s_}', f'anl_{s_}', q[3] * m); C.bone(f'anf{i}b_{s_}', f'anf{i}a_{s_}', b[4] * m)
for i in range(3): f = podo(q[i], q[i+1], .0025 - .0003 * i, .95, .0025 - .0003 * i, V(0, 0, 0), Y_); C.add(f'anp{i}', f, 0, 5, mirror=True, bone='anl_L', uvkey='anp', **lp(f))
for i, b in enumerate(bzs):
    f = loft([(*p, .0014 * (1 - k / 8) ** .8 + .00028) for k, p in enumerate(b)], up=(0, 0, 1))
    C.add(f'anf{i}', f, 0, 4, mirror=True, weights=(lambda i: lambda u, P: [(f'anf{i}a_L', 1 - sstep(.3, .7, u)), (f'anf{i}b_L', sstep(.3, .7, u))])(i), res=.9, **lp(f))

# ---------- chân ----------
LEGS = []
for i, (az, zi, kr, ky, reach) in enumerate(((56, .117, .056, .074, .124), (27, .102, .067, .084, .152), (2, .086, .070, .087, .158), (-26, .070, .066, .083, .152), (-52, .055, .056, .074, .134))):
    a = np.radians(az); d = V(cos(a), 0, sin(a)); up = Y_; nn = np.cross(d, up); H = V(.0225, .0395, zi)
    K = H + d * kr + up * (ky - H[1]); cr = K + d * .0175 - up * .005; F = H + d * reach - up * H[1]; D = F - d * .012 + up * .0240; sc = (.95, 1, 1, .95, .86)[i]
    b = [f'leg{i}{c}_L' for c in 'abc']
    for s_, sd in (('L', 1), ('R', -1)):
        m = V(sd, 1, 1); C.bone(f'leg{i}a_{s_}', 'root', H * m); C.bone(f'leg{i}b_{s_}', f'leg{i}a_{s_}', K * m); C.bone(f'leg{i}c_{s_}', f'leg{i}b_{s_}', D * m); LEGS.append((i, sd, s_, H * m, K * m, D * m, F * m))
    I0 = H + (K - H) * .22; lv = .0066 * sc
    parts = [(podo(H - d * .010 - up * .004, I0 + (K - H) * .05, .0078 * sc, .9, .0066 * sc, up * 0, nn), 0, b[0], 8), (podo(I0, K, lv, .74, lv * .98, up * .0025, nn), 0, b[0], 9),
             (podo(K - unit(cr - K) * .0035, cr, .0055 * sc, .84, .0060 * sc, up * .0016, nn, 1.06), 1, b[1], 8), (podo(cr - unit(D - cr) * .002, D, .0052 * sc, .74, .0038 * sc, d * .004 + up * .002, nn), 2, b[1], 8)]
    for j, (f, kd, bn, nv) in enumerate(parts): C.add(f'leg{i}_{j}', f, 0, nv, mirror=True, bone=bn, res=.95, **lp(f))
    dk = bez(D - (F - D) * .06, D + (F - D) * .5 + d * .0045 + up * .001, F, 6); f = loft([(*p, .0037 * sc * r) for p, r in zip(dk, (.8, .95, .85, .66, .40, .05))], up=nn)
    C.add(f'leg{i}_4', f, 0, 7, mirror=True, bone=b[2], res=1., **lp(f))
    spine(K + up * .0050 * sc - d * .002, d * .8 + up * .6, .0066, .0017, V(0, .1, 0), 4, b[0], True, True); spine(cr + up * .0045 * sc - d * .001, d * .9 + up * .35, .0045, .0013, V(0, 0, 0), 4, b[1], True, True)

# ---------- miệng ----------
mk = [V(.0110, .0365, .118), V(.0140, .0330, .141), V(.0115, .0420, .158), V(.0068, .0520, .1600)]
C.bone('mxp_L', 'root', mk[1]); C.bone('mxp_R', 'root', mk[1] * V(-1, 1, 1))
for z_, y_, r_ in ((.1470, .0462, .0054), (.139, .0392, .0060)):
    f = loft([(.0125, y_ + .004, z_, .002), (.0115, y_ + .003, z_ + .003, r_ * .8), (.006, y_, z_ + .005, r_), (.0015, y_ - .001, z_ + .006, r_ * .7), (.0005, y_ - .001, z_ + .0062, .0004)], up=(0, 1, 0))
    C.add(f'mand{z_}', f, 0, 9, mirror=True, res=.8, **lp(f))
for i in range(3): f = podo(mk[i], mk[i+1], .0056 - .0007 * i, .85, .0054 - .0007 * i, V(.001, -.001, .001), Y_); C.add(f'mxp{i}', f, 0, 7, mirror=True, bone='mxp_L' if i else 'root', res=.9, **lp(f))

# ---------- bụng: trơn, không rãnh ngang ----------
ZA = np.array([.0225, .0000, -.0225, -.0445, -.0660, -.0865, -.1060]); YA = np.array([.0585, .0580, .0560, .0525, .0480, .0430, .0385])
HW = (.0374, .0370, .0354, .0332, .0306, .0282); HT_ = (.0308, .0307, .0294, .0274, .0249, .0223); HB = (.0225, .0215, .0200, .0185, .0170, .0150)
HINGE = [V(0, YA[i], ZA[i]) for i in range(6)]  # phải nằm trên trục đốt, lệch là lưới gấp nếp
pv = 'root'
for i in range(6):
    c0, c1 = V(0, YA[i], ZA[i]), V(0, YA[i+1], ZA[i+1]); w, t, b = HW[i], HT_[i], HB[i]; L = np.linalg.norm(c1 - c0); pr_ = pv
    C.bone(f'abd{i}', pv, HINGE[i]); pv = f'abd{i}'; e = HW[min(i+1, 5)] / w - 1
    # mặt trượt trước: chỏm cầu quanh bản lề, nên gập bao nhiêu lưng cũng không hở
    fac = [(*(HINGE[i] + unit(c0 - c1) * t * .93 * sin(a)), w * .955 * cos(a), t * .965 * cos(a), b * .80 * cos(a)) for a in np.radians((60, 45, 28, 12))]
    sh = [(*(c0 + (c1 - c0) * s_), w * k, t * k, b * k) for s_, k in ((.02, .972), (.14, .982), (.32, .992 + e*.1), (.55, 1.0 + e*.4), (.80, 1.006 + e*.75), (.975, 1.010 + e), (1.015, .992 + e), (1.02, .93 + e))]
    f = loft(fac + sh + ([(*(c0 + (c1 - c0) * 1.06), w * .05, t * .05, b * .05)] if i == 5 else []), n=2.15, nb=2.8, taper=.18, dense=.5)
    C.add(f'som{i}', f, 0, 20, bone=pv, res=1.25, **lp(f))
    a = V(w * .90, YA[i] - .006, (ZA[i] + ZA[i+1]) / 2 + .002); tip = V(w * .99, YA[i] - b - .0125, ZA[i+1] - .006); bk = bez(a, V(w * 1.10, YA[i] - b * .55, a[2] - .001), tip, 6)
    f = loft([(*p, .0102 * r, .0026 * np.sqrt(r)) for p, r in zip(bk, (.85, 1.0, 1.0, .8, .45, .04))], up=(1, 0, 0), n=2.3)
    C.add(f'pleu{i}', f, 0, 7, bone=pv, mirror=True, res=.9, **lp(f))
    if 0 < i < 5:
        a = V(w * .50, YA[i] - b * .90, (ZA[i] + ZA[i+1]) / 2 + .003); bk = bez(a, a + V(.005, -.011, -.005), a + V(.000, -.015, -.022), 5)
        C.bone(f'plp{i}_L', pv, a); C.bone(f'plp{i}_R', pv, a * V(-1, 1, 1))
        f = loft([(*p, .0085 * r, .0007) for p, r in zip(bk, (.3, .9, 1, .8, .05))], up=(.3, 1, 0))
        C.add(f'plp{i}', f, 0, 6, bone=f'plp{i}_L', mirror=True, uvkey='swim', res=.8, **lp(f))

# ---------- quạt đuôi ----------
TB = V(0, .0385, -.1045); C.bone('telson', 'abd5', TB)
bl = [('telson', V(0, .0395, -.1035), 0, .058, .0165, .26, 0, False), ('uroA', V(.0125, .0372, -.1030), .36, .057, .0168, .30, -.10, True), ('uroB', V(.0170, .0348, -.1010), .80, .056, .0195, .32, -.16, True)]
for n_, b0, *_ in bl[1:]: C.bone(f'{n_}_L', 'abd5', b0); C.bone(f'{n_}_R', 'abd5', b0 * V(-1, 1, 1))
def blade(base, ang, L, hw, drop, roll):
    d = V(sin(ang), 0, -cos(ang)); tt = (0, .1, .25, .44, .62, .78, .90, .97, 1); w = (.5, .62, .79, .94, 1, .97, .83, .52, .05); th = (1.5, 1.4, 1.2, .9, .6, .42, .32, .24, .1)
    g = loft([(*(base + d * L * t - Y_ * (drop * (t ** 1.5) * L)), hw * a, .0017 * b) for t, a, b in zip(tt, w, th)], up=V(sin(roll) * cos(ang), cos(roll), sin(roll) * sin(ang)), n=2.0)
    def f(U, W):
        P = g(U, W); x = (P - base) @ V(cos(ang), 0, sin(ang)); P[..., 1] -= x * x * 7; return P
    f.length, f.circ, f.uu = g.length, 4 * hw, g.uu; return f
pts = []
for nme, b0, ang, L, hw, dr, ro, mi in bl:
    f = blade(b0, ang, L, hw, dr, ro); sf = C.add(nme, f, 0, 12, bone='telson' if not mi else nme + '_L', mirror=mi, **lp(f)); pts.append(surf_grid(sf, 80, 80)[0].reshape(-1, 3))
BT = scatter(np.concatenate(pts), 400, .0026, 3)

# ================= bản chi tiết và node Blender =================
# Nước của game hút đỏ cam và ép về lục lam, nên hoa văn đọc được là nhờ cách biệt sáng tối và sắc ấm đậm hơn ngoài không khí.
FANS = {b_[0]: (b_[1], b_[2], b_[4]) for b_ in bl}
SPOT = (.0050, .0062, .0060, .0054, .0047, .0038)  # bán kính đốm kem lớn hai bên từng đốt
def maze(P, lam, seed):
    """Vân mê cung: chồng nhiều sóng cùng bước, khác hướng. Dương là mảng nhạt, âm là nền, bề ngang đều nhau khắp vỏ."""
    r = np.random.default_rng(seed); K = unit(r.normal(size=(26, 3))) * TAU / lam
    return sum(cos(P @ k + a) for k, a in zip(K, r.random(26) * TAU)) / np.sqrt(13)
def vermis(P, lam, seed): """Sợi mảnh ngoằn ngoèo chạy theo mép các mảng mê cung."""; return .5 - np.abs(maze(P, lam, seed))
def som_axis(i): c0 = V(0, YA[i], ZA[i]); ax = V(0, YA[i+1] - YA[i], ZA[i+1] - ZA[i]); L = np.linalg.norm(ax); return c0, ax / L, L

def relief(sf, u, v, P, N):
    """Khắc hình trên lưới dày. Trả độ nhô (m) và mặt nạ cho node: ma mụn lớn, mb vân mê cung hoặc gân, mc rãnh, md riêng từng mảnh."""
    k = sf.name
    if k == 'carapace':
        ph, z = phi(P), P[..., 2]; d = z - zg(ph); up = 1 - sstep(1.75, 2.15, ph) * (1 - .85 * sstep(.136, .146, z)); g = gauss(d, .0020) * up; back = gauss(z - .0250, .0013) * up
        b1, t1 = bumps(P, T1, .0024, .0019, 1); b2, t2 = bumps(P, T2, .0012, .0007, 2); sg = (1 - up) * gauss(np.mod(z, .016) - .008, .0012); fork = gauss(P[..., 0], .0005) * sstep(.08, .07, z) * (ph < 1)
        m = vermis(P, .0125, 4); return up * (b1 + b2 * (1 - .7 * g) + .00028 * sstep(.05, .35, m)) - g * .0020 - back * .0016 - sg * .0016 - fork * .0005, dict(ma=t1 * up, mb=m, mc=np.maximum(np.maximum(g, back), sg), md=1 - up)
    if k == 'horn': h, t = bumps(P, HT, .0013, .0007, 4); w = sstep(.6, .2, u); return h * w, dict(ma=t * w, mb=vermis(P, .0085, 5))
    if k == 'plate': return 0. * u, dict(mb=vermis(P, .0085, 6))
    if k.startswith('ped'): h, t = bumps(P, PT, .0021, .0016, 6); w = 1 - sstep(.84, .9, u); g = gauss(u - .825, .02); return h * w - .0009 * g, dict(ma=t * w, mb=maze(P, .0068, 7), mc=g)
    if k.startswith('som'):
        i = int(k[3]); c0, ax, L = som_axis(i); s_ = (P - c0) @ ax / L; ph = np.arctan2(np.abs(P[..., 0]), P[..., 1] - YA[i]); up = sstep(2.0, 1.7, ph); g = gauss(s_ - .885, .024) * up
        x, y = (ph - 1.10) * HW[i], (s_ - .55) * L; dot = SPOT[i] - np.hypot(x, y * 1.1); bar = .0024 - np.hypot(np.maximum(np.abs(x - .0140) - .0056, 0), y + .0035 - (x - .0140) * .42)
        return .0006 * sstep(.90, .94, s_) * up - .0011 * g + .0004 * sstep(-.001, .001, dot) * up + .0005 * gauss(P[..., 0], .0014) * up * sstep(.45, .7, s_), dict(ma=dot * 1000, mb=bar * 1000, mc=g, md=1 - up)
    if k in FANS:
        base, ang, hw = FANS[k]; l = ((P - base) @ V(sin(ang), 0, -cos(ang))) / .057; x = (P - base) @ V(cos(ang), 0, sin(ang)) / hw; soft = sstep(.34, .44, l + .10 * x * x)
        ray = .5 + .5 * cos(x / np.maximum(.35 + l, .2) * 75 + 2 * fbm(P, 160, 4, 3)); h, t = bumps(P, BT, .0014, .0010, 9)
        return (ray - .5) * .0006 * soft + h * (1 - soft) + gauss(x, .07) * sstep(.95, .5, l) * .0008 * (1 - .4 * soft), dict(ma=t * (1 - soft), mb=ray * soft, mc=l, md=x)
    if k == 'flagellum': s_ = (P - FB) @ D0; r = .5 + .5 * cos(TAU * s_ / .0024); return .00016 * r, dict(mb=r, md=s_)
    if k.startswith(('leg', 'mxp')): g = gauss(u - .845, .020) * (k[3:5] != f'{k[3]}_' or k[-1] != '4'); return -.0007 * g, dict(mc=g, md=u * sf.size[0])
    return 0. * u, {}

def skins():
    """Vật liệu Blender cho từng loại mảnh."""
    import blender_kit as bk
    K = dict(ink='0a1418', navy='12303c', deep='0b4c56', teal='128a8a', jade='3fc0b0', moss='5c6a34', amber='c0702a', umber='4a2a18', rust='9a4a20', ember='d4501c', orange='ff8a2a', cream='ffeec4', bone='efdcae', tan='b89a68',
             pink='ee86a8', magenta='b8407c', plum='5a2a58', algae='6d7a30', silt='a89f7c')
    made = {}
    class Skin(bk.Tree):
        def __init__(s, name): super().__init__(name); s.u, s.v, s.ma, s.mb, s.mc, s.md = (s.attr(k) for k in ('u', 'v', 'ma', 'mb', 'mc', 'md'))
        def grain(s, k=1.):
            """hạt kitin: lỗ kim, gợn nhỏ, gợn vừa"""
            pit = s.cells(900, s.warp(.0006, 400, 4))[0]
            return (s.noise(1300, 2, 31) - .5) * (.00040 * k) + (s.noise(480, 3, 33) - .5) * (.0009 * k) + (s.noise(130, 3, 35) - .5) * (.0011 * k) - s.step(.00034, .00012, pit) * (.00016 * k)
        def base(s, lit=0.):
            """xanh ngọc loang sáng tối, lấm tấm mực"""
            q = s.warp(.014, 55, 3); f = s.noise(210, 4, 5); c = s.mix(K['deep'], K['teal'], s.step(.36, .58, s.noise(48, 4, 1, q) + (f - .5) * .4 + lit)); c = s.mix(c, K['jade'], s.step(.50, .66, s.noise(40, 4, 14, q) + (f - .5) * .3 + lit) * .75)
            c = s.mix(c, K['moss'], s.step(.54, .66, s.noise(58, 4, 21, q)) * .5); c = s.mix(c, K['ink'], s.step(.57, .67, s.noise(330, 3, 61)) * .7); c = s.mix(c, K['bone'], s.step(.62, .70, s.noise(420, 3, 71)) * .5); return s.scale(c, .40 + 1.2 * s.noise(950, 3, 9))
        def wet(s, k=0.): return .42 + (s.noise(300, 3, 41) - .5) * .4 + s.step(.48, .62, s.noise(60, 3, 43)) * .2 + k
        def worn(s, c, ro, h, k=1.):
            """mép lồi mòn lộ lớp nhạt, khe đọng bẩn, rêu thành mảng, bụi cát ở mặt ngửa"""
            e = s.edge(); top = s.step(.35, .9, s.facing()) * k; f = s.noise(340, 3, 83) - .5; c = s.mix(c, K['bone'], s.step(.515, .56, e + f * .05) * .5); c = s.mix(c, K['ink'], s.step(.49, .44, e) * .7)
            m = s.step(.56, .63, s.noise(52, 4, 91, s.warp(.016, 60, 9)) + f * .35) * top; tuft = s.noise(800, 2, 93); c = s.mix(c, s.scale(K['algae'], .2 + 1.6 * tuft), m * .5); d = top * s.step(.50, .68, s.noise(85, 4, 95)) * .3; c = s.mix(c, K['silt'], d)
            return c, ro + m * .3 + d * .25, h + m * (tuft - .4) * .0010
        def knobs(s, c, t, lo=.35, hi=.8):
            """mụn vỏ: quầng tối dưới chân, thân cam, chóp kem"""
            vary = .5 + s.step(.35, .62, s.noise(150, 2, 77)) * .5; c = s.mix(c, K['ink'], s.gauss(t - .16, .14) * .8); c = s.mix(c, K['orange'], s.step(lo, (lo + hi) / 2, t) * vary); return s.mix(c, K['cream'], s.step((lo + hi) / 2 + .05, hi + .1, t) * vary)
        def vein(s, c, k, lo=.12):
            """sợi kem viền cam trên nền sẫm, mép sợi rách"""
            m = s.mb + (s.noise(260, 3, 52) - .5) * .45; c = s.mix(c, K['ink'], s.gauss(m - lo + .16, .17) * k * .75)
            return s.mix(c, s.scale(s.mix(K['cream'], K['orange'], s.step(.44, .60, s.noise(75, 3, 53)) * .8), .72 + .5 * s.noise(600, 2, 54)), s.step(lo + .0, lo + .16, m) * k)
        def belly(s): return s.scale(s.mix(K['tan'], K['cream'], s.noise(90, 3, 7)), .25 + .9 * s.noise(220, 4, 3))
        def dots(s, freq, r, seed, share):
            """đốm to nhỏ không đều; share là tỉ lệ ô có đốm"""
            d, k = s.cells(freq, s.warp(.0008, 300, seed), seed); r = r * (.45 + .75 * k); return s.step(r, r * .55, d) * s.step(-.02, .02, share - k)
        def phi(s, yc): return s.math('ARCTAN2', s.abs(s.x), s.y - yc)
        def xyz(s, x, y, z): return bk.E(s, s.node('ShaderNodeCombineXYZ', x, y, z).outputs[0])

    def carapace(t):
        ph = t.phi(YC); side = t.step(.7, 1.5, ph); ax = t.abs(t.x) - HORN[0]; dh = t.math('SQRT', ax * ax + (t.y - HORN[1]) * (t.y - HORN[1]) + (t.z - HORN[2]) * (t.z - HORN[2]) * .6)
        c = t.base(side * .04 + .02); near = t.max(t.step(.060, .024, dh), t.max(side * .95, .35 + t.step(.42, .58, t.noise(30, 3, 55)) * .6)); c, ro, h = t.worn(c, t.wet(), t.grain(), 1 - t.ma); c = t.vein(c, near * .96)
        c = t.mix(c, K['orange'], t.gauss(t.z - .0212, .0018) * .9); c = t.knobs(c, t.ma); c = t.mix(c, t.belly(), t.md * .92); c = t.mix(c, K['ink'], t.mc * .88); return c, ro + t.mc * .14 - t.step(.5, .9, t.ma) * .1, h
    def thorn(k):
        def f(t):
            n = t.noise(260, 3, k + 2); w = t.u + (n - .5) * .25; c = t.mix(K['navy'], K['cream'], t.step(.06, .22, w)); c = t.mix(c, K['orange'], t.step(.34, .50, w)); c = t.mix(c, K['ember'], t.step(.60, .85, w)); return t.scale(c, .6 + .7 * n), .36 + (n - .5) * .3, (n - .5) * .0005 + t.grain(.4)
        return f
    def horn(t):  # sừng khoang đen trắng
        w = t.math('SINE', t.u * 19 - 1.2 + (t.noise(130, 3, 12) - .5) * 2.6); k = t.step(.27, .36, t.u); n = t.noise(300, 4, 3); c = t.vein(t.base(.05), .9); c = t.knobs(c, t.ma)
        c = t.mix(c, t.mix(K['ink'], K['cream'], t.step(-.10, .10, w)), k); c = t.mix(c, K['ember'], t.step(.86, .96, t.u) * .9); return t.scale(c, .72 + .5 * n), t.wet(-.06), t.grain(.6)
    def eyes(t):
        s_ = (t.x - e0[0]) * ed[0] + (t.y - e0[1]) * ed[1] + (t.z - e0[2]) * ed[2]; ball = t.step(.0106, .0113, s_); c = t.mix(t.mix(t.base(.1), K['orange'], .4), '120b08', ball); c = t.mix(c, K['cream'], t.gauss(s_ - .0102, .0008) * .95)
        return c, .45 - ball * .38, t.grain(.6) * (1 - ball) + t.math('SINE', t.u * 420) * t.math('SINE', t.v * TAU * 60) * ball * .00003
    def plate_(t): return t.vein(t.base(.05), .9), t.wet(), t.grain(.8)
    def ped(t):  # gốc râu hồng tím sáng, điểm nhận ra con tôm từ xa
        n = t.noise(260, 3, 6); f = t.noise(70, 4, 16, t.warp(.010, 80, 4)); c = t.mix(K['magenta'], K['pink'], t.step(.36, .58, f + (n - .5) * .3)); c = t.mix(c, K['plum'], t.step(.56, .68, t.noise(95, 4, 17)) * .55); c = t.scale(c, .55 + .9 * n)
        c, ro, h = t.worn(c, t.wet(), t.grain(), .35); c = t.mix(c, K['cream'], t.step(.25, .75, t.mb + (n - .5) * .8) * .85); rim = t.step(.865, .905, t.u); c = t.mix(c, K['ink'], t.mc * .9); c = t.mix(c, K['cream'], rim * .95); return t.knobs(c, t.ma), ro, h
    def whip(t):  # râu khoang dài ngắn không đều, mép rõ
        n = t.noise(400, 3, 4); x = t.md / .030 + t.math('SINE', t.md * 61) * .35 + (n - .5) * .06; band = t.step(.05, .20, t.cos(x * TAU)); c = t.mix(t.mix(K['ink'], K['umber'], t.step(.4, .6, n)), t.mix(K['cream'], K['pink'], t.step(.12, .0, t.u) * .8), band); return t.scale(c, .45 + t.mb * .25 + n * .55), .5 + (n - .5) * .3, t.grain(.25)
    def thin(t): n = t.noise(400, 3, 2); b = t.step(-.1, .12, t.cos(t.z * (TAU / .0125))); return t.scale(t.mix(K['ink'], K['cream'], b), .7 + .5 * n), .48 + (n - .5) * .2, t.grain(.15)
    def spl(t): return t.mix(K['umber'], K['cream'], t.u), t.u * 0. + .4, None
    def leg(kind):
        """khoang kem và mực ôm quanh chân, mép rách, thêm chấm trái màu trong mỗi khoang"""
        lam = (.0185, .013, .0160, .018)[kind]
        def f(t):
            n = t.noise(220, 4, 3); th = t.v * TAU; slow = t.noise(28, 2, 15); fld = t.cos((t.md / lam + .25 + (slow - .5) * 1.6) * TAU) + t.cos(th + slow * 14) * .62 + (t.noise(150, 4, 18) - .5) * 2.6 - .05
            pale = t.mix(K['cream'], K['bone'], t.step(.4, .6, n)); pale = t.mix(pale, K['jade'], t.step(.55, .68, t.noise(120, 3, 19)) * .5); pale = t.mix(pale, K['ink'], t.dots(360, .0007, 17, .30) * .7)
            dark = t.mix(K['ink'], K['navy'], t.step(.40, .62, n)); dark = t.mix(dark, K['teal'], t.step(.62, .74, t.noise(100, 3, 20)) * .5); dark = t.mix(dark, K['cream'], t.dots(330, .0009, 23, .34) * .9)
            c = t.mix(pale, dark, t.step(-.08, .08, fld)); c = t.mix(c, K['orange'], t.gauss(fld + .20, .10) * .55); h = t.grain(.75); ro = t.wet(.02)
            if kind < 3: e = t.u + (n - .5) * .04; c = t.mix(c, K['orange'], t.step(.885, .905, e) * .85); c = t.mix(c, K['cream'], t.step(.93, .95, e) * .9); c = t.mix(c, K['ink'], t.mc * .85); c = t.mix(c, K['rust'], t.step(.06, .03, e) * .7)
            if kind >= 2:  # lông cứng
                hair = t.step(.60, 1.05, t.u) * .6 if kind == 2 else t.step(1.02, .70, t.u) * .85; st = t.noise(6, 2, 5, t.xyz(t.cos(th) * 1.5, t.math('SINE', th) * 1.5, t.u * 2.4)); c = t.mix(c, t.scale(K['rust'], .2 + 1.5 * st), hair * .7); h = h + hair * (st - .5) * .0013; ro = ro + hair * .2
            if kind == 3: c = t.mix(c, K['ink'], t.step(.82, .93, t.u))
            return t.scale(c, .62 + .76 * t.noise(700, 2, 6)), ro, h
        return f
    def mouth(t): return t.mix(t.base(.05), t.scale(K['tan'], .2 + 1.1 * t.noise(260, 3, 8)), .4), t.wet(), t.grain(.7)
    def tergite(i):
        c0, ax, L = som_axis(i)
        def f(t):
            s_ = ((t.y - c0[1]) * ax[1] + (t.z - c0[2]) * ax[2]) / L; ph = t.phi(YA[i]); up = 1 - t.md; side = t.step(.8, 1.5, ph); n = t.noise(130, 4, 4 + i); f = t.noise(300, 3, 6); e = s_ + (t.noise(110, 3, 27) - .5) * .14
            c = t.mix(K['rust'], K['amber'], t.step(.36, .6, n)); c = t.mix(c, K['moss'], t.step(.48, .62, t.noise(46, 3, 24)) * .55); c = t.mix(c, K['tan'], t.step(.54, .68, t.noise(240, 3, 14)) * .6); c = t.mix(c, K['orange'], side * .6 * t.step(.35, .6, f)); c = t.scale(c, .45 + 1.1 * t.noise(900, 3, 9))
            c, ro, h = t.worn(c, t.wet(-.02), t.grain(.85), .7); band = t.step(.24, .36, e) * t.step(.76, .66, e); c = t.mix(c, t.mix(K['ink'], K['navy'], t.step(.45, .62, f)), band * .9)  # khoang sẫm ngang lưng
            c = t.mix(c, K['cream'], t.dots(400, .0009, 18, .20 + side * .15) * up * .85); wob = (t.noise(300, 3, 3) - .5) * 1.6; dot, bar = t.ma + wob, t.mb + wob
            c = t.mix(c, K['ink'], t.max(t.step(-2.4, -1.0, dot), t.step(-1.8, -.7, bar)) * up * .9); c = t.mix(c, K['orange'], t.max(t.step(-.8, -.3, dot), t.step(-.7, -.2, bar)) * up * .8); big = t.max(t.step(-.1, .4, dot), t.step(-.1, .4, bar)) * up; c = t.mix(c, t.scale(K['cream'], .8 + .4 * f), big * .97)
            rim = t.step(.915, .94, s_ + (t.noise(500, 2, 28) - .5) * .04) * up; bead = t.step(-.2, .5, t.cos(ph * HW[i] * TAU / .0032 + n * 4)); c = t.mix(c, t.mix(K['orange'], K['cream'], bead), rim * .88); c = t.mix(c, K['ink'], t.mc * .85); c = t.mix(c, K['rust'], t.step(.02, -.06, s_) * .55)
            if i == 5: c = t.mix(c, K['umber'], t.step(1.02, 1.05, s_) * .92)
            return t.mix(c, t.belly(), t.md * .92), ro + t.mc * .2 - big * .05, h
        return f
    def pleuron(t): e = t.u + (t.noise(150, 3, 11) - .5) * .25; c = t.mix(t.mix(t.base(), K['amber'], .8), K['ink'], t.gauss(e - .24, .08) * .8); c = t.mix(c, K['cream'], t.step(-.05, .05, .11 - t.abs(e - .46) + (t.noise(260, 3, 9) - .5) * .12) * .95); c = t.mix(c, K['orange'], t.step(.62, .76, e)); return t.scale(c, .5 + 1.0 * t.noise(800, 2, 3)), t.wet(), t.grain(.8)
    def swim(t): return t.mix(t.scale(K['bone'], .8), K['ink'], t.step(.35, .5, t.u) * t.step(.95, .85, t.u) * .9), t.u * 0. + .5, t.math('SINE', t.v * 200) * .0002
    def fan_(t):
        l, x = t.mc, t.md; n = t.noise(160, 4, 3); soft = t.step(.34, .42, l + x * x * .10); e = l + t.max(t.abs(x) - .6, 0.) * .10 + (t.noise(90, 3, 7) - .5) * .07
        c = t.mix(t.base(.04), K['cream'], t.step(.56, .60, t.noise(125, 3, 19)) * .9); web = t.mix(K['ember'], K['orange'], t.step(.35, .62, n)); band = lambda a, b: t.step(a, a + .03, e) * t.step(b + .03, b, e)
        web = t.mix(web, K['ink'], band(.50, .60) * .95); web = t.mix(web, K['cream'], band(.63, .70) * .95); web = t.mix(web, K['ink'], band(.84, .90) * .95); web = t.mix(web, K['cream'], t.step(.935, .965, e) * .95); web = t.scale(web, .55 + t.mb * .6)
        c = t.mix(c, K['cream'], t.gauss(l - .385, .020) * .8); c = t.mix(c, web, soft); c, ro, h = t.worn(c, .40 + soft * .12 + (n - .5) * .3, t.grain(.6), .3); return t.scale(t.knobs(c, t.ma), .62 + .76 * t.noise(800, 3, 9)), ro, h

    def pick(sf):
        k = sf.name; fixed = dict(carapace=carapace, horn=horn, eye=eyes, plate=plate_, flagellum=whip)
        if k.startswith('tinyf'): key, fn = 'gai_rau', spl
        elif k.startswith(('spine', 'tiny')): j = int(sf.uvkey[-1]); key, fn = f'gai_{j}', thorn(j)
        elif k.startswith('ped'): key, fn = 'goc_rau', ped
        elif k.startswith('an'): key, fn = 'rau_con', thin
        elif k.startswith('leg'): j = (0, 0, 1, 2, 3)[int(k[-1])]; key, fn = f'chan_{j}', leg(j)
        elif k.startswith('mxp'): key, fn = 'chan_2', leg(2)
        elif k.startswith('som'): key, fn = k, tergite(int(k[3]))
        elif k.startswith('pleu'): key, fn = 'dien_ben', pleuron
        elif k.startswith('plp'): key, fn = 'chan_boi', swim
        elif k in FANS: key, fn = 'quat_duoi', fan_
        else: key, fn = (k, fixed[k]) if k in fixed else ('mieng', mouth)
        if key not in made: t = Skin(key); made[key] = t.out(*fn(t))
        return made[key]
    return pick

def open_shade(ao):
    """Bóng kẽ tính ở tư thế duỗi nên phần đốt bụng nằm khuất bị đen; khi gập bụng phần đó lộ ra, phải trả sáng lại."""
    ao = .25 + .75 * ao
    for sf in C.surfs:
        if not sf.name.startswith(('som', 'telson', 'uro')): continue
        x0, y0, w, h = C.rects[sf.name]; u = (np.arange(h) + .5) / h; uu = sf.base.uu
        k = sstep(uu[6], uu[4], u) * .78 + sstep(.95, .98, u) * .6 if sf.name[:3] == 'som' else np.full(h, .6); ao[y0:y0 + h, x0:x0 + w] = np.maximum(ao[y0:y0 + h, x0:x0 + w], k[:, None])
    return ao

# ================= cử động =================
qid = V(0, 0, 0, 1)
conj = lambda q_: q_ * V(-1, -1, -1, 1)
def rot(q_, v): u_ = q_[:3]; return v + 2 * np.cross(u_, np.cross(u_, v) + q_[3] * v)
def arc(a, b): r = np.array([*np.cross(a, b), 1 + a @ b]); return r / np.linalg.norm(r)
def pulse(t, a, b): return sin(np.pi * np.clip((t - a) / (b - a), 0, 1))
def noise1(t, seed, n=5, lo=1):
    """nhiễu tuần hoàn theo vòng lặp, biên độ khoảng 1"""
    r = np.random.default_rng(seed); return sum(r.normal() * sin(TAU * (k + lo) * t + r.random() * TAU) / (1 + .5 * k) for k in range(n)) / 1.6
HX = lambda a: quat(X, a)

def antenna(p, s_, sd, az, el):
    """az(s), el(s): hướng râu tại vị trí s (0 gốc, 1 ngọn), az dương là xòe ra ngoài. Cuống râu chỉ quay theo một phần."""
    d0 = D0 * V(sd, 1, 1); mid = (CUT + np.append(CUT[1:], 1.)) / 2; G = []
    dirs = [pdir(az(m), el(m)) * V(sd, 1, 1) for m in mid]
    for k in (.34, .68): G.append(arc(d0, unit(d0 * (1 - k) + dirs[0] * k)))
    G += [arc(d0, d) for d in dirs]; last = qid
    for k, g in enumerate(G): p[f'whip{k}_{s_}'] = qmul(conj(last), g); last = g
def sweep(t, az0, az1, aA, el0, el1, eA, w=1, ph=0., lag=1.3, sd=1, jit=0., jw=0):
    """râu quét: sóng chạy từ gốc ra ngọn (lag), ngọn trễ và cong ngược chiều quét"""
    a = lambda s: az0 + (az1 - az0) * s + aA * (.55 + .6 * s) * sin(TAU * w * t + ph - lag * s * s) + aA * .22 * sin(TAU * 2 * w * t + ph * 1.7 - 2 * lag * s) + jit * (.15 + s) * sin(TAU * jw * t + ph - 2.2 * s)
    e = lambda s: el0 + (el1 - el0) * s + eA * (.6 + .6 * s) * sin(TAU * w * t + ph + 1.25 - lag * s * s) + eA * .3 * sin(TAU * 2 * w * t + ph - 1.5 * lag * s) + jit * .8 * (.15 + s) * cos(TAU * jw * t + ph * 2 - 2.2 * s)
    return a, e
def antennules(p, t, flicks, lift=0., amp=1.):
    """râu con vẩy từng nhịp: giật xuống rất nhanh rồi trả chậm"""
    for s_, sd in (('L', 1), ('R', -1)):
        fk = sum(sstep(a, a + .010, t) * sstep(a + .045, a + .014, t) for a in flicks[s_]); sway = noise1(t, 40 + sd, 3)
        p[f'anl_{s_}'] = qmul(quat(Y_, .07 * amp * noise1(t, 50 + sd, 3)), HX(-lift + .05 * sway + .07 * fk))
        for i in (0, 1):
            p[f'anf{i}a_{s_}'] = qmul(quat(Y_, sd * .05 * amp * noise1(t, 60 + i + sd, 3)), HX((.42, .30)[i] * fk + .06 * amp * sway)); p[f'anf{i}b_{s_}'] = HX((.55, .40)[i] * fk - .05 * amp * sway)
def eyes(p, t, seed, amp=.22, n=5):
    """mắt liếc: đứng yên rồi giật sang hướng mới"""
    r = np.random.default_rng(seed); k = np.linspace(0, 1, n + 1)
    for s_, sd in (('L', 1), ('R', -1)):
        y, x = r.uniform(-1, 1, n), r.uniform(-.6, .6, n); i = min(int(t * n), n - 1); e = sstep(.0, .12, t * n - i); m = lambda a: a[i - 1] * (1 - e) + a[i] * e
        p[f'eye_{s_}'] = qmul(quat(Y_, amp * m(y)), HX(amp * m(x)))
def pleopods(p, t, w, amp, rest=.0):
    for i in range(1, 5):
        for s_, sd in (('L', 1), ('R', -1)): a = sin(TAU * w * t + i * .9); p[f'plp{i}_{s_}'] = HX(-rest - amp * (a + .3 * sin(2 * (TAU * w * t + i * .9))))
def mouth(p, t, w=6, a=.07):
    for s_, sd in (('L', 1), ('R', -1)): p[f'mxp_{s_}'] = qmul(HX(a * sin(TAU * w * t + sd)), quat(Y_, sd * a * .6 * sin(TAU * w * t + .8)))
def abdomen(p, a, yaw=lambda k: 0.):
    for k in range(6): p[f'abd{k}'] = qmul(quat(Y_, yaw(k)), HX(-a[k]))
def fan(p, spread, pitch, flare=0.):
    """spread 0 là tư thế dựng, dương xòe thêm, âm khép lại (lá ngoài chui dưới lá trong)"""
    pitch = -pitch; p['telson'] = HX(pitch)
    for s_, sd in (('L', 1), ('R', -1)):
        for nme, k, dz in (('uroA', .55, .0), ('uroB', 1.15, .03)): p[f'{nme}_{s_}'] = qmul(HX(pitch * .95), qmul(quat(Y_, -sd * spread * k), quat(Z_, sd * (flare - dz * (spread < 0)))))
PIV = V(0, .055, .055)
def bodyp(p, T, R=qid):
    p['root'] = R; p['root@t'] = T + PIV - rot(R, PIV); return lambda x: rot(conj(R), x - p['root@t'])
def leg_to(p, R, inv, leg, foot, curl=0., world=True):
    """foot ở tọa độ thế giới (hoặc thân nếu world=False). Móng giữ nguyên hướng khi bám đất nên mũi chân đứng yên một chỗ."""
    i, sd, s_, H, K, D, F = leg; hd = unit((F - H) * V(1, 0, 1)); n = np.cross(hd, Y_); Qc = quat(n, curl)
    if world: ft = inv(foot); Qc = qmul(conj(R), Qc)
    else: ft = foot
    dt = ft - rot(Qc, F - D); y, a, b, n2 = leg_ik(H, K, D, dt); qa = qmul(quat(Y_, y), quat(n2, a)); qb = quat(n2, b)
    p[f'leg{i}a_{s_}'] = qa; p[f'leg{i}b_{s_}'] = qb; p[f'leg{i}c_{s_}'] = qmul(conj(qmul(qa, qb)), Qc)

IDLE_T = 5.0
NUDGE = {(0, 1): (.10, .58, V(.006, 0, .012)), (3, -1): (.27, .80, V(-.004, 0, -.012)), (1, -1): (.43, .90, V(-.006, 0, .011)), (4, 1): (.66, .20, V(.004, 0, -.010))}
LOW = .022  # tôm nghỉ trong hang: thân sát cát, chân gập xòe ngang
def idle(t):
    p = {}; R = qmul(HX(.010 * sin(TAU * t + 1)), quat(Z_, .012 * sin(TAU * t))); inv = bodyp(p, V(.0015 * sin(TAU * t + .5), -LOW + .0013 * sin(TAU * 2 * t) + .0008 * sin(TAU * t), .0015 * sin(TAU * t)), R)
    antenna(p, 'L', 1, *sweep(t, .50, .95, .42, .42, .12, .20, 1, .4, 1.5)); antenna(p, 'R', -1, *sweep(t, .62, .80, .36, .36, .30, .22, 1, 2.7, 1.5))
    antennules(p, t, dict(L=(.06, .11, .40, .71, .76), R=(.07, .33, .38, .72, .93))); eyes(p, t, 3); mouth(p, t, 7); env = .25 + .75 * sstep(.0, .2, t) * sstep(.75, .5, t); pleopods(p, t, 8, .30 * env, .05)
    abdomen(p, [(-.05, .0, .01, .01, .01, .0)[k] + .012 * sin(TAU * t - k * .5) for k in range(6)], lambda k: .008 * sin(TAU * t - k * .6)); fan(p, .05 * sin(TAU * t) + .05, .05 * sin(TAU * t - 2))
    for leg in LEGS:
        i, sd, _, H, *_, F = leg; F = F + (F - H) * V(1, 0, 1) * (.13, .17, .14, .16, .12)[i]; g = F.copy(); c = 0.
        if (i, sd) in NUDGE:
            a, b, o = NUDGE[i, sd]; w = .07
            for st, k0, k1 in ((a, 0, 1), (b, 1, 0)):
                x = (t - st) % 1
                if x < w: g = F + o * (k0 + (k1 - k0) * sstep(0, 1, x / w)) + V(0, .012 * sin(np.pi * x / w), 0); c = .25 * sin(np.pi * x / w); break
            else: g = F + o * (1 if (t - a) % 1 < (b - a) % 1 else 0)
        leg_to(p, R, inv, leg, g, c)
    return p

STR = WALK_STRIDE / SC; DUTY = .60
def walk(t):
    p = {}; c4 = t * WALK_CYCLES; ph = TAU * c4
    R = qmul(quat(Z_, .020 * sin(ph)), qmul(quat(Y_, .018 * sin(ph + .8)), HX(.012 * sin(2 * ph)))); inv = bodyp(p, V(.0022 * sin(ph), .004 + .0020 * sin(2 * ph), .0015 * sin(2 * ph + 1)), R)
    antenna(p, 'L', 1, *sweep(t, .36, .50, .24, .20, -.02, .15, 1, .2, 1.1, jit=.03, jw=4)); antenna(p, 'R', -1, *sweep(t, .42, .38, .22, .26, .02, .16, 1, 3.3, 1.1, jit=.03, jw=4))
    antennules(p, t, dict(L=(.10, .55), R=(.30, .80)), .05); eyes(p, t, 9, .14, 2); mouth(p, t, 2); pleopods(p, t, 4, .22, .10)
    abdomen(p, [-.02 + .018 * sin(2 * ph - k * .7) for k in range(6)], lambda k: .020 * sin(ph - k * .55)); fan(p, -.12 + .03 * sin(ph), .05 * sin(2 * ph - 4))
    for leg in LEGS:
        i, sd, *_, F = leg; c = (c4 + i * .215 + (.5 if sd > 0 else 0)) % 1; A = STR * DUTY; z0 = (-.022, -.012, 0, .010, .016)[i]; v = .15 * sin(TAU * (t + i * .37 + .2 * sd))
        if c < DUTY: leg_to(p, R, inv, leg, F + V(0, 0, z0 + A * (.5 - c / DUTY))); continue
        x = (c - DUTY) / (1 - DUTY); e = x - sin(TAU * x) / TAU * .8; h = sin(np.pi * min(1, x ** .85))
        leg_to(p, R, inv, leg, F + V(-sd * .006 * h, (.020 + .003 * v) * h, z0 + A * (e - .5)), .35 * h)
    return p

ALERT_T = 1.5
def alert(t):
    p = {}; sh = .0006 * sin(TAU * 12 * t); R = HX(-.16 + .012 * sin(TAU * t)); inv = bodyp(p, V(sh, .021 + .0018 * sin(TAU * t), -.020 + .003 * sin(TAU * t + .6)), R)
    antenna(p, 'L', 1, *sweep(t, .20, .02, .05, .30, .22, .05, 1, .3, .8, jit=.085, jw=12)); antenna(p, 'R', -1, *sweep(t, .24, .00, .05, .34, .18, .05, 1, 2.3, .8, jit=.085, jw=13))
    antennules(p, t, dict(L=(.08, .30, .52, .76), R=(.14, .36, .60, .84)), .12, .6); eyes(p, t, 21, .10, 2); mouth(p, t, 4, .04); pleopods(p, t, 3, .12, .15)
    abdomen(p, [(-.16, -.05, .0, .03, .05, .05)[k] + .012 * sin(TAU * t - k * .4) for k in range(6)]); fan(p, .22 + .03 * sin(TAU * t), .0)
    for leg in LEGS: i, sd, *_, F = leg; leg_to(p, R, inv, leg, F + V(-sd * .012, 0, (.004, 0, -.004, -.008, -.010)[i]))
    return p

FLEE_T = .45
def flee(t):
    """0..0,30 gập nhanh (phát lực), 0,30..1 duỗi chậm. Đốt gần gập trước, đốt đuôi theo sau một nhịp."""
    def cv(x): x = x % 1; return sstep(0, .30, x) if x < .30 else 1 - sstep(0, 1, (x - .30) / .70)
    p = {}; c = cv(t); R = HX(-.05 + .14 * cv(t - .02)); bodyp(p, V(0, .088 + .008 * c, .004 * sin(TAU * t)), R)
    for s_, sd, o in (('L', 1, 0.), ('R', -1, .09)):
        antenna(p, s_, sd, lambda s: .20 - .13 * s + .030 * sin(TAU * (t + o) - 2.2 * s), lambda s: .16 - .14 * s + .07 * (.3 + s) * sin(TAU * (t + o) - 2.6 * s))
        p[f'anl_{s_}'] = HX(.45); p[f'eye_{s_}'] = quat(Y_, -sd * .25)
        for i in (0, 1): p[f'anf{i}a_{s_}'] = HX(.25 + .08 * sin(TAU * t)); p[f'anf{i}b_{s_}'] = HX(.25 + .10 * sin(TAU * t - 1))
        p[f'mxp_{s_}'] = HX(.1)
    abdomen(p, [-.07 + cv(t - .012 * k) * (.42, .58, .64, .64, .60, .52)[k] for k in range(6)]); fan(p, -.30 + .52 * cv(t + .10), .02 + .30 * cv(t - .05), .05 * c); pleopods(p, t, 1, .15, -.25)
    for leg in LEGS:
        i, sd, s_, H, K, D, F = leg; f = sin(TAU * t - i * .5 + sd * .3)
        leg_to(p, qid, None, leg, V(H[0] + sd * (.020 + .011 * i), H[1] - .026 - .004 * i + .004 * f, H[2] + .172 - .004 * i - .012 * (i == 0) - .012 * (i == 4)), 1.15, False)
    return p

GRAB_T = 1.6
def grabbed(t):
    """ba cú quẫy dồn, nghỉ ngắn, hai cú quẫy nữa; chân đạp không đều nhau"""
    p = {}; hits = ((.02, .15, 1.), (.17, .30, .95), (.32, .46, .8), (.62, .76, 1.), (.78, .93, .75))
    def fl_(x):
        x = x % 1; return sum(k * (sstep(a, a + (b - a) * .35, x) * sstep(b, a + (b - a) * .45, x)) for a, b, k in hits)
    c = fl_(t); nz = lambda s: noise1(t, s, 5, 2); R = qmul(quat(Z_, .10 * nz(1)), qmul(quat(Y_, .08 * nz(2)), HX(.09 * c - .04 + .03 * nz(3)))); bodyp(p, V(.003 * nz(4), .004 * nz(5), .004 * nz(6)), R)
    for s_, sd, o in (('L', 1, 0), ('R', -1, 10)):
        an = [lambda s, o=o: .62 + .42 * (.5 + .7 * s) * noise1(t - .07 * s, 80 + o, 4, 2) - .12 * s, lambda s, o=o: .38 + .30 * (.5 + .7 * s) * noise1(t - .07 * s, 81 + o, 4, 2)]; antenna(p, s_, sd, *an)
    antennules(p, t, dict(L=(.1, .3, .5, .7), R=(.2, .4, .65, .85)), .1, 1.6); eyes(p, t, 33, .25, 6); mouth(p, t, 7, .12); pleopods(p, t, 7, .30, .2)
    abdomen(p, [-.13 + fl_(t - .008 * k) * (.34, .50, .58, .60, .58, .50)[k] for k in range(6)], lambda k: .035 * noise1(t - .01 * k, 7, 4, 2)); fan(p, -.18 + .42 * fl_(t + .03), .02 + .30 * fl_(t - .03), .05 * c)
    for leg in LEGS:
        i, sd, s_, H, K, D, F = leg; w = (5, 6, 7, 6, 5)[i] + (sd > 0) * (i % 2); a = TAU * w * t + i * 2.1 + sd; k = .75 + .25 * sin(TAU * t + i)
        leg_to(p, qid, None, leg, F + V(-sd * (.022 + .016 * k * sin(a + .8)), .006 + .020 * k * sin(a), (-.004, 0, 0, 0, .006)[i] + .030 * k * cos(a)), .30 + .30 * sin(a + 1.5), False)
    return p

C.clip('idle', IDLE_T, idle, 110); C.clip('walk', WALK_TIME, walk, 56); C.clip('alert', ALERT_T, alert, 84); C.clip('flee', FLEE_T, flee, 20); C.clip('grabbed', GRAB_T, grabbed, 64)
MOVING = {k for _, _, fn, _ in C.clips for k in fn(.13) if '@' not in k}

def thin(us, step, least):
    n = max(least, int(round((len(us) - 1) / step)) + 1); return us if n >= len(us) else us[np.unique(np.round(np.linspace(0, len(us) - 1, n)).astype(int))]
def lighten(tris=3100):
    """Bản nhẹ: bỏ gai li ti, chân bụng và phần miệng khuất, thưa lưới; vẫn đủ 10 chân, 2 râu, 2 râu con, sừng."""
    C.surfs = [s for s in C.surfs if not s.name.startswith(('tinyf', 'plp', 'mand', 'mxp', 'plate')) and not (s.name.startswith('tiny') and s.bone != 'root')]; thorns = [s for s in C.surfs if s.name.startswith(('spine', 'tiny'))]
    for s in thorns: s.us, s.vs = s.us[[0, -1]], np.linspace(0, 1, 4)
    full = [(s, s.us, len(s.vs) - 1) for s in C.surfs if s not in thorns]; count = lambda: sum(2 * (len(s.us) - 1) * (len(s.vs) - 1) * (1 + s.mirror) for s in C.surfs)
    for step in np.arange(1, 4, .05):
        for s, us, nv in full:
            lo = 3 if s.name.endswith('_0') else dict(car=12, som=6, fla=16, leg=4).get(s.name[:3], 4); s.us = thin(us, step, lo)
            s.vs = np.linspace(0, 1, max(dict(car=14, som=12, fla=4, uro=8, tel=8).get(s.name[:3], 3 if s.name.startswith('an') else 4), int(round(nv / step))) + 1)
            if s.name.startswith(('tel', 'uro')): s.us = us[[0, 2, 4, 6, 7, 8]]  # giữ vành quạt tròn
        if count() <= tris: break

TIGHT = """
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const path = process.argv[1]; const doc = await io.read(path)
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const a = prim.getAttribute('POSITION'); if (a.getNormalized()) continue
  a.setArray(Int16Array.from(a.getArray(), (x) => Math.round(x * 32767))).setNormalized(true)
}
for (const node of doc.getRoot().listNodes()) node.setTranslation(node.getTranslation().map((x) => +x.toFixed(6)))
await io.write(path, doc)
"""
def tight(path):
    """Tọa độ đỉnh về int16 chuẩn hóa không kèm phép co giãn: con tôm nằm gọn trong 1 m nên số đọc ra vẫn đúng bằng mét, sai dưới 0,02 mm."""
    import subprocess, json, struct; subprocess.run(['node', '--input-type=module', '-e', TIGHT, path], cwd=ROOT, check=True)
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n])
    for an in g['animations']:
        for sm in an['samplers']: sm.pop('interpolation') if sm.get('interpolation') == 'LINEAR' else None  # LINEAR là mặc định, bỏ đi nhẹ 8 KB
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); rest = b[20 + n:]
    with open(path, 'wb') as fo: fo.write(struct.pack('<4sII', b'glTF', 2, 20 + len(j) + len(rest)) + struct.pack('<I4s', len(j), b'JSON') + j + rest)
    print(path, os.path.getsize(path) // 1000, 'KB', flush=True)

def build(size, only=''):
    """Khắc, vẽ, bake trong Blender rồi xuất bản chính, file .blend và bản nhẹ chung một bộ ảnh."""
    import tempfile, bpy, blender_kit as bk
    bk.fresh(); C.pack(size, pad=5); maps = bk.bake_creature(C, relief, skins(), size, reach=.0026); maps['ao'] = open_shade(maps['ao']); raw = tempfile.mkdtemp()
    for tail, look, rate in (('', dict(size=size, orm=min(size, 768), q=(78, 72, 72)), None), ('_lod1', dict(size=512, orm=160, q=(56, 46, 50)), dict(idle=24, walk=24, alert=20, flee=10, grabbed=18))):
        if only == ('lite' if not tail else 'main'): continue
        if tail: lighten()
        name = NAME + tail; C.write(f'{raw}/{name}.glb', rate); obs = bk.load_glb(f'{raw}/{name}.glb'); bk.dress(obs, bk.game_material(name, maps, **look)); path = f'{OUT}/{name}.glb'; bk.export(path, obs); bk.slim(path); tight(path)
        if not tail and size > 1000: bk.save_blend(f'{BLEND}/{name}.blend')
        for o in obs: bpy.data.objects.remove(o)
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)

if __name__ == '__main__': build(int(sys.argv[1]) if len(sys.argv) > 1 else 1536, sys.argv[2] if len(sys.argv) > 2 else '')
