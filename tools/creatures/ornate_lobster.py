"""Tôm hùm bông sống, Panulirus ornatus. Xuất cả hai bản:

    python3 tools/creatures/ornate_lobster.py            # bản chính + bản nhẹ
    python3 tools/creatures/ornate_lobster.py 512 main   # thử nhanh: cỡ texture, chỉ một bản (main|lite)

Mét, +Y lên, mặt nhìn +Z, gốc dưới chân. Dựng ở cỡ 0,315 m rồi nhân SC lên 0,35 m lúc xuất.
Clip walk: WALK_STRIDE mét mỗi sải, WALK_CYCLES sải mỗi vòng (quãng đường mỗi vòng = tích hai số).
"""
import sys, os, io, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from critlib import *
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
OUT = os.path.join(ROOT, 'public/assets/creatures')
NAME = 'ornate_lobster'
SC = 1.11                                  # cỡ xuất / cỡ dựng
WALK_STRIDE, WALK_CYCLES, WALK_TIME = .20, 4, 1.0
TAU = 2 * np.pi; sin, cos = np.sin, np.cos
X, Y_, Z_ = V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)

COL = {k: hexc(v) for k, v in dict(
    dark='0e2227', mid='265457', light='5b8377', moss='4a4f34', cream='d9c79a', belly='b3a684', rim='b8ab83',
    spB='2a5152', spM='d6a257', spT='b4552a',
    abd='56533e', abdD='24292a', abdL='7c7854',
    legP='b5ad88', legG='7d8a73', legD='18222a', legI='2b3e47',
    ped='5a4a58', flagD='3a2a28', flagL='c0a27c', tailA='6a5334', tailB='a9793f', tailD='1a2b31').items()}


