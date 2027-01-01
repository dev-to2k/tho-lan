"""Thân người + bộ đồ khởi đầu của thợ lặn. build() trả về 2 Part: 'body' (da, mặt, tóc) và 'outfit_start' (áo, quần, găng).

Cách làm: lấy lưới MakeHuman (CC0), cắt vùng vải, nới ra, mô phỏng vải bằng Blender để có nếp nhăn thật, rồi giảm lưới
và nướng nếp nhăn nhỏ vào normal map. Lưới dày và lưới thưa dùng chung UV nên nướng thẳng trong không gian UV.
"""
import hashlib, os, pickle, sys, tempfile
import numpy as np, bpy
from mathutils.bvhtree import BVHTree
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skeleton as S
import target_bay
from bakelib import fbm, fill, frames, height_normal, img, interp, lin, mix, noise, raster, srgb, ss, vnormals

SIZE = 1024
RNG = np.random.default_rng(7)
BP, BF, BUV = S.body_vertices(), S.FACES, S.FACES_UV
BW = S.skin_weights()
J = dict(zip(S.NAMES, S.JOINTS))
J_EYE = S.head('eye.L')


def unit(v):
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def lerp(a, b, t):
    """mix của bakelib cho mảng vô hướng"""
    return a * (1 - t) + b * t


# ---------- lưới ----------
class Mesh:
    """P đỉnh, Q mặt 4 cạnh (tam giác thì lặp đỉnh cuối), T uv theo góc (n,4,2), A các thuộc tính theo đỉnh."""
    def __init__(s, P, Q, T, **A):
        s.P, s.Q, s.T, s.A = np.asarray(P, float), np.asarray(Q), np.asarray(T, float), A

    def take(s, faces):
        used, q = np.unique(s.Q[faces], return_inverse=True)
        return Mesh(s.P[used], q.reshape(-1, 4), s.T[faces], **{k: v[used] for k, v in s.A.items()})

    def tri(s):
        """-> mặt tam giác, uv theo góc"""
        f, t = np.concatenate([s.Q[:, :3], s.Q[:, [0, 2, 3]]]), np.concatenate([s.T[:, :3], s.T[:, [0, 2, 3]]])
        ok = (f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])
        return f[ok], t[ok]

    def normals(s):
        return vnormals(s.P, s.tri()[0])

    def edges(s):
        """cạnh không trùng và số mặt dùng cạnh đó"""
        e = np.concatenate([s.Q[:, [i, (i + 1) % 4]] for i in range(4)])
        e = np.sort(e[e[:, 0] != e[:, 1]], 1)
        return np.unique(e, axis=0, return_counts=True)

    def border(s):
        e, c = s.edges()
        m = np.zeros(len(s.P), bool)
        m[e[c == 1].ravel()] = True
        return m

    def umbrella(s):
        e, _ = s.edges()
        a = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(s.P),) * 2)
        a = (a + a.T).tocsr()
        return diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a

    def smooth(s, x, n, lock=None, k=.5):
        L = s.umbrella()
        for _ in range(n):
            y = x + k * (L @ x - x)
            x = y if lock is None else np.where(lock[:, None] if x.ndim > 1 else lock, x, y)
        return x

    def distance(s, source):
        """khoảng cách đi trên mặt lưới tới các đỉnh source"""
        e, _ = s.edges()
        g = coo_matrix((np.linalg.norm(s.P[e[:, 0]] - s.P[e[:, 1]], axis=1), (e[:, 0], e[:, 1])), shape=(len(s.P),) * 2).tocsr()
        return dijkstra(g, directed=False, indices=np.flatnonzero(source), min_only=True)


def to_bpy(m, name='m'):
    me = bpy.data.meshes.new(name)
    faces = [list(dict.fromkeys(q)) for q in m.Q.tolist()]
    me.from_pydata(m.P.tolist(), [], faces)
    uv = me.uv_layers.new(name='uv')
    loops = [t for f, t4 in zip(faces, m.T.tolist()) for t in t4[:len(f)]]
    uv.data.foreach_set('uv', np.array(loops, 'f').ravel())
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def from_bpy(o):
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    P = np.empty(len(me.vertices) * 3, 'f')
    me.vertices.foreach_get('co', P)
    uv = np.empty(len(me.loops) * 2, 'f')
    me.uv_layers[0].data.foreach_get('uv', uv)
    vi = np.empty(len(me.loops), 'i')
    me.loops.foreach_get('vertex_index', vi)
    start, total = np.empty(len(me.polygons), 'i'), np.empty(len(me.polygons), 'i')
    me.polygons.foreach_get('loop_start', start)
    me.polygons.foreach_get('loop_total', total)
    l = start[:, None] + np.minimum(np.arange(4), total[:, None] - 1)
    o.to_mesh_clear()
    return Mesh(P.reshape(-1, 3), vi[l], uv.reshape(-1, 2)[l])


def drop(o):
    bpy.data.objects.remove(o)


def edit(o, *ops):
    """Chạy các lệnh sửa lưới trên o."""
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    for op in ops:
        op()
    bpy.ops.object.mode_set(mode='OBJECT')
    r = from_bpy(o)
    drop(o)
    return r


def subdivide(m, levels):
    o = to_bpy(m)
    mod = o.modifiers.new('s', 'SUBSURF')
    mod.levels = levels
    mod.uv_smooth = 'NONE'
    r = from_bpy(o)
    r.A = transfer(r.P, m)
    drop(o)
    return r


def decimate(m, target, keep=None):
    """keep: đỉnh không được gộp, ví dụ mép cổ áo cần tròn đều"""
    o = to_bpy(m)
    mod = o.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1, target / len(m.tri()[0]))
    if keep is not None:
        free = o.vertex_groups.new(name='free')
        free.add(np.flatnonzero(~keep).tolist(), 1, 'REPLACE')
        mod.vertex_group, mod.vertex_group_factor = 'free', .1
    r = from_bpy(o)
    drop(o)
    return r


def bvh(P, F):
    return BVHTree.FromPolygons(P.tolist(), F.tolist())


def transfer(P, src):
    """Thuộc tính đỉnh của src tại điểm gần nhất trên mặt src."""
    f = src.tri()[0]
    t = bvh(src.P, f)
    hit = [t.find_nearest(p) for p in P.tolist()]
    k, q = f[[h[2] for h in hit]], np.array([h[0] for h in hit])
    a, b, c = src.P[k[:, 0]], src.P[k[:, 1]], src.P[k[:, 2]]
    n = np.cross(b - a, c - a)
    d = (n * n).sum(1) + 1e-20
    v, w = (np.cross(q - a, c - a) * n).sum(1) / d, (np.cross(b - a, q - a) * n).sum(1) / d
    bar = np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)
    bar /= bar.sum(1, keepdims=True)
    return {key: np.einsum('nk,nk...->n...', bar, val[k]) for key, val in src.A.items()}


