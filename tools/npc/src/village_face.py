"""Đầu của dân làng: mặt nướng từ lưới nét cao và tóc thẻ, cùng quy trình với chị Ngân (bake_face.py, mane.py).

Dân làng không có chân dung riêng. Đầu nét cao dựng bằng scene.py của chân dung nam, lấy dáng, nếp da, chân tóc, râu từ chính chars/<id>.py.
prepare(c) suy ra BAKE, LIPS, EYES, MANE từ SKIN, IRIS, HAIR, BROW; khai thẳng trong chars/<id>.py thì khai đó được giữ.
Chạy như lệnh (cached() gọi): village_face.py <tên> <lưới thưa .npz> <kết quả .npz> <cấu hình json>
"""
import importlib, os, sys
import numpy as np

os.environ.setdefault('CO', '1536')                                       # cạnh ảnh lúc nướng; dân làng đứng xa hơn nhân vật chính
import bake_face
import portrait_men

BEARD_R = .00075                                                          # sợi mảnh hơn mức này là râu và tóc con, có màu riêng


# ---------- đầu nét cao, chạy ở tiến trình riêng ----------
def grow_hair(s, wish):
    """Sợi tóc và râu trên đầu nét cao. wish: line (góc, cao) chân tóc, ngan (tóc húi), rau dict(cam, mep): mật độ râu."""
    line = np.interp(s.aa, *wish['line']) + .020 * s.wn(s.Fa, s.Fz, 1.4, 2.) + .012 * s.wn(s.Fa, s.Fz, 3.1, 5.)
    den = np.clip((s.Fz - line) / .14, 0, 1) ** 1.1 * s.ok
    knot = np.array([0, 1.15, 6.75])

    def comb(k):
        """Chải ra sau gáy"""
        at = np.stack([s.Fr[k] * np.sin(np.radians(s.Fa[k])), -.2 - s.Fr[k] * np.cos(np.radians(s.Fa[k])), s.Fz[k]], 1)
        d = knot - at
        d /= np.linalg.norm(d, axis=1)[:, None]
        d += np.array([0, 0, .5]) * (s.aa[k] < 60)[:, None]
        d -= s.Fn[k] * (d * s.Fn[k]).sum(1)[:, None]
        return d + s.Fn[k] * .12
    length = .10 if wish['ngan'] else .24
    s.grow(den, 60000, length, .0012, (1, 0, 0), comb, lambda k: -s.Fn[k] * .15, .14, clump=.5)
    s.grow(np.exp(-((s.Fz - line - .01) / .035) ** 2) * s.ok * (s.aa < 75), 1100, .045, .0010, (1, 0, 0), comb, None, .30, clump=0)      # tóc con
    beard = wish.get('rau')
    if not beard:
        return
    lips = ((abs(s.Fz - 5.92) > .065) & (s.SM.sample(s.lip, s.Fa, s.Fz) < .25)) | (s.aa > 13.5)
    here = s.ok * lips * (s.Fz > 5.45) * (s.Fr > .55) * (s.Fz < 6.35)
    chin = np.exp(-(s.Fa / 30) ** 2 - ((s.Fz - 5.74) / .17) ** 2) + .5 * np.exp(-((s.aa - 45) / 20) ** 2 - ((s.Fz - 5.9) / .25) ** 2)
    lip = np.exp(-(s.Fa / 14) ** 4 - ((s.Fz - 6.07) / .05) ** 2)
    down = lambda k: s.Fn[k] * .45 + np.stack([np.sign(s.Fa[k]) * .35, 0 * k - .1, 0 * k - .7], 1)
    for part, many, long in ((chin, beard.get('cam', 0), beard.get('dai', .026)), (lip, beard.get('mep', 0), beard.get('dai_mep', .05))):
        if many:
            s.grow(part * here, int(9000 * many), long, .0010, (1, 0, 0), down, None, .3, clump=0)


def portrait(name, change):
    """Như bake_face.portrait, cho người không có chân dung."""
    wish = change.pop('toc')
    sys.path.insert(0, portrait_men.HERE)
    importlib.import_module('chars.npc_hai').hair = lambda s: grow_hair(s, wish)
    ns, kept = portrait_men.portrait(bake_face.TARGETS, 'hai', change)
    ns['mau_rau'] = wish.get('mau_rau', [.02, .016, .0135])
    return ns, kept