class Lobster(Creature):
    """Creature của critlib, thêm: nhân tỉ lệ lúc xuất, lượng tử hóa đỉnh và khung xương cho nhẹ file."""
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

    def bake_ao(s, M, size=512, samples=24, dist=.05):
        """AO tính ở tư thế duỗi nên phần đốt bụng nằm khuất bị đen; khi gập bụng phần đó lộ ra, phải trả sáng lại."""
        super().bake_ao(M, size, samples, dist); ao = s.tex['ao'] = .30 + .70 * s.tex['ao']  # không để tắt hẳn ánh sáng môi trường, dưới nước nó tới từ mọi phía
        for sf in s.surfs:
            if not sf.name.startswith(('som', 'telson', 'uro')): continue
            x0, y0, w, h = s.rects[sf.name]; u = (np.arange(h) + .5) / h
            if sf.name[:3] == 'som': k = sstep(sf.base.uu[6], sf.base.uu[4], u) * .78 + sstep(.95, .98, u) * .6
            else: k = np.full(h, .6)
            ao[y0:y0 + h, x0:x0 + w] = np.maximum(ao[y0:y0 + h, x0:x0 + w], k[:, None])

    def write(s, path, ormsize=768, q=88, aomul=.45, qn=82, nsize=1024, rate=None, small=False):
        M = s.mesh(); M['P'] = M['P'] * SC; t = s.tex
        im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
        def enc(img, fmt, **k): b = io.BytesIO(); img.save(b, fmt, **k); return b.getvalue()
        ao = t['ao']
        imgs = [(enc(im(t['col'] * (1 - aomul + aomul * ao[..., None])), 'WEBP', quality=q, method=6), 'image/webp'),
                (enc(im(t['nor'] * .5 + .5).resize((min(nsize, s.size),) * 2, Image.LANCZOS), 'JPEG', quality=qn, subsampling=0, optimize=True), 'image/jpeg'),
                (enc(im(np.stack([ao, t['rough'], np.zeros_like(ao)], -1)).resize((min(ormsize, s.size),) * 2, Image.BOX), 'JPEG', quality=84, subsampling=0, optimize=True), 'image/jpeg')]
        if small:  # bản nhẹ: gộp xương phụ vào xương cha, normal nén WebP
            imgs[1] = (enc(im(t['nor'] * .5 + .5), 'WEBP', quality=qn, method=6), 'image/webp'); B = s.bidx()
            for n, pa, _ in s.bones:
                if n.startswith('eye') or n.startswith('anf') and n[4] == 'b': M['J'][M['J'] == B[n]] = B[pa]
        used = set(M['J'][M['W'] > 0].ravel()); names = [b[0] for b in s.bones]; par = {b[0]: b[1] for b in s.bones}; keep = {'root'}
        for i in used:
            n = names[i]
            while n: keep.add(n); n = par[n]
        bones = [(n, p, h * SC) for n, p, h in s.bones if n in keep]; new = {b[0]: i for i, b in enumerate(bones)}
        remap = np.array([new.get(n, 0) for n in names])
        buf = bytearray(); g = dict(asset=dict(version='2.0', generator='tho-lan ornate_lobster'), scene=0, scenes=[dict(nodes=[0])], accessors=[], bufferViews=[],
            samplers=[dict(magFilter=9729, minFilter=9987)], images=[], extensionsUsed=['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_webp', 'KHR_mesh_quantization'])
        def view(b, target=None, stride=None):
            while len(buf) % 4: buf.append(0)
            d = dict(buffer=0, byteOffset=len(buf), byteLength=len(b))
            if target: d['target'] = target
            if stride: d['byteStride'] = stride
            g['bufferViews'].append(d); buf.extend(b); return len(g['bufferViews']) - 1
        def acc(a, ct, ty, target=None, mm=False, norm=False, stride=None, count=None):
            d = dict(bufferView=view(np.ascontiguousarray(a).tobytes(), target, stride), componentType=ct, count=count or len(a), type=ty)
            if norm: d['normalized'] = True
            if mm: d['min'] = np.atleast_1d(a.min(0)).tolist(); d['max'] = np.atleast_1d(a.max(0)).tolist()
            g['accessors'].append(d); return len(g['accessors']) - 1
        f32 = lambda a: np.asarray(a, np.float32)
        for b, mt in imgs: g['images'].append(dict(bufferView=view(b), mimeType=mt))
        g['textures'] = [dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=0))), dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=1))) if small else dict(sampler=0, source=1), dict(sampler=0, source=2)]
        g['materials'] = [dict(name=s.name, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=0.),
                               normalTexture=dict(index=1), occlusionTexture=dict(index=2))]
        nb = np.zeros((len(M['N']), 4), np.int8); nb[:, :3] = np.round(unit(M['N']) * 127)
        w = np.round(M['W'] * 255); w[:, 0] += 255 - w.sum(1)
        at = dict(POSITION=acc(f32(M['P']), 5126, 'VEC3', 34962, True), NORMAL=acc(nb, 5120, 'VEC3', 34962, norm=True, stride=4),
                  TEXCOORD_0=acc(np.round(np.clip(M['UV'], 0, 1) * 65535).astype(np.uint16), 5123, 'VEC2', 34962, norm=True),
                  JOINTS_0=acc(remap[M['J']].astype(np.uint8), 5121, 'VEC4', 34962), WEIGHTS_0=acc(w.astype(np.uint8), 5121, 'VEC4', 34962, norm=True))
        g['meshes'] = [dict(name=s.name, primitives=[dict(attributes=at, indices=acc(M['F'].ravel().astype(np.uint16), 5123, 'SCALAR', 34963), material=0)])]
        H = {b[0]: b[2] for b in bones}; local = {n: h - (H[p] if p else 0) for n, p, h in bones}
        g['nodes'] = [dict(name=s.name, children=[1, 2]), dict(name=s.name + '_mesh', mesh=0, skin=0)]
        for n, p, h in bones:
            nd = dict(name=n, translation=np.round(local[n], 6).tolist()); ch = [new[c[0]] + 2 for c in bones if c[1] == n]
            if ch: nd['children'] = ch
            g['nodes'].append(nd)
        ib = np.tile(np.eye(4, dtype=np.float32), (len(bones), 1, 1))
        for i, b in enumerate(bones): ib[i, 3, :3] = -b[2]
        g['skins'] = [dict(joints=[i + 2 for i in range(len(bones))], skeleton=2, inverseBindMatrices=acc(ib.reshape(-1, 16), 5126, 'MAT4'))]
        g['animations'] = []
        for name, dur, fn, n in s.clips:
            n = rate[name] if rate else n; ts = np.linspace(0, 1, n + 1); poses = [fn(x % 1.) for x in ts]
            an = dict(name=name, samplers=[], channels=[]); ti = acc(f32(ts * dur), 5126, 'SCALAR', mm=True); blob = bytearray(); av = len(g['bufferViews'])
            def chan(b, pth, a, ct, norm):
                g['accessors'].append(dict(bufferView=av, byteOffset=len(blob), componentType=ct, count=len(a), type='VEC3' if pth == 'translation' else 'VEC4', **(dict(normalized=True) if norm else {})))
                blob.extend(a.tobytes()); an['samplers'].append(dict(input=ti, output=len(g['accessors']) - 1))
                an['channels'].append(dict(sampler=len(an['samplers']) - 1, target=dict(node=new[b] + 2, path=pth)))
            for b in bones:
                if any(b[0] + '@t' in p for p in poses): chan(b[0], 'translation', f32([p.get(b[0] + '@t', V(0, 0, 0)) * SC + local[b[0]] for p in poses]), 5126, False)
                # mọi clip đều ghi đủ xương có cử động, để chuyển clip không kẹt tư thế cũ
                if b[0] in s.moving:
                    A = np.array([p.get(b[0], V(0, 0, 0, 1)) for p in poses]); A /= np.linalg.norm(A, axis=1, keepdims=True)
                    for i in range(1, len(A)):
                        if A[i] @ A[i - 1] < 0: A[i] *= -1
                    if small and (np.abs(A[:, 3]) > cos(.022)).all(): continue  # lệch dưới 2,5 độ so với tư thế gốc
                    chan(b[0], 'rotation', np.round(A * 32767).astype(np.int16), 5122, True)
            view(bytes(blob)); g['animations'].append(an)
        while len(buf) % 4: buf.append(0)
        g['buffers'] = [dict(byteLength=len(buf))]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as fo:
            fo.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
        P = M['P']; print(f"{path}: {os.path.getsize(path)/1e3:.0f} KB tris {len(M['F'])} verts {len(P)} bones {len(bones)} dims {np.round(P.max(0)-P.min(0),3)} min {np.round(P.min(0),3)} "
                          f"img {[round(len(x[0])/1e3) for x in imgs]}KB json {len(j)/1e3:.0f}KB", flush=True)


C = Lobster(NAME); rng = np.random.default_rng(5)
lp = lambda f: dict(ulist=f.uu)

# ---------- sắc tố và bề mặt chung ----------
def micro(P, k=1.):
    """Vỏ kitin rỗ li ti: chính lớp này làm vệt sáng vỡ vụn thay vì bóng như nhựa."""
    return k * ((fbm(P, 1500, 2, 31) - .5) * .00034 + (fbm(P, 420, 3, 33) - .5) * .0006 + (fbm(P, 110, 2, 35) - .5) * .0007)
def rough_(P, k=0.):
    return np.clip(.47 + .22 * (fbm(P, 340, 3, 41) - .5) + .12 * sstep(.48, .7, fbm(P, 55, 3, 43)) + k, .36, .85)
def pigment(P, a=0.):
    n1 = fbm(P, 42, 4, 1); n2 = fbm(P, 190, 4, 5); n3 = fbm(P, 850, 3, 9)
    c = mix(COL['dark'], COL['mid'], sstep(.34, .6, n1 + .35 * (n2 - .5) + a)); c = mix(c, COL['light'], sstep(.52, .78, n2 + a * .5) * .5)
    c = mix(c, COL['moss'], sstep(.52, .68, fbm(P, 58, 4, 21)) * .55); return c * (.62 + .76 * n3)[..., None]