def smooth_border(m, n=12):
    """Làm mượt đường viền (gấu, cổ) theo chính nó rồi kéo vùng lân cận theo."""
    b = m.border()
    e, c = m.edges()
    e = e[c == 1]
    a = coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(len(m.P),) * 2)
    a = (a + a.T).tocsr()
    P = m.P.copy()
    for _ in range(n):
        P[b] += .5 * ((a @ P)[b] / np.asarray(a.sum(1)).ravel()[b][:, None] - P[b])
    d = np.where(b[:, None], P - m.P, 0)
    near, L = d, m.umbrella()
    for _ in range(6):
        near = np.where(b[:, None], d, .9 * (L @ near))
    return m.P + near


def push_out(m, tree, gap, part, rounds=3):
    """Như keep_out nhưng lực đẩy lan đều ra xung quanh, không để lại bậc thang. part: hệ số 0..1 theo đỉnh."""
    P = m.P
    for _ in range(rounds):
        d = (keep_out(P, tree, gap) - P) * part[:, None]
        P = P + .3 * d + 1.2 * m.smooth(d, 12)
    return lerp(P, keep_out(P, tree, gap * .6), part[:, None])


def keep_out(P, tree, gap):
    """Đẩy điểm ra ngoài mặt cây ít nhất gap mét."""
    gap = np.broadcast_to(gap, len(P))
    out = P.copy()
    for i, p in enumerate(P.tolist()):
        loc, n, _, _ = tree.find_nearest(p, .04)
        s = (P[i] - loc) @ n if loc else 9
        if s < gap[i]:
            out[i] += np.array(n) * (gap[i] - s)
    return out


# ---------- UV ----------
def islands(m):
    """nhãn mảnh UV theo mặt"""
    key = np.round(np.concatenate([m.Q.reshape(-1, 1), m.T.reshape(-1, 2) * 1e5], 1)).astype(np.int64)
    _, ix = np.unique(key, axis=0, return_inverse=True)
    ix = ix.reshape(-1, 4)
    e = np.concatenate([ix[:, [0, i]] for i in (1, 2, 3)])
    _, lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), shape=(ix.max() + 1,) * 2), directed=False)
    return np.unique(lab[ix[:, 0]], return_inverse=True)[1]


def unwrap(m, label):
    """Trải UV, đường cắt nằm ở chỗ nhãn mặt đổi."""
    nf = coo_matrix((np.ones(len(m.Q) * 4), (np.repeat(np.arange(len(m.Q)), 4), m.Q.ravel())), shape=(len(m.Q), len(m.P))).tocsr()
    near = ((nf @ nf.T) > 1).astype(float)
    n = label.max() + 1
    for _ in range(6):
        label = np.argmax(np.stack([near @ (label == k) for k in range(n)], 1) + .01 * np.eye(n)[label], 1)
    o = to_bpy(m)
    seen = {}
    for p in o.data.polygons:
        for k in p.edge_keys:
            seen.setdefault(k, set()).add(label[p.index])
    for e in o.data.edges:
        e.use_seam = len(seen[e.key]) > 1
    m.T = edit(o, lambda: bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', iterations=30, margin=.01)).T


def pack(pieces, importance, shape='CONVEX'):
    """Chia mật độ điểm ảnh theo diện tích thật x độ quan trọng rồi xếp mọi mảnh vào một tấm."""
    for m, imp in zip(pieces, importance):
        lab = islands(m)
        for k in range(lab.max() + 1):
            q, t = m.P[m.Q[lab == k]], m.T[lab == k]
            a3 = np.linalg.norm(np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]), axis=1).sum()
            d, e = t[:, 2] - t[:, 0], t[:, 3] - t[:, 1]
            a2 = np.abs(d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]).sum()
            m.T[lab == k] *= np.sqrt(a3 / (a2 + 1e-12)) * (imp[lab == k].mean() if np.ndim(imp) else imp)
    off = np.cumsum([0] + [len(m.P) for m in pieces])
    o = to_bpy(Mesh(np.concatenate([m.P for m in pieces]), np.concatenate([m.Q + k for m, k in zip(pieces, off)]), np.concatenate([m.T for m in pieces])))
    T = edit(o, lambda: bpy.ops.uv.select_all(action='SELECT'),
             lambda: bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.005, shape_method=shape)).T
    for m, t in zip(pieces, np.split(T, np.cumsum([len(m.Q) for m in pieces])[:-1])):
        m.T = t


# ---------- vải ----------
def cloth(m, rest, pin, colliders, steps=32, gravity=-3., bend=.03):
    """Mô phỏng vải: m là hình đầu, rest là hình khi chưa bị ép (rộng hơn nên sinh nếp nhăn)."""
    sc = bpy.context.scene
    sc.gravity = (0, gravity, 0)
    sc.frame_start, sc.frame_end = 1, steps
    cols = []
    for P, Q in colliders:
        c = to_bpy(Mesh(P, Q, np.zeros((len(Q), 4, 2))), 'col')
        c.modifiers.new('c', 'COLLISION')
        c.collision.thickness_outer = .003
        c.collision.cloth_friction = 12
        cols.append(c)
    o = to_bpy(m, 'cloth')
    o.shape_key_add(name='Basis')
    key = o.shape_key_add(name='rest')
    key.data.foreach_set('co', rest.astype('f').ravel())
    g = o.vertex_groups.new(name='pin')
    for i in np.flatnonzero(pin > .01):
        g.add([int(i)], float(pin[i]), 'REPLACE')
    md = o.modifiers.new('cloth', 'CLOTH')
    st, co = md.settings, md.collision_settings
    st.quality, st.mass, st.air_damping = 4, .25, 3
    st.tension_stiffness = st.compression_stiffness = 12
    st.shear_stiffness, st.bending_stiffness = 4, bend
    st.rest_shape_key = key
    st.vertex_group_mass = 'pin'
    co.collision_quality, co.distance_min, co.use_self_collision = 2, .004, False
    md.point_cache.frame_start, md.point_cache.frame_end = 1, steps
    for f in range(1, steps + 1):
        sc.frame_set(f)
    P = from_bpy(o).P
    for x in cols + [o]:
        drop(x)
    return P


def snap(m, planes):
    """Kéo đỉnh ở mép về đúng đường may: planes = [(điểm, pháp tuyến)], mép thuộc mặt phẳng gần nhất."""
    b = np.flatnonzero(m.border())
    d = np.stack([(m.P[b] - p) @ n for p, n in planes], 1)
    k = np.abs(d).argmin(1)
    for i, v in enumerate(b):
        m.P[v] -= planes[k[i]][1] * d[i, k[i]]


