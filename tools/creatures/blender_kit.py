"""Bộ đồ nghề Blender dùng chung cho con vật: cây node vật liệu, bake, lắp xương, xuất GLB.

Trình tự cho một lưới bất kỳ (không xương cũng được):
    import blender_kit as bk
    bk.fresh()
    high = bk.mesh('cao', P, F, UV, attrs=dict(P0=P, u=..., ...))   # lưới dày, hệ trục của game (+Y lên, mặt nhìn +Z)
    low  = bk.mesh('game', P2, F2, UV2, N2)                         # lưới game, chung UV
    t = bk.Tree('da_ca'); ...; t.out(mau, nham, go_cao)             # vật liệu, tọa độ lấy từ thuộc tính P0 (mét)
    high.data.materials.append(t.mat)
    maps = bk.bake(high, low, 1024)                                 # dict màu, normal, nhám, kẽ (numpy 0..1)
    mat = bk.game_material('ca', maps, orm=512)
    low.data.materials.clear(); low.data.materials.append(mat)
    bk.export('ca.glb', [low]); bk.slim('ca.glb'); bk.save_blend('ca.blend')
Đã có GLB kèm xương và clip: obs = bk.load_glb(path); bk.dress(obs, mat); bk.export(out, obs).
Con dựng bằng critlib: maps = bk.bake_creature(C, relief, skin, size).
"""
import io, os, subprocess, tempfile
from pathlib import Path
import bpy
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
up = lambda a: np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)  # trục game sang trục Blender


def lin(h):
    """'f0e2b4' sang màu tuyến tính"""
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return tuple(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)) + (1.,)


# ---------- cảnh và lưới ----------
def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = max(2, (os.cpu_count() or 4) - 1)
    return sc


def mesh(name, P, F, UV=None, N=None, attrs=None):
    """P, N theo trục game; UV gốc trên trái như glTF; attrs: tên -> mảng theo đỉnh (1 hoặc 3 cột)"""
    me = bpy.data.meshes.new(name); P, F = np.asarray(P, np.float32), np.asarray(F, np.int32)
    me.vertices.add(len(P)); me.vertices.foreach_set('co', up(P).ravel()); k = F.shape[1]
    me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, k, dtype=np.int32))
    me.update(calc_edges=True); me.shade_smooth()
    if UV is not None:
        uv = np.asarray(UV, np.float32)[F.ravel()].copy(); uv[:, 1] = 1 - uv[:, 1]; me.uv_layers.new(name='UV').data.foreach_set('uv', uv.ravel())
    for key, a in (attrs or {}).items():
        a = np.asarray(a, np.float32); vec = a.ndim == 2
        me.attributes.new(key, 'FLOAT_VECTOR' if vec else 'FLOAT', 'POINT').data.foreach_set('vector' if vec else 'value', a.ravel())
    if N is not None: me.normals_split_custom_set_from_vertices(up(np.asarray(N, float)).tolist())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


# ---------- node viết như biểu thức ----------
class E:
    """một ổ cắm trong cây node, cộng trừ nhân chia được"""
    def __init__(s, t, sock): s.t, s.s = t, sock
    def __add__(s, o): return s.t.math('ADD', s, o)
    def __radd__(s, o): return s.t.math('ADD', o, s)
    def __sub__(s, o): return s.t.math('SUBTRACT', s, o)
    def __rsub__(s, o): return s.t.math('SUBTRACT', o, s)
    def __mul__(s, o): return s.t.math('MULTIPLY', s, o)
    def __rmul__(s, o): return s.t.math('MULTIPLY', o, s)
    def __truediv__(s, o): return s.t.math('DIVIDE', s, o)
    def __mod__(s, o): return s.t.math('FLOORED_MODULO', s, o)
    def __neg__(s): return s.t.math('MULTIPLY', s, -1.)