def squiggle(P, freq=120, w=.027, seed=51):
    """Vân nhạt ngoằn ngoèo: đường đồng mức của nhiễu đã bẻ cong."""
    Q = P + .006 * (np.stack([fbm(P, 70, 2, seed + k) for k in (1, 2, 3)], -1) - .5); n = fbm(Q, freq, 2, seed)
    return 1 - sstep(w * .55, w * 1.25, np.abs(n - .5))
def dust(P, N, c, ro, k=1.):
    """Bụi cát mịn đọng ở mặt ngửa lên."""
    m = sstep(.55, 1., N[..., 1]) * sstep(.48, .66, fbm(P, 75, 4, 61)) * .28 * k
    return mix(c, hexc('8a8063') * (.7 + .5 * fbm(P, 900, 2, 62))[..., None], m), ro + .22 * m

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
T1 = scatter(G0, 360, .0052, 1, lambda P: phi(P) < 1.75); T2 = scatter(G0, 2600, .0019, 2, lambda P: phi(P) < 1.95)
HORN = V(.0145, .088, .136)
def cara_shade(u, v, P, N):
    ph, z = phi(P), P[..., 2]; d = z - zg(ph); side = sstep(.7, 1.5, ph); bel = sstep(1.75, 2.15, ph) * (1 - .85 * sstep(.136, .146, z)); up = 1 - bel
    g = gauss(d, .0018) * up; b1, t1 = bumps(P, T1, .0023, .0014, 1); b2, t2 = bumps(P, T2, .0011, .0006, 2)
    back = gauss(z - .0250, .0012) * up; seg_ = bel * gauss(np.mod(z, .016) - .008, .0012); fork = gauss(P[..., 0], .0005) * sstep(.08, .07, z) * (ph < 1)
    disp = up * (b1 + b2 * (1 - .7 * g)) - g * .0013 - back * .0012 - seg_ * .0014 - fork * .0003 + micro(P)
    c = pigment(P, .05 * side - .03); c = mix(c, COL['light'], side * .22)
    # vân quanh gốc sừng, nhạt dần về sau và xuống má
    Pm = np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1); dh = np.linalg.norm((Pm - HORN) * V(1, 1, .8), axis=-1)
    near = sstep(.052, .018, dh) + .55 * sstep(.095, .125, z) * sstep(.5, 1., ph) * sstep(1.9, 1.5, ph)
    c = mix(c, COL['cream'] * .95, squiggle(P) * np.clip(near, 0, 1) * .88 * up)
    c = mix(c, COL['cream'] * .8, squiggle(P, 75, .012, 71) * .30 * up * sstep(.02, .05, dh))
    c = mix(c, c * .42, np.maximum(g, back) * .8); c = mix(c, c * .45, gauss(t1 - .28, .2) * .6 * up)
    c = mix(c, COL['spM'] * .95, sstep(.5, .95, t1) * .9 * up); c = mix(c, COL['cream'] * .8, sstep(.6, .95, t2) * .38 * up)
    c = mix(c, COL['belly'] * (.55 + .7 * fbm(P, 200, 3, 3))[..., None], bel * .9); c = mix(c, c * .5, seg_ * .7)
    c, ro = dust(P, N, c, rough_(P, .12 * g + .1 * bel)); return disp, c, ro
body.shade = cara_shade
def on_body(z, ph):
    i = np.unravel_index(((G0[..., 2] - z) ** 2 * 900 + (ph0 - ph) ** 2).argmin(), ph0.shape); return G0[i], N0[i]

# ---------- gai ----------
def spine_shade(k):
    def f(u, v, P, N):
        q = np.stack([cos(TAU * v), sin(TAU * v), u * 5 + k * 9], -1); n = fbm(q, 2.2, 3, k)
        c = mix(COL['spB'], COL['cream'], sstep(.16, .36, u + .3 * (n - .5))); c = mix(c, COL['spM'], sstep(.38, .62, u + .2 * (n - .5))); c = mix(c, COL['spT'], sstep(.72, .95, u + .1 * (n - .5)))
        return (n - .5) * .0003, c * (.7 + .5 * n)[..., None], .42 + .2 * (n - .5)
    return f
cnt = [0]
def spine(p, d, L, r, curl=V(0, 0, 0), nv=5, bone='root', mirror=False, small=False):
    d = unit(d); q = lambda t: p - d * .15 * L * (1 - t) + d * L * t + curl * L * t * t
    pr = lambda t: r * (1 - t) ** .8 * (1 + .3 * (t < .1)) + r * .03
    f = loft([(*q(t), pr(t)) for t in ((0, .5, 1) if small else (0, .35, .7, 1))], up=(1, .1, .05)); cnt[0] += 1; k = cnt[0] % 4
    C.add(('tiny%d' if small else 'spine%d') % cnt[0], f, 0, nv, bone=bone, mirror=mirror, uvkey='sp%d' % k, shade=spine_shade(k), res=2.4, **lp(f))
rows = [(.1285, .46, 12.5), (.1145, .43, 9.5), (.1015, .44, 7.5), (.134, .9, 9), (.120, .88, 8), (.107, .86, 6.5), (.136, 1.35, 8), (.123, 1.32, 7.5), (.109, 1.28, 6),
        *[(z, p + .05 * (j % 2), L) for j, (z, L) in enumerate(((.079, 6.8), (.067, 6), (.055, 5.4), (.043, 4.8), (.032, 4.2))) for p in (.22, .55, .9, 1.25)]]
for z, ph, L in rows:
    for sg in (1, -1):
        p, n = on_body(z + rng.normal() * .0012, sg * (ph + rng.normal() * .03)); L2 = L * .001 * rng.uniform(.82, 1.18)
        spine(p, n * .62 + V(0, .05, .95), L2, L2 * .27 + .0006, V(0, .22, .05), 5, small=L < 5.6)

