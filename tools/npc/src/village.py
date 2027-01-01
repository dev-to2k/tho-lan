"""Ráp cả người vào MỘT atlas, một vật liệu, một lượt vẽ mỗi mức chi tiết. npc.py gọi one() khi chars/<id>.py có ATLAS = 1.

Khai thêm được trong chars/<id>.py:
- TRIS = dict(all=5900, body=420, head=1100, ...): số tam giác từng món, áo (hoặc đầu, nếu ở trần) lấy phần còn lại.
- TOP = dict(bare=True, ...): ở trần. Đầu, thân và hai tay là một lưới da liền, không có đường nối.
- HEADWEAR: xem headwear.py. WEAR['apron'] nhận thêm print như TOP.
Đầu (trừ người ở trần) nằm gọn trong một ô bằng 1/4 atlas, thay được nhờ head_part().
"""
from contextlib import contextmanager
import io, json, struct
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
import body as B
import garments as G
import head as H
import headwear
from bakelib import fbm, mix, noise, ss

TRIS = dict(all=5900, body=420, head=1150, eyes=90, tail=120, feet=330, hand=330, trousers=640, collar=130, roll=90, scarf=420, apron=190, belt=72, shoes=380)
DENSITY = dict(head=1.9, eyes=1.9, tail=.7, strips=1.1, feet=.5, hand=.75, top=.80, trousers=.55, collar=.9, roll=.6, scarf=.8, apron=.75, belt=.6, shoes=.75,
               hat=.75, lining=.35, visor=.8, strap=.6, mask=1., khan=.9, glasses=.8, thread=.5, pencil=1.)
SUNBURN = H.sunburn
TILE = .5                                                                  # cạnh ô đầu so với cạnh atlas
HAIR = .30                                                                 # người ở bến đứng xa hơn nên chỉ cần chừng này thẻ tóc


@contextmanager
def borrow(module, **new):
    """Thay tạm vài thứ trong module rồi trả lại."""
    old = {k: getattr(module, k) for k in new}
    for k, v in new.items():
        setattr(module, k, v)
    try:
        yield
    finally:
        for k, v in old.items():
            setattr(module, k, v)


def bare(c):
    return bool(c.TOP.get('bare'))


def clear_uv():
    """UV dời mảnh thân ra khỏi hai ô mà head.py coi là lợi và mắt, kẻo lưng và mu bàn tay bị thủng vài lỗ."""
    uv, F = B.S.VT.copy(), B.BUV
    links = coo_matrix((np.ones(F.size), (F.ravel(), np.roll(F, 1, 1).ravel())), shape=(len(uv),) * 2)
    island, torso = connected_components(links, False)[1], H.CEN[:, 1] < B.J['neck'][1]
    uv[np.isin(island, island[F[torso, 0]])] += .012, .025
    return uv


def whole_skin(c):
    """Da từ đầu tới cạp quần, kể cả hai tay, lấy liền một mảnh từ lưới gốc."""
    waist = c.TROUSERS.get('top', .05) - .06
    everywhere = dict(B.J, upperarm_l=np.array([9., 0, 0]), chest=np.array([0, -9., 0]))
    with borrow(B.S, VT=clear_uv()), borrow(H, J=everywhere, neckline=lambda P, cfg: np.where((B.ON_ARM > .5) | (P[:, 1] > waist), 1., -1.)):
        m = H.make_head(c)
    m.A['arm'] = m.A['W'][:, [i for i, n in enumerate(B.S.NAMES) if n.startswith(('upperarm', 'forearm', 'hand', 'fingers'))]].sum(1, keepdims=True)
    return m


def make_skin(c):
    skin = dict(head=whole_skin(c) if bare(c) else H.make_head(c), eyes=H.make_eyes(), tail=H.tied_hair(c), strips=H.hair_strips(c), feet=H.make_feet(c))
    if not bare(c):
        skin |= {'hand_' + s: m for s, m in zip('lr', bare_shoulders() if sleeveless(c) else H.make_hands(c))}
    return {k: m for k, m in skin.items() if m is not None}


def sleeveless(c):
    return c.TOP['sleeve'] <= 0 and not bare(c)


