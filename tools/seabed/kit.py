"""Do nghe chung cho do vat day bien. Dung lai tools/env/common.py, chi doi cho ghi file.
Chay bang python co bpy 5.3.1. Moi mon: dung ban chi tiet (hi) -> ban nhe (low) -> nuong -> <ten>_LOD0/1/2 chung vat lieu."""
import os, sys
REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
sys.path.insert(0, REPO + '/tools/env')
import common
from common import *
common.OUT = OUT = REPO + '/public/assets/seabed/'
common.PRE = PRE = REPO + '/tools/seabed/previews/'
common.TMP = TMP = os.environ.get('BAKE_TMP', '/tmp/seabed-bake/')
os.makedirs(TMP, exist_ok=True)
V = Vector
NHAP = 'nhap' in sys.argv


def nz(p, f, s=0.0, octaves=4):
    return noise.fractal(V(p) * f + V((s * 7.7, s, 0)), .8, 2.1, octaves)


def tube(pts, r, seg=8, closed=False, cap=True, name='tube'):
    """Ong theo duong cong, khong xoan: khung chuyen song song."""
    pts = [V(p) for p in pts]; n = len(pts); rs = list(r) if hasattr(r, '__len__') else [r] * n
    def tan(i):
        if closed: return (pts[(i + 1) % n] - pts[i - 1]).normalized()
        return (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
    t = tan(0); x = t.orthogonal().normalized(); v = []; frames = []
    for i in range(n):
        t2 = tan(i); q = t.rotation_difference(t2); x = (q @ x); x = (x - t2 * x.dot(t2)).normalized(); t = t2; frames.append((x, t2.cross(x)))
    twist = 0.0
    if closed:
        q = t.rotation_difference(tan(0)); xe = q @ x; x0, y0 = frames[0]; twist = -math.atan2(xe.dot(y0), xe.dot(x0))
    for i, (x, y) in enumerate(frames):
        for k in range(seg):
            a = 2 * math.pi * k / seg + twist * i / n; v.append(tuple(pts[i] + (x * math.cos(a) + y * math.sin(a)) * rs[i]))
    f = []
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(seg): f.append((i * seg + k, i * seg + (k + 1) % seg, j * seg + (k + 1) % seg, j * seg + k))
    if cap and not closed: f += [tuple(range(seg))[::-1], tuple(range((n - 1) * seg, n * seg))]
    o = obj(name, v, f); smooth(o); return o


def lathe(profile, seg=48, name='lathe'):
    """Tien tron quanh Z tu cac cap (r, z). r = 0 o dau cuoi thi khep kin."""
    v = []; rings = []; f = []
    for r, z in profile:
        if r <= 1e-7: rings.append([len(v)]); v.append((0, 0, z)); continue
        rings.append([len(v) + k for k in range(seg)]); v += [(r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z) for k in range(seg)]
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            q = (k + 1) % seg
            if len(a) == 1 and len(b) == 1: break
            if len(a) == 1: f.append((a[0], b[q], b[k]))
            elif len(b) == 1: f.append((a[k], a[q], b[0]))
            else: f.append((a[k], a[q], b[q], b[k]))
    o = obj(name, v, f); fix_normals(o); smooth(o); return o


def fix_normals(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()


def outline(pts, z0, z1, name='slab', bevel=0.0, seg=3):
    """Dun mot duong vien phang (x, y) thanh tam day."""
    n = len(pts); v = [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    o = obj(name, v, f); fix_normals(o)
    if bevel: mod(o, 'BEVEL', width=bevel, segments=seg, limit_method='ANGLE', angle_limit=math.radians(40))
    return o


def deform(o, fn):
    a = coords(o); setco(o, np.array([fn(V(p)) for p in a.tolist()], np.float32)); return o


def rough_up(o, amp, freq, seed=0, octaves=5):
    """Day dinh theo phap tuyen bang nhieu: mep go mon, ri phong."""
    m = o.data; n = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('normal', n); n = n.reshape(-1, 3); a = coords(o)
    d = np.array([nz(p, freq, seed, octaves) for p in a.tolist()], np.float32); setco(o, a + n * d[:, None] * amp); return o


def remesh(o, voxel, smooth_it=0):
    mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, use_smooth_shade=True)
    if smooth_it: mod(o, 'SMOOTH', factor=.5, iterations=smooth_it)
    return o


def barnacle_mesh(seed, seg=14):
    """Mot con hau: non cut co khia, mieng lom."""
    r = np.random.default_rng(seed); ph = r.uniform(0, 6, 3); v = []; f = []
    prof = [(1, 0, 1), (.82, .30, 1), (.60, .62, .8), (.44, .80, .5), (.34, .80, .3), (.24, .55, 0), (0, .42, 0)]
    for R, z, k in prof:
        for s in range(seg):
            a = 2 * math.pi * s / seg; rr = R * (1 + k * (.10 * math.sin(6 * a + ph[0]) + .07 * math.sin(3 * a + ph[1]))); v.append((rr * math.cos(a), rr * math.sin(a), z + .05 * k * math.sin(5 * a + ph[2])))
    for i in range(len(prof) - 1):
        for s in range(seg): f.append((i * seg + s, i * seg + (s + 1) % seg, (i + 1) * seg + (s + 1) % seg, (i + 1) * seg + s))
    return v, f


def barnacles(target, n, size, seed=0, where=None, cluster=.09, name='barn'):
    """Rai hau thanh cum len be mat. where(p, phap tuyen) tra ve xac suat 0..1."""
    r = np.random.default_rng(seed); m = target.data; m.calc_loop_triangles()
    tri = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', tri); tri = tri.reshape(-1, 3); a = coords(target)
    A, B, Cc = a[tri[:, 0]], a[tri[:, 1]], a[tri[:, 2]]; nn = np.cross(B - A, Cc - A); ar = np.linalg.norm(nn, axis=1); P = ar / ar.sum(); nn = nn / np.maximum(ar, 1e-12)[:, None]
    M = [barnacle_mesh(seed * 10 + k) for k in range(5)]; v, f = [], []; k = 0; guard = 0
    while k < n and guard < n * 90:
        guard += 1; i = r.choice(len(P), p=P); u, w = r.random(2)
        if u + w > 1: u, w = 1 - u, 1 - w
        p = A[i] + (B[i] - A[i]) * u + (Cc[i] - A[i]) * w; q = V(nn[i])
        clump = min(1, max(.02, nz(p, cluster / size, seed + 3, 3) * 2.2))
        if r.random() > clump ** 1.5 * (where(V(p), q) if where else 1): continue
        s = size * float(np.clip(r.lognormal(-.15, .55), .35, 2.4)); R = q.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(r.uniform(0, 6.28), 3, 'Z'); mv, mf = M[r.integers(5)]; b = len(v); h = s * r.uniform(.55, 1.0)
        v += [tuple(V(p) + R @ V((x * s, y * s, z * h)) - q * s * .06) for x, y, z in mv]; f += [tuple(b + t for t in face) for face in mf]; k += 1
    o = obj(name, v, f); smooth(o); return o


def keep(*objs):
    """Nho toa do luc chua xoay dat, de hoa van va son bam theo vat chu khong theo khong gian."""
    for o in objs: o.data.attributes.new('rest', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', coords(o).ravel())


# ---- vat lieu ----
class K(N):
    def co(s, kind='Object'): return s.n('TexCoord').outputs[kind]
    def rest(s): return s.n('Attribute', attribute_name='rest').outputs[1]
    def up(s): return s.n('SeparateXYZ', i={0: s.n('NewGeometry').outputs['Normal']}).outputs[2]
    def add(s, a, b): return s.math('ADD', a, b)
    def mul(s, a, b): return s.math('MULTIPLY', a, b)
    def sub(s, a, b): return s.math('SUBTRACT', a, b)
    def xyz(s, co): x = s.n('SeparateXYZ', i={0: co}); return x.outputs[0], x.outputs[1], x.outputs[2]
    def scaled(s, co, sc): return s.n('Mapping', i={0: co, 'Scale': sc}).outputs[0]


def grow(m, base, co, scale, seed=0, amount=.8, rough=.85, bump=None, silt=.6, silt_color=(.34, .31, .235)):
    """reef_shader + cat va tao mong dong lai tren mat huong len."""
    reef_shader(m, base, co, None, scale, seed, amount, rough, bump); n = K(m); c0 = n.b.inputs['Base Color'].links[0].from_socket
    k = n.add(n.up(), n.mul(n.sub(n.noise(5 / scale, co, 5, .62, seed + 31), .5), 1.1)); s = n.mul(n.ss(.55, .95, k), silt)
    n.set(n.b.inputs['Base Color'], n.mix(c0, n.mix(silt_color, (.20, .205, .11), n.ss(.42, .62, n.noise(11 / scale, co, 4, .6, seed + 32))), s)); return n


def mat_barnacle(seed=0, scale=1.0):
    m = mat(f'hau{seed}'); n = K(m); co = n.co(); z = n.noise(60 / scale, co, 4, .6, seed); c = n.mix((.30, .26, .20), (.52, .48, .39), z); c = n.mix(c, (.20, .17, .10), n.mul(n.ss(.5, .7, n.noise(16 / scale, co, 4, .6, seed + 1)), .7))
    ao = n.n('AmbientOcclusion', i={'Distance': .05 * scale}, samples=8).outputs[1]; c = n.mix((.06, .045, .03), c, n.ss(.25, .8, ao)); n.set(n.b.inputs['Base Color'], c); n.set(n.b.inputs['Roughness'], .85); n.set(n.b.inputs['Normal'], n.n('Bump', i={'Strength': .5, 'Distance': .004 * scale, 'Height': z}).outputs[0]); return m


def put(o, m): o.data.materials.clear(); o.data.materials.append(m); return o


def lift(c): return np.clip(c, 0, 1)


def build(name, hi, low, size, file=None, angle=60, margin=.003, ext=.01, ao_in=.22, q=80, lods=(.30, .08), metal=None, ao=24, nsize=None, osize=None):
    """Nuong hi vao low, sinh ba muc, tra ve danh sach node de xuat chung."""
    low.name = name + '_LOD0'; fix_normals(low); smooth(low); unwrap(low, angle, margin)
    mp = bake(hi, low, size, name, ext, ao)
    if nsize: k = size // nsize; a = mp['normal'].reshape(nsize, k, nsize, k, 3).mean((1, 3)) * 2 - 1; mp['normal'] = a / np.linalg.norm(a, axis=2, keepdims=True) / 2 + .5
    if osize:
        k = mp['ao'].shape[0] // osize
        for w in ('ao', 'rough'): mp[w] = mp[w].reshape(osize, k, osize, k, 3).mean((1, 3))
    mp['ao'] = np.maximum(mp['ao'], .35); finish(low, mp, name, ao_in=ao_in, q=q, metal=metal)
    out = [low]; t = tris(low)
    for i, k in enumerate(lods, 1):
        o = dup(low, f'{name}_LOD{i}'); decimate(o, int(t * k)); out.append(o)
    for o in hi: o.hide_render = True
    print('MON', name, [tris(o) for o in out], [round(float(x), 3) for x in np.ptp(coords(low), axis=0)], flush=True); return out


def under(**k):
    """San khau duoi nuoc nong: nang am tu tren trai, nen xanh ngoc."""
    stage(env=(.10, .36, .42), estr=.75, sun=3.6, rot=(.55, -.45, .2), **k)
    C.scene.view_settings.look = 'AgX - Medium High Contrast'


def pics(name, views, res=(960, 640), samples=32):
    under(res=res, samples=samples); F = []
    for i, (a, b, l) in enumerate(views): f = f'{PRE}{name}_{i}.png'; shot(f, a, b, l); F.append(f)
    sheet(F, f'{PRE}{name}.png'); [os.remove(f) for f in F]