def arm_t(P, side):
    """toạ độ dọc cánh tay: 0 ở vai, 1 ở khuỷu, 2 ở cổ tay"""
    a, b, c = J['upperarm_' + side], J['forearm_' + side], J['hand_' + side]
    u = (P - a) @ (b - a) / ((b - a) @ (b - a))
    v = (P - b) @ (c - b) / ((c - b) @ (c - b))
    return np.where(v > 0, 1 + v, np.minimum(u, 1))


def weight_of(*names):
    return BW[:, [S.NAMES.index(n) for n in names]].sum(1)


def raw_head():
    """Vị trí đỉnh trên base.obj gốc, mét, tính từ giữa hai mắt"""
    V, eyes = target_bay.base()
    V = V * .1
    return V - [0, *np.mean([(V[e].max(0) + V[e].min(0)) / 2 for e in eyes], 0)[1:]]


W_ARM = {s: weight_of(*(n + s for n in ('upperarm_', 'forearm_', 'hand_', 'fingers_'))) for s in 'lr'}
W_HEAD = weight_of('head')
W_LEG = np.maximum(*(weight_of('thigh_' + s, 'shin_' + s, 'foot_' + s) for s in 'lr'))
CEN = BP[BF].mean(1)
ON_ARM = np.maximum(W_ARM['l'], W_ARM['r'])[BF].mean(1)
LIP, GOC = np.zeros(len(BP)), raw_head()
for _k, _v in np.loadtxt(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'moi.txt')):
    LIP[int(_k)] = _v
SLEEVE, CUFF = 1.90, 1.80             # tay áo dài tới đâu, cổ găng lên tới đâu
COLLAR = np.array([0, .556, 0]), unit(np.array([0, 1, .55]))
HEM, SHORTS_TOP, SHORTS_HEM = -.045, .05, -.345


def region(mask, P=BP):
    return Mesh(P, BF, S.VT[BUV], W=BW, lip=LIP, goc=GOC, arm=np.stack([W_ARM['l'], W_ARM['r']], 1)).take(np.flatnonzero(mask))


def make_shirt(body_tree, colliders, shorts):
    t = np.where(CEN[:, 0] > 0, arm_t(CEN, 'l'), arm_t(CEN, 'r'))
    on_arm = (ON_ARM > .6) & (np.abs(CEN[:, 0]) > .2)
    ok = np.where(on_arm, t < SLEEVE, (CEN[:, 1] > HEM) & ((CEN - COLLAR[0]) @ COLLAR[1] < 0))
    m = region(ok & (W_HEAD[BF].mean(1) < .5))
    planes = [(np.array([0, HEM, 0]), np.array([0, 1., 0])), COLLAR]
    for s in 'lr':
        d = J['hand_' + s] - J['forearm_' + s]
        planes.append((J['forearm_' + s] + d * (SLEEVE - 1), unit(d)))
    snap(m, planes)
    border, n0 = m.border(), m.normals()
    hem = m.P[:, 1] < HEM + .002
    gap = .003 + .005 * ss(.01, .05, m.distance(border & ~hem))                                # cổ áo và cổ tay áo ôm sát da
    P = m.P + n0 * np.where(hem, .010, np.where(border, .003, .012))[:, None]
    for _ in range(3):
        P = keep_out(m.smooth(P, 14, border, .6), body_tree, gap)
    m.P = m.smooth(P, 2, border)
    # mảnh may: 0 thân trước, 1 thân sau, 2-5 tay áo trên/dưới
    c, n = m.P[m.Q].mean(1), m.normals()[m.Q].mean(1)
    arm = m.A['arm'][m.Q].mean(1)
    label = (c[:, 2] < .032 - .01 * c[:, 1]).astype(int)
    for k, s in enumerate('lr'):
        out = unit(np.array([.55 if s == 'l' else -.55, .6, -.55]))
        label = np.where(arm[:, k] > .62, 2 + 2 * k + (n @ out < 0), label)
    unwrap(m, label)
    hi = subdivide(m, 2)
    b, at_hem = hi.border(), hi.P[:, 1] < HEM + .01
    d_collar = hi.distance(b & (np.abs(hi.P[:, 0]) < .2) & ~at_hem)
    d_cuff = hi.distance(b & (np.abs(hi.P[:, 0]) > .3))
    hi.A |= dict(collar=d_collar, cuff=d_cuff, hem=hi.distance(b & at_hem))
    start, t0 = hi.P.copy(), np.where(hi.P[:, 0] > 0, arm_t(hi.P, 'l'), arm_t(hi.P, 'r'))
    # hình nghỉ: thân dài và rộng hơn người; tay áo dài hơn hẳn nên dồn nếp quanh khuỷu và cẳng tay
    w = np.clip(hi.A['arm'], 0, 1)
    torso = (hi.P - [0, .5, .03]) * [1.13, 1.14, 1.16] + [0, .5, .03]
    rest = torso * (1 - w.sum(1, keepdims=True).clip(0, 1))
    for k, s in enumerate('lr'):
        a, b_, c_ = J['upperarm_' + s], J['forearm_' + s], J['hand_' + s]
        x = arm_t(hi.P, s)[:, None]
        axis = np.where(x < 1, a + (b_ - a) * x, b_ + (c_ - b_) * (x - 1))
        along = np.where(x < 1, a + (b_ - a) * x * 1.20, a + (b_ - a) * 1.20 + (c_ - b_) * (x - 1) * 1.26)
        rest += w[:, [k]] * (along + (hi.P - axis) * 1.20)
    hi.P = cloth(hi, rest, np.maximum(ss(.022, .006, d_collar), ss(1.78, 1.84, t0) * (w.max(1) > .9)), colliders, gravity=-1.5)
    hi.P = keep_out(hi.smooth(hi.P, 2, None, .4), body_tree, .003)
    for s in 'lr':                                                                             # vải dồn không được tràn qua cổ găng
        over = np.maximum(arm_t(hi.P, s) - 1.74 - .2 * np.maximum(t0 - 1.70, 0), 0) * (w.max(1) > .9) * (hi.P[:, 0] * (1 if s == 'l' else -1) > 0)
        hi.P = hi.P - over[:, None] * (J['hand_' + s] - J['forearm_' + s])
    hi.P = lerp(hi.P, start, (ss(1.70, 1.83, t0) * (w.max(1) > .9))[:, None])                  # phần tay áo nằm trong cổ găng thì bó lại
    hi.P = smooth_border(hi)
    skin = np.array([body_tree.find_nearest(p)[:2] for p in hi.P.tolist()])                    # cổ áo nằm trên vai, không hở
    hi.P = lerp(hi.P, skin[:, 0] + skin[:, 1] * .003, ss(.035, .008, d_collar)[:, None])
    hi.P = push_out(hi, bvh(shorts.P, shorts.tri()[0]), .005, ss(-.008, -.03, hi.P[:, 1]))
    follow = ss(.03, -.01, hi.P[:, 1])[:, None]                                                # gấu áo đi theo quần khi gập hông
    hi.A['W'] = lerp(hi.A['W'], transfer(hi.P, Mesh(shorts.P, shorts.Q, shorts.T, W=shorts.A['W']))['W'], follow)
    return hi