def bare_shoulders():
    """Áo ba lỗ: da tay lấy lên tận đầu vai và hõm nách."""
    return [H.region((B.W_ARM[s][B.BF].mean(1) > .12) & (H.CEN[:, 0] * sg > 0)) for s, sg in (('l', 1), ('r', -1))]


def cut_sleeves(top):
    """Bỏ hẳn hai mảnh tay áo (mảnh số 3, 4 của rập) rồi vuốt tròn mép lỗ nách."""
    keep = top.part < 3
    less = top.take(np.flatnonzero(keep))
    less.part, less.sheet, less.cut, less.pat = top.part[keep], top.sheet, top.cut, top.pat[keep]
    less.P = B.smooth_border(less, 25)
    return less


def paint_skin(c, name, p, n, at):
    if bare(c) and H.sunburn is SUNBURN:                                   # ở trần cả ngày thì cả người rám đều
        with borrow(H, sunburn=lambda c, t: SUNBURN(c, .55 + 0 * np.asarray(t))):
            return paint_skin(c, name, p, n, at)
    ao = at['ao'][:, 0]
    if name not in ('head', 'eyes', 'tail', 'strips'):
        return H.paint_skin(c, p, n, ao)
    col, rough, h = H.paint(name, c, p, n, at, ao)
    if name == 'head' and bare(c):                                         # dưới cổ: da thân, chuyển dần để không thấy ranh giới
        reach = H.arm_t
        with borrow(H, arm_t=lambda p, s: reach(p, s) * ss(.3, .8, at['arm'][:, 0])):      # thân không bị coi là cẳng tay rám nắng
            c2, r2, h2 = H.paint_skin(c, p, n, ao)
        t = ss(5.50, 5.15, at['ref'][:, 2])
        col, rough, h = mix(col, c2, t), B.lerp(rough, r2, t), B.lerp(h, h2, t)
    return col, rough, h


READ = B.from_bpy


def unfolded(o):
    """Lưới vừa giảm, gỡ các tam giác mảnh bị lật trên UV (nướng normal sẽ thành vết sẹo)."""
    m = READ(o)
    for _ in range(3):
        f, t = m.tri()
        m = G.flip_slivers(B.Mesh(m.P, f[:, [0, 1, 2, 2]], t[:, [0, 1, 2, 2]], **m.A))
    return m


def shaded(shirt, P, N):
    """1 chỗ da có áo che ngay phía ngoài (bắn tia theo pháp tuyến), 0 chỗ hở."""
    tree = B.bvh(shirt.P, shirt.tri()[0])
    return np.array([tree.ray_cast((p - n * .006).tolist(), n.tolist(), .05)[0] is not None for p, n in zip(P, N)], float)


def tucked(c, low):
    """Da nằm dưới áo lùi vào 15 đến 37 mm, khuất sâu thì bỏ, để không đâm qua lưới áo đã giảm."""
    P, N, *rest = low
    sleeve = np.where(P[:, 0] > 0, H.arm_t(P, 'l'), H.arm_t(P, 'r'))
    on_arm = (np.abs(P[:, 0]) > B.J['upperarm_l'][0]) & (P[:, 1] > B.J['shin_l'][1])
    by_arm = on_arm | sleeveless(c) & (np.abs(P[:, 0]) > .09)
    hide = shaded(c.SHIRT, P, N) if sleeveless(c) else ss(-.04, -.12, sleeve - c.TOP['sleeve'])
    under = np.where(by_arm, hide, ss(-.003, -.016, H.neckline(P, c.TOP)))
    body = (P[:, 1] > B.J['shin_l'][1]) & (on_arm | (P[:, 1] < B.J['head'][1] - .02))
    UV, F, *more = rest
    deep = body & ~by_arm & (H.neckline(P, c.TOP) < -.030)                  # khuất hẳn dưới áo thì bỏ, khỏi lo đâm qua
    sink = .015 * under + .022 * ss(-.020, -.045, H.neckline(P, c.TOP)) * ~by_arm      # càng xa mép cổ càng lùi sâu, vì tam giác ở đây dài
    return (P - N * (sink * body)[:, None], N, UV, F[~deep[F].all(1)], *more)


