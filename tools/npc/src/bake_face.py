"""Nướng đầu nét cao của chân dung thoại xuống lưới game: bake_face.py <tên> <lưới thưa .npz> <kết quả .npz>

Vào, toạ độ game (mét, mặt hướng +Z): P, N (n,3), UV (n,2), F (m,3) của lưới thưa; BP là toàn bộ đỉnh gốc MakeHuman;
reach (n,) là tầm dò tia ra ngoài của từng đỉnh (dm), rộng ở chỗ có tóc.
Ra, cạnh CO điểm ảnh, hàng đầu là v = 1: color (tuyến tính), rough, lip, ao, normal (0..1).
Chạy nguyên đoạn dựng đầu trong scene.py của chân dung (không tạo dáng, không áo, không đèn), rồi Cycles selected-to-active.
Chân tóc và viền mi là sợi của chân dung, đổi thành dải mảnh vì Cycles không nướng được từ kiểu sợi tóc.
"""
import os, sys
import numpy as np

PORTRAIT = os.environ.get('CHAN_DUNG', '/mnt/project-files/studio/art/portraits/src/nu')
TARGETS = os.environ.get('MH_TARGETS', '/home/user/mh/makehuman/data/targets/')
SIZE = int(os.environ.get('CO', 2048))
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)


def portrait(name, change):
    """Chạy phần dựng đầu của scene.py. change đè lên cấu hình trong chars.py, như tuổi da.
    -> mọi biến của nó, và các bó sợi (đường đi, bán kính, là lông mày?)"""
    sys.path.insert(0, PORTRAIT)
    text = open(os.path.join(PORTRAIT, 'scene.py')).read().replace('def strands(', 'def strands_goc(')
    cut = lambda a, b: text[text.index(a):text.index(b)]
    import base, chars
    base.T = TARGETS if os.path.isdir(TARGETS) else base.T       # đủ mọi target, chân dung chỉ kèm vài cái nó dùng
    cfg = chars.C['npc_' + name]
    for k, v in change.items():
        cfg[k] = {**cfg.get(k, {}), **v} if isinstance(v, dict) else v
    still = type('Still', (dict,), {'__missing__': lambda s, k: np.eye(4)})
    base.pose = lambda V, B, W, R: (V.copy(), still())           # đứng yên ở tư thế nghỉ, như lưới game
    tmp = os.environ.get('NHAP', '/tmp/tholan-face')
    os.makedirs(tmp, exist_ok=True)
    os.environ['FRESHSKIN'] = '1'                                # da phụ thuộc change, đừng dùng bản nhớ cũ
    sys.argv = ['scene.py', 'npc_' + name, os.path.join(tmp, 'x.png'), '100', '8', '3']
    kept = []
    ns = dict(__file__=os.path.join(PORTRAIT, 'scene.py'), __name__='chandung', strands=lambda p, r, mix, tip=.4: kept.append((np.asarray(p, float), r, mix is None)))
    for a, b in (('"""usage', 'Ft=tohead(rest)'), ('# baby hairs along', '# ---------- earrings')):
        exec(compile(cut(a, b), 'scene.py', 'exec'), ns)
    return ns, kept


