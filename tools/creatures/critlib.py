"""Procedural creature toolkit: parametric surfaces, texel-exact texture synthesis, AO bake, GLB writer.

Every body part is a parametric surface P(u,v). The low-poly mesh samples it coarsely; the texture
is evaluated per texel on the same (u,v), so fine displacement becomes an exact tangent normal map.
"""
import json, struct, io, os
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from PIL import Image

# ---------- math / noise ----------
V = lambda *a: np.array(a, float)
def unit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def gauss(x, w): return np.exp(-(x / w) ** 2)
def mix(a, b, t):
    t = np.asarray(t)[..., None]; return a * (1 - t) + b * t
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])

_lat = np.random.default_rng(7).random((64, 64, 64)).astype(np.float32)
def vnoise(P, freq, seed=0):
    Q = np.asarray(P).reshape(-1, 3) * freq + seed * 17.31 + 100
    i = np.floor(Q); f = Q - i; Q = i + f * f * f * (f * (f * 6 - 15) + 10)
    return map_coordinates(_lat, Q.T, order=1, mode='grid-wrap').reshape(np.shape(P)[:-1])
def fbm(P, freq, octv=4, seed=0, gain=.5):
    s = 0; a = 1; n = 0
    for o in range(octv):
        s = s + a * vnoise(P, freq * 2 ** o, seed + o); n += a; a *= gain
    return s / n  # 0..1 mean .5
def cells(P, pts, k=1):
    d, i = cKDTree(pts).query(np.asarray(P).reshape(-1, 3), k=k, workers=-1)
    sh = np.shape(P)[:-1] + ((k,) if k > 1 else ())
    return d.reshape(sh), i.reshape(sh)

def quat(axis, ang):
    a = unit(np.asarray(axis, float)) * np.sin(ang / 2); return np.array([*a, np.cos(ang / 2)])
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])

# ---------- surfaces ----------
class Surf:
    """shade(u,v,P,N)->(disp, rgb, rough); big(u,v,P)->low-frequency displacement shared by low mesh."""
    def __init__(s, name, base, nu, nv, size, bone='root', shade=None, big=None, res=1., mirror=False,
                 wrap=True, ulist=None, weights=None, uvkey=None, flip=None):
        s.name, s.base, s.size, s.bone, s.shade, s.big, s.res, s.mirror = name, base, size, bone, shade, big, res, mirror
        s.wrap, s.weights, s.uvkey, s.flip = wrap, weights, uvkey, flip
        s.us = np.linspace(0, 1, nu + 1) if ulist is None else np.asarray(ulist, float)
        s.vs = np.linspace(0, 1, nv + 1)
    def _b(s, U, W): return s.base(U, W % 1.0 if s.wrap else np.clip(W, 0, 1))
    def pos(s, U, W):
        P = s._b(U, W)
        return P if s.big is None else P + s._n(U, W, s._b) * s.big(U, W % 1.0 if s.wrap else W, P)[..., None]
    def _n(s, U, W, f):
        e = 1.5e-3; u0, u1 = np.clip(U - e, 0, 1), np.clip(U + e, 0, 1)
        return unit(np.cross(f(u1, W) - f(u0, W), f(U, W + e) - f(U, W - e))) * s.sign()
    def sign(s):
        if s.flip is None:
            g, h = np.meshgrid(np.linspace(.3, .7, 7), np.linspace(0, 1, 24, endpoint=False), indexing='ij')
            b = s._b; e = 1e-3; P = b(g, h)
            n = np.cross(b(g + e, h) - b(g - e, h), b(g, h + e) - b(g, h - e))
            s.flip = 1. if (n * (P - P.mean(1, keepdims=True))).sum() > 0 else -1.
        return s.flip
    def normals(s, U, W):
        N = s._n(np.clip(U, 2e-3, 1 - 2e-3), W, s.pos); return N

def superpt(th, n):
    c, d = np.cos(th), np.sin(th)
    return np.sign(c) * np.abs(c) ** (2 / n), np.sign(d) * np.abs(d) ** (2 / n)

