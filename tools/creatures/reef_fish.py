"""Cá rạn nhiều màu, dựng hẳn trong Blender. python3 reef_fish.py <loài ...|all>

Bản chi tiết (Subdivision, khắc mang/miệng/ổ mắt, vây có tia nổi, mắt cầu, vật liệu node) -> Cycles bake màu,
normal, ORM xuống bản nhẹ cùng UV -> exporter glTF của Blender. Node, lưới, xuất file dùng chung blender_kit.py.
Ra <loài>.glb, <loài>_lod1.glb và <loài>.blend. Dài 1, mũi +Z, một mesh một vật liệu. Số liệu từng loài: reef_species.py.
TEXCOORD_1: u = 0 ở thân, tăng tới 1 ở mép vây (độ mỏng cho ánh sáng lọt qua).
"""
import json, struct, sys, tempfile, time
from pathlib import Path
import bpy
import bmesh  # phải sau bpy
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d
import blender_kit as bk

OUT = bk.ROOT / 'public/assets/creatures'
BLEND = Path('/mnt/project-files/studio/creatures/blend')
SIZE, LOD_SIZE, SUPER = 768, 384, 2

V = lambda *a: np.array(a, float)
unit = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
gauss = lambda x, w: np.exp(-(x / w) ** 2)
down = lambda p: np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)  # trục Blender về trục game


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def curve(*points):
    a = np.array(points, float); f = PchipInterpolator(np.linspace(0, 1, len(a)), a, axis=0); return lambda s: f(s)


def line(points):
    """Đường viền theo z; nội suy theo căn khoảng cách tới mũi nên mũi tròn tự nhiên"""
    a = np.array(points, float); q = np.sqrt(np.maximum(.5 - a[:, 0], 0)); g = np.linspace(0, q[-1], 600); y = PchipInterpolator(q, a[:, 1])(g); pad = 60
    y = gaussian_filter1d(np.concatenate([2 * y[0] - y[pad:0:-1], y, 2 * y[-1] - y[-2:-pad - 2:-1]]), 13)[pad:-pad]
    return lambda z: np.interp(np.sqrt(np.clip(.5 - z, 0, 1)), g, y)


# ---------- viết màu cho gọn: các hàm này thêm node vào cây đang dựng ----------
T = None
def sm(a, b, x): return T.step(float(a), float(b), x)
def bell(x, w): return T.gauss(x, w)
def lo(a, b): return T.math('MINIMUM', a, b)
def hi(a, b): return T.math('MAXIMUM', a, b)
def mag(x): return T.abs(x)
def dist(a, b): return T.math('SQRT', a * a + b * b)
def clamp(x): return lo(hi(x, 0.), 1.)
def inside(d, w=.0018): return sm(w, -w, d)
def mix(a, b, t): return T.mix(a, b, t)
def gain(c, k): return T.scale(c, k)
def luma(c): return bk.E(T, T.node('ShaderNodeRGBToBW', c).outputs[0])
def noise(freq, detail=3, seed=0): return T.noise(float(freq), detail, seed)
def ramp(x, *stops):
    a, b = stops[0][0], stops[-1][0]; n = T.node('ShaderNodeValToRGB', (x - a) / (b - a)); e = n.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for el, (p, c) in zip(e, stops): el.position = (p - a) / (b - a)
    for el, (p, c) in zip(e, stops): el.color = bk.lin(c)
    return bk.E(T, n.outputs[0])


class Attr:
    """k.z, k.rel...: thuộc tính đỉnh của bản chi tiết"""
    def __getattr__(s, name): return T.attr(name)


def eye_paint(k, iris):
    """Mắt theo tọa độ riêng: ea về phía mũi, eb lên trên, đơn vị bán kính mắt"""
    a, b = k.ea, k.eb; r = dist(a, b); ang = T.math('ARCTAN2', b, a); pr = .48 + .06 * T.cos(ang); fiber = .78 + .30 * T.math('SINE', ang * 46. + 9. * noise(60, 2, 5)) * noise(90, 2, 3) + .40 * (noise(38, 3, 4) - .2)
    c = gain(mix(iris[0], iris[1], sm(.62, .90, r)), fiber); c = mix(c, iris[2], bell(r - pr - .045, .035) * .9); c = gain(c, 1. - .55 * sm(.1, .9, b)); c = mix(c, '020306', sm(.02, -.02, r - pr)); c = mix(c, '06080c', sm(.89, .99, r) * .9)
    c = mix(c, '2c4a78', bell(dist(a + .10, b + .20), .26) * .35 * sm(.03, -.03, r - pr)); c = mix(c, 'ffffff', sm(.170, .105, dist(a - .20, (b - .31) * 1.15))); return mix(c, 'bcd8e4', sm(.10, .04, dist(a + .28, b + .30)) * .5)