# ---------- hai sừng, mắt, tấm gốc râu ----------
hk = bez(V(.0125, .0745, .129), V(.0172, .0985, .138), V(.0150, .1080, .1715), 9); hr = np.array([1.5, 1.22, 1.02, .88, .74, .57, .39, .2, .02])
horn = loft([(*p, .0045 * r, .0078 * r, .0066 * r) for p, r in zip(hk, hr)])
def horn_shade(u, v, P, N):
    n = fbm(P, 300, 4, 3); c = pigment(P, .05); c = mix(c, COL['cream'], squiggle(P, 170, .03) * sstep(.55, .3, u) * .9)
    w = np.sin(u * 19 + 2.6 * (fbm(P, 130, 3, 12) - .5) * 2 - 1.2); band = sstep(-.12, .12, w) * sstep(.3, .4, u)
    c = mix(c, COL['dark'] * 1.1, (1 - band) * sstep(.3, .4, u) * .7); c = mix(c, COL['cream'] * .96, band * .92); c = mix(c, COL['spT'], sstep(.84, .97, u) * .85)
    b, t = bumps(P, HT, .0012, .0006, 4); k = sstep(.6, .2, u); c = mix(c, COL['spM'], t * .5 * k); return b * k + micro(P), c * (.75 + .5 * n)[..., None], rough_(P, -.03)
hs = C.add('horn', horn, 0, 10, mirror=True, shade=horn_shade, res=1.7, **lp(horn)); HT = scatter(surf_grid(hs, 120, 60)[0], 160, .0016, 5)
e0, e1 = V(.0150, .0710, .140), V(.0285, .0770, .1515); ed = unit(e1 - e0)
for s_, sd in (('L', 1), ('R', -1)): C.bone(f'eye_{s_}', 'root', (e0 + ed * .004) * V(sd, 1, 1))
eye = loft([(*(e0 + ed * a), b) for a, b in ((0, .0042), (.006, .0038), (.0098, .0041), (.0110, .0050), (.0137, .0063), (.0167, .0066), (.0192, .0056), (.0209, .0036), (.0215, .0004))])
def eye_shade(u, v, P, N):
    s_ = (P - e0) @ ed; ball = sstep(.0106, .0113, s_); n = fbm(P, 500, 3, 8)
    c = mix(pigment(P, .1), np.array([.030, .022, .018]), ball); c = mix(c, COL['spM'] * .8, gauss(s_ - .0104, .0006) * .8)
    c = mix(c, hexc('3c2a1c'), ball * sstep(.55, .75, fbm(P, 260, 3, 4)) * .5)
    return ball * .00005 * sin(u * 420) * sin(v * TAU * 60) + (1 - ball) * micro(P) - .0004 * gauss(s_ - .0106, .0005), c, np.where(ball > .5, .17, .5) + .1 * (n - .5)
C.add('eye', eye, 0, 11, mirror=True, bone='eye_L', shade=eye_shade, res=1.5, **lp(eye))
# bốn gai tấm gốc râu, xếp hình vuông, không gai li ti
plate = loft([(0, .0700, .146, .0135, .0095), (0, .0705, .1535, .0125, .0085), (0, .0700, .1580, .0095, .0062), (0, .0700, .1595, .0030, .0020)], n=2.7)
C.add('plate', plate, 0, 12, shade=lambda u, v, P, N: (micro(P), mix(pigment(P, .08), COL['cream'], squiggle(P, 190, .03) * .55), rough_(P)), **lp(plate))
spine(V(.0062, .0765, .1530), V(.12, .62, .8), .0115, .0023, V(0, .12, .1), 6, mirror=True); spine(V(.0070, .0690, .1570), V(.2, .30, .95), .0090, .0020, mirror=True)

# ---------- hai râu lớn ----------
pdir = lambda az, el: V(sin(az) * cos(el), sin(el), cos(az) * cos(el))
AZ0, EL0 = .42, .26; D0 = pdir(AZ0, EL0)
AB = [V(.0225, .0575, .134)]; [AB.append(AB[-1] + D0 * L) for L in (.0240, .0235, .0250)]
LF = .435; CUT = np.array([0, .09, .20, .33, .48, .64, .81]); FB = AB[3] - D0 * .004; NF = len(CUT); NA = NF + 2
for s_, sd in (('L', 1), ('R', -1)):
    m = V(sd, 1, 1)
    for k in range(NA): C.bone(f'whip{k}_{s_}', f'whip{k-1}_{s_}' if k else 'root', (AB[0] if k == 0 else AB[2] if k == 1 else FB + D0 * LF * CUT[k - 2]) * m)
def ped_shade(u, v, P, N):
    b, t = bumps(P, PT, .0019, .0012, 6); c = mix(pigment(P, .08), COL['ped'], .38 * sstep(.3, .7, fbm(P, 90, 3, 5)))
    c = mix(c, COL['cream'] * .9, squiggle(P, 130, .022, 81) * .6); c = mix(c, COL['spM'], sstep(.5, .9, t) * .85)
    rim = sstep(.86, .91, u); c = mix(c, COL['cream'] * .85, rim * .6); c = mix(c, c * .4, gauss(u - .835, .022) * .8)
    c, ro = dust(P, N, c, rough_(P)); return b * (1 - rim) - .0006 * gauss(u - .835, .02) + micro(P), c, ro
pts = []
for i, r in enumerate((.0148, .0136, .0114)):
    f = podo(AB[i] - (AB[i+1] - AB[i]) * .16, AB[i+1] + (AB[i+1] - AB[i]) * .06, r, .90, r * .93, V(0, 0, 0), Y_); bn = 'whip0_L' if i < 2 else 'whip1_L'
    sf = C.add(f'ped{i}', f, 0, 14, mirror=True, bone=bn, shade=ped_shade, res=1.3, **lp(f)); pts.append(scatter(surf_grid(sf, 120, 90)[0], 100, .0040, 20 + i))
    U = np.array([.45, .8, .72, .5, .82, .78]); W = np.array([.38, .36, .5, .6, .64, .22]); pp, nn = sf.pos(U, W), sf.normals(U, W)
    for a, b in zip(pp, nn): spine(a, b * .75 + D0 * .7, rng.uniform(.0060, .0095), .0021, D0 * .2, 5, bn, True)