def loft(keys, up=(0, 1, 0), n=2., nb=None, taper=0., dense=0.):
    """keys: (x,y,z, a(side)[, bt(top)[, bb(bottom)]]); u follows surface arc length. Seam at the bottom."""
    K = np.array([list(k) + [k[-1]] * (6 - len(k)) for k in keys], float)
    d = np.linalg.norm(np.diff(K[:, :3], axis=0), axis=1); r = K[:, 3:].max(1)
    L = np.concatenate([[0], np.cumsum(np.sqrt(d ** 2 + np.diff(r) ** 2) + 1e-7)]); uu = L / L[-1]
    I = PchipInterpolator(uu, K, axis=0); upv = np.array(up, float)
    dl = np.concatenate([[0], np.cumsum(d)]); keep = np.concatenate([[True], d > 1e-6])
    C = PchipInterpolator(dl[keep], K[keep, :3], axis=0); dC = C.derivative()
    S = PchipInterpolator(uu, dl); nb = nb or n
    def f(U, W):
        k = I(U); T = unit(dC(np.clip(S(U), dl[-1] * 1e-3, dl[-1] * .999)))
        sd = unit(np.cross(upv, T)); uq = np.cross(T, sd); th = 2 * np.pi * W - np.pi / 2 + dense * np.sin(2 * np.pi * W)
        cx, sy = superpt(th, n); cx2, sy2 = superpt(th, nb); lo = sy < 0
        x = np.where(lo, cx2 * (1 - taper * sy2 ** 2), cx) * k[..., 3]
        y = np.where(lo, sy2 * k[..., 5], sy * k[..., 4])
        return k[..., :3] + sd * x[..., None] + uq * y[..., None]
    f.length = L[-1]; f.circ = np.pi * (K[:, 3].max() + K[:, 4:].max()); f.uu = uu; f.I = I
    return f

def bez(p0, p1, p2, n=9):
    t = np.linspace(0, 1, n)[:, None]; return p0 * (1 - t) ** 2 + 2 * p1 * t * (1 - t) + p2 * t * t