def ribbons(ns, kept, rng):
    """Sợi -> dải mảnh, nghiêng ngẫu nhiên quanh trục cho bắt sáng lệch nhau. -> lưới (P, F, màu)"""
    from scipy.spatial import cKDTree
    tree, out, count, cfg = cKDTree(ns['co']), [], 0, ns['cfg']
    first = next(i for i, k in enumerate(kept) if k[2])             # từ bó này là lông mày và lông mi: mày vẽ ở phía game, mi đã có thẻ
    for p, r, brow in kept[:first]:
        near = tree.query(p.reshape(-1, 3))[1].reshape(p.shape[:2])
        ok = (ns['ear'][near] < .88).all(1)                         # sợi chìm trong vành tai thì bỏ
        skip = 2 if p.shape[1] > 20 else 1                          # sợi dài bớt nửa số đốt cho đỡ bộ nhớ
        p, near = p[ok][:, ::skip], near[ok][:, ::skip]
        n, K, _ = p.shape
        t = unit(np.gradient(p, axis=1))
        nor = ns['Ng'][near]
        side = unit(np.cross(nor, t))
        tilt = rng.uniform(-.35, .35, (n, 1, 1)) * (0 if brow else 1)
        side = side * np.cos(tilt) + unit(np.cross(t, side)) * np.sin(tilt)
        w = r * (1.1 if brow else 2.) * rng.uniform(.9, 1.5, (n, 1)) * np.clip((1 - np.linspace(0, 1, K)) * 4 + .25, 0, 1)
        P = np.stack([p - side * w[..., None], p + side * w[..., None]], 2).reshape(-1, 3)
        i = (np.arange(n)[:, None] * K + np.arange(K - 1)).ravel() * 2 + count
        base = np.array([[.011, .0065, .0045]] * n) if brow else np.where(rng.random((n, 1)) < cfg['mix'][0], [cfg['hair']], [cfg['hair2']])
        out.append((P, np.stack([i, i + 2, i + 3, i + 1], 1), np.repeat(base * rng.uniform(.9, 2.2, (n, 1)), K * 2, 0)))
        count += len(P)
    return [np.concatenate(x) for x in zip(*out)]


def fast_mesh(bpy, name, P, F):
    """Dựng lưới lớn không qua from_pydata"""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(P)), me.loops.add(F.size), me.polygons.add(len(F))
    me.vertices.foreach_set('co', P.astype('f').ravel())
    me.loops.foreach_set('vertex_index', F.astype('i').ravel())
    me.polygons.foreach_set('loop_start', np.arange(0, F.size, F.shape[1], 'i'))
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    me.update(calc_edges=True)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def to_portrait(ns, P, N, BP):
    """Toạ độ game -> toạ độ chân dung, theo chênh lệch của chính các đỉnh gốc quanh đó."""
    from scipy.spatial import cKDTree
    swap = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    used = np.unique(np.concatenate([ns['F']['body'][k] for k in ns['sel']]))
    own = swap(BP[used]) * 10
    shift = ns['P0'][used] - own
    d, i = cKDTree(own).query(swap(P) * 10, k=4)
    w = 1 / (d + .02) ** 2
    far = np.linalg.norm(shift - np.median(shift, 0), axis=1)[ns['P0'][used][:, 2] > 5.6] * 100
    print('lệch dáng đầu so với chân dung (mm): giữa %.2f, tệ nhất %.2f' % (np.median(far), far.max()))
    return swap(P) * 10 + (shift[i] * (w / w.sum(1, keepdims=True))[..., None]).sum(1), swap(N)


def emit(o, key):
    """Cho vật phát ra giá trị của một ổ cắm trên nút da. -> hàm trả lại như cũ"""
    t = o.data.materials[0].node_tree
    out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL')
    old, e = out.inputs[0].links[0].from_socket, t.nodes.new('ShaderNodeEmission')
    if key == 'lip':                             # mặt nạ môi nằm sẵn trên đỉnh của lưới đầu, vật khác thì đen
        a = t.nodes.new('ShaderNodeAttribute')
        a.attribute_name = 'lip'
        t.links.new(a.outputs['Fac'], e.inputs[0])
        t.links.new(e.outputs[0], out.inputs[0])
        return lambda: (t.links.new(old, out.inputs[0]), t.nodes.remove(e), t.nodes.remove(a))
    s = old.node.inputs[key]
    if s.links:
        t.links.new(s.links[0].from_socket, e.inputs[0])
    else:
        v = s.default_value
        e.inputs[0].default_value = (v, v, v, 1) if isinstance(v, float) else tuple(v)
    t.links.new(e.outputs[0], out.inputs[0])
    return lambda: (t.links.new(old, out.inputs[0]), t.nodes.remove(e))