PT = np.concatenate(pts)
fr = lambda t: .0042 * (1 - t) ** .85 + .00045 + .0024 * np.exp(-t * 55)
ts = np.linspace(0, 1, 37) ** 1.1
fl = loft([(*(FB + D0 * LF * t), fr(t)) for t in ts], up=(0, 1, 0))
def fl_shade(u, v, P, N):
    s_ = (P - FB) @ D0; r = .5 + .5 * cos(TAU * s_ / .0024); th = TAU * v; n = fbm(np.stack([cos(th), sin(th), s_ * 120], -1), 1.3, 3, 4)
    sp = np.clip(cos(th * 5 + np.floor(s_ / .0048) * 1.3), 0, 1) ** 4 * gauss(np.mod(s_, .0048) - .0024, .0009)
    # khoang dài ngắn không đều, mép rõ
    x = s_ / .030 + .35 * sin(s_ * 61) + .06 * (n - .5); band = sstep(.10, .22, cos(TAU * x))
    c = mix(COL['flagD'], COL['flagL'], band * .88); c = mix(c * (.80 + .26 * r)[..., None], COL['spM'], sp * .6)
    return .00014 * r + sp * .0007 * sstep(1, .3, u), c * (.65 + .7 * n)[..., None], .5 + .2 * (n - .5)
def flag_w(u, P):
    s_ = np.clip((P - FB) @ D0 / LF, 0, 1); mid = (CUT + np.append(CUT[1:], 1.)) / 2; x = np.interp(s_, mid, np.arange(NF))
    return [(f'whip{k+2}_L', np.clip(1 - np.abs(x - k), 0, 1)) for k in range(NF)]
C.add('flagellum', fl, 0, 8, mirror=True, bone='whip2_L', shade=fl_shade, res=1.25, **lp(fl))
for k in range(14):
    t = .02 + .42 * (k / 14) ** 1.1; a = k * 2.4; s1 = unit(np.cross(D0, Y_)); n = s1 * cos(a) + np.cross(D0, s1) * sin(a); p = FB + D0 * LF * t
    f = loft([(*(p + n * fr(t) * .8), .0008), (*(p + n * (fr(t) + .0023) + D0 * .0019), .00005)], up=(1, .1, .2)); j = int(np.searchsorted(CUT, t) - 1)
    C.add(f'tinyf{k}', f, 0, 3, mirror=True, bone=f'whip{j+2}_L', uvkey='spl', res=2.5, shade=lambda u, v, P, N: (0 * u, mix(COL['spB'], COL['spM'], u), .45), **lp(f))

# ---------- râu con ----------
q = [V(.0052, .0680, .152), V(.0080, .0750, .170), V(.0100, .0850, .186), V(.0115, .0970, .200)]
def anl_shade(u, v, P, N):
    n = fbm(P, 400, 3, 2); r = .5 + .5 * cos(P[..., 2] * 5200); b = sstep(-.1, .15, cos(P[..., 2] * TAU / .0125))
    return .00008 * r, mix(COL['flagD'] * .8, COL['cream'], b * .8) * (.7 + .6 * n)[..., None], .5 + 0 * u
ANT2 = ((V(.018, .124, .224), V(.040, .140, .262)), (V(.0125, .132, .218), V(.016, .168, .246)))
bzs = [bez(q[3], m, e, 9) for m, e in ANT2]
for s_, sd in (('L', 1), ('R', -1)):
    m = V(sd, 1, 1); C.bone(f'anl_{s_}', 'root', q[0] * m)
    for i, b in enumerate(bzs): C.bone(f'anf{i}a_{s_}', f'anl_{s_}', q[3] * m); C.bone(f'anf{i}b_{s_}', f'anf{i}a_{s_}', b[4] * m)
for i in range(3): f = podo(q[i], q[i+1], .0025 - .0003 * i, .95, .0025 - .0003 * i, V(0, 0, 0), Y_); C.add(f'anp{i}', f, 0, 5, mirror=True, bone='anl_L', shade=anl_shade, uvkey='anp', **lp(f))
for i, b in enumerate(bzs):
    f = loft([(*p, .0014 * (1 - k / 8) ** .8 + .00028) for k, p in enumerate(b)], up=(0, 0, 1))
    C.add(f'anf{i}', f, 0, 4, mirror=True, weights=(lambda i: lambda u, P: [(f'anf{i}a_L', 1 - sstep(.3, .7, u)), (f'anf{i}b_L', sstep(.3, .7, u))])(i), shade=anl_shade, res=.9, **lp(f))

# ---------- chân ----------
LEGS = []
def leg_shade(kind, L, k):
    """Nền nhạt với mảng xanh sẫm mép rõ, khuyết một phía. kind 0 đốt đùi, 1 đốt gối, 2 đốt cẳng, 3 móng."""
    fr_ = np.random.default_rng(k * 7 + 3).random(12) * TAU; lam = (.0195, .013, .0165, .02)[kind]
    def f(u, v, P, N):
        th = TAU * v; n = fbm(P, 220, 4, 3); x = u * L / lam + .25 + .22 * (fbm(P, 75, 2, 8 + k) - .5); ce = np.floor(x + .5).astype(int) % 12
        fld = cos(TAU * x) + .85 * cos(th - fr_[ce]) - .22 + 1.1 * (fbm(P, 190, 3, 15) - .5); dk = sstep(-.05, .05, fld)
        c = mix(COL['legP'], COL['legG'], sstep(.4, .65, n) * .75); c = mix(c, COL['legG'] * .7, sstep(.66, .74, fbm(P, 520, 2, 19)) * .6)
        ink = mix(COL['legI'], COL['legD'], sstep(.75, .1, fld)); ink = mix(ink, COL['legP'] * .85, sstep(.70, .76, fbm(P, 430, 2, 17)) * .8)
        c = mix(c, COL['legP'] * 1.08, gauss(fld + .16, .10) * .6); c = mix(c, ink, dk * .97); d = micro(P, .8)
        if kind < 3:
            c = mix(c, COL['cream'] * .9, gauss(u - .92, .03) * .5); c = mix(c, c * .35, gauss(u - .84, .018) * .7); d = d - .0003 * gauss(u - .84, .018)
            c = mix(c, hexc('a88a6c') * .8, sstep(.05, .015, u) * .7)
        if kind >= 2:
            hair = .6 * sstep(.55, 1.05, u) if kind == 2 else sstep(1.02, .7, u); st = vnoise(np.stack([cos(th) * 9, sin(th) * 9, u * 14], -1), 1.6, 5)
            c = mix(c, hexc('5a4226') * (.4 + st)[..., None], hair * .75); d = d + hair * (st - .5) * .0011
        if kind == 3: c = mix(c, hexc('2a1c12'), sstep(.82, .93, u))
        return d, c * (.72 + .56 * fbm(P, 700, 2, 6))[..., None], rough_(P, .03 + (.15 if kind == 3 else 0))
    return f