class Tree:
    def __init__(s, name, coord='P0'):
        s.mat = bpy.data.materials.new(name); s.mat.use_nodes = True; s.nt = s.mat.node_tree; s.nt.nodes.clear(); s.seen = {}
        s.P = s.attr(coord, 'Vector'); xyz = s.node('ShaderNodeSeparateXYZ', s.P); s.x, s.y, s.z = (E(s, o) for o in xyz.outputs)
    def put(s, sock, x):
        if isinstance(x, E): s.nt.links.new(x.s, sock)
        elif isinstance(x, str): sock.default_value = lin(x)
        elif x is not None: sock.default_value = x
    def node(s, kind, *inputs, **props):
        n = s.nt.nodes.new(kind)
        for k, v in props.items(): setattr(n, k, v)
        for sock, x in zip(n.inputs, inputs): s.put(sock, x)
        return n
    def attr(s, name, out='Fac'):
        key = (name, out)
        if key not in s.seen: s.seen[key] = E(s, s.node('ShaderNodeAttribute', attribute_name=name).outputs[out])
        return s.seen[key]
    def math(s, op, *a, clamp=False): return E(s, s.node('ShaderNodeMath', *a, operation=op, use_clamp=clamp).outputs[0])
    def vmath(s, op, a, b): return E(s, s.node('ShaderNodeVectorMath', a, b, operation=op).outputs[0])
    def cos(s, x): return s.math('COSINE', x)
    def abs(s, x): return s.math('ABSOLUTE', x)
    def max(s, a, b): return s.math('MAXIMUM', a, b)
    def gauss(s, x, w): q = x / w; return s.math('EXPONENT', -(q * q))
    def step(s, a, b, x):
        """0 ở a, 1 ở b, mượt hai đầu; a lớn hơn b cũng được"""
        n = s.node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', clamp=True)
        for k, v in (('Value', x), ('From Min', a), ('From Max', b), ('To Min', 0.), ('To Max', 1.)): s.put(n.inputs[k], v)
        return E(s, n.outputs[0])
    def mix(s, a, b, f):
        n = s.nt.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.clamp_factor = True
        for k, x in ((0, f), (6, a), (7, b)): s.put(n.inputs[k], x)
        return E(s, n.outputs[2])
    def scale(s, c, f):
        n = s.nt.nodes.new('ShaderNodeVectorMath'); n.operation = 'SCALE'
        if isinstance(c, str): c = lin(c)[:3]
        s.put(n.inputs[0], c); s.put(n.inputs['Scale'], f); return E(s, n.outputs[0])
    def noise(s, freq, detail=3, seed=0, vec=None, rough=.5):
        """nhiễu 0..1, trung bình 0,5; freq là số hạt trên mét"""
        key = (freq, detail, seed, id(vec), rough)
        if key not in s.seen:
            at = s.vmath('ADD', vec or s.P, (seed * 3.17, seed * 1.31, seed * 2.03)); n = s.node('ShaderNodeTexNoise', noise_dimensions='3D')
            for k, v in (('Vector', at), ('Scale', freq), ('Detail', detail - 1.), ('Roughness', rough)): s.put(n.inputs[k], v)
            s.seen[key] = E(s, n.outputs[0])
        return s.seen[key]
    def warp(s, amp, freq, seed=0, vec=None):
        """bẻ cong tọa độ để vân không đều như máy"""
        n = s.node('ShaderNodeTexNoise', noise_dimensions='3D'); s.put(n.inputs['Vector'], s.vmath('ADD', vec or s.P, (seed * 1.7, seed * 2.9, seed * 1.1)))
        s.put(n.inputs['Scale'], freq); off = s.vmath('SUBTRACT', E(s, n.outputs['Color']), (.5, .5, .5)); return s.vmath('ADD', vec or s.P, s.scale(off, amp))
    def cells(s, freq, vec=None, seed=0, jitter=1., feature='F1'):
        """Voronoi: (khoảng cách tính theo mét, số ngẫu nhiên của ô)"""
        n = s.node('ShaderNodeTexVoronoi', feature=feature)
        for k, v in (('Vector', s.vmath('ADD', vec or s.P, (seed * 1.9, seed * .7, seed * 2.3))), ('Scale', freq), ('Randomness', jitter)): s.put(n.inputs[k], v)
        rnd = s.node('ShaderNodeSeparateXYZ', E(s, n.outputs['Color'])).outputs[0] if feature == 'F1' else None
        return E(s, n.outputs['Distance']) / freq, E(s, rnd) if rnd else None
    def facing(s):
        """1 là ngửa lên trời"""
        return E(s, s.node('ShaderNodeSeparateXYZ', E(s, s.node('ShaderNodeNewGeometry').outputs['Normal'])).outputs[2])
    def edge(s):
        """0..1: 0,5 là phẳng, cao hơn là mép lồi, thấp hơn là khe"""
        return E(s, s.node('ShaderNodeNewGeometry').outputs['Pointiness'])
    def cavity(s, dist, samples=6):
        """1 là thoáng, 0 là kẹt trong khe"""
        n = s.node('ShaderNodeAmbientOcclusion', samples=samples); s.put(n.inputs['Distance'], dist); return E(s, n.outputs['AO'])
    def image(s, img, linear=False):
        """đưa ảnh vẽ sẵn vào vật liệu"""
        if linear: img.colorspace_settings.name = 'Non-Color'
        return E(s, s.node('ShaderNodeTexImage', image=img).outputs[0])
    def out(s, color, rough, height=None):
        """height tính bằng mét"""
        b = s.nt.nodes.new('ShaderNodeBsdfPrincipled'); s.put(b.inputs['Base Color'], color); s.put(b.inputs['Roughness'], s.math('MINIMUM', s.max(rough, .04), 1.))
        if height is not None:
            n = s.nt.nodes.new('ShaderNodeBump'); s.put(n.inputs['Height'], height); n.inputs['Distance'].default_value = 1.; n.inputs['Strength'].default_value = 1.; s.nt.links.new(n.outputs[0], b.inputs['Normal'])
        o = s.nt.nodes.new('ShaderNodeOutputMaterial'); s.nt.links.new(b.outputs[0], o.inputs[0]); return s.mat