# ---------- lưới ----------
def sheet_mesh(name, P, uv, flip, attrs=None, mirror=False, weld=None):
    """Lưới ô vuông từ mảng điểm (nu, nv, 3). mirror: thêm nửa kia, UV dời 1 để không bị nướng chồng"""
    nu, nv = P.shape[:2]; F = bk._grid(nu, nv, flip); p, t = P.reshape(-1, 3), uv.reshape(-1, 2); attrs = {k: np.broadcast_to(a, (nu, nv)).ravel() for k, a in (attrs or {}).items()}
    if mirror: n = len(p); p = np.concatenate([p, p * V(-1, 1, 1)]); t = np.concatenate([t, t + V(1, 0)]); F = np.concatenate([F, F[:, ::-1] + n]); attrs = {k: np.concatenate([a, a]) for k, a in attrs.items()}
    if attrs: attrs['P0'] = p
    ob = bk.mesh(name, p, F, t, attrs=attrs)
    if weld is not None: bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld); bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-7); bm.to_mesh(ob.data); bm.free(); ob.data.shade_smooth()
    return ob


def read(me, what, field): a = np.zeros(len(getattr(me, what)) * 3, np.float32); getattr(me, what).foreach_get(field, a); return down(a.reshape(-1, 3).astype(float))