def make_shorts(body_tree, colliders):
    m = region((CEN[:, 1] < SHORTS_TOP) & (CEN[:, 1] > SHORTS_HEM) & (ON_ARM < .3))
    snap(m, [(np.array([0, y, 0]), np.array([0, 1., 0])) for y in (SHORTS_TOP, SHORTS_HEM)])
    border, edge_y = m.border(), m.P[:, 1].copy()
    down = ss(SHORTS_TOP - .04, SHORTS_HEM, m.P[:, 1])
    n = unit(m.smooth(m.normals(), 4) * [1, .15, 1])
    P = m.smooth(m.P + n * (.003 + .024 * down)[:, None], 12, border, .6)
    m.P = keep_out(P, body_tree, .003 + .010 * down)
    m.P[border, 1] = edge_y[border]
    c = m.P[m.Q].mean(1)
    unwrap(m, (c[:, 2] < np.interp(c[:, 1], [-.43, 0], [.010, .005])).astype(int) + 2 * (c[:, 0] > 0))
    hi = subdivide(m, 2)
    b = hi.border()
    hi.A['hem'] = hi.distance(b & (hi.P[:, 1] < -.2))
    hi.A['side'] = hi.P[:, 2] - np.interp(hi.P[:, 1], [-.43, 0], [.035, .03])
    gap = ss(.075, .02, np.abs(hi.P[:, 0])) * ss(.03, -.01, hi.P[:, 2]) * ss(SHORTS_TOP - .30, SHORTS_TOP - .20, hi.P[:, 1]) * ss(SHORTS_TOP, SHORTS_TOP - .03, hi.P[:, 1])
    bins = np.round(hi.P[:, 1] / .012).astype(int)
    cheek = (np.abs(hi.P[:, 0]) > .05) & (np.abs(hi.P[:, 0]) < .10) & (hi.P[:, 2] < 0)
    for b in np.unique(bins[gap > .01]):                     # vải căng qua mông, không lún vào khe
        row = bins == b
        if (row & cheek).any():
            back = hi.P[row & cheek, 2].min() + .006
            hi.P[row, 2] = np.minimum(hi.P[row, 2], hi.P[row, 2] * (1 - gap[row]) + back * gap[row])
    hi.P = hi.smooth(hi.P, 40, gap < .01, .6)
    start = hi.P.copy()
    rest = hi.P * [1, 1.10, 1]
    for s, sg in (('l', 1), ('r', -1)):
        ctr = J['shin_' + s] * np.clip(hi.P[:, [1]] / J['shin_' + s][1], 0, 1) + J['thigh_' + s] * (1 - np.clip(hi.P[:, [1]] / J['shin_' + s][1], 0, 1))
        k = (.03 + .17 * ss(-.03, -.2, hi.P[:, [1]])) * (1 - gap[:, None])
        rest = np.where(hi.P[:, [0]] * sg > 0, rest + (hi.P - ctr) * [1, 0, 1] * k, rest)
    hi.P = cloth(hi, rest, ss(SHORTS_TOP - .02, SHORTS_TOP, hi.P[:, 1]), colliders, steps=28)
    hi.P = keep_out(hi.smooth(hi.P, 2, None, .4), body_tree, .004)
    hi.P = smooth_border(hi, 6)
    n = hi.normals()
    hi.P = lerp(hi.P, start + n * .0025, ss(SHORTS_TOP - .05, SHORTS_TOP - .02, start[:, [1]]))      # cạp quần ôm sát eo
    return hi


def make_glove(side):
    sgn = 1 if side == 'l' else -1
    m = region((W_ARM[side][BF].mean(1) > .9) & (arm_t(CEN, side) > CUFF) & (CEN[:, 0] * sgn > .3))
    d = J['hand_' + side] - J['forearm_' + side]
    snap(m, [(J['forearm_' + side] + d * (CUFF - 1), unit(d))])
    loose = ss(2.02, 1.86, arm_t(m.P, side))
    m.P = m.smooth(m.P, 3, m.border(), .5)
    m.P = m.P + m.normals() * (.003 + .0050 * loose)[:, None]
    return m


# ---------- đầu và chân ----------
CROWN = np.array([.006, .80, .012])


def face_shape(P):
    """Nắn mặt MakeHuman về nét Đông Nam Á: sống mũi thấp, cánh mũi rộng, gò má rộng, hốc mắt nông."""
    P = P.copy()
    g = lambda c, r: np.exp(-(((P - c) / r) ** 2).sum(1))[:, None]
    ex, ey, ez = J_EYE
    for s in (1, -1):
        P += g([s * (ex + .016), ey - .032, ez - .008], [.022, .018, .03]) * [s * .0035, 0, .002]
        P += g([s * ex, ey + .012, ez + .004], [.018, .008, .012]) * [0, -.0018, .0030]
        P += g([s * .012, ey - .046, ez + .012], [.008, .009, .014]) * [s * .0025, 0, 0]
    P += g([0, ey - .004, ez + .012], [.011, .020, .016]) * [0, 0, -.0045]
    P += g([0, ey - .038, ez + .03], [.014, .014, .018]) * [0, .001, -.0045]
    return P


def hairline(P):
    """> 0 là vùng tóc (mét, gần đúng). Trán cao, mai tóc trước tai, gáy cắt ngắn."""
    x, y, z = np.abs(P[:, 0]), P[:, 1] - J_EYE[1], P[:, 2] - J_EYE[2]
    line = np.interp(z, [-.19, -.15, -.125, -.105, -.085, -.068, -.055, -.03, .0], [-.062, -.058, -.040, .012, .016, -.010, .018, .048, .060])
    return y - np.where(z > -.03, np.maximum(line, .048 + .10 * np.maximum(x - .035, 0)), line)


def hair_field(P):
    """-> góc quanh xoáy tóc và khoảng cách tới xoáy"""
    d = P - CROWN
    return np.arctan2(d[:, 0], d[:, 2]), np.linalg.norm(d, axis=1)


