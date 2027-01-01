"""Cá lớn và cá vịnh lạnh, dựng hẳn trong Blender trên khung reef_fish.py. python3 big_fish.py <loài ...|all> [--thu]

Thêm so với cá rạn nhỏ: khối đầu đẩy thật trên cả bản nhẹ (sp['form']), nét khắc riêng từng loài (sp['carve']),
vây dày có hai mặt cho cá mập (foil), mắt theo loài. --thu: nướng ảnh nhỏ một nửa, ra node_modules/.ca-lon/thu, không đụng file game.
Dài 1 mét, mũi +Z, lưng +Y (cá mập dài 2 như bản cũ). TEXCOORD_1.u: 0 ở thân, tới 1 ở mép vây mỏng. Số liệu từng loài: big_species.py.
"""
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Matrix
from PIL import Image
import blender_kit as bk
import reef_fish as rf
from reef_fish import V, bell, clamp, dist, gain, gauss, hi, lo, mag, mix, noise, sm, sstep, unit

TRY = '--thu' in sys.argv
SCRATCH = bk.ROOT / 'node_modules/.ca-lon'


def eye_paint(k, iris):
    """Mắt cá: con ngươi hơi nhọn về phía mũi, viền vàng mảnh, tròng có vân tỏa và đốm. iris: trong, ngoài, viền, cỡ con ngươi[, 'slit']"""
    T = rf.T; a, b = k.ea, k.eb; r = dist(a, b); ang = T.math('ARCTAN2', b, a); size = iris[3] if len(iris) > 3 else .50; slit = len(iris) > 4
    pr = r - (size + .07 * sm(.5, 1., a / hi(r, .05))) if not slit else dist(a * 1.9, b * .82) - size
    fiber = .74 + .34 * noise(85, 3, 5) + .22 * T.math('SINE', ang * 38. + 11. * noise(60, 2, 5)) * sm(.95, .6, r)
    c = gain(mix(iris[0], iris[1], sm(.55, .95, r + .35 * (noise(55, 2, 9) - .5))), fiber); c = mix(c, iris[2], bell(pr - .035, .030) * .95)
    c = gain(c, 1. - .60 * sm(-.05, .95, b)); c = mix(c, '020305', sm(.018, -.018, pr)); c = mix(c, '050608', sm(.86, .97, r) * .95)
    c = mix(c, '24405c', bell(dist(a + .12, b + .22), .24) * .35 * sm(.03, -.03, pr)); return mix(c, 'eef6f8', sm(.125, .070, dist(a - .17, (b - .30) * 1.1)) * .9)


rf.eye_paint = eye_paint