def hug(top, trousers, gap=.014):
    """Ép vạt áo dưới eo về sát quần. Vạt đi theo xương đùi, nên phồng xa quần bao nhiêu thì lúc ngồi vểnh lên khỏi đùi bấy nhiêu."""
    near = cKDTree(trousers.P).query(top.P, k=12)[1]
    out = trousers.normals()[near].mean(1) * [1, 0, 1]
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6)
    far = ((top.P - trousers.P[near].mean(1)) * out).sum(1) - gap
    pull = -out * (np.maximum(far, 0) * ss(.06, -.07, top.P[:, 1]))[:, None]
    top.P = top.P + top.smooth(pull, 25)


def lit_neck(c, top):
    """Mép cổ áo nằm dưới lá cổ bị bóng khe làm đen, mà mặt trong của nó lại lộ ra ở cổ: nâng sáng dải này."""
    near = ss(-.055, -.035, H.neckline(top.A['hung'], c.TOP))
    top.A['ao'] = np.maximum(top.A['ao'], (.72 * near).reshape(top.A['ao'].shape))


def lower_skin(c, skin, tris, hidden, head):
    """Giảm lưới da và tóc; bỏ thẻ tóc nằm dưới nón."""
    count = {k: tris.get(k.split('_')[0]) for k in skin}
    spread, tufts = H.spread, H.tufts
    fewer = lambda head, density, n, gap, rng: spread(head, density, max(int(n * tris.get('hair', HAIR)), 4), gap, rng)

    def wider(cards, P, N, aim, length, width, *a):
        if not .010 < length < .015:                                       # túm tóc húi cua: ít thì thành gai, chỏm tóc vẽ đã đủ
            tufts(cards, P, N, aim, length, width * 1.5, *a)
    thin_head = H.lower_head

    def whole(m, *a):                                                          # lưng, ngực để trần cần lưới đều như vai, không thưa như chỗ nằm dưới áo
        ref = m.A['ref'].copy()
        ref[:, 2] = np.where(m.A['arm'][:, 0] < .5, np.maximum(ref[:, 2], 5.25), ref[:, 2])
        return thin_head(B.Mesh(m.P, m.Q, m.T, **dict(m.A, ref=ref)), *a)
    with borrow(B, from_bpy=unfolded), borrow(H, lower_head=whole if bare(c) else thin_head, FACE_KEEP=.04 if bare(c) else H.FACE_KEEP, HEAD_TRIS=tris['head'], EYE_TRIS=tris['eyes'], TAIL_TRIS=tris['tail'], spread=fewer, tufts=wider):
        lows = H.lower_skin(c, skin, count, head)
    if not bare(c):
        lows = [tucked(c, l) for l in lows[:-1]] + lows[-1:]
    P, N, UV, F, W, extra = lows[-1]
    F = F[~hidden(P[F].mean(1))]
    used, f = np.unique(F, return_inverse=True)
    return lows[:-1] + [(P[used], N[used], UV[used], f.reshape(-1, 3), W[used], extra)]


def calm(image):
    """Chỗ normal map nghiêng quá gắt (tam giác lưới thưa lệch với da) thành vết sẹo trên da trần: kéo về phẳng."""
    n = np.asarray(image.convert('RGB')) / 127.5 - 1
    n = mix(np.array([0, 0, 1.]) + 0 * n, n, ss(.62, .88, n[..., 2]))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray(np.uint8(np.clip(n * 127.5 + 128, 0, 255)))


def head_part(c, head, eyes, tris):
    """-> Part của đầu và mắt: lưới, ảnh màu, normal, ORM, UV phủ trọn ảnh. Có chân dung thì nướng từ đó, không thì vẽ bằng head.py."""
    if getattr(c, 'PORTRAIT', 0):
        import bake_face
        return bake_face.face_part(c.__name__.split('.')[-1], c, head, eyes, tris['head'], int(B.SIZE * TILE))
    pieces = dict(head=head, eyes=eyes)
    B.pack([head, eyes], [1., 1.1], 'CONCAVE')
    with borrow(B, from_bpy=unfolded):
        lows = [H.lower_head(head, tris['head'])] + B.lower(eyes, tris['eyes'])
    return B.finish('face', lows, B.bake(list(pieces.items()), lambda name, p, n, at: paint_skin(c, name, p, n, at)), True)