def make_head():
    u = S.VT[BUV].mean(1)
    skin = ~((u[:, 0] < .16) & (u[:, 1] > .54) & (u[:, 1] < .64) | (u[:, 0] > .755) & (u[:, 1] < .142))        # bỏ hốc mắt trong và khoang miệng
    m = region(skin & ((CEN - COLLAR[0]) @ COLLAR[1] > -.045) & (np.abs(CEN[:, 0]) < .135) & (CEN[:, 1] > .44), face_shape(BP))
    h = hairline(m.P) + .006 * (fbm(m.P * 90) - .5)
    q = np.abs(m.P - [0, J_EYE[1] - .005, .03])
    ear = (q[:, 0] > .074) & (q[:, 1] < .037) & (q[:, 2] < .03)
    hair = np.where(ear, 0, m.smooth(ss(-.002, .012, h), 1))
    m.A['hair'] = hair
    a, r = hair_field(m.P)
    lump = fbm(np.stack([np.cos(a) * 5, np.sin(a) * 5, r * 12], 1), 2, 3) - .5
    m.P = m.P + m.normals() * (hair * (.010 + .010 * lump + .004 * ss(.0, .05, h)))[:, None]
    return m


def head_only(n):
    w = np.zeros((n, len(S.NAMES)))
    w[:, S.NAMES.index('head')] = 1
    return w


def eyeballs():
    grp, faces = None, []
    for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'base.obj')):
        if l.startswith('g '):
            grp = l.split()[1]
        elif l.startswith('f ') and grp in ('helper-l-eye', 'helper-r-eye'):
            faces.append([int(x.split('/')[0]) - 1 for x in l.split()[1:]])
    Q = np.array([f if len(f) == 4 else f + [f[-1]] for f in faces])
    Q = Q[BP[Q].mean(1)[:, 2] > J_EYE[2] + .002]
    m = Mesh(BP, Q, BP[Q][..., :2], W=head_only(len(BP)))
    return m.take(np.arange(len(Q)))


def make_legs():
    return region((W_LEG[BF].mean(1) > .6) & (CEN[:, 1] < SHORTS_HEM + .11))


STRIP = 5      # số kiểu lọn tóc trong tấm màu


def hair_strips():
    """Mảnh UV riêng cho các lọn tóc: STRIP ô đứng cạnh nhau, 20 x 85 mm."""
    P = np.array([[i * .020, j * .085, 9.] for j in (0, 1) for i in range(STRIP + 1)])
    Q = np.array([[i, i + 1, i + STRIP + 2, i + STRIP + 1] for i in range(STRIP)])
    return Mesh(P, Q, P[Q][..., :2], W=head_only(len(P)), st=P[:, :2] / [.020, .085])


def hair_locks(head, strips, count=190):
    """Lọn tóc ướt: dải cong 3 đỉnh ngang, thon dần, đi theo hướng tóc từ xoáy toả ra."""
    SEG = 4
    f, _ = head.tri()
    tree = bvh(head.P, f)
    area = np.linalg.norm(np.cross(head.P[f[:, 1]] - head.P[f[:, 0]], head.P[f[:, 2]] - head.P[f[:, 0]]), axis=1)
    p = area * (head.A['hair'][f].mean(1) > .8)
    roots = [CROWN + [0, .01, 0]]
    for q in head.P[f].mean(1)[RNG.choice(len(f), 9000, p=p / p.sum())] + RNG.normal(0, .003, (9000, 3)):
        if len(roots) <= count and np.linalg.norm(np.array(roots) - q, axis=1).min() > .0125:
            roots.append(q)
    P, N, UV, F = [], [], [], []
    for r in roots[1:]:
        loc, n, _, _ = tree.find_nearest(r.tolist())
        p, n = np.array(loc), np.array(n)
        length, width, lift = RNG.uniform(.042, .078), RNG.uniform(.0048, .0085), RNG.uniform(.000, .005)
        d = unit(p - CROWN)
        d = unit(d - n * (d @ n))
        d = unit(d + np.cross(n, d) * RNG.normal(.25, .22))
        path, nor = [], []
        for k in range(SEG + 1):
            u = k / SEG
            path.append(p + n * (.0005 + lift * np.sin(np.pi * min(u * 1.1, 1)) + .002 * u))
            nor.append(n)
            step = p + d * length / SEG
            loc, n2, _, dist = tree.find_nearest(step.tolist())
            p2 = np.array(loc) if dist < .012 else step
            d, n2 = unit(p2 - p), unit(n * .4 + np.array(n2) * .6)
            d = unit(d - n2 * (d @ n2) + [0, -.10, 0])
            p, n = p2, n2
        path, nor = np.array(path), np.array(nor)
        side = unit(np.cross(nor, unit(np.gradient(path, axis=0))))
        taper = np.array([.55, 1, .95, .68, .12]) * width
        base, t4, flip = len(P), strips.T[RNG.integers(STRIP)], RNG.choice([-1, 1])
        for k in range(SEG + 1):
            v = 1 - k / SEG
            for x in (-1, 0, 1):
                P.append(path[k] + side[k] * x * taper[k] + nor[k] * (.0020 if x == 0 else -.0010) * (1 if k < SEG else .3))
                N.append(unit(nor[k] + side[k] * x * .75))
                h = .5 + x * flip * .47
                UV.append((t4[0] * (1 - h) + t4[1] * h) * (1 - v) + (t4[3] * (1 - h) + t4[2] * h) * v)
        for k in range(SEG):
            for j in (0, 1):
                a = base + k * 3 + j
                F += [[a, a + 1, a + 4], [a, a + 4, a + 3]]
    P, N, F = np.array(P), np.array(N), np.array(F)
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    bad = (n * N[F].mean(1)).sum(1) < 0
    F[bad] = F[bad][:, ::-1]
    return P, N, np.array(UV), F, head_only(len(P)), True