# ---------- bake ----------
def _target(ob, name, size, color):
    img = bpy.data.images.new(name, size, size, float_buffer=True); img.colorspace_settings.name = 'Linear Rec.709' if color else 'Non-Color'
    for m in ob.data.materials:
        n = m.node_tree.nodes.get('dich') or m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'dich'; n.image = img; m.node_tree.nodes.active = n
    return img


def _pixels(img):
    a = np.empty(len(img.pixels), np.float32); img.pixels.foreach_get(a); a = a.reshape(img.size[1], img.size[0], 4)[::-1, :, :3].copy(); bpy.data.images.remove(img); return a


def _select(active, *others):
    bpy.ops.object.select_all(action='DESELECT')
    for o in (active, *others): o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = active


def bake(high, low, size, reach=.0025, margin=6, samples=2, passes=('color', 'normal', 'rough')):
    """Cycles chiếu bản chi tiết xuống lưới game. reach: bề mặt hai bản lệch nhau tối đa bao nhiêu mét."""
    sc = bpy.context.scene; low.data.materials.clear(); m = bpy.data.materials.new('hung'); m.use_nodes = True; low.data.materials.append(m); res = {}
    for key in passes:
        kind, color, n = dict(color=('DIFFUSE', True, samples), normal=('NORMAL', False, samples), rough=('ROUGHNESS', False, 1))[key]
        img = _target(low, 'bake_' + key, size, color); _select(low, high); sc.cycles.samples = n
        bpy.ops.object.bake(type=kind, pass_filter={'COLOR'}, use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 3, margin=margin, margin_type='EXTEND', normal_space='TANGENT')
        a = np.clip(_pixels(img), 0, 1); res[key] = np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055) if color else a if key == 'normal' else a[..., 0]
    return res


def bake_ao(ob, size, dist=.05, samples=24, margin=6):
    """Bóng kẽ của cả con; lưới khác trong cảnh vẫn che bóng."""
    sc = bpy.context.scene; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = dist; sc.cycles.samples = samples
    if not ob.data.materials: m = bpy.data.materials.new('ao'); m.use_nodes = True; ob.data.materials.append(m)
    img = _target(ob, 'bake_ao', size, False); _select(ob); bpy.ops.object.bake(type='AO', margin=margin, margin_type='EXTEND', use_selected_to_active=False); return _pixels(img)[..., 0]


# ---------- con dựng bằng critlib ----------
def _grid(nu, nv, flip):
    i = np.arange(nu * nv).reshape(nu, nv); a, b, c, d = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]; f = np.stack([a, b, c, d], -1).reshape(-1, 4); return f[:, ::-1] if flip else f


def _parts(C):
    """mỗi ô UV một mảnh, mảnh dùng chung UV chỉ lấy lần đầu"""
    seen = {}
    for sf in C.surfs: seen.setdefault(sf.uvkey or sf.name, sf)
    return seen