def high_poly(bpy, name, change):
    """-> các vật nét cao để nướng: da, viền mi, sợi; và các biến của chân dung"""
    ns, kept = portrait(name, change)
    sources = [bpy.data.objects['head']]
    for o in list(bpy.context.scene.objects):
        if o.type == 'CURVE':
            line = bpy.data.objects.new('vienmi', bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())))
            bpy.context.collection.objects.link(line)
            sources.append(line)
        if o.name != 'head':
            bpy.data.objects.remove(o)
    P, F, C = ribbons(ns, kept, np.random.default_rng(3))
    hair = fast_mesh(bpy, 'soi', P, F)
    hair.data.color_attributes.new('mau', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[C, np.ones(len(C))].astype('f').ravel())
    m = bpy.data.materials.new('soi')
    a, b = m.node_tree.nodes.new('ShaderNodeAttribute'), m.node_tree.nodes['Principled BSDF']
    a.attribute_name = 'mau'
    m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .62
    hair.data.materials.append(m)
    print('sợi:', sum(len(p) for p, *_ in kept), 'mảnh', len(F), flush=True)
    return sources + [hair], ns


def main(name, src, dst, change='{}'):
    import bpy, json
    sources, ns = high_poly(bpy, name, json.loads(change))
    low = np.load(src)
    P, N = to_portrait(ns, low['P'], low['N'], low['BP'])
    target = fast_mesh(bpy, 'thua', P, low['F'])
    target.data.uv_layers.new(name='uv').data.foreach_set('uv', low['UV'][low['F']].astype('f').ravel())
    target.data.normals_split_custom_set_from_vertices(N.tolist())
    fast_mesh(bpy, 'long', P + N * low['reach'][:, None], low['F']).hide_render = True
    m = bpy.data.materials.new('dich')
    m.node_tree.nodes.active = slot = m.node_tree.nodes.new('ShaderNodeTexImage')
    target.data.materials.append(m)

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.world = scene.world or bpy.data.worlds.new('w')
    scene.world.light_settings.distance = .6
    bpy.ops.object.select_all(action='DESELECT')
    for o in sources + [target]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = target

    def bake(kind, samples):
        im = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True, is_data=True)
        slot.image, scene.cycles.samples = im, samples
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, use_cage=True, cage_object='long', margin=12, margin_type='EXTEND', normal_space='TANGENT')
        px = np.empty(SIZE * SIZE * 4, 'f')
        im.pixels.foreach_get(px)
        bpy.data.images.remove(im)
        print('nướng', kind, flush=True)
        return px.reshape(SIZE, SIZE, 4)[::-1, :, :3]

    res = {}
    for key, out in (('Base Color', 'color'), ('Roughness', 'rough'), ('lip', 'lip')):
        undo = [emit(o, key) for o in sources]
        res[out] = bake('EMIT', 8)
        [u() for u in undo]
    res['rough'], res['lip'] = res['rough'][..., 0], res['lip'][..., 0]
    res['normal'] = bake('NORMAL', 8)
    res['ao'] = bake('AO', 12)[..., 0]
    np.savez(dst, **{k: v.astype('f2') for k, v in res.items()})


# ---------- phía game: gọi từ npc.py ----------
LARGE, SMALL, PORE, NECK = .9, .75, .6, .55          # phần giữ lại của nếp lớn, nếp nhỏ, lỗ chân lông; và của mọi nếp ở cổ


def cached(name, change, **low):
    """Nướng ở tiến trình riêng vì scene.py xoá sạch cảnh Blender. Nhớ kết quả theo lưới và mã nguồn."""
    import fcntl, hashlib, json, subprocess, tempfile
    change = json.dumps(change, sort_keys=True)
    mine = open(os.path.abspath(__file__), 'rb').read().split(b'# ---------- ph')[0]
    files = [os.path.join(PORTRAIT, f) for f in ('scene.py', 'chars.py', 'skinmap.py', 'style.py')]
    import portrait_men
    files = portrait_men.FILES if name in portrait_men.NAMES else files
    key = hashlib.sha1(mine + change.encode() + b''.join(open(f, 'rb').read() for f in files) + b''.join(np.round(low[k], 5).tobytes() for k in sorted(low))).hexdigest()[:16]
    path = os.path.join(tempfile.gettempdir(), f'tholan-mat-{name}-{SIZE}-{key}')
    with open(path + '.khoa', 'w') as lock:      # hai người cùng dựng một mặt: người sau chờ rồi dùng chung kết quả
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not os.path.exists(path + '.npz'):
            np.savez(path + '-vao.npz', **low)
            subprocess.run([sys.executable, os.path.abspath(__file__), name, path + '-vao.npz', path + '-ra.npz', change], check=True)
            os.replace(path + '-ra.npz', path + '.npz')
    return {k: v.astype(float) for k, v in np.load(path + '.npz').items()}