# ---------- ráp và nướng ----------
def weld_split(m):
    """-> chỉ số đỉnh gốc, uv, mặt tam giác theo đỉnh đã tách ở đường cắt UV"""
    f, t = m.tri()
    key = np.concatenate([f.reshape(-1, 1), np.round(t.reshape(-1, 2) * 2 ** 15)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return f.ravel()[first], t.reshape(-1, 2)[first], inv.reshape(-1, 3)


def hem_lip(m, depth=.010, inset=.0035):
    """Gấp mép vải vào trong cho có độ dày. -> P, N, UV, F, đỉnh gốc"""
    f, t = m.tri()
    n = vnormals(m.P, f)
    e = np.concatenate([f[:, [i, (i + 1) % 3]] for i in range(3)])
    te = np.concatenate([t[:, [i, (i + 1) % 3]] for i in range(3)])
    tc, fc = np.tile(t.mean(1), (3, 1)), np.tile(m.P[f].mean(1), (3, 1))
    _, ix, cnt = np.unique(np.sort(e, 1), axis=0, return_index=True, return_counts=True)
    ix = ix[cnt == 1]
    inward = np.zeros_like(m.P)
    for i in ix:
        a, b = e[i]
        d, w = m.P[b] - m.P[a], fc[i] - m.P[a]
        inward[[a, b]] += unit(w - d * (w @ d) / (d @ d + 1e-12))
    inward = unit(inward)
    ring = m.P - n * inset + inward * depth
    P, N, UV, F, src = [], [], [], [], []
    for i in ix:
        a, b = e[i]
        k = len(P)
        for v, tv, top in ((a, te[i, 0], 1), (b, te[i, 1], 1), (b, te[i, 1], 0), (a, te[i, 0], 0)):
            P.append(m.P[v] if top else ring[v])
            N.append(unit(n[v] * .35 - inward[v]) if top else -inward[v])
            UV.append(tv if top else tv + (tc[i] - tv) * .5)
            src.append(v)
        F += [[k + 1, k, k + 3], [k + 1, k + 3, k + 2]]
    return [np.array(x) for x in (P, N, UV, F, src)]


def ambient(P, N, trees, rays=28, reach=.11):
    """độ hở của từng đỉnh, 0 kín 1 hở"""
    d = unit(RNG.normal(size=(rays, 3)))
    out = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        o = (p + n * .0025).tolist()
        for v in unit(d + n * 1.05).tolist():
            h = min((x for x in (t.ray_cast(o, v, reach)[3] for t in trees) if x is not None), default=reach)
            out[i] += (h / reach) ** .7
    return out / rays


def add_ao(pieces, trees, cap=9000):
    for _, m in pieces:
        n, k = m.normals(), RNG.permutation(len(m.P))[:cap]
        x, w = np.zeros(len(m.P)), np.zeros(len(m.P))
        x[k], w[k] = ambient(m.P[k], n[k], trees), 1
        r = 2 if len(k) == len(m.P) else 6
        w = m.smooth(w, r)
        ao, lack = m.smooth(x, r) / np.maximum(w, 1e-6), np.flatnonzero(w < .01)
        if len(lack):                                      # quanh đó không có đỉnh nào được đo: đo thẳng, không thì thành đốm nâu
            ao[lack] = ambient(m.P[lack], n[lack], trees)
        m.A['ao'] = ao


def bake(pieces, paint):
    """paint(name, p, n, attrs) -> (màu tuyến tính, độ nhám, cao mm). -> color, rough, height, ao, normal, mask"""
    W = H = SIZE
    color, rough, height = np.zeros((H, W, 3)), np.full((H, W), .6), np.zeros((H, W))
    ao, Nh, mask = np.ones((H, W)), np.zeros((H, W, 3)), np.zeros((H, W), bool)
    for name, hi in pieces:
        ix, uv, f = weld_split(hi)
        fid, bar = raster(uv, f, W, H)
        on = fid >= 0
        get = lambda A: interp(A[ix].reshape(len(ix), -1), f, fid, bar)[on]
        n = unit(get(hi.normals()))
        at = {k: get(v) for k, v in hi.A.items() if k != 'W'}
        at['tri'] = fid[on]
        color[on], rough[on], h = paint(name, get(hi.P), n, at)
        height[on], ao[on], Nh[on] = h * .001, at['ao'][:, 0], n
        mask |= on
    return color, rough, height, ao, Nh, mask


def finish(name, lows, baked, double=False, flat=()):
    """Ghép các lưới thưa thành một Part, tính normal map so với lưới thưa."""
    from build import Part
    from PIL import Image
    color, rough, height, ao, Nh, mask = baked
    off = np.cumsum([0] + [len(l[0]) for l in lows])
    P, N, UV, W = (np.concatenate([l[i] for l in lows]) for i in (0, 1, 2, 4))
    F = np.concatenate([l[3] + k for l, k in zip(lows, off)])
    extra = np.concatenate([np.full(len(l[3]), l[5]) for l in lows])      # mép gấp, lọn tóc: dùng ké điểm ảnh, không nướng
    F0 = F[~extra]
    for m in flat:                       # ô lọn tóc: chỉ để nướng normal, không vào lưới
        ix, uv, f = weld_split(m)
        F0 = np.concatenate([F0, f + len(P)])
        P, N, UV = np.concatenate([P, m.P[ix]]), np.concatenate([N, m.normals()[ix]]), np.concatenate([UV, uv])
    fid, bar = raster(UV, F0, SIZE, SIZE)
    Nl = unit(interp(N, F0, fid, bar))
    gu, gv = frames(P, UV, F0)
    both = (fid >= 0) & mask
    Nh = np.where(both[..., None], Nh, [0, 0, 1])
    nm = height_normal(fill(height, mask), np.where(both, fid, -1), gu, gv, np.where(both[..., None], Nl, [0, 0, 1]), Nh, SIZE, SIZE)
    n = len(W)
    P, N, UV = P[:n], N[:n], UV[:n]
    color, rough, ao = fill(color, mask), fill(rough, mask), fill(ao, mask)
    ix = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, ix, 1)
    w[w < .01] = 0
    w /= w.sum(1, keepdims=True)
    orm = img(np.stack([ao, rough, np.zeros_like(ao)], -1)).resize((512, 512), Image.LANCZOS)
    print(name, len(F), 'tam giác,', len(P), 'đỉnh')
    return Part(name, P, N, UV, F, ix, w, img(srgb(color)), img(nm * .5 + .5), orm, double)


def lower(hi, target, lip=False, keep=None, inset=.0035):
    """Giảm lưới -> các bộ (P,N,UV,F,W,extra)."""
    lo = decimate(hi, target, keep)
    W = transfer(lo.P, Mesh(hi.P, hi.Q, hi.T, W=hi.A['W']))['W']
    ix, uv, f = weld_split(lo)
    out = [(lo.P[ix], lo.normals()[ix], uv, f, W[ix], False)]
    if lip:
        P, N, UV, F, src = hem_lip(lo, inset=inset)
        out.append((P, N, UV, F, W[src], True))
    return out


# ---------- màu ----------
def knit(u, v):
    """Mũi len chữ V. u, v tính theo mũi."""
    a = np.abs((u % 1) - .5) * 2
    return (1 - a ** 2) * (.55 + .45 * np.cos(2 * np.pi * (v + a * .55)))


def paint_shirt(p, n, at, ao, big, mid, fine):
    worn = ss(.15, .95, big * .22 + .18 * mid + .60 * (n[:, 1] * .5 + .5))                      # bạc màu ở vai và chỗ hướng lên
    c = mix(lin('22606f'), lin('5a8c98'), worn)
    c = c * (.70 + .38 * ss(.35, .95, ao))[:, None] * (.91 + .18 * mid)[:, None] * (.94 + .12 * fine)[:, None]
    c = mix(c, lin('a9c3c3'), ss(.50, .85, fbm(p * 24 + 5, 5, 9)) * .12)                       # vệt muối
    c = mix(c, lin('3f5a55'), ss(.07, .0, np.minimum(at['hem'], at['cuff'])[:, 0]) * ss(.35, .7, mid) * .55)
    h = (fbm(p * [34, 26, 34], 4, 5) - .5) * 2.2 + (fine - .5) * .25
    for key, w, amp in (('collar', .021, 1.1), ('cuff', .016, .7), ('hem', .018, .7)):
        d = at[key][:, 0]
        band = ss(w + .0015, w - .0005, d)
        stitch = np.exp(-((d - w * .86) / .0011) ** 2)
        h = h + band * amp - stitch * .9
        c = c * (1 - .28 * stitch - .10 * band)[:, None]
        if key == 'collar':
            h = h * (1 - .7 * band) + band * .45 * np.sin(np.arctan2(p[:, 0], p[:, 2] - .02) * 150)
    seam = np.exp(-((at['arm'].max(1) - .62) / .022) ** 2)                                     # đường ráp tay áo
    return c * (1 - .18 * seam)[:, None], .60 + .16 * mid - .10 * ss(.5, .8, big), h - seam * .8


def paint_shorts(p, n, at, ao, big, mid, fine):
    c = mix(lin('16263d'), lin('3b5474'), ss(.25, .85, big * .5 + mid * .5) * .12 + .22 * ss(.5, 1, ao))
    c = c * (.72 + .36 * ss(.3, .95, ao))[:, None] * (.9 + .2 * fine)[:, None]
    h = (fbm(p * [40, 26, 40], 4, 8) - .5) * 2.0 + (fine - .5) * .2
    # nếp vải tỏa từ đáy quần và từ hông, chun nhăn dọc ở lưng quần
    for cx, cy, reach, count, seed in ((0, -.17, .17, 15, 21), (.165, -.02, .20, 12, 22)):
        dx, dy = np.abs(p[:, 0]) - cx, p[:, 1] - cy
        r, a = np.hypot(dx, dy), np.arctan2(dy, dx) + .5 * (fbm(p * 14, 3, seed) - .5)
        fold = (.5 + .5 * np.sin(a * count + np.sign(n[:, 2]) * 2)) ** 3 * ss(0, .03, r) * ss(reach, .05, r) * ss(.35, .55, fbm(p * 20, 2, seed + 4))
        h = h + fold * 5.5
        c = c * (1 + .22 * (fold - .3 * ss(reach, .05, r)))[:, None]
    chun = ss(SHORTS_TOP - .034, SHORTS_TOP - .026, p[:, 1])
    pleat = .5 + .5 * np.sin((np.arctan2(p[:, 0], p[:, 2]) + .03 * mid) * 110)
    h = h + chun * (pleat * 1.5 - .4)
    c = c * (1 - .25 * chun * (1 - pleat))[:, None]
    out = ss(.3, .7, np.abs(n[:, 0])) * (np.abs(p[:, 0]) > .1)
    for o in (-.007, .007):                                                                    # hai sọc trắng cũ kiểu quần đá banh
        s = ss(.0042, .0030, np.abs(at['side'][:, 0] - o)) * out
        c = mix(c, lin('a9aaa0') * (.75 + .4 * mid)[:, None], s * (.55 + .45 * ss(.3, .55, mid)))
        h = h + s * .25
    d = at['hem'][:, 0]
    stitch = np.exp(-((d - .020) / .0011) ** 2)
    h = h + ss(.0215, .019, d) * .8 - stitch * .8
    c = mix(c, lin('6a6a62'), ss(.006, .0, d) * .5 * mid + stitch * .15)
    seam = np.exp(-(p[:, 0] / .0014) ** 2) * (p[:, 1] > -.12)                                  # đường may giữa và túi sau
    box = np.maximum(np.abs(p[:, 0] - .085) / .046, np.abs(p[:, 1] + .105) / .050)
    back = n[:, 2] < -.2
    edge = np.exp(-((box - 1) / .03) ** 2) * back
    h = h - seam * .9 + ss(1.02, .98, box) * back * .7 - np.exp(-((box - .93) / .02) ** 2) * back * .5
    return c * (1 - .25 * seam - .25 * edge)[:, None], .58 + .18 * mid, h


def paint_glove(side, p, n, at, ao, big, mid, fine):
    a, b = J['hand_' + side], J['fingers_' + side]
    ax = unit(b - a)
    across = unit(np.cross(ax, [0, 1., 0]))
    up = np.cross(across, ax)
    v, u, w = (p - a) @ ax, (p - a) @ across, (p - a) @ up
    t = arm_t(p, side)
    rib = ss(1.985, 1.95, t)
    ang = np.where(np.abs(n @ across) > .75, w, u)
    kn, ribs = knit(ang / .0036, v / .0030), .5 + .5 * np.cos(2 * np.pi * ang / .0052)
    c = mix(lin('b04f14'), lin('d9772e'), ss(.3, .7, mid) * .6 + .2 * kn)
    c = c * (.62 + .42 * lerp(kn, ribs, rib))[:, None] * (.7 + .34 * ao)[:, None]
    c = mix(c, lin('4f4230'), ss(.52, .72, fbm(p * 45, 4, 31)) * .45 + ss(.03, .09, v) * ss(-.2, -.9, n @ up) * .25)
    c = mix(c, lin('7c2a18'), ss(1.845, 1.825, t) * .9)
    return c, .86 - .08 * mid, lerp(kn, ribs * 1.3, rib) * .9 + (fine - .5) * .5


def paint_outfit(name, p, n, at):
    common = at, at['ao'][:, 0], fbm(p * 7, 4, 1), fbm(p * 38, 4, 2), fbm(p * 260, 3, 3)
    if name.startswith('glove'):
        return paint_glove(name[-1], p, n, *common)
    return (paint_shirt if name == 'shirt' else paint_shorts)(p, n, *common)


def strands(a, r, seed):
    """độ cao sợi tóc theo góc quanh xoáy (a) và khoảng cách (r)"""
    w = a + fbm(np.stack([np.cos(a) * 9, np.sin(a) * 9, r * 30], 1), 2, seed) * .25
    s = lambda f, z: noise(np.stack([np.cos(w) * f, np.sin(w) * f, r * z], 1), seed)
    return .5 * s(16, 18) + .3 * s(38, 25) + .2 * s(75, 30)


def paint_strip(at):
    u, v = at['st'][:, 0], at['st'][:, 1]
    s = .5 * noise(np.stack([u * 22, v * 1.5, u * 0], 1), 5) + .5 * noise(np.stack([u * 55, v * 2.5, u * 0], 1), 6)
    return lin('0b0a0b') * (.5 + 1.5 * s)[:, None] + lin('1b1716') * (s ** 3)[:, None], .46 + .25 * (1 - s), s * 1.5


def paint_eye(p):
    d = np.hypot(np.abs(p[:, 0]) - J_EYE[0], p[:, 1] - J_EYE[1])
    c = mix(mix(lin('c9bfb2'), lin('24140c'), ss(.0062, .0054, d)), lin('050404'), ss(.0026, .0021, d))
    return c, np.full(len(p), .15), d * 0


def paint_legs(p, n, skin, r, h):
    y = p[:, 1]
    bony = np.exp(-((y + .42) / .05) ** 2) * ss(0, .8, n[:, 2]) + np.exp(-((y + .86) / .03) ** 2)
    skin = mix(skin, lin('bd7659'), np.clip(bony * .4, 0, 1))
    shin = ss(-.45, -.55, y) * ss(-.84, -.76, y)
    skin = mix(skin, lin('4a3226'), ss(.70, .78, noise(p * [700, 90, 700], 51)) * shin * .14)
    skin = mix(skin, lin('b0735a'), ss(.72, .78, fbm(p * 55, 3, 77)) * ss(-.40, -.50, y) * .18)           # vết trầy cũ
    sole = ss(-.5, -.85, n[:, 1]) * ss(-.88, -.90, y)
    skin = mix(skin, lin('dfb79e'), sole * .7)
    return skin, r + .05, h


def paint_head(p, skin, r, h, hair, fine):
    x, y, z = np.abs(p[:, 0]), p[:, 1] - J_EYE[1], p[:, 2] - J_EYE[2]
    g = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) * (z > -.03)
    skin = mix(skin, lin('cc7d64'), np.clip(g(.045, -.032, .022, .016) + g(0, -.045, .014, .012), 0, 1) * .4)
    lips = ss(.9, .55, np.hypot(x / .0235, (y + .0705) / .0085)) * (z > -.01)
    skin = mix(skin, lin('a8574c'), lips * .75)
    beard = (ss(1.2, .5, np.hypot(x / .032, (y + .066) / .020)) + ss(1.2, .5, np.hypot(x / .03, (y + .098) / .018))) * (1 - lips) * (z > -.03)
    skin = mix(skin, lin('3a2a22'), np.clip(beard, 0, 1) * .05 * (.6 + .8 * fine))
    brow = ss(1, .6, np.hypot((x - .031) / .021, (y - .019 - .12 * (x - .031) + 9 * (x - .031) ** 2) / .0052)) * (z > -.03)
    skin = mix(skin, lin('120d0b'), np.clip(brow * (.55 + .5 * noise(p * [900, 400, 400], 61)), 0, 1))
    skin = mix(skin, lin('140e0c'), g(.031, .0045, .017, .0026) * .6)
    s = strands(*hair_field(p), 71)
    edge = ss(.25, .75, hair + (s - .5) * .7)
    return mix(skin, lin('0b0a0b') * (.5 + 1.5 * s)[:, None], edge), lerp(r, .46 + .25 * (1 - s), edge), lerp(h, s * 2.2, edge)