for i, (az, zi, kr, ky, reach) in enumerate(((56, .117, .056, .074, .124), (27, .102, .067, .084, .152), (2, .086, .070, .087, .158), (-26, .070, .066, .083, .152), (-52, .055, .056, .074, .134))):
    a = np.radians(az); d = V(cos(a), 0, sin(a)); up = Y_; nn = np.cross(d, up); H = V(.0225, .0395, zi)
    K = H + d * kr + up * (ky - H[1]); cr = K + d * .0175 - up * .005; F = H + d * reach - up * H[1]; D = F - d * .012 + up * .0240; sc = (.95, 1, 1, .95, .86)[i]
    b = [f'leg{i}{c}_L' for c in 'abc']
    for s_, sd in (('L', 1), ('R', -1)):
        m = V(sd, 1, 1); C.bone(f'leg{i}a_{s_}', 'root', H * m); C.bone(f'leg{i}b_{s_}', f'leg{i}a_{s_}', K * m); C.bone(f'leg{i}c_{s_}', f'leg{i}b_{s_}', D * m); LEGS.append((i, sd, s_, H * m, K * m, D * m, F * m))
    I0 = H + (K - H) * .22; lv = .0066 * sc
    parts = [(podo(H - d * .010 - up * .004, I0 + (K - H) * .05, .0078 * sc, .9, .0066 * sc, up * 0, nn), 0, b[0], 8), (podo(I0, K, lv, .74, lv * .98, up * .0025, nn), 0, b[0], 9),
             (podo(K - unit(cr - K) * .0035, cr, .0055 * sc, .84, .0060 * sc, up * .0016, nn, 1.06), 1, b[1], 8), (podo(cr - unit(D - cr) * .002, D, .0052 * sc, .74, .0038 * sc, d * .004 + up * .002, nn), 2, b[1], 8)]
    for j, (f, kd, bn, nv) in enumerate(parts): C.add(f'leg{i}_{j}', f, 0, nv, mirror=True, bone=bn, shade=leg_shade(kd, f.length, i * 4 + j), res=.95, **lp(f))
    dk = bez(D - (F - D) * .06, D + (F - D) * .5 + d * .0045 + up * .001, F, 6); f = loft([(*p, .0037 * sc * r) for p, r in zip(dk, (.8, .95, .85, .66, .40, .05))], up=nn)
    C.add(f'leg{i}_4', f, 0, 7, mirror=True, bone=b[2], shade=leg_shade(3, f.length, i), res=1., **lp(f))
    spine(K + up * .0050 * sc - d * .002, d * .8 + up * .6, .0066, .0017, V(0, .1, 0), 4, b[0], True, True); spine(cr + up * .0045 * sc - d * .001, d * .9 + up * .35, .0045, .0013, V(0, 0, 0), 4, b[1], True, True)

# ---------- miệng ----------
mk = [V(.0110, .0365, .118), V(.0140, .0330, .141), V(.0115, .0420, .158), V(.0068, .0520, .1600)]
C.bone('mxp_L', 'root', mk[1]); C.bone('mxp_R', 'root', mk[1] * V(-1, 1, 1))
for z_, y_, r_ in ((.1470, .0462, .0054), (.139, .0392, .0060)):
    f = loft([(.0125, y_ + .004, z_, .002), (.0115, y_ + .003, z_ + .003, r_ * .8), (.006, y_, z_ + .005, r_), (.0015, y_ - .001, z_ + .006, r_ * .7), (.0005, y_ - .001, z_ + .0062, .0004)], up=(0, 1, 0))
    C.add(f'mand{z_}', f, 0, 9, mirror=True, shade=lambda u, v, P, N: (micro(P), pigment(P, .0) * (.35 + .5 * sstep(1., .2, u))[..., None], .5 + 0 * u), res=.8, **lp(f))
for i in range(3): f = podo(mk[i], mk[i+1], .0056 - .0007 * i, .85, .0054 - .0007 * i, V(.001, -.001, .001), Y_); C.add(f'mxp{i}', f, 0, 7, mirror=True, bone='mxp_L' if i else 'root', shade=leg_shade(2, f.length, 30 + i), res=.9, **lp(f))