# ---------- creature ----------
class Creature:
    def __init__(s, name):
        s.name = name; s.surfs = []; s.bones = [('root', None, V(0, 0, 0))]; s.clips = []; s.static = False
    def bone(s, n, parent, head): s.bones.append((n, parent, np.asarray(head, float)))
    def add(s, name, base, nu, nv, **k):
        sf = Surf(name, base, nu, nv, (base.length, base.circ), **k); s.surfs.append(sf); return sf
    def bidx(s): return {b[0]: i for i, b in enumerate(s.bones)}

    def simplify(s, rules, keep=1.):
        """LOD: rules = [(name prefix, nu, nv) or (prefix, None)]; first match wins. Rings are kept where the profile bends most."""
        res = []
        for sf in s.surfs:
            r = next((r for r in rules if sf.name.startswith(r[0])), None)
            if r is None: res.append(sf); continue
            if r[1] is None: continue
            U, W = np.meshgrid(sf.us, np.linspace(0, 1, 9), indexing='ij'); P = sf.pos(U, W); k = [0, len(sf.us) - 1]
            while len(k) < min(r[1] + 1, len(sf.us)):
                k.sort(); e = np.zeros(len(sf.us))
                for a, b in zip(k[:-1], k[1:]):
                    for i in range(a + 1, b): t = (sf.us[i] - sf.us[a]) / (sf.us[b] - sf.us[a]); e[i] = np.linalg.norm(P[i] - P[a] * (1 - t) - P[b] * t, axis=-1).max() + 1e-9
                k.append(int(e.argmax()))
            sf.us = sf.us[sorted(k)]; sf.vs = np.linspace(0, 1, r[2] + 1); res.append(sf)
        s.surfs = res

    def mesh(s):
        out = {k: [] for k in ('P', 'N', 'UV', 'J', 'W', 'F', 'uniq')}; off = 0; B = s.bidx(); seen = set()
        for sf in s.surfs:
            U, W = np.meshgrid(sf.us, sf.vs, indexing='ij'); P = sf.pos(U, W); N = sf.normals(U, W)
            key = sf.uvkey or sf.name; x0, y0, w, h = s.rects[key]; nu, nv = len(sf.us), len(sf.vs)
            for m in ([0, 1] if sf.mirror else [0]):
                q, n = P.reshape(-1, 3).copy(), N.reshape(-1, 3).copy()
                if m: q[:, 0] *= -1; n[:, 0] *= -1
                uv = np.stack([x0 + W * w, y0 + U * h], -1).reshape(-1, 2) / s.size
                J = np.zeros((len(q), 4), int); G = np.zeros((len(q), 4)); G[:, 0] = 1
                nm = lambda b: b.replace('_L', '_R') if m else b
                if sf.weights:
                    for k, (b, g) in enumerate(sf.weights(U.ravel(), P.reshape(-1, 3))):
                        J[:, k] = B[nm(b)]; G[:, k] = g
                    o = np.argsort(-G, 1, kind='stable')[:, :4]; G = np.take_along_axis(G, o, 1); J = np.take_along_axis(J, o, 1)
                    G = G / G.sum(1, keepdims=True); J[G == 0] = 0
                else: J[:, 0] = B[nm(sf.bone)]
                i = np.arange(nu * nv).reshape(nu, nv); a, b, c, d = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]
                f = np.concatenate([np.stack([a, b, c], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
                if sf.sign() * (-1 if m else 1) < 0: f = f[:, ::-1]
                f = f[np.linalg.norm(np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]]), axis=1) > 1e-10]
                out['uniq'].append(np.full(len(f), m == 0 and key not in seen))
                for k, v in (('P', q), ('N', n), ('UV', uv), ('J', J), ('W', G), ('F', f + off)): out[k].append(v)
                off += len(q)
            seen.add(key)
        return {k: np.concatenate(v) for k, v in out.items()}

    def pack(s, size, pad=3):
        s.size = size; items = {}
        for sf in s.surfs: items.setdefault(sf.uvkey or sf.name, (sf.size[1] * sf.res, sf.size[0] * sf.res))
        order = sorted(items, key=lambda k: -items[k][1])
        def tryp(sc):
            R = {}; sky = np.full(size // 4, pad)
            for k in order:
                w, h = int(max(6, items[k][0] * sc)), int(max(6, items[k][1] * sc)); W, H = w + 2 * pad, h + 2 * pad
                n = int(np.ceil(W / 4))
                if n >= len(sky): return None
                mx = np.lib.stride_tricks.sliding_window_view(sky, n).max(1); j = int(mx.argmin())
                if mx[j] + H > size: return None
                R[k] = (j * 4 + pad, int(mx[j]) + pad, w, h); sky[j:j + n] = mx[j] + H
            return R
        lo, hi = 1., 1e6; best = None
        for _ in range(40):
            m = np.sqrt(lo * hi); r = tryp(m)
            if r: lo, best = m, r
            else: hi = m
        s.rects = best; s.pad = pad
        print(s.name, 'px/unit', round(lo), 'fill', round(sum(r[2] * r[3] for r in best.values()) / size ** 2, 2))

    def textures(s):
        z = s.size; col = np.full((z, z, 3), .3, np.float32); nor = np.zeros((z, z, 3), np.float32); nor[..., 2] = 1
        rough = np.full((z, z), .5, np.float32); done = set()
        for sf in s.surfs:
            key = sf.uvkey or sf.name
            if key in done: continue
            done.add(key); x0, y0, w, h = s.rects[key]; p = s.pad
            u = (np.arange(-p - 1, h + p + 1) + .5) / h; v = (np.arange(-p - 1, w + p + 1) + .5) / w
            # beyond-the-edge rows keep a tiny step so finite differences stay valid
            uc = np.clip(u, 1e-3, 1 - 1e-3) + np.where((u < 1e-3) | (u > 1 - 1e-3), (u - .5) * 1e-5, 0)
            U, W = np.meshgrid(np.clip(uc, 0, 1), v if sf.wrap else np.clip(v, 0, 1) + (v - .5) * 1e-6, indexing='ij')
            W1 = W % 1. if sf.wrap else W
            P = sf.pos(U, W); N = sf.normals(U, W); disp, rgb, ro = sf.shade(U, W1, P, N)
            Q = P + N * np.broadcast_to(disp, P.shape[:2])[..., None]
            grad = lambda A: (np.gradient(A, axis=0), np.gradient(A, axis=1))
            du, dv = grad(Q); nh = np.cross(du, dv) * sf.sign(); bad = np.linalg.norm(nh, axis=-1) < 1e-16; nh = unit(nh)
            bad |= (nh * N).sum(-1) < -.2; nh[bad] = N[bad]; tu, tv = grad(P)
            lu, lv = np.meshgrid(sf.us, sf.vs, indexing='ij'); LN = sf.normals(lu, lv)
            ci = np.interp(U, sf.us, np.arange(len(sf.us))); cj = np.interp(W1, sf.vs, np.arange(len(sf.vs)))
            Nl = unit(np.stack([map_coordinates(LN[..., k], [ci, cj], order=1, mode='nearest') for k in range(3)], -1))
            T = unit(tv - Nl * (tv * Nl).sum(-1, keepdims=True)); Bt = -unit(tu - Nl * (tu * Nl).sum(-1, keepdims=True))
            tn = np.stack([(nh * T).sum(-1), (nh * Bt).sum(-1), (nh * Nl).sum(-1)], -1)
            tn[~np.isfinite(tn).all(-1)] = (0, 0, 1); tn[..., 2] = np.maximum(tn[..., 2], .2); tn = unit(tn)
            sl = np.s_[1:-1, 1:-1]; dst = np.s_[y0 - p:y0 + h + p, x0 - p:x0 + w + p]
            col[dst] = np.broadcast_to(rgb, P.shape)[sl]; nor[dst] = tn[sl]; rough[dst] = np.broadcast_to(ro, P.shape[:2])[sl]
        s.tex = dict(col=np.clip(col, 0, 1), nor=nor, rough=np.clip(rough, .05, 1))

    def bake_ao(s, M, size=512, samples=24, dist=.05):
        import bpy
        bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'
        sc.cycles.samples = samples; sc.cycles.device = 'CPU'
        sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = dist
        def mk(name, F):
            me = bpy.data.meshes.new(name); me.from_pydata(M['P'].tolist(), [], F.tolist())
            ul = me.uv_layers.new(name='UV'); uv = M['UV'][F.ravel()].copy(); uv[:, 1] = 1 - uv[:, 1]
            ul.data.foreach_set('uv', uv.ravel()); me.polygons.foreach_set('use_smooth', [True] * len(F))
            o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
        u = M['uniq']; o = mk('a', M['F'][u])
        if (~u).any(): mk('b', M['F'][~u])
        img = bpy.data.images.new('ao', size, size, float_buffer=True)
        mat = bpy.data.materials.new('m'); mat.use_nodes = True; nd = mat.node_tree.nodes.new('ShaderNodeTexImage'); nd.image = img
        mat.node_tree.nodes.active = nd; o.data.materials.append(mat)
        bpy.context.view_layer.objects.active = o; o.select_set(True)
        bpy.ops.object.bake(type='AO', margin=4)
        a = np.array(img.pixels[:]).reshape(size, size, 4)[::-1, :, 0]
        a = np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((s.size, s.size), Image.BICUBIC)) / 255.
        s.tex['ao'] = np.clip(a, 0, 1)

    def clip(s, name, dur, fn, n=16): s.clips.append((name, dur, fn, n))

    def write(s, path, ormsize=1024, q=88, aomul=.35, double=False, qn=90, lod=None):
        M = s.mesh(); t = s.tex; im = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
        ao = t.get('ao', np.ones((s.size, s.size)))
        def enc(img, fmt, **k): b = io.BytesIO(); img.save(b, fmt, **k); return b.getvalue()
        c = enc(im(t['col'] * (1 - aomul + aomul * ao[..., None])), 'WEBP', quality=q, method=6)
        nrm = enc(im(t['nor'] * .5 + .5), 'JPEG', quality=qn, subsampling=0, optimize=True)
        orm = enc(im(np.stack([ao, t['rough'], np.zeros_like(ao)], -1)).resize((min(ormsize, s.size),) * 2, Image.BOX), 'JPEG', quality=86, subsampling=0, optimize=True)
        g = dict(asset=dict(version='2.0', generator='tho-lan critlib'), scene=0, scenes=[dict(nodes=[0])], nodes=[], meshes=[], accessors=[],
                 bufferViews=[], buffers=[], samplers=[dict(magFilter=9729, minFilter=9987)], images=[], extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'])
        buf = bytearray()
        def view(b, target=None):
            while len(buf) % 4: buf.append(0)
            g['bufferViews'].append(dict(buffer=0, byteOffset=len(buf), byteLength=len(b), **({'target': target} if target else {})))
            buf.extend(b); return len(g['bufferViews']) - 1
        def acc(a, ct, ty, target=None, mm=False, norm=False):
            a = np.ascontiguousarray(a); d = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty)
            if norm: d['normalized'] = True
            if mm: d['min'] = np.atleast_1d(a.min(0)).tolist(); d['max'] = np.atleast_1d(a.max(0)).tolist()
            g['accessors'].append(d); return len(g['accessors']) - 1
        f32 = lambda a: np.asarray(a, np.float32)
        for b, mt in ((c, 'image/webp'), (nrm, 'image/jpeg'), (orm, 'image/jpeg')): g['images'].append(dict(bufferView=view(b), mimeType=mt))
        g['textures'] = [dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=0))), dict(sampler=0, source=1), dict(sampler=0, source=2)]
        g['materials'] = [dict(name=s.name, doubleSided=double, pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=0.0),
                               normalTexture=dict(index=1), occlusionTexture=dict(index=2))]
        at = dict(POSITION=acc(f32(M['P']), 5126, 'VEC3', 34962, True), NORMAL=acc(f32(unit(M['N'])), 5126, 'VEC3', 34962), TEXCOORD_0=acc(f32(M['UV']), 5126, 'VEC2', 34962))
        if not s.static:
            at['JOINTS_0'] = acc(M['J'].astype(np.uint8), 5121, 'VEC4', 34962)
            w = np.round(M['W'] * 255); w[:, 0] += 255 - w.sum(1); at['WEIGHTS_0'] = acc(w.astype(np.uint8), 5121, 'VEC4', 34962, norm=True)
        F = M['F'].ravel(); small = len(M['P']) < 65535
        idx = acc(F.astype(np.uint16 if small else np.uint32), 5123 if small else 5125, 'SCALAR', 34963)
        g['meshes'] = [dict(name=s.name, primitives=[dict(attributes=at, indices=idx, material=0)])]
        if s.static: g['nodes'] = [dict(name=s.name, mesh=0)]
        if lod is not None:
            s.simplify(lod); L = s.mesh(); a2 = dict(POSITION=acc(f32(L['P']), 5126, 'VEC3', 34962, True), NORMAL=acc(f32(unit(L['N'])), 5126, 'VEC3', 34962), TEXCOORD_0=acc(f32(L['UV']), 5126, 'VEC2', 34962))
            g['meshes'].append(dict(name=s.name + '_lod1', primitives=[dict(attributes=a2, indices=acc(L['F'].ravel().astype(np.uint16), 5123, 'SCALAR', 34963), material=0)]))
            g['nodes'].append(dict(name=s.name + '_lod1', mesh=1)); g['scenes'][0]['nodes'].append(1); print(s.name, 'lod1 tris', len(L['F']))
        if not s.static:
            B = s.bidx(); H = {b[0]: b[2] for b in s.bones}
            g['nodes'] = [dict(name=s.name, children=[1, 2]), dict(name=s.name + '_mesh', mesh=0, skin=0)]
            for n, p, h in s.bones:
                nd = dict(name=n, translation=(h - (H[p] if p else 0)).tolist()); ch = [B[c[0]] + 2 for c in s.bones if c[1] == n]
                if ch: nd['children'] = ch
                g['nodes'].append(nd)
            ib = np.tile(np.eye(4, dtype=np.float32), (len(s.bones), 1, 1))
            for i, (_, _, h) in enumerate(s.bones): ib[i, 3, :3] = -h
            g['skins'] = [dict(joints=[i + 2 for i in range(len(s.bones))], skeleton=2, inverseBindMatrices=acc(ib.reshape(-1, 16), 5126, 'MAT4'))]
            g['animations'] = []
            for name, dur, fn, n in s.clips:
                ts = np.linspace(0, 1, n + 1); poses = [fn(t % 1.) for t in ts]; an = dict(name=name, samplers=[], channels=[])
                ti = acc(f32(ts * dur), 5126, 'SCALAR', mm=True); names = {k for p in poses for k in p}
                for b in s.bones:
                    for kind, pth in (('', 'rotation'), ('@t', 'translation')):
                        k = b[0] + kind
                        if k not in names: continue
                        if kind: A = np.array([p.get(k, V(0, 0, 0)) for p in poses]) + b[2] - (H[b[1]] if b[1] else 0)
                        else:
                            A = np.array([p.get(k, V(0, 0, 0, 1)) for p in poses])
                            for i in range(1, len(A)):
                                if A[i] @ A[i - 1] < 0: A[i] *= -1
                        an['samplers'].append(dict(input=ti, output=acc(f32(A), 5126, 'VEC3' if kind else 'VEC4'), interpolation='LINEAR'))
                        an['channels'].append(dict(sampler=len(an['samplers']) - 1, target=dict(node=B[b[0]] + 2, path=pth)))
                g['animations'].append(an)
        while len(buf) % 4: buf.append(0)
        g['buffers'] = [dict(byteLength=len(buf))]; j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        with open(path, 'wb') as fo:
            fo.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(buf)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
        P = M['P']; print(f"{path}: {os.path.getsize(path)/1e6:.2f} MB tris {len(M['F'])} verts {len(P)} bones {len(s.bones)} dims {np.round(P.max(0)-P.min(0),3)} "
                          f"min {np.round(P.min(0),3)} img {[round(len(x)/1e3) for x in (c,nrm,orm)]}KB", flush=True)

    def build(s, path, size=1024, aod=.05, aosize=512, **k):
        s.pack(size); s.textures(); s.bake_ao(s.mesh(), aosize, dist=aod); s.write(path, **k)