def paint_body(name, p, n, at):
    if name == 'strips':
        return paint_strip(at)
    if name == 'eyes':
        return paint_eye(p)
    big, mid, fine = fbm(p * 11, 4, 41), fbm(p * 60, 4, 42), fbm(p * 420, 2, 43)
    skin = mix(lin('8a5a3c'), lin('b07c55'), ss(.3, .7, big) * .6 + .4 * ss(-.4, .9, n[:, 1]))
    skin = skin * (.9 + .2 * mid)[:, None] * (.74 + .26 * at['ao'][:, 0])[:, None]
    r, h = .50 + .14 * mid, (fine - .5) * .22 + (mid - .5) * .5
    return paint_legs(p, n, skin, r, h) if name == 'legs' else paint_head(p, skin, r, h, at['hair'][:, 0], fine)


def build():
    """Dựng mất khoảng một phút rưỡi, nên nhớ kết quả trong thư mục tạm theo nội dung mã nguồn."""
    here = os.path.dirname(os.path.abspath(__file__))
    code = b''.join(open(os.path.join(here, f), 'rb').read() for f in ('body.py', 'skeleton.py', 'bakelib.py'))
    path = os.path.join(tempfile.gettempdir(), f'tholan-body-{os.getuid()}-{hashlib.sha1(code).hexdigest()[:16]}.pkl')
    from build import Part
    if os.path.exists(path):
        with open(path, 'rb') as f:
            return [Part(**d) for d in pickle.load(f)]
    parts = make()
    with open(path + '.tmp', 'wb') as f:
        pickle.dump([dict(vars(p)) for p in parts], f)
    os.replace(path + '.tmp', path)
    return parts


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    near = BP, BF[W_HEAD[BF].mean(1) < .9]
    body_tree = bvh(BP, Mesh(BP, BF, S.VT[BUV]).tri()[0])
    shorts = make_shorts(body_tree, [near])
    shirt = make_shirt(body_tree, [near], shorts)
    gloves = [make_glove(s) for s in 'lr']
    pack([shirt, shorts] + gloves, [1, .9, 1.25, 1.25])
    head, legs, eyes, strips = make_head(), make_legs(), eyeballs(), hair_strips()
    pack([head, legs, eyes, strips], [1.35, .8, .9, 1.6], 'CONCAVE')
    outfit = [('shirt', shirt), ('shorts', shorts), ('glove_l', gloves[0]), ('glove_r', gloves[1])]
    body = [('head', head), ('legs', legs), ('eyes', eyes), ('strips', strips)]
    add_ao(outfit + body, [bvh(m.P, m.tri()[0]) for m in (shirt, shorts, *gloves, head, legs)])

    lows = lower(shirt, 3500, True) + lower(shorts, 1300, True) + lower(gloves[0], 720, True) + lower(gloves[1], 720, True)
    clothes = finish('outfit_start', lows, bake(outfit, paint_outfit), True)
    lows = lower(head, 1900) + lower(legs, 1750) + lower(eyes, 80) + [hair_locks(head, strips)]
    return [finish('body', lows, bake(body, paint_body), flat=[strips]), clothes]


if __name__ == '__main__':
    import time
    t = time.time()
    pickle.dump([dict(vars(p)) for p in build()], open(sys.argv[1], 'wb'))
    print('xong sau', round(time.time() - t), 'giây')