# ---------- bụng: trơn, không rãnh ngang ----------
ZA = np.array([.0225, .0000, -.0225, -.0445, -.0660, -.0865, -.1060]); YA = np.array([.0585, .0580, .0560, .0525, .0480, .0430, .0385])
HW = (.0374, .0370, .0354, .0332, .0306, .0282); HT_ = (.0308, .0307, .0294, .0274, .0249, .0223); HB = (.0225, .0215, .0200, .0185, .0170, .0150)
HINGE = [V(0, YA[i], ZA[i]) for i in range(6)]  # phải nằm trên trục đốt, lệch là lưới gấp nếp
def som_shade(i):
    c0 = V(0, YA[i], ZA[i]); ax = V(0, YA[i+1] - YA[i], ZA[i+1] - ZA[i]); L = np.linalg.norm(ax); ax = ax / L
    def g(u, v, P, N):
        s_ = ((P - c0) @ ax) / L; ph = np.arctan2(np.abs(P[..., 0]), P[..., 1] - YA[i]); up = sstep(2.0, 1.7, ph); n = fbm(P, 130, 4, 4 + i); f3 = fbm(P, 900, 3, 9)
        rim = gauss(s_ - .955, .035) * up; facet = sstep(.02, -.06, s_)
        c = mix(COL['abd'] * .62, COL['abd'], sstep(.35, .6, n)); c = mix(c, COL['abdL'], sstep(.5, .75, fbm(P, 260, 3, 14)) * .55); c = mix(c, COL['mid'], sstep(.5, .7, fbm(P, 48, 3, 24)) * .22)
        edge = .05 * (fbm(P, 110, 3, 27) - .5); c = mix(c, COL['abdD'], sstep(.22, .42, s_ + edge) * sstep(.92, .74, s_ + edge) * .58 * up)
        c = mix(c, COL['cream'] * .8, sstep(.66, .74, fbm(P, 620, 2, 29)) * .32 * up)
        x, y = (ph - 1.18) * HW[i], (s_ - .56) * L; r = (.0036, .0046, .0044, .0040, .0036, .0030)[i]; wob = .0012 * (fbm(P, 380, 2, 3) - .5)
        dd = np.hypot(x, y * 1.1) + wob; st = np.hypot(np.maximum(np.abs(x - .0115) - .0052, 0), y + .0035 - (x - .0115) * .42) + wob
        c = mix(c, COL['abdD'] * .6, sstep(r * 2.0, r * 1.25, dd) * .85 * up); c = mix(c, COL['cream'], sstep(r, r * .82, dd) * .95); c = mix(c, COL['cream'] * .92, sstep(.0021, .0013, st) * .88 * up)
        c = mix(c, COL['rim'] * .8, rim * .26); c = mix(c, hexc('7d6a52') * .8, facet * .45); c = c * (.66 + .68 * f3)[..., None]
        c = mix(c, COL['belly'] * (.55 + .7 * fbm(P, 200, 3, 3))[..., None], (1 - up) * .9); c, ro = dust(P, N, c, rough_(P, -.02 + .08 * facet), .8)
        pit = cells(P, PITS)[0]; return .0004 * rim - .0005 * gauss(s_ - .895, .022) * up + micro(P, .75) - .00016 * sstep(.0006, .0002, pit) * up, c, ro
    return g
pv = 'root'; base_s = []
for i in range(6):
    c0, c1 = V(0, YA[i], ZA[i]), V(0, YA[i+1], ZA[i+1]); w, t, b = HW[i], HT_[i], HB[i]; L = np.linalg.norm(c1 - c0); pr_ = pv
    C.bone(f'abd{i}', pv, HINGE[i]); pv = f'abd{i}'; e = HW[min(i+1, 5)] / w - 1
    # mặt trượt trước: chỏm cầu quanh bản lề, nên gập bao nhiêu lưng cũng không hở
    fac = [(*(HINGE[i] + unit(c0 - c1) * t * .93 * sin(a)), w * .955 * cos(a), t * .965 * cos(a), b * .80 * cos(a)) for a in np.radians((60, 45, 28, 12))]
    sh = [(*(c0 + (c1 - c0) * s_), w * k, t * k, b * k) for s_, k in ((.02, .972), (.14, .982), (.32, .992 + e*.1), (.55, 1.0 + e*.4), (.80, 1.006 + e*.75), (.975, 1.010 + e), (1.015, .992 + e), (1.02, .93 + e))]
    f = loft(fac + sh + ([(*(c0 + (c1 - c0) * 1.06), w * .05, t * .05, b * .05)] if i == 5 else []), n=2.15, nb=2.8, taper=.18, dense=.5)
    sf = C.add(f'som{i}', f, 0, 20, bone=pv, shade=som_shade(i), res=1.25, **lp(f)); base_s.append(surf_grid(sf, 90, 200)[0].reshape(-1, 3))
    a = V(w * .90, YA[i] - .006, (ZA[i] + ZA[i+1]) / 2 + .002); tip = V(w * .99, YA[i] - b - .0125, ZA[i+1] - .006); bk = bez(a, V(w * 1.10, YA[i] - b * .55, a[2] - .001), tip, 6)
    f = loft([(*p, .0102 * r, .0026 * np.sqrt(r)) for p, r in zip(bk, (.85, 1.0, 1.0, .8, .45, .04))], up=(1, 0, 0), n=2.3)
    def pleu_shade(u, v, P, N):
        c = mix(COL['abd'], COL['mid'], sstep(.4, .7, fbm(P, 120, 3, 2)) * .5); c = mix(c, COL['cream'], sstep(.02, .10, .55 - np.abs(u - .55) - .5 * np.abs(cos(TAU * v))) * .0 + gauss(u - .48, .12) * .6)
        return micro(P), mix(c, COL['spM'], sstep(.75, .95, u) * .8) * (.7 + .6 * fbm(P, 800, 2, 3))[..., None], rough_(P)
    C.add(f'pleu{i}', f, 0, 7, bone=pv, mirror=True, shade=pleu_shade, res=.9, **lp(f))
    if 0 < i < 5:
        a = V(w * .50, YA[i] - b * .90, (ZA[i] + ZA[i+1]) / 2 + .003); bk = bez(a, a + V(.005, -.011, -.005), a + V(.000, -.015, -.022), 5)
        C.bone(f'plp{i}_L', pv, a); C.bone(f'plp{i}_R', pv, a * V(-1, 1, 1))
        f = loft([(*p, .0085 * r, .0007) for p, r in zip(bk, (.3, .9, 1, .8, .05))], up=(.3, 1, 0))
        C.add(f'plp{i}', f, 0, 6, bone=f'plp{i}_L', mirror=True, uvkey='swim', res=.8, shade=lambda u, v, P, N: (.0002 * sin(v * 200), mix(COL['belly'], COL['dark'], sstep(.35, .5, u) * sstep(.95, .85, u) * .85), .55 + 0 * u), **lp(f))
