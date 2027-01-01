"""Ráp áo quần, tay chân vào MỘT atlas, thêm mặt và tóc. npc.py gọi one() khi chars/<id>.py có ATLAS = 1.

Khai thêm được trong chars/<id>.py:
- TRIS = dict(all=5900, body=420, ...): số tam giác từng món, áo (hoặc thân, nếu ở trần) lấy phần còn lại.
- TOP = dict(bare=True, ...): ở trần. Thân và hai tay là một lưới da liền, mặt trùm lên ở cổ.
- HEADWEAR: xem headwear.py. WEAR['apron'] nhận thêm print như TOP.
Mặt và tóc là hai phần riêng có ảnh riêng, xem village_face.py.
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
import village_face
from bakelib import fbm, mix, noise, ss

TRIS = dict(all=5900, body=420, feet=330, hand=330, trousers=640, collar=130, roll=90, scarf=420, apron=190, belt=72, shoes=380)
DENSITY = dict(torso=1.2, strips=1.1, feet=.5, hand=.75, top=.80, trousers=.55, collar=.9, roll=.6, scarf=.8, apron=.75, belt=.6, shoes=.75,
               hat=.75, lining=.35, visor=.8, strap=.6, mask=1., khan=.9, glasses=.8, thread=.5, pencil=1.)
SUNBURN = H.sunburn
FACE_TRIS, OLD_HEAD = 2600, 1350                                           # mặt là phần riêng; OLD_HEAD: phần của đầu trong TRIS['all']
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
    """Da từ cổ tới cạp quần, kể cả hai tay, lấy liền một mảnh từ lưới gốc."""
    waist = c.TROUSERS.get('top', .05) - .06
    everywhere = dict(B.J, upperarm_l=np.array([9., 0, 0]), chest=np.array([0, -9., 0]))
    with borrow(B.S, VT=clear_uv()), borrow(H, J=everywhere, neckline=lambda P, cfg: np.where((B.ON_ARM > .5) | (P[:, 1] > waist), 1., -1.)):
        m = H.make_head(c)
    m = m.take(np.flatnonzero(m.A['ref'][m.Q, 2].min(1) < village_face.SEAM[1]))      # từ cổ xuống; mặt là phần riêng, trùm lên mép này
    m.P = m.P - m.normals() * (.0022 * ss(village_face.SEAM[0] - .03, village_face.SEAM[0] + .03, m.A['ref'][:, 2]))[:, None]
    m.A['arm'] = m.A['W'][:, [i for i, n in enumerate(B.S.NAMES) if n.startswith(('upperarm', 'forearm', 'hand', 'fingers'))]].sum(1, keepdims=True)
    return m


def make_skin(c):
    skin = dict(head=H.make_head(c), eyes=H.make_eyes(), tail=H.tied_hair(c), strips=H.hair_strips(c), feet=H.make_feet(c))
    if bare(c):
        skin['torso'] = whole_skin(c)
    else:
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
    if name == 'torso':                                                    # thân không bị coi là cẳng tay rám nắng
        reach = H.arm_t
        with borrow(H, arm_t=lambda p, s: reach(p, s) * ss(.3, .8, at['arm'][:, 0])):
            return H.paint_skin(c, p, n, ao)
    if name not in ('head', 'eyes', 'tail', 'strips'):
        return H.paint_skin(c, p, n, ao)
    return H.paint(name, c, p, n, at, ao)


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


def tuck_part(c, part):
    """Như tucked() cho phần mặt đã dựng xong, cả bản nhìn xa."""
    part.P, _, _, part.F = tucked(c, (part.P, part.N, part.UV, part.F))
    far = part.far
    far['P'], _, _, far['F'] = tucked(c, (far['P'], far['N'], far['UV'], far['F']))
    return part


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
    def loose(*a):
        village_face.loose_hair(*a)
        if c.HAIR['style'] == 'braids':
            village_face.braid_ties(*a)
    with borrow(B, from_bpy=unfolded), borrow(H, spread=fewer, tufts=wider, loose_hair=loose):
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


def ring(q, x, y, rx, ry, wide):
    """Vành bầu dục dày wide trên tranh in"""
    return ss(wide + .03, wide, np.abs(np.hypot((q[:, 0] - x) / rx, (q[:, 1] - y) / ry) - 1) * min(rx, ry))


def jersey(q, u, part):
    """Áo đá banh: số 8 giữa ngực và sau lưng, hai sọc dọc hông. -> phủ của màu đầu, của màu sau"""
    number = np.maximum(ring(q, 0, .36, .34, .30, .085), ring(q, 0, -.36, .42, .38, .085))
    side = ss(.006, .004, np.abs(np.abs(u[:, 0]) - .150)) * (part < 3)
    return number * (part < 3), side


def fish(q, u, part):
    """Con cá nằm ngang trên một hàng sóng"""
    body = ss(.03, -.03, np.hypot((q[:, 0] + .12) / .78, q[:, 1] / .36) - 1)
    tail = (q[:, 0] > .50) * ss(.03, -.03, np.abs(q[:, 1]) - (q[:, 0] - .46) * .85) * (q[:, 0] < .98 - .25 * np.cos(q[:, 1] * 5))
    fin = ss(.03, -.03, np.hypot((q[:, 0] + .05) / .34, (q[:, 1] - .30) / .24) - 1)
    eye = ss(.02, -.02, np.hypot(q[:, 0] + .62, q[:, 1] - .07) - .055)
    lines = ring(q, -.95, 0, .52, .44, .018) + ss(.02, .01, np.abs(q[:, 1] - .07 * np.sin(q[:, 0] * 14))) * (q[:, 0] > -.3) * (q[:, 0] < .45)
    wave = ss(.05, .03, np.abs(q[:, 1] + .62 + .07 * np.sin(q[:, 0] * 8))) * (np.abs(q[:, 0]) < .95)
    return np.maximum(body, np.maximum(tail, fin)) * (1 - eye) * (1 - .8 * np.clip(lines, 0, 1)) * (part < 2), wave * (part < 2)


MOTIFS, PRINTED = dict(so=jersey, ca=fish), G.printed


def printed(u, part, cfg, top):
    """Thêm hình in riêng cho áo thun: print=dict(kind='tee', hinh='so' hoặc 'ca', ...)"""
    if not isinstance(cfg, dict) or 'hinh' not in cfg:
        return PRINTED(u, part, cfg, top)
    first, second = MOTIFS[cfg['hinh']](np.c_[u[:, 0], u[:, 1] - top + .13] / cfg['size'], u, part)
    a, b = (G.lin(k) for k in cfg['color'])
    return mix(np.tile(a, (len(u), 1)), b, second), np.maximum(first, second) * ss(.22, .36, fbm(np.c_[u * 160, 0 * u[:, 0]], 3, 97))


def less_glare(cfg, by=.90):
    """Vải sáng màu bị cháy dưới nắng trong game: hạ màu gốc chừng một phần mười."""
    level = lambda code: [int(code[i:i + 2], 16) for i in (0, 2, 4)]
    if 'color' not in cfg or sum(level(cfg['color'])) / 3 < 140:
        return cfg
    return cfg | {k: ''.join('%02x' % round(v * by) for v in level(cfg[k])) for k in ('color', 'faded') if k in cfg}


def one(c, wear):
    """-> Part 'face', 'toc', 'all'. wear là kết quả garments.dress(c)."""
    if sleeveless(c):
        c.SHIRT = wear['top'] = cut_sleeves(wear['top'])
    village_face.prepare(c)
    c.TOP, c.TROUSERS = less_glare(c.TOP), less_glare(c.TROUSERS)
    skin = make_skin(c)
    head, hats = skin['head'], headwear.make(c, skin['head'])
    if 'collar' in wear:
        lit_neck(c, wear['top'])
    if 'top' in wear and 'apron' not in wear:
        hug(wear['top'], wear['trousers'])
    pieces, tris, kind = skin | wear | hats, {**TRIS, **getattr(c, 'TRIS', {})}, G.kind
    B.add_ao(list((skin | hats).items()), [B.bvh(m.P, m.tri()[0]) for k, m in pieces.items() if k not in ('eyes', 'strips')])
    skin.pop('head')
    face, toc = village_face.face(c, head, skin.pop('eyes'), FACE_TRIS), village_face.hair(c, head, headwear.hides(c, head))
    pieces = skin | wear | hats
    B.pack(list(pieces.values()), [DENSITY[kind(k)] for k in pieces], 'CONCAVE')
    tris['all'] -= OLD_HEAD
    lows = [l for k, m in wear.items() if k != 'top' for l in G.thin(m, tris[kind(k)], kind(k) not in ('shoes', 'roll', 'belt'))]
    lows += [l for m in hats.values() for l in B.lower(m, len(m.Q))]
    size = lambda ls: sum(len(l[3]) for l in ls)
    if bare(c):
        tris['torso'] = tris['all'] - size(lows) - 700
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
        with borrow(G, weave=soft_weave, printed=printed, fabric=printed_cloth(cfg) if cfg else G.fabric):
            return G.paint(name, c, wear[name], p, n, at)
    part = B.finish('all', lows, B.bake(list(pieces.items()), paint), True, flat=[skin['strips']])
    if bare(c):
        part.normal = calm(part.normal)
        return [village_face.on_neck(face, head, part), toc, part]
    return [tuck_part(c, face), toc, part]


def slim(path, quality=78, small=512, most=650):
    """Ghi lại GLB cho nhẹ, cố giữ dưới most KB: pháp tuyến 8 bit, UV và góc xoay 16 bit, trọng số 8 bit, ảnh normal thu còn small. Hình nhìn không đổi."""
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
        elif key == 'JOINTS_0':
            a |= dict(bufferView=store(x.astype('u1').tobytes(), **target), componentType=5121)
            continue
        elif a['type'] == 'SCALAR' and a['componentType'] == 5125 and x.max() < 65535:
            a |= dict(bufferView=store(x.astype('<u2').tobytes(), **target), componentType=5123)
            continue
        elif key == 'turn':
            x, kind = np.round(x * 32767).astype('<i2'), 5122
        else:
            a['bufferView'] = store(x.tobytes(), **target)
            continue
        a |= dict(bufferView=store(x.tobytes(), **target), componentType=kind, normalized=True)
    image_of = lambda m: j['textures'][m['normalTexture']['index']]['extensions']['EXT_texture_webp']['source']
    normals, hair = {image_of(m) for m in j['materials']}, {image_of(m) for m in j['materials'] if m['name'] == 'toc'}
    def encoded(q):
        made = []
        for i, im in enumerate(j['images']):
            pic, b = Image.open(io.BytesIO(chunk(im['bufferView']))), io.BytesIO()
            clear = pic.mode == 'RGBA'                                     # ảnh tóc: giữ độ trong suốt và màu ở rìa sợi
            pic = pic if clear else pic.convert('RGB')
            wide = small // 2 if i in normals & hair else small             # sợi tóc mảnh nên pháp tuyến nhỏ là đủ
            if i in normals and pic.width > wide:
                pic = pic.resize((wide, wide), Image.LANCZOS)
            pic.save(b, 'WEBP', quality=q, method=6, exact=clear, alpha_quality=70)
            made.append(b.getvalue())
        return made
    images = encoded(quality)
    while quality > 54 and len(out) + sum(map(len, images)) > most * 1024 - 12000:      # chừa chỗ cho phần JSON
        quality -= 6
        images = encoded(quality)
    for im, data in zip(j['images'], images):
        im['bufferView'] = store(data)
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