def reserve(pieces, density):
    """Xếp UV mọi món, chừa một ô vuông cạnh TILE cho đầu. -> góc dưới trái và cạnh của ô"""
    corner = np.array([[0, 0], [1, 0], [1, 1], [0, 1.]])
    hole, want = B.Mesh(np.c_[corner, 0 * corner[:, 0]], np.array([[0, 1, 2, 3]]), corner[None]), 1.
    for _ in range(8):
        B.pack(pieces + [hole], density + [want], 'CONCAVE')
        low, side = hole.T[0].min(0), np.ptp(hole.T[0], 0).max()
        if abs(side / TILE - 1) < .02:
            break
        want *= np.sqrt((1 / side ** 2 - 1) / (1 / TILE ** 2 - 1))
    return low, side


def hang_face(part, low, side):
    """Lưới đầu với UV dời vào ô của nó, dạng như B.lower trả về (không nướng lại)."""
    W = np.zeros((len(part.P), len(B.S.NAMES)))
    np.add.at(W, (np.arange(len(W))[:, None], part.J), part.W)
    return part.P, part.N, np.asarray(part.UV) * side + low, part.F, W, True


def paste(part, face, low, side):
    """Dán ba ảnh của đầu vào ô trong atlas."""
    for key in ('color', 'normal', 'orm'):
        whole, own = getattr(part, key).convert('RGB'), getattr(face, key).convert('RGB')
        x0, x1, y0, y1 = (int(round(v * whole.width)) for v in (low[0], low[0] + side, 1 - low[1] - side, 1 - low[1]))
        whole.paste(own.resize((x1 - x0, y1 - y0), Image.LANCZOS), (x0, y0))
        setattr(part, key, whole)


def soft_weave(u, size, seed):
    """Sợi vải nhỏ hơn một điểm ảnh của atlas sẽ giả thành kẻ ca rô mờ: chỉ giữ độ xơ nhẹ. Trả về như garments.weave()."""
    y = 0 * u[:, 0] + seed
    return .35 + .35 * noise(np.c_[u * 420, y], 7), fbm(np.c_[u * [60, 9], y], 2, 8) - .5


def printed_cloth(cfg):
    """-> hàm thay garments.fabric() cho món chưa có vải in, như tạp dề hoa."""
    plain = G.fabric

    def fabric(base, p, u, n, ao, seed):
        col, *rest = plain(base, p, u, n, ao, seed)
        ink, on = G.printed(u, np.zeros(len(u)), cfg, 0)
        return (mix(col, ink * (.55 + .45 * ao)[:, None], on * .85), *rest)
    return fabric


def one(c, wear):
    """-> [Part] duy nhất, tên 'all'. wear là kết quả garments.dress(c)."""
    if sleeveless(c):
        c.SHIRT = wear['top'] = cut_sleeves(wear['top'])
    skin = make_skin(c)
    head, hats = skin['head'], headwear.make(c, skin['head'])
    if 'collar' in wear:
        lit_neck(c, wear['top'])
    if 'top' in wear and 'apron' not in wear:
        hug(wear['top'], wear['trousers'])
    pieces, tris, kind = skin | wear | hats, {**TRIS, **getattr(c, 'TRIS', {})}, G.kind
    B.add_ao(list((skin | hats).items()), [B.bvh(m.P, m.tri()[0]) for k, m in pieces.items() if k not in ('eyes', 'strips')])
    if bare(c):
        B.pack(list(pieces.values()), [DENSITY[kind(k)] for k in pieces], 'CONCAVE')
    else:
        face = head_part(c, skin.pop('head'), skin.pop('eyes'), tris)
        pieces = skin | wear | hats
        low, side = reserve(list(pieces.values()), [DENSITY[kind(k)] for k in pieces])
    lows = [l for k, m in wear.items() if k != 'top' for l in G.thin(m, tris[kind(k)], kind(k) not in ('shoes', 'roll', 'belt'))]
    lows += [l for m in hats.values() for l in B.lower(m, len(m.Q))]
    lows += [] if bare(c) else [tucked(c, hang_face(face, low, side))]
    size = lambda ls: sum(len(l[3]) for l in ls)
    if bare(c):
        tris['head'] = tris['all'] - size(lows) - 700
    lows = lower_skin(c, skin, tris, headwear.hides(c, head), head) + lows
    if 'top' in wear:
        room = max(tris['all'] - size(lows) - 260, 500)
        with borrow(B, from_bpy=unfolded):
            top = G.thin(wear['top'], room, True, tris['body'])
            if size(top) > room + 340:                                     # áo nhiều đường may thì cách trên không giảm đủ
                top = G.thin(wear['top'], room, True)
        lows += top

    def paint(name, p, n, at):
        if name in skin:
            return paint_skin(c, name, p, n, at)
        if name in hats:
            return headwear.paint(name, c, hats[name], p, n, at, at['ao'][:, 0])
        cfg = c.WEAR.get('apron', {}).get('print') if name == 'apron' else None
        with borrow(G, weave=soft_weave, fabric=printed_cloth(cfg) if cfg else G.fabric):
            return G.paint(name, c, wear[name], p, n, at)
    part = B.finish('all', lows, B.bake(list(pieces.items()), paint), True, flat=[skin['strips']])
    if bare(c):
        part.normal = calm(part.normal)
    else:
        paste(part, face, low, side)
    return [part]