# ---------- limb IK shared by lobster and crab ----------
def leg_ik(H, K, F, target):
    """yaw about Y, then hip and knee pitch about the leg-plane normal, taking foot F to target."""
    r = F - H; t = target - H; yaw = np.arctan2(t[0], t[2]) - np.arctan2(r[0], r[2]); yaw = (yaw + np.pi) % (2 * np.pi) - np.pi
    hd = unit(V(r[0], 0, r[2])); n = np.cross(hd, V(0, 1, 0))
    to2 = lambda p: np.array([p @ hd, p[1]])
    k2, f2 = to2(K - H), to2(F - H); g2 = np.array([np.hypot(t[0], t[2]), t[1]])
    l1, l2 = np.linalg.norm(k2), np.linalg.norm(f2 - k2); D = np.clip(np.linalg.norm(g2), abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4)
    ang = lambda a: np.arctan2(a[1], a[0]); bend = np.arccos(np.clip((l1**2 + D**2 - l2**2) / (2*l1*D), -1, 1))
    a1 = ang(g2) + bend; kn = l1 * np.array([np.cos(a1), np.sin(a1)]); a2 = ang(g2 - kn)
    d1 = a1 - ang(k2); d2 = (a2 - ang(f2 - k2)) - d1
    return yaw, d1, (d2 + np.pi) % (2 * np.pi) - np.pi, n