PITS = scatter(np.concatenate(base_s), 5000, .0016, 8)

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
def blade_shade(base, ang, hw):
    d = V(sin(ang), 0, -cos(ang)); sdv = V(cos(ang), 0, sin(ang))
    def f(u, v, P, N):
        l = ((P - base) @ d) / .057; x = (P - base) @ sdv / hw; soft = sstep(.34, .46, l + .10 * x * x); fan = x / np.maximum(.35 + l, .2); n = fbm(P, 160, 4, 3)
        c = mix(pigment(P, .04), COL['cream'] * .9, sstep(-.03, .03, fbm(P, 125, 3, 19) - .60) * .85)
        sf_ = mix(COL['tailA'], COL['tailB'], sstep(.35, .65, n)); ed = l + .10 * np.clip(np.abs(x) - .6, 0, 1) + .05 * (fbm(P, 90, 2, 7) - .5)
        sf_ = mix(sf_, COL['tailD'], sstep(.50, .55, ed) * sstep(.70, .65, ed) * .85); sf_ = mix(sf_, COL['cream'] * .9, sstep(.67, .71, ed) * sstep(.79, .75, ed) * .75)
        sf_ = mix(sf_, COL['tailD'], sstep(.78, .82, ed) * sstep(.95, .90, ed) * .75); sf_ = mix(sf_, COL['cream'], sstep(.93, .99, ed) * .7); c = mix(c, sf_, soft)
        r = .5 + .5 * cos(fan * 90 + 2.5 * n); c = c * (1 - .34 * soft * r)[..., None]; rb = gauss(x, .07) * sstep(.95, .5, l); b, t = bumps(P, BT, .0013, .0008, 9)
        c = mix(c, COL['spM'], sstep(.4, .9, t) * (1 - soft) * .8); c = c * (.72 + .56 * fbm(P, 800, 2, 3))[..., None]
        return (r - .5) * .00042 * soft + b * (1 - soft) + rb * .0006 * (1 - .4 * soft) + micro(P, .5), c, rough_(P, .03 * soft)
    return f
pts = []
for nme, b0, ang, L, hw, dr, ro, mi in bl:
    f = blade(b0, ang, L, hw, dr, ro); sf = C.add(nme, f, 0, 12, bone='telson' if not mi else nme + '_L', mirror=mi, shade=blade_shade(b0, ang, hw), **lp(f)); pts.append(surf_grid(sf, 80, 80)[0].reshape(-1, 3))
BT = scatter(np.concatenate(pts), 400, .0026, 3)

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
def idle(t):
    p = {}; R = qmul(HX(.010 * sin(TAU * t + 1)), quat(Z_, .012 * sin(TAU * t))); inv = bodyp(p, V(.0015 * sin(TAU * t + .5), .0013 * sin(TAU * 2 * t) + .0008 * sin(TAU * t), .0015 * sin(TAU * t)), R)
    antenna(p, 'L', 1, *sweep(t, .50, .95, .42, .42, .12, .20, 1, .4, 1.5)); antenna(p, 'R', -1, *sweep(t, .62, .80, .36, .36, .30, .22, 1, 2.7, 1.5))
    antennules(p, t, dict(L=(.06, .11, .40, .71, .76), R=(.07, .33, .38, .72, .93))); eyes(p, t, 3); mouth(p, t, 7); env = .25 + .75 * sstep(.0, .2, t) * sstep(.75, .5, t); pleopods(p, t, 8, .30 * env, .05)
    abdomen(p, [(-.05, .0, .01, .01, .01, .0)[k] + .012 * sin(TAU * t - k * .5) for k in range(6)], lambda k: .008 * sin(TAU * t - k * .6)); fan(p, .05 * sin(TAU * t) + .05, .05 * sin(TAU * t - 2))
    for leg in LEGS:
        i, sd, *_, F = leg; g = F.copy(); c = 0.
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
C.moving = {k for _, _, fn, _ in C.clips for k in fn(.13) if '@' not in k}

def thin(us, step, least):
    n = max(least, int(round((len(us) - 1) / step)) + 1); return us if n >= len(us) else us[np.unique(np.round(np.linspace(0, len(us) - 1, n)).astype(int))]
def lighten(tris=3500):
    """Bản nhẹ: bỏ gai li ti, chân bụng và phần miệng khuất, thưa lưới; vẫn đủ 10 chân, 2 râu, 2 râu con, sừng."""
    sp = [s for s in C.surfs if s.name.startswith('spine')]; kept = {id(s) for s in sp[::3]}
    C.surfs = [s for s in C.surfs if not s.name.startswith(('tiny', 'plp', 'mand', 'mxp', 'plate')) and (s not in sp or id(s) in kept)]
    full = [(s, s.us, len(s.vs) - 1) for s in C.surfs]; count = lambda: sum(2 * (len(s.us) - 1) * (len(s.vs) - 1) * (1 + s.mirror) for s in C.surfs)
    for step in np.arange(1, 4, .05):
        for s, us, nv in full:
            lo = dict(car=12, som=8, fla=16, leg=4).get(s.name[:3], 4); s.us = thin(us, step, 3 if s.name.startswith('spine') else lo)
            s.vs = np.linspace(0, 1, max(dict(car=14, som=12, fla=4, uro=8, tel=8).get(s.name[:3], 3 if s.name.startswith(('spine', 'an')) else 4), int(round(nv / step))) + 1)
            if s.name.startswith(('tel', 'uro')): s.us = us[[0, 2, 4, 6, 7, 8]]  # giữ vành quạt tròn
        if count() <= tris: break

if __name__ == '__main__':
    size = int(sys.argv[1]) if len(sys.argv) > 1 else 1536; only = sys.argv[2] if len(sys.argv) > 2 else ''
    if only != 'lite': C.build(f'{OUT}/{NAME}.glb', size, aod=.035, aosize=min(1024, size))
    if only != 'main': lighten(); C.build(f'{OUT}/{NAME}_lod1.glb', 512, aod=.045, aosize=512, ormsize=128, q=58, qn=58, small=True, rate=dict(idle=27, walk=24, alert=24, flee=10, grabbed=20))