PLAIN = bake_face.ribbons


def ribbons(ns, kept, rng):
    """Tóc nướng một màu đen rồi phía game tô lại; râu thì giữ màu riêng."""
    hair, beard, end = [k for k in kept[:-1] if k[1] > BEARD_R], [k for k in kept[:-1] if k[1] <= BEARD_R], kept[-1:]
    P, F, C = PLAIN(ns, hair + end, rng)
    if not beard:
        return P, F, C
    tone = np.array(ns['mau_rau'])
    P2, F2, C2 = PLAIN({**ns, 'cfg': dict(mix=(.55,), hair=tone * .6, hair2=tone * 1.5)}, beard + end, rng)
    return np.concatenate([P, P2]), np.concatenate([F, F2 + len(P)]), np.concatenate([C, C2])


# ---------- phía game: village.py gọi ----------
def cached(name, change, **low):
    """Như bake_face.cached nhưng nướng bằng file này."""
    import fcntl, hashlib, json, subprocess, tempfile
    change = json.dumps(change, sort_keys=True)
    mine = open(os.path.abspath(__file__), 'rb').read().split(b'# ---------- ph')[0]
    files = b''.join(open(f, 'rb').read() for f in portrait_men.FILES[:5])
    key = hashlib.sha1(mine + files + change.encode() + b''.join(np.round(low[k], 5).tobytes() for k in sorted(low))).hexdigest()[:16]
    path = os.path.join(tempfile.gettempdir(), f'tholan-mat-{name}-{bake_face.SIZE}-{key}')
    with open(path + '.khoa', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if not os.path.exists(path + '.npz'):
            np.savez(path + '-vao.npz', **low)
            subprocess.run([sys.executable, os.path.abspath(__file__), name, path + '-vao.npz', path + '-ra.npz', change], check=True)
            os.replace(path + '-ra.npz', path + '.npz')
    return {k: v.astype(float) for k, v in np.load(path + '.npz').items()}


def to_hex(c):
    from bakelib import srgb
    return '%02x%02x%02x' % tuple(int(round(v * 255)) for v in srgb(np.clip(c, 0, 1)))


def baking(c):
    """-> BAKE: dáng đầu, nếp da, chân tóc cho đầu nét cao"""
    from bakelib import lin
    from target import STYLE
    skin = {k: v for k, v in c.SKIN.items() if k in ('age', 'spots', 'red', 'micro_k', 'lines', 'seed', 'eye_lines', 'beard_tint', 'lip_tint')}
    style = {**STYLE, **getattr(c, 'STYLE', {})}
    at, high = c.HAIR['line']
    hair = dict(line=[list(map(float, at)), list(map(float, high))], ngan=c.HAIR['style'] == 'crop')
    dark, stubble = lin(c.HAIR['dark']), c.SKIN.get('beard_tint', 0)
    hair['mau_rau'] = list(map(float, lin(c.BEARD) if hasattr(c, 'BEARD') else dark + .006))
    if stubble > .1:
        hair['rau'] = getattr(c, 'RAU', dict(cam=stubble, mep=stubble))
    grey = float(np.clip(dark.mean() / .25, 0, 1))                         # tóc bạc: vùng da đầu sẫm lùi vào trong, khỏi lộ viền đen ở chân tóc
    return dict(tu=[list(t) for t in c.BODY if not os.path.isabs(t[0])] + [list(t) for t in c.FACE],
                ex=[['expression/units/asian/' + t, w] for t, w in c.EXPRESSION], skin=list(c.SKIN['tan']), pores=.35,
                style={k: style[k] for k in ('eye', 'eye_open', 'nose', 'mouth')} | dict(targets=[list(t) for t in style['targets']], wrinkle=getattr(c, 'WRINKLE', .6)),
                sk=skin | dict(scalp=[[.16, .13, .13], hair['line'][0], [v + .12 * grey for v in hair['line'][1]]]), toc=hair)


def mane_of(c):
    """-> MANE cho the_toc.py, đè bằng c.MANE nếu có"""
    from bakelib import lin
    h = c.HAIR
    at, high = (np.array(v, float) for v in h['line'])
    dark, light = lin(h['dark']), lin(h['light'])
    salt = np.clip((light.mean() - .12) / .3, 0, .35)                      # tóc muối tiêu: gốc cũng xám bớt, khỏi lệch với nền nướng
    base = dict(mau=to_hex(np.minimum(dark * 1.5 + .004, dark + .02) * (1 - salt) + light * salt), mau_ngon=to_hex(light * .8 + .006 if dark.mean() > .05 else dark * .9 + light * .35 + .010), hat=c.SKIN.get('seed', 3))
    if h['style'] == 'crop':
        base |= dict(chan=[at.tolist(), (high - 6.653).tolist()], cao_sat=[[0, 35, 48, 60, 90, 140, 180], [.44, .46, .43, .40, .34, .20, .12]],
                     chai=dict(sau=1, toa=.2, xuong=0, ngang=.15, re=-.25), dai=dict(tran=.60, dinh=.55, ben=.40, gay=.38), bong=.7, xoan=[1.0, 50], day=.7, roi=.20)
    else:
        base |= dict(ngoi=h.get('part', 0), toa=.6, roi=.11, bac=0, day=.9, bui=dict(co=[.046, .040, .030], so=20), duoi=12)
    return {**base, **getattr(c, 'MANE', {})}


def prepare(c):
    """Điền các mục mà bake_face và mane cần. Gọi trước H.make_head."""
    import head as H
    tan = np.array(c.SKIN['tan'])
    man = c.SKIN.get('beard_tint', 0) > 0
    at, mid, wide = (np.array(v, float) for v in c.BROW.get('line', H.BROW_LINE))
    c.BAKE = {**baking(c), **getattr(c, 'BAKE', {})}
    c.PORTRAIT = getattr(c, 'PORTRAIT', 1024)
    c.LIPS = getattr(c, 'LIPS', tuple(tan * ([.74, .60, .70] if man else [.64, .34, .38])))
    c.EYES = getattr(c, 'EYES', to_hex(np.array(c.IRIS) * 1.5))
    if 'line' not in c.BROW:
        lift = c.BROW.get('lift', 0) * np.clip((at - 8) / 16, 0, 1)
        c.BROW = {**c.BROW, 'strength': min(c.BROW['strength'] + .12, .95), 'line': (at.tolist(), (mid + lift).tolist(), (wide * .95 * c.BROW['width']).tolist())}
    c.MANE = mane_of(c)


def soft_hairline(c, part, head):
    """Tóc con nướng ở chân tóc trán nhìn thành hàng chấm: nhoè riêng dải đó cho mờ dần từ da vào tóc."""
    import head as H
    from bakelib import interp, raster, ss
    from PIL import Image
    from scipy.ndimage import gaussian_filter
    from scipy.spatial import cKDTree
    a, z = H.cyl(head.A['ref'][cKDTree(head.P).query(part.P)[1]])
    n = part.color.width
    fid, bar = raster(part.UV, part.F, n, n)
    a, h = interp(np.stack([np.abs(a), H.hair_line(a, z, c.HAIR), 0 * a], 1), part.F, fid, bar)[..., :2].transpose(2, 0, 1)
    band = ss(-.14, -.08, h) * ss(.24, .12, h) * ss(80, 70, a) * (fid >= 0)
    im = np.asarray(part.color.convert('RGB')).astype(float)
    if c.HAIR['style'] == 'crop':                                          # kẽ giữa các thẻ không được lộ da nâu
        tone = np.array([int(c.MANE['mau'][k:k + 2], 16) for k in (0, 2, 4)]) * .95
        under = (ss(.08, .20, h) * (fid >= 0))[..., None]
        im = im + (np.minimum(im, tone) - im) * under
    smooth = gaussian_filter(im, (n / 130, n / 130, 0))
    part.color = Image.fromarray(np.uint8(np.clip(im + (smooth - im) * (.88 * band)[..., None], 0, 255)))
    return part


def face(c, head, eyes, tris):
    """-> Part 'face'"""
    from village import borrow
    with borrow(bake_face, cached=cached):
        return soft_hairline(c, bake_face.face_part(c.__name__.split('.')[-1], c, head, eyes, tris, c.PORTRAIT, 390), head)


def plait(path, half, rng, K=15, sides=4):
    """Bím ba lọn đan nhau dọc theo path (mét), half: nửa bề ngang từng chỗ. -> (P, N, UV, F)"""
    import the_toc as T
    u, t = np.linspace(0, 1, len(path)), np.linspace(0, 1, K)
    at = lambda v: np.interp(t, u, v)
    mid, r = np.stack([at(path[:, k]) for k in range(3)], 1), at(half)
    out = []
    for j in range(3):
        w = 2 * np.pi * (j / 3 + t * 2.6)
        line = mid + np.stack([np.sin(w) * r * .62, 0 * r, np.sin(2 * w) * r * .42], 1)
        tan = T.unit(np.gradient(line, axis=0))
        side = T.unit(np.cross(tan, [0, 0, 1.]))
        face = np.cross(side, tan)
        a = np.linspace(0, 2 * np.pi, sides + 1)[None, :, None]
        n = side[:, None] * np.cos(a) + face[:, None] * np.sin(a)
        P = line[:, None] + n * (r * .62)[:, None, None]
        x0, w0, y0, h0 = T.O['nen'][j % 2]
        uv = np.stack([x0 + w0 * (.3 + .4 * np.linspace(0, 1, sides + 1)[None] + 0 * t[:, None]), y0 + h0 * (.10 + .55 * t[:, None] + 0 * a[..., 0])], -1) / T.SIZE
        q = (np.arange(K - 1)[:, None] * (sides + 1) + np.arange(sides)).ravel()
        F = np.concatenate([np.stack([q, q + 1, q + sides + 2], 1), np.stack([q, q + sides + 2, q + sides + 1], 1)])
        P, n = P.reshape(-1, 3), n.reshape(-1, 3)
        g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
        out.append((P, n, uv.reshape(-1, 2), F[:, ::-1] if (g * n[F[:, 0]]).sum() < 0 else F))
    return out


def joined(sets):
    off = np.cumsum([0] + [len(k[0]) for k in sets])
    return tuple(np.concatenate([k[i] for k in sets]) for i in range(3)) + (np.concatenate([k[3] + o for k, o in zip(sets, off)]),)


def braided(P, N, h, tie, toc):
    """Thay the_toc.tied cho tóc hai bím: mỗi nửa đầu chải về bím bên đó; ba bộ cuối là hai bím và chỏm đuôi."""
    import the_toc as T
    path, half = toc['bim']
    rng, sides = np.random.default_rng(8), [TIED(P, N, np.where(P[:, 0] * s > -.002, h, np.minimum(h, -1)), path[0] * [s, 1, 1], {**toc, 'day': toc['day'] * .9, 'hat': 3 + s})[:-3] for s in (1, -1)]
    sets = [joined(pair) for pair in zip(*sides)]
    both = [plait(path * [s, 1, 1], half, rng) for s in (1, -1)]
    ends = []
    for s in (1, -1):
        a, t = np.linspace(0, 2 * np.pi, 7)[:-1, None, None], np.linspace(0, 1, 4)[None, :, None]
        side = np.concatenate([np.cos(a), 0 * a, np.sin(a)], 2)
        ends.append(T.cards(path[-1] * [s, 1, 1] + side * (.004 + .006 * np.sin(t * 2.4)) + t * [0, -.032, .002], T.unit(side + 0 * t), .012, T.O['lon'], rng, cols=2, arch=0, taper=(.6, 1, 1, .5)))
    return sets + [joined([k for b in both for k in b]), joined(ends[:1]), joined(ends[1:])]


TIED = None


def braid_ties(c, cards, *_):
    """Dây thun buộc đầu và cuối mỗi bím"""
    import head as H
    path, half = H.tail_path(c.HAIR)
    for s in (1, -1):
        for k in (0, -1):
            i = max(k % len(path), 1)
            axis = H.unit((path[i] - path[i - 1]) * [s, 1, 1])
            H.ring(cards, path[i] * [s, 1, 1], axis, .0080 if k else .0120, .0036, 2)


SEAM = 5.46, 5.66                                                         # người ở trần: mặt nối với thân ở khoảng cao này của cổ (dm, đầu chuẩn)


def on_neck(part, head, body):
    """Ở trần không có cổ áo che: cắt mép dưới của mặt tại SEAM rồi pha màu da cổ cho liền với thân."""
    from bakelib import interp, raster, ss
    from PIL import Image
    from scipy.spatial import cKDTree
    tree, high = cKDTree(head.P), head.A['ref'][:, 2]
    level = lambda P: high[tree.query(P)[1]]
    for data in (vars(part), part.far):
        data['F'] = data['F'][level(data['P'])[data['F']].max(1) > SEAM[0]]
    near = lambda p, lo, hi: (lambda z, d: (z > lo) & (z < hi) & (d < .02))(level(p.P), tree.query(p.P)[0])

    def skin(p, pick):
        im = np.asarray(p.color.convert('RGB')) / 255.
        at = (np.clip(p.UV[pick] * [1, -1] + [0, 1], 0, .999) * len(im)).astype(int)
        return np.median((im ** 2.2)[at[:, 1], at[:, 0]], 0)
    ratio = skin(body, near(body, SEAM[0] - .25, SEAM[0] + .05)) / skin(part, near(part, SEAM[0], SEAM[1] + .1))
    n = part.color.width
    fid, bar = raster(part.UV, part.F, n, n)
    z = interp(level(part.P)[:, None], part.F, fid, bar)[..., 0]
    w = (ss(SEAM[1] + .16, SEAM[0] + .06, z) * (fid >= 0))[..., None]
    im = (np.asarray(part.color.convert('RGB')) / 255.) ** 2.2 * (1 + (ratio - 1) * w)
    part.color = Image.fromarray(np.uint8(np.clip(im, 0, 1) ** (1 / 2.2) * 255))
    return part


def loose_hair(c, cards, head, tree, rng):
    """Lọn rời trước tai và ở gáy: sợi mảnh, ngả ra trước rồi lượn về phía tai, mỗi sợi cong một kiểu"""
    import body as B, head as H
    a, z = H.cyl(head.A['ref'])
    for ang, high, length, curl in c.HAIR.get('loose', ()):
        for k in range(4 if abs(ang) < 90 else 2):
            i = np.argmin(((a - ang * (1 + .05 * k) - rng.normal(0, 2)) / 60) ** 2 + (z - high + rng.uniform(0, .10)) ** 2)
            t, L = np.linspace(0, 1, 9), min(length, .095) * rng.uniform(.45, .85)
            out = H.unit(head.normals()[i] * [1, 0, 1])
            back = np.array([0, 0, -1.]) * (abs(ang) < 90)
            bend = L * rng.uniform(.22, .42)
            path = head.P[i] + np.outer(t * (1 - .15 * t), [0, -L, 0]) + np.outer(.004 * np.sin(t * 2.6), out) + np.outer(bend * (t ** 2 * 1.3 - .55 * np.sin(t * np.pi * .9)), back)
            path[1:] = B.keep_out(path[1:], tree, .0022)
            for _ in range(5):
                path[1:-1] = .5 * path[1:-1] + .25 * (path[2:] + path[:-2])
            wide = np.array([.5, .9, 1, .9, .8, .6, .45, .25]) * rng.uniform(.00022, .00042)
            cards.ribbon(path, np.tile(H.unit(out + [0, 0, .3]), (9, 1)), wide, rng.choice(H.HAIR_STRIPS), rng, 0, True)


def sheen(image, amount):
    """Vệt bóng vắt ngang các lọn: mỗi sợi bắt sáng ở một khúc hơi khác nhau, chỗ khác giữ nguyên."""
    from PIL import Image
    a = np.asarray(image).astype(float)
    n, strand = len(a), a[..., :3].mean(2)
    along = np.linspace(1, 0, n)[:, None]                                 # ngọn ở hàng trên, gốc ở dưới
    shift = np.random.default_rng(4).normal(0, .05, n)
    shift = np.convolve(np.tile(shift, 3), np.ones(3) / 3, 'same')[n:2 * n][None]
    fine = np.clip(strand / (strand.mean() + 1e-6), .4, 1.8)
    band = np.exp(-((along - .42 - shift) / .11) ** 2) * fine
    a[..., :3] = np.clip(a[..., :3] * (1 + amount * band[..., None]), 0, 255)
    return Image.fromarray(np.uint8(a), 'RGBA')


def visible(data, hidden):
    """Bỏ các thẻ khuất dưới nón"""
    P, F = data['P'], data['F']
    F = F[~hidden(P[F].mean(1))]
    used, f = np.unique(F, return_inverse=True)
    return {k: data[k][used] for k in ('P', 'N', 'UV', 'J', 'W')} | dict(F=f.reshape(-1, 3))


def biggest(data, most=230):
    """Chỉ giữ các thẻ to nhất, cho bản nhìn xa: lông tơ không còn thấy được."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    P, F = data['P'], data['F']
    links = np.concatenate([F[:, :2], F[:, 1:]])
    card = connected_components(coo_matrix((np.ones(len(links)), links.T), shape=(len(P),) * 2), False)[1][F[:, 0]]
    area = np.bincount(card, np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1))
    order = np.argsort(-area)
    keep = order[np.cumsum(np.bincount(card, minlength=len(area))[order]) <= most]
    return visible(dict(data, F=F[np.isin(card, keep)]), lambda p: np.zeros(len(p), bool))


def lean(full):
    """Thẻ 3 đỉnh ngang thành 2: bớt nửa số tam giác để trồng được gấp đôi số lọn."""
    def cards(path, nor, width, boxes, rng, cols=3, arch=.20, **look):
        if cols == 3:
            path, cols, arch = path - nor * (arch * width * .35), 2, 0
        return full(path, nor, width, boxes, rng, cols=cols, arch=arch, **look)
    return cards


def no_fuzz(tied):
    """Bỏ các thẻ lông tơ rời ở chân tóc (bộ 4, 5): tóc con đã nướng trên da, thẻ rời nhìn thành hàng chấm."""
    def sets(*a):
        out = tied(*a)
        return out[:4] + out[-3:]
    return sets


def uneven(line):
    """Thẻ mọc lùi vào chỗ tóc nướng đã dày, thò thụt từng quãng: mép trán là tóc nướng mờ dần, không lộ góc vuông của thẻ"""
    def hair_line(a, z, cfg):
        wave = np.sin(a * .29 + 1) + .7 * np.sin(a * .71 + 2)
        return line(a, z, cfg) - (.085 + .012 * wave) * (np.abs(a) < 75)
    return hair_line


def cards_of(c, head):
    """mane.part, thêm kiểu hai bím mà mane.py chưa có"""
    global TIED
    import head as H, mane, the_toc
    from village import borrow
    if c.HAIR['style'] != 'braids':
        with borrow(the_toc, cards=lean(the_toc.cards), tied=no_fuzz(the_toc.tied)), borrow(H, hair_line=uneven(H.hair_line)):
            return mane.part(c, head)
    path, half = H.tail_path(c.HAIR)
    TIED, look, bim = no_fuzz(the_toc.tied), c.HAIR, [path, half.mean(1) * 1.1]
    c.HAIR = {**look, 'style': 'bun'}                                     # mane.py giữ nguyên ba bộ cuối khi là kiểu búi
    try:
        with borrow(H, hair_line=uneven(H.hair_line)), borrow(the_toc, cards=lean(the_toc.cards), tied=lambda P, N, h, tie, toc: braided(P, N, h, tie, {**toc, 'bim': bim})):
            return mane.part(c, head)
    finally:
        c.HAIR = look


def hair(c, head, hidden, most=2000):
    """-> Part 'toc', không quá most tam giác. hidden: xem headwear.hides()."""
    from bakelib import lin
    for _ in range(6):
        part = cards_of(c, head)
        near = visible(vars(part), hidden)
        if len(near['F']) <= most:
            break
        c.MANE = {**c.MANE, 'day': c.MANE['day'] * max(.5, .95 * most / len(near['F']))}
    for k, v in near.items():
        setattr(part, k, v)
    part.far = biggest(visible(part.far, hidden))
    part.color = sheen(part.color, .6 if max(lin(c.MANE['mau'])) < .1 else .12)
    print('tóc dân làng:', len(part.F), 'tam giác, xa', len(part.far['F']), 'day %.2f' % c.MANE['day'])
    return part


if __name__ == '__main__':
    bake_face.portrait, bake_face.ribbons = portrait, ribbons
    bake_face.main(*sys.argv[1:5])