def leg_pose(pose, hip, knee, H, K, F, target):
    y, a, b, n = leg_ik(H, K, F, target)
    pose[hip] = qmul(quat((0, 1, 0), y), quat(n, a)); pose[knee] = quat(n, b)

# ---------- part helpers ----------
def surf_grid(sf, nu=300, nv=300):
    U, W = np.meshgrid(np.linspace(.01, .97, nu), np.linspace(0, 1, nv, endpoint=False), indexing='ij'); return sf.pos(U, W), sf.normals(U, W)
def scatter(P, n, mind, seed, ok=None, N=None):
    P = np.asarray(P).reshape(-1, 3); r = np.random.default_rng(seed); idx = r.permutation(len(P))[:n * 30]
    if ok is not None: idx = idx[ok(P[idx])]
    out = []; t = {}
    for j in idx:
        p = P[j]; k = tuple((p // mind).astype(int)); near = [q for dx in (-1, 0, 1) for dy in (-1, 0, 1) for dz in (-1, 0, 1) for q in t.get((k[0]+dx, k[1]+dy, k[2]+dz), ())]
        if all(((q - p) ** 2).sum() > mind ** 2 for q in near): out.append(j); t.setdefault(k, []).append(p)
        if len(out) >= n: break
    return P[out] if N is None else (P[out], np.asarray(N).reshape(-1, 3)[out])
def bumps(P, pts, r, h, seed=0, sharp=1.5):
    d, i = cells(P, pts); R = r * (.6 + .8 * np.random.default_rng(seed).random(len(pts)))[i]; t = np.clip(1 - d / R, 0, 1); return h * (R / r) * t ** sharp, t
def seg(p0, p1, r, flat=.82, r1=None, bend=V(0, 0, 0), up=(0, 1, 0), rim=1.14, n=2.2):
    """one arthropod podomere: narrow condyle, swelling shaft, flared distal rim"""
    r1 = r1 or r; ts = (0, .03, .12, .3, .55, .8, .92, .97, 1); k = (.2, .74, .86, .96, 1.02, 1.02, rim, rim * .96, .35)
    return loft([(*(p0 + (p1 - p0) * t + bend * 4 * t * (1 - t)), m * (r + (r1 - r) * t), m * (r + (r1 - r) * t) * flat) for t, m in zip(ts, k)], up=up, n=n)