class BigFish(rf.ReefFish):
    def _eye(s):
        super()._eye()
        if 'eyeflat' in s.sp:  # mắt cá mập gần phẳng với da
            p = s.parts['eye']; inner = p['f']; c = inner(V(0.), V(0.))[0]; d = s._find(*s.sp['eye'][:2])[1]; d = unit(d + V(.5, 0, 0)); cut = s.sp['eyeflat'] * s.sp['eye'][2]
            p['f'] = lambda U, W: inner(U, W) - d * cut * np.ones(np.shape(U))[..., None]

    # ---- khối đầu: cùng một hàm cho bản chi tiết và bản nhẹ; nét khắc mảnh chỉ vào bản chi tiết ----
    def _bulge(s, P):
        x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; d = super()._bulge(P) * s.sp.get('socketbulge', 1.)
        if 'form' in s.sp: d = d + s.sp['form'](x, y, z)
        if P.ndim == 2 and 'carve' in s.sp: d = d + s.sp['carve'](x, y, z)
        return d

    def _fields(s, P):
        f = super()._fields(P); more = s.sp.get('fields')
        if more: f.update(more(np.abs(P[:, 0]), P[:, 1], P[:, 2], f))
        return f

    def _skin(s, k): return s.sp['skin'](s, k) if 'skin' in s.sp else super()._skin(k)

    def _paired(s):
        if 'pectoral' in s.sp: super()._paired()

    def fin(s, name, *a, **k):
        if k.get('paired'): k['notch'] = k.get('notch', .03) * s.sp['pairednotch']  # vây đôi nhỏ: mép đều hơn, khỏi thành răng cưa
        if name == 'pect': k['lod'] = (2, 3)  # 1x2 cắt cụt đầu vây ở bản nhẹ
        super().fin(name, *a, **k)

    # ---- vây dày ----
    def foil(s, name, lead, trail, low, paint, thick, lod, paired=False, normal=None, res=1., fillet=.8, hi_grid=(90, 120), round_to=0., tone=1.):
        """Vây có bề dày. U từ chân ra chót, W quanh mặt cắt. lead, trail: mép trước, mép sau theo U.
        paired: cả hai mặt trên dưới (vây ngực), soi gương sang bên kia; không thì nửa phải, soi gương thành nửa trái."""
        t = np.linspace(0, 1, 60); chord = np.linalg.norm(trail(t) - lead(t), axis=1); mid = (lead(t) + trail(t)) / 2; span = np.linalg.norm(np.diff(mid, axis=0), axis=1).sum(); nrm = unit(V(*normal)) if normal is not None else V(1, 0, 0)
        def parts(U, W):
            turn = 1 - np.abs(1 - 2 * W) if paired else W; sign = np.where(W < .5, 1., -1.) if paired else np.ones(np.shape(W)); c = .35 * turn + .65 * (1 - np.cos(np.pi * turn)) / 2; return c, sign
        def f(U, W):
            c, sign = parts(U, W); a, b = lead(U), trail(U); L = np.linalg.norm(b - a, axis=-1); h = 1.55 * np.sqrt(np.maximum(c, 0)) * (1 - c) ** 1.15 * (1 + .25 * c) * thick * L * (1 + fillet * np.exp(-U / .10)) * np.sqrt(np.clip(1 - U ** 6, 0, 1))
            return a + (b - a) * c[..., None] + nrm * (h * sign)[..., None]
        def attrs(U, W): c, sign = parts(U, W); p = f(U, W); return dict(u=c, v=U, top=(sign + 1) / 2, z=p[..., 2], y=p[..., 1], xx=np.abs(p[..., 0]))
        s.parts[name] = dict(f=f, uv=lambda U, W: np.stack([W, U], -1), hi=hi_grid, low=low, lod=lod, size=(chord.max() * (2.05 if paired else 1.02) * res, span * res), mirror=True, attrs=attrs, paint=paint, weld=1e-6,
                             normal=nrm, thin=lambda U, W: tone * sstep(.25, 1., parts(U, W)[0]) * (.15 + .85 * U))

    # ---- ảnh không vuông: thân cá dài nên UV giãn ngang gấp đôi lúc xếp và nướng, xuất ra ảnh hẹp một nửa ----
    def _build(s):
        plain, squeeze = rf.pack, s.sp['squeeze']
        rf.pack = lambda items, size, pad: plain({k: (w * squeeze, h) for k, (w, h) in items.items()}, size, pad)
        try: super()._build()
        finally: rf.pack = plain

    def _export(s, low, paint, nor, orm, size, tail, quality, out):
        """Như reef_fish nhưng ảnh hẹp ngang và dữ liệu lưới thu gọn"""
        name, wide = s.name + tail, int(size / s.sp['squeeze']); col, alpha = paint; low_orm = int(s.sp['ormsize'] * size)
        small = lambda a, w, h: np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((w, h), Image.BOX)) for i in range(a.shape[-1])], -1)
        c = small(col, wide, size); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055); m = bpy.data.materials.new(name); m.use_nodes = True; m.use_backface_culling = False; t = m.node_tree; b = t.nodes['Principled BSDF']; link = t.links.new; tex = {}
        pages = dict(mau=np.concatenate([c, small(alpha[..., None], wide, size)], -1), normal=unit(small(nor, wide, size) * 2 - 1) * .5 + .5, orm=small(orm, int(low_orm / s.sp['squeeze']), low_orm))
        for (label, a), q in zip(pages.items(), quality):
            f = s.tmp / f'{name}_{label}.webp'; Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f, 'WEBP', quality=q, method=6, exact=True, alpha_quality=80)
            im = bpy.data.images.load(str(f)); im.colorspace_settings.name = 'sRGB' if label == 'mau' else 'Non-Color'; im.pack(); tex[label] = t.nodes.new('ShaderNodeTexImage'); tex[label].image = im
        cut = t.nodes.new('ShaderNodeMath'); cut.operation = 'GREATER_THAN'; cut.inputs[1].default_value = .45; nm = t.nodes.new('ShaderNodeNormalMap'); sep = t.nodes.new('ShaderNodeSeparateColor'); gn = t.nodes.new('ShaderNodeGroup')
        g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); gn.node_tree = g
        if not g.interface.items_tree: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        for a, z in ((tex['mau'].outputs[0], b.inputs['Base Color']), (tex['mau'].outputs[1], cut.inputs[0]), (cut.outputs[0], b.inputs['Alpha']), (tex['normal'].outputs[0], nm.inputs['Color']), (nm.outputs[0], b.inputs['Normal']),
                     (tex['orm'].outputs[0], sep.inputs[0]), (sep.outputs[0], gn.inputs[0]), (sep.outputs[1], b.inputs['Roughness']), (sep.outputs[2], b.inputs['Metallic'])): link(a, z)
        for o in low.values():
            o.data.materials.clear(); o.data.materials.append(m); uv = np.zeros(len(o.data.loops) * 2, np.float32); layer = o.data.uv_layers[0].data; layer.foreach_get('uv', uv); uv[::2] = np.where(uv[::2] > 1, uv[::2] - 1, uv[::2]); layer.foreach_set('uv', uv)
            o.data.transform(Matrix.Scale(s.sp.get('length', 1.), 4))
        bk._select(low['body'], *low.values()); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; path = Path(out) / f'{name}.glb'; bk.export(path, [o]); rf.report(path); bk.slim(path, True)


def build(name, spec):
    small = .5 if TRY else 1.; rf.SIZE, rf.LOD_SIZE = int(spec.get('size', 768) * small), int(spec.get('lodsize', 384) * small); out = SCRATCH / ('thu' if TRY else 'moi'); out.mkdir(parents=True, exist_ok=True)
    BigFish(name, spec).run(out=out, blend=out if TRY else rf.BLEND)


if __name__ == '__main__':
    from big_species import SPECIES
    names = [a for a in sys.argv[1:] if not a.startswith('--')]
    for one in (SPECIES if names == ['all'] else names): print(one, flush=True); build(one, SPECIES[one])