def pack(items, size, pad):
    """Xếp các mảnh UV (rộng, dài) vào một ảnh vuông, to nhất có thể"""
    order = sorted(items, key=lambda k: -items[k][1])
    def attempt(scale):
        rects, sky = {}, np.full(size // 4, pad)
        for k in order:
            w, h = (int(max(8, d * scale)) for d in items[k]); n = int(np.ceil((w + 2 * pad) / 4))
            if n >= len(sky): return None
            top = np.lib.stride_tricks.sliding_window_view(sky, n).max(1); j = int(top.argmin())
            if top[j] + h + 2 * pad > size: return None
            rects[k] = (j * 4 + pad, int(top[j]) + pad, w, h); sky[j:j + n] = top[j] + h + 2 * pad
        return rects
    low, high, best = 1., 1e6, None
    for _ in range(40):
        m = np.sqrt(low * high); r = attempt(m)
        if r: low, best = m, r
        else: high = m
    print(f'  {low / SUPER:.0f} điểm ảnh/thân, kín {sum(r[2] * r[3] for r in best.values()) / size ** 2:.0%}'); return best


class ReefFish:
    def __init__(s, name, spec):
        sc = bk.fresh(); sc.world = bpy.data.worlds.new('w'); s.name, s.sp, s.parts, s.scene = name, spec, {}, sc
        s.top, s.bottom, s.width = line(spec['top']), line(spec['bottom']), line(spec['wide']); s.zmin = spec['top'][-1][0]; s._surface(); s._eye(); spec['fins'](s); s._paired(); s._build()

    # ---- mặt thân dạng tham số ----
    def _surface(s):
        sp = s.sp; z = .5 - np.linspace(0, np.sqrt(.5 - s.zmin), 1500) ** 2; t, b, w = s.top(z), s.bottom(z), s.width(z); w = w * np.sqrt(np.clip((z - s.zmin) / .03, 0, 1))
        z = np.append(z, s.zmin); t, b, w = (np.append(a, a[-1]) for a in (t, b, w)); w[-1] = 0; ds = np.sqrt(np.diff(z) ** 2 + np.diff((t - b) / 2) ** 2 + np.diff(w) ** 2) + 1e-7; u = np.concatenate([[0], np.cumsum(ds)]); s.length = u[-1]; u /= u[-1]
        def half(U, W):
            Z, Tp, B, A = (np.interp(U, u, a) for a in (z, t, b, w)); th = np.pi * np.clip(W, 0, 1) - np.pi / 2; cs, sn = np.maximum(np.cos(th), 0), np.sin(th); m = B + (Tp - B) * sp['belt']; cs = np.where(cs < 1e-9, 0, cs)
            return np.stack([A * cs ** (2 / sp['power']), m + np.where(sn > 0, Tp - m, m - B) * np.sign(sn) * np.abs(sn) ** (2 / sp['power']), Z], -1)
        s.half = half; s.circ = np.hypot((t - b).max(), 2 * w.max()) * 1.02
        # vòng lưới dày ở đầu và chỗ viền cong nhiều
        bend = np.abs(np.gradient(np.gradient(t, u), u)) + np.abs(np.gradient(np.gradient(b, u), u)); weight = 1 + 1.3 * sstep(.28, .44, z[1:]) + 1.2 * np.clip(gaussian_filter1d(bend, 20)[1:] / 8, 0, 1)
        m = np.concatenate([[0], np.cumsum(ds * weight)]); s.ring = lambda n: np.interp(np.linspace(0, 1, n + 1), m / m[-1], u)

    def _find(s, z, y):
        """Điểm và pháp tuyến trên sườn phải tại (z, y)"""
        U, W = np.meshgrid(np.linspace(.005, .75, 700), np.linspace(.06, .97, 300), indexing='ij'); q = s.half(U, W); i, j = np.unravel_index(((q[..., 2] - z) ** 2 + (q[..., 1] - y) ** 2).argmin(), U.shape); i, j = np.clip(i, 3, 696), np.clip(j, 3, 296)
        n = unit(np.cross(q[i + 3, j] - q[i - 3, j], q[i, j + 3] - q[i, j - 3])); return q[i, j], n * np.sign(n[0])

    def _eye(s):
        ez, ey, er = s.sp['eye']; p, n = s._find(ez, ey); d = unit(n + V(.5, 0, 0)); up = unit(V(0, 1, 0) - d * d[1]); fw = unit(V(0, 0, 1) - d * d[2] - up * up[2]); c = p - d * er * .30
        prof = PchipInterpolator([0, .2, .45, .70, .90, 1.0, 1.06], [.68, .665, .60, .50, .36, .20, -.1])  # giác mạc phồng, đáy chìm trong ổ mắt
        ring = lambda U, W: ((1.06 * U ** .8), 2 * np.pi * W)
        def f(U, W): r, an = ring(U, W); return c + er * ((r * np.cos(an))[..., None] * fw + (r * np.sin(an))[..., None] * up + prof(r)[..., None] * d)
        def uv(U, W): r, an = ring(U, W); return np.stack([.5 + r / 2.12 * np.cos(an), .5 - r / 2.12 * np.sin(an)], -1)
        def attrs(U, W): r, an = ring(U, W); return dict(ea=r * np.cos(an), eb=r * np.sin(an))
        s.parts['eye'] = dict(f=f, uv=uv, hi=(24, 64), low=s.sp['eyegrid'], lod=None, size=(er * 6.4, er * 6.4), mirror=True, attrs=attrs, paint=lambda k: (eye_paint(k, s.sp['iris']), .07, 0., 1., None), weld=1e-6)

    # ---- vây ----
    def along(s, edge, z0, z1, d=0.): return lambda t: np.stack([0 * t, edge(z0 + (z1 - z0) * t) + d, z0 + (z1 - z0) * t], -1)

    def fin(s, name, root, tip, low, color, rays=18, spines=0., notch=.03, clear=.45, wave=.006, normal=(1, 0, 0), paired=False, res=.8, bulge=None, lod=(1, 4), tone=.30, extra=None, thin=1., film='d8f0ec', foot=.62):
        """Vây một tấm. u từ chân ra mép, v dọc vây. spines: phần đầu là gai cứng; notch: màng lõm giữa tia; clear: độ trong của màng"""
        nrm = unit(V(*normal)); seed = sum(map(ord, name)); rnd = np.random.default_rng(seed).random(400)
        def sheet(U, W):
            a, b = root(W), tip(W); p = a + (b - a) * U[..., None]
            if bulge is not None: p = p + bulge(U, W)
            return p + nrm * (wave * U ** 1.5 * np.sin(W * 9 + seed))[..., None]
        t = np.linspace(0, 1, 80); span = lambda q: np.linalg.norm(np.diff(q(t), axis=0), axis=1).sum(); tall = np.linalg.norm(tip(t) - root(t), axis=1).max(); wide = max(span(tip), span(root)) * .9
        def rayfield(U, W):
            fr = np.clip(W, 0, 1 - 1e-6) * rays; i = np.floor(fr).astype(int) % 400; x = fr - np.floor(fr) - .5; hard = sstep(spines + .01, spines - .01, W) if spines else 0 * U
            split = .22 * sstep(.28, 1, U) * (1 - hard); d = np.abs(np.abs(x) - split); d = np.minimum(d, np.abs(np.abs(x) - split * .45) + .25 * sstep(.75, .55, U)); ray = sstep(.17, .03, d) * (1 - .35 * U) * (1 - hard) + sstep(.17, .05, np.abs(x)) * hard; gap = sstep(.10, .5, np.abs(x))
            ripple = .012 * (np.sin(W * 31 + seed) + .7 * np.sin(W * 73 + 2 * seed)); tear = .09 * (rnd[(i * 7 + 3) % 400] > .92) * sstep(.25, .5, np.abs(x)) * (1 - hard)
            edge = 1 - .022 - gap * (notch * (1 - hard) * (.5 + rnd[i]) + hard * notch * 2.6 * (.8 + .4 * rnd[i])) + (ripple - tear) * (notch > 0); return ray, edge, rnd[i]
        def attrs(U, W): ray, edge, rid = rayfield(U, W); p = sheet(U, W); return dict(u=U, v=W, ray=ray, rim=(edge - U) * tall, rid=rid, z=p[..., 2], y=p[..., 1], **(extra(p[..., 2], p[..., 1]) if extra else {}))
        def detail(U, W): return sheet(U, W) + nrm * (.0022 * rayfield(U, W)[0] * (1 - .55 * U) * (1 + .15 * np.sin(U * 120)))[..., None]
        def paint(k):
            web = clear * sm(.05, 1., k.u) * (1. - k.ray); c = gain(color(k), (1. - tone) + 1.5 * tone * k.ray + .30 * (noise(34, 4, seed % 13) - .5) + .10 * (k.rid - .5)); c = mix(c, film, web * .6 * clamp(luma(c) * 5.))
            return gain(c, foot + (1. - foot) * sm(-.02, .16, k.u)), .46 - .10 * k.ray, 0., sm(-.0009, .0009, k.rim), None
        s.parts[name] = dict(f=sheet, detail=detail, uv=lambda U, W: np.stack([W, U], -1), hi=(40, min(rays * 16, 460)), low=low, lod=lod, size=(wide * res, tall * res), mirror=paired, attrs=attrs, paint=paint, normal=nrm, thin=lambda U, W: thin * (.35 + .65 * U))

    def _paired(s):
        sp = s.sp; pz, py, size, wide, *tilt = sp['pectoral']; p, _ = s._find(pz, py); drop = tilt[0] if tilt else -.35; root = p - V(.004, 0, 0); out = unit(V(.50, drop, -1.)) * size; nrm = unit(V(.9, .15, .42)); dn = unit(np.cross(nrm, out)); w0 = wide * .28
        tip = lambda t: root + out * (.66 + .34 * np.sin(np.pi * np.clip(t * .92 + .10, 0, 1)) ** .8 - .30 * t ** 3)[..., None] + dn * ((t * 2 - 1) * wide)[..., None]
        s.fin('pect', lambda t: root + dn * ((t * 2 - 1) * w0)[..., None], tip, sp['pectgrid'], sp['pectcolor'], 15, film=sp['film'], notch=.05, clear=.75, wave=.002, normal=nrm, paired=True, res=.95, lod=(1, 2), bulge=lambda U, W: nrm * (.10 * size * np.sin(np.pi * U) + .05 * size * U * np.cos(W * 6))[..., None])
        vz, size2, wide2 = sp['pelvic']; root2 = V(s.width(vz) * .28, s.bottom(vz) + .012, vz); out2 = unit(V(.20, sp['pelvicdrop'], -.80)) * size2; nrm2 = unit(V(.95, .25, .2)); dn2 = unit(np.cross(nrm2, out2))
        s.fin('pelv', lambda t: root2 + dn2 * ((t * 2 - 1) * wide2 * .30)[..., None], lambda t: root2 + out2 * (1 - .62 * (1 - t) ** .8)[..., None] + dn2 * ((t * 2 - 1) * wide2 * (1 - .55 * t))[..., None], (1, 3), sp['pelviccolor'], 6, film=sp['film'], notch=.03, clear=.25, wave=.002, normal=nrm2, paired=True, res=.8, lod=(1, 2))

    # ---- thân bản chi tiết ----
    def _fields(s, P):
        """Khoảng cách tới mang, miệng, mắt... tại từng đỉnh: dùng để khắc và để tô"""
        sp = s.sp; z, y = P[:, 2], P[:, 1]; ez, ey, er = sp['eye']; Tp, B = s.top(z), s.bottom(z); mid = B + (Tp - B) * sp['belt']; rel = np.clip((y - mid) / np.maximum(np.where(y > mid, Tp - mid, mid - B), 1e-4), -1, 1)
        r_e = np.hypot(z - ez, y - ey) / er; gz, gy, gr = sp['gill']; o = gr - np.hypot(z - gz, (y - gy) * sp['gilltall']); o = np.where(z > gz, .2, o); span = sstep(1., .72, np.abs(rel)) * sstep(gz + .02, gz - .005, z); head = np.where(z > gz, 1, sstep(-.004, .008, o))
        mz, my, slope = sp['mouth']; md = y - my + (.5 - z) * slope; inm = sstep(mz - .004, mz + .004, z); lip = sp['lip']
        f = dict(z=z, y=y, rel=rel, o=o, head=head, re=r_e, ea=(z - ez) / er, eb=(y - ey) / er, mouth=gauss(md, lip * .22) * inm, lips=gauss(np.abs(md) - lip * .8, lip * .6) * inm, gill=gauss(np.minimum(o, 0), .007) * sstep(.004, -.001, o) * span,
                 gedge=gauss(o - .006, .005) * span, pre=gauss(o - gr * .38, .0032) * sstep(.75, .4, np.abs(rel)) * (z < gz + .01), nos=gauss(np.hypot(z - ez - er * 1.55, y - ey - er * .6), er * .15), socket=gauss(r_e - 1.16, .14), lat=(rel - sp['lateral'](z)) * (Tp - B) * .5,
                 skin=(1 - .75 * head) * sstep(1.3, 1.9, r_e) * sstep(.47, .40, z) * sstep(1., .93, np.abs(rel)))
        return {**f, **(sp['masks'](z, y) if 'masks' in sp else {})}

    def _bulge(s, P): ez, ey, er = s.sp['eye']; return .22 * er * gauss(np.hypot(P[..., 2] - ez, P[..., 1] - ey), er * 1.5)

    def _body(s):
        """Lưới gốc -> Subdivision -> khắc theo pháp tuyến"""
        U, W = np.meshgrid(s.ring(100), np.linspace(0, 1, 37), indexing='ij'); ob = sheet_mesh('than_chi_tiet', s.half(U, W), s._uv('body', np.stack([W, U], -1)), s.flip, mirror=True, weld=1e-6)
        m = ob.modifiers.new('sub', 'SUBSURF'); m.levels = m.render_levels = 2; m.uv_smooth = 'NONE'; me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me
        P, Nr = read(me, 'vertices', 'co'), read(me, 'vertex_normals', 'vector'); f = s._fields(P); d = s._bulge(P) + f['gedge'] * .0022 - f['gill'] * .0022 - f['pre'] * .0006 - f['mouth'] * .0060 + f['lips'] * .0030 - f['nos'] * .0028 - f['socket'] * .0022
        me.vertices.foreach_set('co', bk.up(P + Nr * d[:, None]).astype(np.float32).ravel()); me.shade_smooth(); me.update(); me.attributes.new('P0', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', P.astype(np.float32).ravel())
        for k, a in f.items(): me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.asarray(a, np.float32))
        return ob

    def _skin(s, k):
        """Da: màu loài, vảy Voronoi xếp chéo, mang, miệng, óng bạc"""
        sp = s.sp; z, y, sz = k.z, k.y, sp['scale']; n, n2, n3 = noise(7, 4, 1), noise(40, 3, 2), noise(150, 2, 3); k.n, k.n2 = n, n2; wob = .010 * (noise(6, 2, 7) - .5); p, q = (z + wob + y * .86) / (sz * 1.32), (z + wob - y * .86) / (sz * 1.32); co = bk.E(T, T.node('ShaderNodeCombineXYZ', p, q).outputs[0])
        def voronoi(feature): v = T.node('ShaderNodeTexVoronoi', feature=feature, voronoi_dimensions='2D'); T.put(v.inputs['Vector'], co); v.inputs['Scale'].default_value = 1.; v.inputs['Randomness'].default_value = .22; return v
        cell = voronoi('F1'); rim = sm(.16, .02, bk.E(T, voronoi('DISTANCE_TO_EDGE').outputs['Distance'])); px, py = (bk.E(T, o) for o in T.node('ShaderNodeSeparateXYZ', bk.E(T, cell.outputs['Position'])).outputs[:2]); rid = bk.E(T, T.node('ShaderNodeSeparateXYZ', bk.E(T, cell.outputs['Color'])).outputs[0])
        lap = clamp(.5 - (p + q - px - py) * .5); skin = k.skin * (.45 + 1.1 * n); rel = sp['relief']; k.cell, k.lap, k.seam, k.scaly = rid, lap, rim, skin; c, metal = sp['color'](k); lat = bell(k.lat, .0022) * (1. - k.head) * sm(.30, .55, T.math('FRACT', z / .012)) * sm(s.zmin + .05, s.zmin + .08, z)
        c = gain(c, 1. + .60 * (n - .5) + .46 * (n2 - .5) + .30 * (n3 - .5)); c = gain(c, 1. + skin * rel * (.26 * (rid - .5) + .22 * (lap - .5) - .16 * rim)); c = gain(c, 1. + .18 * k.gedge)
        c = gain(c, 1. - clamp(k.gill * .52 + k.pre * .10 + k.mouth * .95 + k.nos * .85 + k.socket * .5 + lat * .25)); c = gain(c, 1. - .22 * sm(-.75, -1., k.rel)); c = mix(c, eye_paint(k, sp['iris']), sm(1.02, .98, k.re))
        return c, sp['rough'] + .20 * (n2 - .5) + .08 * rim * skin, clamp(metal * (1. - .5 * k.head) * (.65 + .7 * rid)), 1., skin * rel * sz * (.07 * lap - .035 * rim) + .0012 * (n2 - .5) + lat * .0005

    def _material(s, name, paint):
        global T
        T = t = bk.Tree(name); color, rough, metal, alpha, height = paint(Attr()); t.out(color, rough, height); nt = t.nt; out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); out.name = 'out'; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); b.name = 'bsdf'; t.put(b.inputs['Metallic'], metal)
        for label, c in (('mau', color), ('lieu', bk.E(t, t.node('ShaderNodeCombineColor', alpha, rough, metal).outputs[0]))): e = t.node('ShaderNodeEmission', c); e.name = label
        return t.mat

    # ---- ghép, nướng ----
    def _uv(s, part, uv): x, y, w, h = s.rects[part]; return np.stack([x + uv[..., 0] * w, y + uv[..., 1] * h], -1) / s.big

    def _light(s, mode):
        """Bản nhẹ: cùng mặt tham số, cùng UV, thưa lưới; lớp UV thứ hai ghi độ mỏng"""
        obs = {}; (n, around) = s.sp['grid'] if mode == 'low' else s.sp['lodgrid']; U, W = np.meshgrid(s.ring(n), np.linspace(0, 1, around + 1), indexing='ij'); P = s.half(U, W); P = P + s._bulge(P)[..., None] * V(1, 0, 0) * (P[..., :1] > 1e-6)
        def add(name, P, uv, flip, mirror, weld, thin):
            ob = sheet_mesh(f'{name}_{mode}', P, s._uv(name, uv), flip, dict(mong=thin), mirror, weld); me = ob.data; a = np.zeros(len(me.vertices), np.float32); me.attributes['mong'].data.foreach_get('value', a); i = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', i)
            for extra in ('mong', 'P0'): me.attributes.remove(me.attributes[extra])
            me.uv_layers.new(name='mong', do_init=False).data.foreach_set('uv', np.stack([a[i], np.ones(len(i), np.float32)], -1).ravel()); me.uv_layers.active_index = 0; me.uv_layers[0].active_render = True; obs[name] = ob
        add('body', P, np.stack([W, U], -1), s.flip, True, 1e-6, 0 * U)
        for name, p in s.parts.items():
            if p[mode]: U, W = np.meshgrid(*(np.linspace(0, 1, m + 1) for m in p[mode]), indexing='ij'); add(name, p['f'](U, W), p['uv'](U, W), p['flip'], p['mirror'], p.get('weld'), p['thin'](U, W) if 'thin' in p else 0 * U)
        return obs

    def _build(s):
        s.big = SIZE * SUPER; s.rects = pack({'body': (s.circ, s.length), **{k: p['size'] for k, p in s.parts.items()}}, s.big, 4 * SUPER)
        side = lambda f, want: bool(unit(np.cross(f(V(.501), V(.5)) - f(V(.499), V(.5)), f(V(.5), V(.501)) - f(V(.5), V(.499))))[0] @ want < 0); s.flip = side(s.half, V(1, 0, 0)); s.hi = {'body': s._body()}; s.hi['body'].data.materials.append(s._material('da', s._skin))
        for name, p in s.parts.items():
            p['flip'] = side(p['f'], p.get('normal', V(1, 0, 0))); U, W = np.meshgrid(*(np.linspace(0, 1, m + 1) for m in p['hi']), indexing='ij')
            ob = sheet_mesh(f'{name}_chi_tiet', p.get('detail', p['f'])(U, W), s._uv(name, p['uv'](U, W)), p['flip'], p['attrs'](U, W), p['mirror'], p.get('weld')); ob.data.materials.append(s._material(name, p['paint'])); s.hi[name] = ob
        s.low, s.lod = s._light('low'), s._light('lod')

    def _bake(s, kind, which, pairs, size, **args):
        """Nướng nhiều vật vào chung một ảnh; pairs là (nguồn, đích), đích None là nướng tại chỗ"""
        img = bpy.data.images.new(kind, size, size, float_buffer=True, is_data=True); img.generated_color = (.5, .5, 1, 1) if kind == 'NORMAL' else (0, 0, 0, 1)
        for o in s.hi.values(): t = o.data.materials[0].node_tree; t.links.new(t.nodes[which].outputs[0], t.nodes['out'].inputs[0])
        for source, dest in pairs:
            ob = dest or source; bk._select(ob, *([source] if dest else []))
            for m in ob.data.materials: t = m.node_tree; n = t.nodes.get('dich') or t.nodes.new('ShaderNodeTexImage'); n.name = 'dich'; n.image = img; t.nodes.active = n
            bpy.ops.object.bake(type=kind, use_clear=False, margin=6, margin_type='EXTEND', use_selected_to_active=dest is not None, **args)
        return bk._pixels(img)

    def _normal(s, low, size):
        blank = bpy.data.materials.get('hung') or bpy.data.materials.new('hung'); blank.use_nodes = True
        for o in low.values(): o.data.materials.clear(); o.data.materials.append(blank)
        return s._bake('NORMAL', 'bsdf', [(s.hi[k], o) for k, o in low.items()], size, cage_extrusion=.014, max_ray_distance=.05)

    def run(s, out=OUT, blend=BLEND):
        t0 = time.time(); itself = [(o, None) for o in s.hi.values()]; lows = [*s.low.values(), *s.lod.values()]; cy = s.scene.cycles; cy.samples = 1; [setattr(o, 'hide_render', True) for o in lows]
        col, data = s._bake('EMIT', 'mau', itself, s.big), s._bake('EMIT', 'lieu', itself, s.big); cy.samples = 8; s.scene.world.light_settings.distance = .10; ao = np.clip(s._bake('AO', 'bsdf', itself, SIZE)[..., 0], 0, 1); ao = gaussian(ao); ao = .35 + .65 * np.asarray(Image.fromarray(ao).resize((s.big, s.big), Image.BILINEAR)); cy.samples = 1
        alpha, rough, metal = (data[..., i] for i in range(3)); col = col * (.80 + .20 * ao)[..., None]; orm = np.stack([ao, rough, metal], -1); [setattr(o, 'hide_render', False) for o in lows]; nor, nor1 = s._normal(s.low, s.big), s._normal(s.lod, LOD_SIZE * 2); print(f'  nướng {time.time() - t0:.0f}s'); s.tmp = Path(tempfile.mkdtemp())
        for low, normal, size, tail, quality in ((s.low, nor, SIZE, '', s.sp['quality']), (s.lod, nor1, LOD_SIZE, '_lod1', s.sp['lodquality'])): s._export(low, (col, alpha), normal, orm, size, tail, quality, out)
        for title, obs, x in (('chi tiết', list(s.hi.values()), 0.), ('bản nhẹ', [bpy.data.objects[s.name]], .8), ('bản xa', [bpy.data.objects[s.name + '_lod1']], 1.6)):
            c = bpy.data.collections.new(title); s.scene.collection.children.link(c)
            for o in obs: [k.objects.unlink(o) for k in list(o.users_collection)]; c.objects.link(o); o.location.x = x
        bk.save_blend(blend / f'{s.name}.blend'); print(f'  tổng {time.time() - t0:.0f}s', flush=True)

    def _export(s, low, paint, nor, orm, size, tail, quality, out):
        name = s.name + tail; small = lambda a, n: np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((n, n), Image.BOX)) for i in range(a.shape[-1])], -1); col, alpha = paint; c = small(col, size); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
        m = bpy.data.materials.new(name); m.use_nodes = True; m.use_backface_culling = False; t = m.node_tree; b = t.nodes['Principled BSDF']; link = t.links.new; tex = []
        for label, a, q in (('mau', np.concatenate([c, small(alpha[..., None], size)], -1), quality[0]), ('normal', unit(small(nor, size) * 2 - 1) * .5 + .5, quality[1]), ('orm', small(orm, size // 2), quality[2])):
            f = s.tmp / f'{name}_{label}.webp'; Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f, 'WEBP', quality=q, method=6, exact=True, alpha_quality=80); im = bpy.data.images.load(str(f)); im.colorspace_settings.name = 'sRGB' if label == 'mau' else 'Non-Color'; im.pack(); n = t.nodes.new('ShaderNodeTexImage'); n.image = im; tex.append(n)
        link(tex[0].outputs[0], b.inputs['Base Color']); cut = t.nodes.new('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = .45; link(tex[0].outputs[1], cut.inputs[0]); link(cut.outputs[0], b.inputs['Alpha']); nm = t.nodes.new('ShaderNodeNormalMap'); link(tex[1].outputs[0], nm.inputs['Color']); link(nm.outputs[0], b.inputs['Normal'])
        sep = t.nodes.new('ShaderNodeSeparateColor'); link(tex[2].outputs[0], sep.inputs[0]); link(sep.outputs[1], b.inputs['Roughness']); link(sep.outputs[2], b.inputs['Metallic']); g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        if not g.interface.items_tree: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        gn = t.nodes.new('ShaderNodeGroup'); gn.node_tree = g; link(sep.outputs[0], gn.inputs[0])
        for o in low.values(): o.data.materials.clear(); o.data.materials.append(m); uv = np.zeros(len(o.data.loops) * 2, np.float32); layer = o.data.uv_layers[0].data; layer.foreach_get('uv', uv); uv = uv.reshape(-1, 2); uv[uv[:, 0] > 1, 0] -= 1; layer.foreach_set('uv', uv.ravel())
        bk._select(low['body'], *low.values()); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; path = Path(out) / f'{name}.glb'; bk.export(path, [o]); report(path)


def gaussian(a, r=1.2): from scipy.ndimage import gaussian_filter; return gaussian_filter(a, r).astype(np.float32)


def report(path):
    raw = Path(path).read_bytes(); g = json.loads(raw[20:20 + struct.unpack('<I', raw[12:16])[0]]); pr = g['meshes'][0]['primitives']; at = pr[0]['attributes']; A = g['accessors'][at['POSITION']]; m = g['materials'][0]
    print(f"  {Path(path).name}: {len(raw) / 1000:.0f} KB, {g['accessors'][pr[0]['indices']]['count'] // 3} tam giác, {A['count']} đỉnh, khổ {np.round(V(*A['max']) - V(*A['min']), 3)}, z {A['min'][2]:.3f}..{A['max'][2]:.3f}, ảnh {[g['bufferViews'][i['bufferView']]['byteLength'] // 1000 for i in g['images']]} KB, {len(pr)} vật liệu {m.get('alphaMode')} hai mặt {m.get('doubleSided')}, {sorted(at)} {g.get('extensionsUsed')}", flush=True)


if __name__ == '__main__':
    from reef_species import SPECIES
    for one in (SPECIES if sys.argv[1] == 'all' else sys.argv[1:]): print(one, flush=True); ReefFish(one, SPECIES[one]).run()