def bake_creature(C, relief, skin, size, step=.0007, ao=.035, reach=.002, keep=True):
    """relief(sf, u, v, P, N) -> (độ nhô mét, {tên mặt nạ: mảng}); skin(sf) -> vật liệu.
    Từng mảnh được tách xa nhau lúc bake để tia không bắn nhầm sang mảnh bên cạnh."""
    parts = _parts(C); at = lambda k: np.array([k % 6, k // 6 % 6, k // 36]) * .9; col = bpy.context.scene.collection; highs, lows = [], []
    names = ('ma', 'mb', 'mc', 'md'); rec = {k: [] for k in ('P', 'F', 'UV', 'N')}; hi = {k: [] for k in ('P', 'F', 'P0', 'u', 'v', 'M', *names)}; mats = {}; no = nh = 0
    for k, (key, sf) in enumerate(parts.items()):
        x0, y0, w, h = C.rects[key]; flip = sf.sign() < 0
        U, W = np.meshgrid(sf.us, sf.vs, indexing='ij'); P = sf.pos(U, W).reshape(-1, 3); q = _grid(*U.shape, flip); F = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
        rec['P'].append(P + at(k)); rec['N'].append(sf.normals(U, W).reshape(-1, 3)); rec['UV'].append(np.stack([x0 + W * w, y0 + U * h], -1).reshape(-1, 2) / C.size); rec['F'].append(F + no); no += len(P)
        nu, nv = (int(np.clip(s * np.sqrt(sf.res) / step, lo, 900)) for s, lo in zip(sf.size, (24, 20)))
        uu = np.unique(np.concatenate([np.linspace(0, 1, nu), sf.us])); U, W = np.meshgrid(uu, np.linspace(0, 1, nv), indexing='ij'); P, N = sf.pos(U, W), sf.normals(U, W); d, mk = relief(sf, U, W % 1., P, N)
        hi['P'].append((P + N * np.broadcast_to(d, U.shape)[..., None]).reshape(-1, 3) + at(k)); hi['P0'].append(P.reshape(-1, 3)); hi['u'].append(U.ravel()); hi['v'].append(W.ravel())
        for n_ in names: hi[n_].append(np.broadcast_to(mk.get(n_, 0.), U.shape).ravel())
        f = _grid(*U.shape, flip); m = skin(sf); i = mats.setdefault(m.name, (len(mats), m))[0]; hi['M'].append(np.full(len(f), i)); hi['F'].append(f + nh); nh += U.size
    j = {k: np.concatenate(v) for k, v in hi.items()}; l = {k: np.concatenate(v) for k, v in rec.items()}
    high = mesh(C.name + '_chi_tiet', j['P'], j['F'], attrs={k: j[k] for k in ('P0', 'u', 'v', *names)})
    for _, m in mats.values(): high.data.materials.append(m)
    high.data.polygons.foreach_set('material_index', j['M'].astype(np.int32)); low = mesh(C.name + '_hung', l['P'], l['F'], l['UV'], l['N'])
    print('bản chi tiết', len(j['F']) * 2, 'tam giác,', len(mats), 'vật liệu', flush=True); maps = bake(high, low, size, reach)
    # bóng kẽ thì phải bake khi con vật nguyên vẹn
    M = C.mesh(); whole = mesh('ao', M['P'], M['F'][M['uniq']], M['UV'], M['N']); rest = mesh('ao2', M['P'], M['F'][~M['uniq']]) if (~M['uniq']).any() else None; high.hide_render = low.hide_render = True
    a = bake_ao(whole, min(size, 1024), ao); maps['ao'] = np.asarray(Image.fromarray(a).resize((size, size), Image.BICUBIC)).clip(0, 1)
    for o in (whole, rest, low): o and bpy.data.objects.remove(o)
    high.location = (1.2, 0, 0); return maps


# ---------- vật liệu game ----------
def _webp(a, name, size, q, folder):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    if im.size[0] != size: im = im.resize((size, size), Image.BOX if im.size[0] % size == 0 else Image.LANCZOS)
    p = str(Path(folder) / f'{name}.webp'); im.save(p, 'WEBP', quality=q, method=6); img = bpy.data.images.load(p); img.pack(); img.name = name; print(name, size, os.path.getsize(p) // 1024, 'KB'); return img


def game_material(name, maps, size=None, orm=None, q=(80, 80, 75), ao_color=.2, ao_floor=.35, nsize=None):
    """Ba ảnh WebP: màu, normal, ORM. size và orm là cạnh ảnh; q là chất lượng từng ảnh."""
    full = maps['color'].shape[0]; size = size or full; ao = ao_floor + (1 - ao_floor) * maps['ao']; folder = tempfile.mkdtemp()
    shrink = lambda a, s: a if a.shape[0] == s else np.stack([np.asarray(Image.fromarray(a[..., i].astype(np.float32)).resize((s, s), Image.BOX)) for i in range(a.shape[2])], -1)
    nor = shrink(maps['normal'], nsize or size) * 2 - 1; nor /= np.maximum(np.linalg.norm(nor, axis=-1, keepdims=True), 1e-6)
    col = _webp(shrink(maps['color'] * (1 - ao_color + ao_color * ao[..., None]), size), name + '_mau', size, q[0], folder); nm = _webp(nor * .5 + .5, name + '_normal', nsize or size, q[1], folder)
    om = _webp(shrink(np.stack([ao, maps['rough'], np.zeros_like(ao)], -1), orm or size), name + '_orm', orm or size, q[2], folder)
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; link = nt.links.new
    def tex(img, color): img.colorspace_settings.name = 'sRGB' if color else 'Non-Color'; n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; return n.outputs[0]
    link(tex(col, True), b.inputs['Base Color']); n = nt.nodes.new('ShaderNodeNormalMap'); link(tex(nm, False), n.inputs['Color']); link(n.outputs[0], b.inputs['Normal'])
    sp = nt.nodes.new('ShaderNodeSeparateColor'); link(tex(om, False), sp.inputs[0]); link(sp.outputs[1], b.inputs['Roughness']); link(sp.outputs[2], b.inputs['Metallic'])
    g = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not g.interface.items_tree: g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    o = nt.nodes.new('ShaderNodeGroup'); o.node_tree = g; link(sp.outputs[0], o.inputs[0]); m.use_backface_culling = True; return m


# ---------- GLB ----------
def load_glb(path):
    """Nhập GLB có xương, giữ nguyên trục của từng xương để xuất lại đúng như cũ."""
    old = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=str(path), bone_heuristic='BLENDER', disable_bone_shape=True); return [o for o in bpy.data.objects if o not in old]


def dress(obs, mat):
    for o in obs:
        if o.type == 'MESH': o.data.materials.clear(); o.data.materials.append(mat)


def export(path, obs):
    _select(*obs); rig = any(o.type == 'ARMATURE' for o in obs)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True, export_image_format='AUTO', export_normals=True, export_tangents=False, export_skins=rig, export_animations=rig,
                              export_animation_mode='ACTIONS', export_force_sampling=False, export_optimize_animation_size=True, export_rest_position_armature=True, export_leaf_bone=False, export_influence_nb=4)
    print(path, os.path.getsize(path) // 1024, 'KB từ Blender', flush=True)


SLIM = """
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, prune, quantize } from '@gltf-transform/functions'
const [path, small] = process.argv.slice(1)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(path)
const steps = [dedup(), prune({ keepAttributes: true })]
// giữ POSITION dạng số thực: shader râu của game đo bằng mét trên lưới gốc
if (small === '1') steps.push(quantize({ pattern: /^(?!POSITION)/, quantizeNormal: 8, quantizeTexcoord: 14, quantizeWeight: 8 }))
await doc.transform(...steps)
if (small === '1') doc.createExtension(KHRMeshQuantization).setRequired(true)
if (small === '1') for (const clip of doc.getRoot().listAnimations()) for (const c of clip.listChannels()) {
  const out = c.getSampler().getOutput()
  if (c.getTargetPath() !== 'rotation' || out.getNormalized()) continue
  out.setArray(Int16Array.from(out.getArray(), (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767))).setNormalized(true)
}
await io.write(path, doc)
"""


def slim(path, small=True):
    """Gộp dữ liệu trùng; small thì thu pháp tuyến, UV, trọng số, góc quay về số nguyên (KHR_mesh_quantization)."""
    subprocess.run(['node', '--input-type=module', '-e', SLIM, str(Path(path).resolve()), '1' if small else '0'], cwd=ROOT, check=True); print(path, os.path.getsize(path) // 1024, 'KB', flush=True)


def save_blend(path):
    Path(path).parent.mkdir(parents=True, exist_ok=True); tmp = Path(tempfile.mkdtemp()) / Path(path).name; bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(tmp), compress=True); Path(path).write_bytes(tmp.read_bytes()); print(path, os.path.getsize(path) // 1024, 'KB')


# ---------- IK ----------
def solve_legs(legs, targets, poles, roots, name='IK_chan'):
    """Đặt chân bằng IK của Blender trên một bộ xương điều khiển (còn nằm lại trong .blend).
    legs: {tên: (hông, gối, bàn chân)}; targets, poles: {tên: mảng [khung, 3]}; roots: [khung] (quaternion xyzw, dời).
    Trả {tên: [(góc đùi, góc cẳng)]}, quaternion xyzw theo trục game, mỗi góc tính so với xương cha."""
    from mathutils import Matrix, Quaternion, Vector
    sc = bpy.context.scene; data = bpy.data.armatures.new(name); rig = bpy.data.objects.new(name, data); sc.collection.objects.link(rig); _select(rig); bpy.ops.object.mode_set(mode='EDIT')
    vec = lambda a: Vector(up(np.asarray(a, float)).tolist()); body = data.edit_bones.new('than'); body.head, body.tail = (0, 0, 0), (0, 0, .05)
    for k, (h, j, f) in legs.items():
        a, b = data.edit_bones.new(k + '_dui'), data.edit_bones.new(k + '_cang'); a.head, a.tail, b.head, b.tail = vec(h), vec(j), vec(j), vec(f); a.parent, b.parent, b.use_connect = body, a, True
        side = (a.tail - a.head).cross(b.tail - b.head).normalized(); a.align_roll(side.cross(a.tail - a.head)); b.align_roll(side.cross(b.tail - b.head))
    bpy.ops.object.mode_set(mode='POSE'); ends = {}
    def empty(n): o = bpy.data.objects.new(n, None); o.empty_display_size = .01; sc.collection.objects.link(o); return o
    for k, (h, j, f) in legs.items():
        t, p = empty(k + '_dich'), empty(k + '_goi'); c = rig.pose.bones[k + '_cang'].constraints.new('IK'); c.target, c.pole_target, c.chain_count, c.iterations = t, p, 2, 200; ends[k] = (t, p, c)
        t.location, p.location = vec(f), vec(np.asarray(j) + (0, .10, 0)); miss = {}
        for ang in np.radians((0, 90, 180, -90)): c.pole_angle = ang; bpy.context.view_layer.update(); miss[ang] = (rig.pose.bones[k + '_cang'].head - vec(j)).length
        c.pole_angle = min(miss, key=miss.get)
    turn = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))  # trục Blender về trục game
    def spin(n): m = (turn @ (rig.pose.bones[n].matrix.to_3x3() @ data.bones[n].matrix_local.to_3x3().inverted()) @ turn.transposed()).to_quaternion(); return m
    res = {k: [] for k in legs}; worst = 0.; body_ = rig.pose.bones['than']; body_.rotation_mode = 'QUATERNION'
    for i, (q, off) in enumerate(roots):
        q = Quaternion((q[3], q[0], q[1], q[2])); M = (turn.transposed() @ q.to_matrix() @ turn).to_4x4(); M.translation = vec(off); body_.matrix = M @ data.bones['than'].matrix_local
        body_.keyframe_insert('rotation_quaternion', frame=i); body_.keyframe_insert('location', frame=i)
        for k, (t, p, c) in ends.items(): t.location, p.location = vec(targets[k][i]), vec(poles[k][i]); t.keyframe_insert('location', frame=i); p.keyframe_insert('location', frame=i)
        bpy.context.view_layer.update()
        for k in legs:
            a, b = spin(k + '_dui'), spin(k + '_cang'); worst = max(worst, (rig.pose.bones[k + '_cang'].tail - vec(targets[k][i])).length); f = lambda q_: np.array([q_.x, q_.y, q_.z, q_.w])
            res[k].append((f(q.inverted() @ a), f(a.inverted() @ b)))
    bpy.ops.object.mode_set(mode='OBJECT'); rig.location = (-1.2, 0, 0); print(f'IK: bàn chân lệch đích nhiều nhất {worst * 1000:.2f} mm', flush=True); return res


def ship(C, maps, out, blend, thin, main, lite):
    """Xuất con critlib đã bake: bản chính, file .blend, rồi bản nhẹ (thin() thưa lưới của C) cùng bộ ảnh thu nhỏ.
    main, lite: tham số cho game_material."""
    raw = Path(tempfile.mkdtemp()); size = C.size; blank = dict(col=np.ones((4, 4, 3)), nor=np.ones((4, 4, 3)), rough=np.ones((4, 4)))
    for tail, look in (('', main), ('_lod1', lite)):
        if tail: thin()
        M = C.mesh(); C.mesh, C.size, C.tex = lambda: M, 4, blank; name = C.name + tail; C.write(str(raw / f'{name}.glb')); C.size = size; del C.mesh
        obs = load_glb(raw / f'{name}.glb'); dress(obs, game_material(name, maps, **look)); path = Path(out) / f'{name}.glb'; export(path, obs); slim(path)
        if not tail: save_blend(f'{blend}/{name}.blend')
        for o in obs: bpy.data.objects.remove(o)
        for a in list(bpy.data.actions): bpy.data.actions.remove(a)