def slim(path, quality=78, small=512):
    """Ghi lại GLB cho nhẹ: pháp tuyến 8 bit, UV và góc xoay 16 bit, trọng số 8 bit, ảnh normal thu còn small. Hình nhìn không đổi."""
    raw = open(path, 'rb').read()
    n = struct.unpack('<I', raw[12:16])[0]
    j, old, out = json.loads(raw[20:20 + n]), raw[28 + n:], bytearray()
    views, kinds = j['bufferViews'], {5126: 'f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}
    width = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
    role = {i: key for m in j['meshes'] for p in m['primitives'] for key, i in p['attributes'].items()}
    role |= {s['output']: 'turn' for a in j['animations'] for s in a['samplers'] if j['accessors'][s['output']]['type'] == 'VEC4'}

    def chunk(view):
        v = views[view]
        return old[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]

    def store(data, **extra):
        out.extend(b'\0' * (-len(out) % 4))
        fresh.append(dict(buffer=0, byteOffset=len(out), byteLength=len(data), **extra))
        out.extend(data)
        return len(fresh) - 1
    fresh = []
    for i, a in enumerate(j['accessors']):
        x, key = np.frombuffer(chunk(a['bufferView']), kinds[a['componentType']]).reshape(a['count'], width[a['type']]), role.get(i)
        target = {k: v for k, v in views[a['bufferView']].items() if k == 'target'}
        if key == 'NORMAL':
            x, kind = np.c_[np.round(x * 127), np.zeros(len(x))].astype('i1'), 5120
            target['byteStride'] = 4
        elif key == 'TEXCOORD_0' and x.min() >= 0 and x.max() <= 1:
            x, kind = np.round(x * 65535).astype('<u2'), 5123
        elif key == 'WEIGHTS_0':
            x = np.round(x * 255).astype(int)
            x[:, 0] += 255 - x.sum(1)
            x, kind = x.astype('u1'), 5121
        elif key == 'turn':
            x, kind = np.round(x * 32767).astype('<i2'), 5122
        else:
            a['bufferView'] = store(x.tobytes(), **target)
            continue
        a |= dict(bufferView=store(x.tobytes(), **target), componentType=kind, normalized=True)
    normals = {j['textures'][m['normalTexture']['index']]['extensions']['EXT_texture_webp']['source'] for m in j['materials']}
    for i, im in enumerate(j['images']):
        pic, b = Image.open(io.BytesIO(chunk(im['bufferView']))).convert('RGB'), io.BytesIO()
        if i in normals and pic.width > small:
            pic = pic.resize((small, small), Image.LANCZOS)
        pic.save(b, 'WEBP', quality=quality, method=6)
        im['bufferView'] = store(b.getvalue())
    j['bufferViews'] = fresh
    for key in ('extensionsUsed', 'extensionsRequired'):
        j[key] = sorted({*j.get(key, []), 'KHR_mesh_quantization'})
    out.extend(b'\0' * (-len(out) % 4))
    j['buffers'][0]['byteLength'] = len(out)
    text = json.dumps(j, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(out)) + struct.pack('<II', len(text), 0x4E4F534A) + text
                           + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    print(path, (28 + len(text) + len(out)) // 1024, 'KB sau khi nén')