BLEED = np.array([.06, .30, .38])                  # khe kín của da ngả đỏ, như có tán xạ


def blush(angle, high):
    """Hồng ở má, đầu mũi và cằm"""
    spot = lambda a, z, wa, wz: np.exp(-((angle - a) / wa) ** 2 - ((high - z) / wz) ** 2)
    return np.clip(spot(30, 6.36, 13, .16) + .8 * spot(0, 6.30, 8, .09) + .4 * spot(0, 5.68, 10, .07), 0, 1)


def mirrored(color, w, angle, high):
    """Trung bình hai bên mặt theo ô (góc, cao), để không có mảng đỏ một bên má"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    on, size = w > .01, (80, 90)
    at = np.stack([np.clip(angle, 0, 79), np.clip((high - 5.4) * 50, 0, 89)])
    total = lambda v: gaussian_filter(np.histogram2d(at[0][on], at[1][on], size, ((0, 80), (0, 90)), weights=v[on])[0], 1.5)
    count = total(w) + 1e-6
    return np.stack([map_coordinates(total(w * color[..., k]) / count, at - .5, order=1, mode='nearest') for k in range(3)], -1)


def even_skin(color, skin, lip, angle, high, hair, eye):
    """Xoá đốm sẫm, giữ lại chút loang. Lấy trung bình của riêng vùng da quanh đó, không lẫn môi, mắt, tóc."""
    from bakelib import ss
    from scipy.ndimage import gaussian_filter
    face = ss(74, 62, angle) * ss(5.50, 5.62, high) * ss(.10, .02, hair) * ss(.0045, .0075, eye)
    use = (face * (lip < .03) * (color[..., 0] > .45 * skin[0]))[..., None]
    blur = lambda x: gaussian_filter(x, (len(color) / 48, len(color) / 48, 0))
    mean = blur(color * use) / (blur(use) + 1e-4)
    mean = .3 * mean + .7 * mirrored(mean, use[..., 0], angle, high)
    nostril = ss(.45, .25, color[..., 0] / skin[0]) * ss(12, 9, angle) * ss(6.10, 6.14, high) * ss(6.32, 6.26, high)
    keep = .85 - .45 * ss(.02, .10, np.abs(gaussian_filter(color[..., 1], len(color) / 160) / mean[..., 1] - 1))      # giữ tàn nhang và nốt ruồi, bỏ mảng loang to
    mean = mean * (1 + blush(angle, high)[..., None] * [.05, -.17, -.15])
    return color + (mean + keep[..., None] * (color - mean) - color) * (face * (1 - nostril) * ss(.0, .05, blur(use)[..., 0]))[..., None]


def draw_lips(color, rough, lip, angle, high, tint):
    """Môi một màu đều, bờ mềm, lòng môi sẫm dần vào khe."""
    from bakelib import ss
    from scipy.ndimage import gaussian_filter
    k = len(color) / 2048
    lip = ss(.38, .88, gaussian_filter(lip, 5 * k))
    near = ss(24, 19, angle) * ss(5.70, 5.76, high) * ss(6.12, 6.07, high)
    seam = np.exp(-((high - 5.915 - .012 * (angle / 16) ** 2) / .016) ** 2) * ss(17, 11, angle)
    tone = tint * (1.06 - .10 * ss(5.90, 5.96, high) - .42 * seam)[..., None]
    w = (.86 * lip * near)[..., None]
    return color + (tone - color) * w, rough + (.50 - rough) * w[..., 0]


def brow_sheet(c, px=2600):
    """Tranh hai hàng lông mày trên mặt phẳng (góc, cao): từng sợi mảnh, thưa ở đầu, chụm ở đuôi. -> độ phủ [trái, phải], hàm tra"""
    from PIL import Image, ImageDraw
    from scipy.ndimage import gaussian_filter, map_coordinates
    at, mid, wide = (np.array(x, float) for x in c.BROW['line'])
    dm, z0, x0 = .0140, 6.66, 2.                  # dm trên một độ
    size = int((44 - x0) * dm * px), int(.32 * px)
    sheets = []
    for seed in (4, 9):
        rng, im = np.random.default_rng(seed), Image.new('L', size)
        d = ImageDraw.Draw(im)
        t = np.sort(rng.beta(1.15, 1.0, 430))
        for u in t:
            a, v = at[0] + u * (at[-1] - at[0]), rng.uniform(-1, 1)
            m, w = np.interp(a, at, mid), np.interp(a, at, wide)
            turn = np.radians(np.interp(u, [0, .15, .45, 1], [78, 55, 24, -22]) - 20 * v * min(1, 3 * (1 - u)) + rng.normal(0, 6))      # đầu mày dựng lên, đuôi mày nằm xuôi
            L = rng.uniform(.055, .085) * np.interp(u, [0, .2, .7, 1], [.75, 1, .9, .55])
            s = np.linspace(-.35, .65, 8)
            x, y = a * dm + L * s * np.cos(turn), m + v * w * .9 + L * s * np.sin(turn) - .010 * s ** 2
            ink = int(255 * rng.uniform(.45, .8) * np.interp(u, [0, .18, .4, 1], [.35, .7, 1, 1]))
            for i in range(7):
                d.line([((x[i] - x0 * dm) * px, (z0 + .32 - y[i]) * px), ((x[i + 1] - x0 * dm) * px, (z0 + .32 - y[i + 1]) * px)], fill=ink, width=max(1, int(px * .0048 * (1 - .6 * i / 7))))
        hair = gaussian_filter(np.asarray(im) / 255., px * .0015)
        aa, zz = x0 + np.arange(size[0]) / px / dm, z0 + .32 - np.arange(size[1])[:, None] / px
        under = np.exp(-(np.abs(zz - np.interp(aa, at, mid)) / (np.interp(aa, at, wide) + .002)) ** 2.4) * np.clip((aa - at[0] + 1) / 7, 0, 1) * np.clip((at[-1] + 1 - aa) / 4, 0, 1)
        sheets.append(np.clip(.50 * under + .62 * hair, 0, 1))
    def look(angle, high):
        q = np.stack([(z0 + .32 - high) * px, (np.abs(angle) - x0) * dm * px])
        return np.where(angle > 0, *(map_coordinates(x, q, order=1) for x in sheets))
    return look


def shade_lids(c, color, p, on):
    """Nếp mí, bóng mí trên và chân mi: mắt có chiều sâu dù nhìn từ xa."""
    from bakelib import lin, ss
    from scipy.spatial import cKDTree
    import head as H
    up = cKDTree(np.concatenate([H.densify(x) for x in H.LIDS[c.__name__][::2]])).query(p[on])[0]
    above = p[on][:, 1] > H.J_EYE[1] - .001
    k = above * np.clip(.30 * np.exp(-((up - .0030) / .0030) ** 2) + .34 * np.exp(-((up - .0042) / .0008) ** 2) + .88 * ss(.0016, .0005, up), 0, .92)
    color = color.copy()
    color[on] += (np.where(up[:, None] < .0019, lin('140c0a'), lin('4a2218')) - color[on]) * k[:, None]
    return color


def face_part(name, c, head, eyes, tris, size, far=750):
    """Đầu và mắt thành một Part riêng, ảnh size điểm ảnh, tris tam giác cho đầu. Mặt chiếm phần lớn ảnh, vai thu nhỏ."""
    import body as B, head as H
    from bakelib import fill, interp, lin, noise, raster, ss
    from build import Part
    from PIL import Image
    from body import lerp
    from scipy.ndimage import binary_dilation, gaussian_filter
    from scipy.spatial import cKDTree
    lab = B.islands(head)
    pieces = [head.take(np.flatnonzero(lab == k)) for k in range(lab.max() + 1)]
    B.pack(pieces + [eyes], [1. if m.A['ref'][:, 2].max() > 6.5 else .42 for m in pieces] + [1.1], 'CONCAVE')
    for k, m in enumerate(pieces):
        head.T[lab == k] = m.T
    P, N, UV, F, W, _ = H.lower_head(head, tris)
    at = B.transfer(P, head)                     # nội suy trong tam giác, lấy đỉnh gần nhất thì lông mày và môi gợn sóng
    hair, (angle, high) = at['hair'].ravel(), H.cyl(at['ref'])
    reach = .02 + .07 * hair + .10 * ss(5.75, 5.6, high)
    if c.HAIR['style'] == 'crop':                # tóc húi dựng đứng; gốc mũi đã hạ thấp hơn chân dung (make_head): dò tia từ xa hơn
        reach = reach + .10 * hair + .09 * ss(16, 10, np.abs(angle)) * ss(6.5, 6.62, high) * ss(7.1, 6.98, high)
    maps = cached(name, getattr(c, 'BAKE', {}), P=P, N=N, UV=UV, F=F, BP=B.BP, reach=reach)
    hit = maps['rough'] > .05                    # tia trượt khỏi lưới nét cao thì để đen: lấy màu bên cạnh
    maps = {k: fill(v, hit) for k, v in maps.items()}
    fid, bar = raster(UV, F, SIZE, SIZE)
    place = lambda v: interp(v, F, fid, bar)[..., :3]
    hair, angle, high = place(np.stack([hair, np.abs(angle), high], 1)).transpose(2, 0, 1)
    p = place(P)
    side = angle * np.where(p[..., 0] < 0, -1, 1)
    lids = cKDTree(np.concatenate([H.densify(x) for x in H.LIDS[c.__name__]]))
    eye = np.full(hair.shape, 1.)
    on = (fid >= 0) & (angle < 45) & (np.abs(high - 6.68) < .35)
    eye[on] = lids.query(p[on])[0]
    change = getattr(c, 'BAKE', {})
    skin = np.array(change.get('skin', c.SKIN['tan'])) * .95
    color, dark = maps['color'], np.array([.011, .0075, .0055])
    bare = np.maximum(ss(.3, .8, hair) * ss(86, 95, angle), .75 * ss(.8, .97, hair)) * ss(.03, .07, color[..., 0])       # chân dung để hở da sau tai, chỗ thẻ tóc không che hết
    if c.HAIR['style'] != 'crop':
        color = lerp(color, dark, .93 * bare[..., None])
    black = color @ np.array([.3, .5, .2])
    if hasattr(c, 'MANE'):                       # nền tóc cùng màu với thẻ
        on_hair = ss(.45, .85, hair) * ss(.10, .04, color[..., 0])
        tone = lin(c.MANE['mau']) * .85 * (black / np.average(black, weights=on_hair * (fid >= 0) + 1e-9))[..., None]
        color = lerp(color, np.minimum(tone, lin(c.MANE['mau_ngon'])), on_hair[..., None])
        strand = noise(np.stack([angle * 1.6, high * 9, 0 * angle], -1).reshape(-1, 3), 41).reshape(angle.shape)       # chân tóc gáy: chân dung để thưa, thẻ lại mọc cao hơn
        nape = ss(97, 106, angle) * ss(-.10, .07, H.hair_line(angle, high, c.HAIR) + .16 * (strand - .6)) * (fid >= 0)
        color = lerp(color, lin(c.MANE['mau']) * (.35 + .5 * strand)[..., None], .95 * nape[..., None])
    color = even_skin(color, skin, maps['lip'], angle, high, hair, eye)
    for a, z, r in c.SKIN.get('moles', ()):
        dot = ss(1.35, .7, np.hypot((side - a) * .0140, high - z) / r)
        color = color * (1 - .8 * dot[..., None] * [.72, .85, .88])
    color, maps['rough'] = draw_lips(color, maps['rough'], maps['lip'], angle, high, np.array(c.LIPS))
    brow = brow_sheet(c)(side, high) * (fid >= 0) * ss(46, 42, angle)
    color = lerp(color, np.array(lin(c.BROW['color'])), (c.BROW['strength'] * brow)[..., None])
    color = shade_lids(c, color, p, on & (eye < .009))
    mouth = np.exp(-(angle / 25) ** 6 - ((high - 5.95) / .15) ** 6)
    maps['ao'] = np.maximum(maps['ao'], .82 * mouth)
    color = color * np.array(c.SKIN['tan']) / change.get('skin', c.SKIN['tan']) * (1 - np.clip(1 - maps['ao'], 0, 1)[..., None] * BLEED)       # chỉnh tông theo nắng trong game mà không nướng lại

    bump = maps['normal'] * 2 - 1                # da trong game không tán xạ: giữ nếp lớn, hạ gai nhỏ, nếu không thì da như vỏ cam
    some, large = (gaussian_filter(bump, (SIZE / k, SIZE / k, 0)) for k in (900, 250))
    bag = np.exp(-((angle - 18) / 12) ** 4 - ((high - 6.50) / .09) ** 4)                             # bọng và nếp dưới mắt giảm nửa
    root = .8 * np.exp(-(angle / 13) ** 4 - ((high - 6.90) / .16) ** 4) * (c.HAIR['style'] == 'crop' and c.SKIN['age'] < .7)      # gốc mũi đã hạ: nếp nướng ở đó không còn khớp
    calm = np.where(fid >= 0, LARGE * (NECK + (1 - NECK) * ss(5.55, 5.72, high)) * (1 - .55 * bag) * (1 - .55 * mouth) * (1 - root), LARGE)[..., None]
    maps['normal'] = unit((large + (some - large) * SMALL + (bump - some) * PORE) * (calm * [1, 1, 0] + [0, 0, 1])) * .5 + .5

    eyes.A['ao'] = np.ones(len(eyes.P))
    import mat_cau
    mat_cau.IRIS = getattr(c, 'IRIS_ANGLE', .47)
    mat_cau.set_lids([np.array(x) for x in H.LIDS[c.__name__][::2]])

    def paint_eye(_, p, n, at):
        d = unit(p - H.eye_centre(p))
        color, rough, high = mat_cau.paint(p, dict(eye=d, ao=at['ao'][:, 0]), dict(mau=dict(mong_mat=c.EYES, long_trang='cfb5a6')))
        inner = ss(.28, .50, -d[:, 0] * np.sign(p[:, 0]))[:, None]                    # cục lệ hồng ở khoé trong
        color = color * (1 - .38 * np.exp(-cKDTree(np.concatenate([H.densify(x) for x in H.LIDS[c.__name__][::2]])).query(p)[0] / .0024))[:, None]      # bóng mí
        return lerp(color, np.array([.46, .20, .16]), .8 * inner), rough, high * 0
    old, B.SIZE = B.SIZE, SIZE
    eye, rough, _, _, _, on = B.bake([('eyes', eyes)], paint_eye)
    B.SIZE = old
    near = binary_dilation(on, iterations=10)
    color, rough = np.where(near[..., None], fill(eye, on), color), np.where(near, fill(rough, on), maps['rough'])
    normal, ao = np.where(near[..., None], [.5, .5, 1], maps['normal']), np.where(near, 1, maps['ao'])
    def joined(skin, eye_tris):
        lows = [skin] + [l[:5] for l in B.lower(eyes, eye_tris)]
        off = np.cumsum([0] + [len(l[0]) for l in lows])
        P, N, UV, W = (np.concatenate([l[i] for l in lows]) for i in (0, 1, 2, 4))
        J = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, J, 1)
        w[w < .01] = 0
        return dict(P=P, N=N, UV=UV, F=np.concatenate([l[3] + k for l, k in zip(lows, off)]), J=J, W=w / w.sum(1, keepdims=True))
    image = lambda a, n=size: Image.fromarray((np.clip(a, 0, 1) * 255).round().astype('u1')).resize((n, n), Image.LANCZOS)
    print('face', len(F), 'tam giác, ảnh', size)
    part = Part('face', **joined((P, N, UV, F, W), H.EYE_TRIS), color=image(B.srgb(color)), normal=image(normal), orm=image(np.stack([ao, rough, 0 * ao], -1), size // 2))
    part.far = joined(H.lower_head(head, far)[:5], 50)          # bản nhìn xa giảm từ đầu đầy đủ, giữ môi và mí; lod.py dùng
    return part


if __name__ == '__main__':
    import portrait_men
    if sys.argv[1] in portrait_men.NAMES:
        portrait = lambda name, change: portrait_men.portrait(TARGETS, name, change)
    main(*sys.argv[1:5])
