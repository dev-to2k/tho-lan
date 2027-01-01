"""Đồ đội đầu của dân làng: nón lá, mũ tai bèo, mũ lưỡi trai, khăn rằn quấn đầu, khăn che mặt, kính gãy gọng buộc chỉ, bút chì gài tai.

Khai trong chars/<id>.py: HEADWEAR = dict(non_la=dict(strap='a8736f'), mask=dict(wide=.60)). Mọi món đo từ cái đầu đã có tóc nên ai đội cũng vừa.
make(c, head) -> {tên: Mesh}; paint(...) cho màu; hides(c, head)(P) cho biết điểm nào bị món đồ che để bỏ thẻ tóc ở đó.
"""
import numpy as np
import accessories as X
import body as B
import garments as G
import head as H
from bakelib import fbm, lin, mix, noise, ss
from body import J_EYE, Mesh, unit
from scipy.ndimage import maximum_filter1d
from scipy.spatial.transform import Rotation

N = 30                                                                     # số múi của món tròn


class Skull:
    """Cái đầu đã có tóc, nhìn theo trục đứng xuyên giữa đầu (trục có thể ngả tilt độ ra trước)."""
    def __init__(s, head, tilt=0.):
        s.tree, s.R = B.bvh(head.P, head.tri()[0]), Rotation.from_euler('x', tilt, degrees=True)
        s.o = np.array([0, J_EYE[1], J_EYE[2] - .088])
        s.P = s.local(head.P[(head.P[:, 1] > J_EYE[1] - .05) & (np.abs(head.P[:, 0]) < .12)])
        s.top = s.P[:, 1].max()

    def local(s, P):
        return s.R.inv().apply(np.asarray(P) - s.o)

    def world(s, P):
        return s.R.apply(np.asarray(P).reshape(-1, 3)).reshape(np.shape(P)) + s.o

    def radius(s, y, th):
        """Bán kính đầu ở độ cao y (so với mắt) theo hướng th (0 là trước mặt)."""
        out = []
        for a, h in zip(th, np.broadcast_to(y, len(th))):
            d = np.array([np.sin(a), 0, np.cos(a)])
            hit = s.tree.ray_cast(s.world(d * .3 + [0, h, 0]).tolist(), s.R.apply(-d).tolist(), .3)[0]
            out.append(.3 if hit is None else np.hypot(*s.local(hit)[[0, 2]]))
        out = np.array(out)
        return np.where(out > .29, np.median(out[out < .29]) if (out < .29).any() else .06, out)


def ring_angles(n=N):
    return np.linspace(0, 2 * np.pi, n, endpoint=False)


def finish(m, out):
    """Gắn vào xương đầu và quay mặt ra phía out."""
    m = X.face_out(m, out)
    f, t = m.tri()
    m = Mesh(m.P, f[:, [0, 1, 2, 2]], t[:, [0, 1, 2, 2]], W=B.head_only(len(m.P)))
    m.pat = m.T.copy()
    return m


def lathe(skull, r, y, sheet=0, inside=False):
    """Mặt tròn xoay: r, y dạng (vòng, múi), tính từ tâm ra. UV trải thành đĩa tròn, xa tâm bằng chiều dài đi trên mặt."""
    n = r.shape[1]
    th = ring_angles(n)
    P = np.stack([r * np.sin(th), y, r * np.cos(th)], -1)
    walk = np.cumsum(np.r_[r[:1].mean(1), np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1)])
    U = walk[:, None, None] * np.stack([np.sin(th), np.cos(th)], -1)[None] + [sheet * 1., 0]
    i, k = (a.ravel() for a in np.meshgrid(np.arange(len(r) - 1), np.arange(n), indexing='ij'))
    Q = np.stack([i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k], 1)
    up = np.array([0, -1. if inside else 1., 0])
    out = np.tile(up * .8, (len(P.reshape(-1, 3)), 1)) + unit(P.reshape(-1, 3) * [1, 0, 1]) * (-.4 if inside else .4)
    return finish(Mesh(skull.world(P).reshape(-1, 3), Q, U.reshape(-1, 2)[Q]), skull.R.apply(out))


# ---------- nón lá ----------
LA_R, LA_H = .205, .165


def non_la(c, cfg, head):
    """Nón tựa lên đỉnh đầu: chóp đặt thấp nhất mà cả đầu vẫn nằm trong nón."""
    s, slope = Skull(head, cfg.get('tilt', 7)), LA_H / LA_R
    apex = (s.P[:, 1] + np.hypot(s.P[:, 0], s.P[:, 2]) * slope).max() + .008
    t = np.array([.012, .12, .45, .75, .985, 1.0, .992])
    drop = np.array([0, .10, .43, .735, .985, 1.02, 1.045]) * LA_H
    wave = .0025 * np.sin(ring_angles() * 3 + 1) * (t ** 3)[:, None]
    top = lathe(s, np.tile((t * LA_R)[:, None], N), apex - drop[:, None] + wave)
    u = np.array([.03, .5, .97])
    under = lathe(s, np.tile((u * LA_R)[:, None], N), np.tile((apex - .006 - u * LA_H)[:, None], N), inside=True)
    out = dict(hat=top, lining=under)
    if 'strap' in cfg:
        out['strap'] = chin_strap(s, apex, slope)
    return out


def chin_strap(s, apex, slope):
    """Quai nón bằng vải: từ hai bên vành trong, dọc trước tai, vòng dưới cằm."""
    a = np.radians(np.linspace(-112, 112, 23))
    c, z = s.o + [0, -.040, .052], []
    for x in a:
        d = np.array([np.sin(x), -np.cos(x), 0])
        hit = s.tree.ray_cast((c + d * .105).tolist(), (-d).tolist(), .105)[0]
        z.append(.06 if hit is None else .105 - np.linalg.norm(np.array(hit) - c - d * .105))
    r = X.mellow(maximum_filter1d(np.array(z), 3)[:, None], 3, False)[:, 0] + .004
    path = c + np.stack([np.sin(a) * r, -np.cos(a) * r, 0 * a], 1)
    for k in (0, -1):                                                      # hai đầu buộc vào nan trong của nón
        high = apex + s.o[1] - .115 * slope - .026
        path[k] = [np.sign(path[k, 0]) * .115, high, path[k, 2]]
    out, w = unit(path - c), .011
    P = np.stack([path + [0, 0, w], path + out * .0015, path - [0, 0, w]])
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    U = np.stack(np.broadcast_arrays(along[None], np.array([0, w, 2 * w])[:, None]), -1)
    return finish(X.grid(P, U), np.tile(out, (3, 1)))


# ---------- mũ vải ----------
def brimmed(c, cfg, head):
    """Mũ tai bèo: chỏm bằng, vành mềm rũ không đều."""
    s, th = Skull(head, cfg.get('tilt', 4)), ring_angles()
    band = cfg.get('band', .050)
    r, high, w = s.radius(band, th) + .005, s.top - band + .010, cfg.get('brim', .050)
    sag = 1 + .12 * np.sin(2 * th + .7) + .14 * np.sin(3 * th + 2)
    rows = [(.02, 0, high), (.55, 0, high - .001), (.88, 0, high - .007), (.97, .002, high - .020), (1, .003, high * .45), (1, .004, .002),
            (1, .004 + w * .5, -.022), (1, .004 + w, -.052), (1, .004 + w - .001, -.0555)]
    R = np.array([r * k + d for k, d, _ in rows])
    Y = np.array([band + h * (sag if h < -.01 else 1) + 0 * th for _, _, h in rows])
    under = lathe(s, np.array([r - .002, r + .004 + w * .5, r + .002 + w]), np.array([band - .002 + 0 * th, band - .026 * sag, band - .0555 * sag]), inside=True)
    return dict(hat=lathe(s, R, Y), lining=under)


def cap(c, cfg, head):
    """Mũ lưỡi trai cũ: chỏm sáu múi, lưỡi cong."""
    s, th = Skull(head, cfg.get('tilt', -3)), ring_angles()
    band = cfg.get('band', .046)
    r, high = s.radius(band, th) + .005, s.top - band + .012
    rows = [(.02, 0, 1.), (.38, 0, .95), (.66, 0, .81), (.86, .001, .56), (.97, .003, .27), (1, .004, 0), (.99, .002, -.02)]
    crown = lathe(s, np.array([r * k + d for k, d, _ in rows]), np.array([band + high * h + 0 * th for _, _, h in rows]))
    a = np.radians(np.linspace(-56, 56, 15))
    rim, edge = np.interp(a % (2 * np.pi), np.r_[th, 2 * np.pi], np.r_[r, r[0]]), np.sqrt(np.clip(np.cos(a * 90 / 56), 0, 1))
    sheets = []
    for low in (0, .003):
        k = np.linspace(0, 1, 4)[:, None]
        q = rim + .002 + k * edge * cfg.get('visor', .072)
        P = np.stack([q * np.sin(a), band + .004 - low - (.026 + .022 * (a / a[-1]) ** 2) * k * edge, q * np.cos(a)], -1)
        m = X.grid(s.world(P), np.stack([P[..., 0] + 2 + 30 * low * 10, P[..., 2]], -1))
        sheets.append(finish(m, np.tile(s.R.apply([0, -1. if low else 1., 0]), (len(m.P), 1))))
    return dict(hat=crown, visor=sheets[0], lining=sheets[1])


# ---------- khăn ----------
def head_cloth(c, cfg, head):
    """Khăn rằn xoắn quấn ngang trán, thắt nút bên trái phía sau, hai đầu buông."""
    s, th = Skull(head, cfg.get('tilt', -8)), ring_angles(36)
    band, w = cfg.get('band', .060), cfg.get('tall', .046)
    r = X.mellow(maximum_filter1d(s.radius(band, th), 3, mode='wrap')[:, None], 2, True)[:, 0]
    v = np.linspace(-1, 1, 7)[:, None]
    fold = .0028 * np.sin(v * 7 + th * 5)
    R = r + .002 + .013 * np.sqrt(np.clip(1 - (v * .97) ** 2, 0, 1)) + fold
    Y = band + v * w / 2 + .0035 * np.sin(th * 4 + 1)
    P = np.stack([R * np.sin(th), Y, R * np.cos(th)], -1)
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[3], axis=0), axis=1))]
    U = np.stack(np.broadcast_arrays(along[None] + v * .03, v * .06), -1)
    out = np.tile(np.stack([np.sin(th), 0 * th, np.cos(th)], 1), (7, 1))
    made = dict(khan=finish(X.grid(s.world(P), U, True), s.R.apply(out)))
    a = np.radians(cfg.get('knot', 150))
    d, k = np.array([np.sin(a), 0, np.cos(a)]), np.linspace(0, 1, 6)
    side = np.cross([0, 1., 0], d)
    o = d * (np.interp(a, th, r) + .012) + [0, band, 0]
    for i, (turn, long) in enumerate(((-.35, .115), (.30, .090))):
        mid = o + np.outer(k, (d * .018 + side * turn * .10)) + np.outer(k ** 1.4, [0, -long, 0]) + np.outer(np.sin(k * 3.1), d * .012)
        wide = np.interp(k, [0, .25, 1], [.008, .020, .030])
        P = np.stack([mid - side * wide[:, None], mid + d * .006, mid + side * wide[:, None]])
        U = np.stack(np.broadcast_arrays(k[None] * long + 3 + i, np.array([-.03, 0, .03])[:, None]), -1)
        made[f'khan_{i}'] = finish(X.grid(s.world(P), U), np.tile(s.R.apply(d), (18, 1)))
    return made


def face_cloth(c, cfg, head):
    """Khăn che mặt chống nắng: phủ từ sống mũi xuống cổ, buộc sau gáy dưới búi tóc."""
    s, th = Skull(head), ring_angles(34)
    a = np.degrees(np.abs((th + np.pi) % (2 * np.pi) - np.pi))
    chin = head.P[np.argmin(np.hypot(head.A['ref'][:, 0], head.A['ref'][:, 2] - 5.62) + 9 * (head.A['ref'][:, 1] < .4)), 1] - s.o[1]
    top = np.interp(a, [0, 14, 35, 62, 85, 110, 150, 180], [-.021, -.026, -.029, -.030, -.060, -.075, -.084, -.086])
    low = np.interp(a, [0, 30, 60, 85, 110, 150, 180], [chin - .050, chin - .036, chin - .012, chin + .004, chin + .004, -.112, -.114])
    k = np.linspace(0, 1, 8)[:, None]
    Y = top + (low - top) * k
    hit = np.array([s.radius(y, th) for y in Y])
    R = [maximum_filter1d(hit[0], 3, mode='wrap')]
    for row in hit[1:]:                                                    # vải treo từ chỗ nhô nhất, không lõm theo cằm
        R.append(np.maximum(maximum_filter1d(row, 3, mode='wrap'), R[-1] - .006))
    R = np.array([X.mellow(x[:, None], 2, True)[:, 0] for x in R])
    R = np.maximum(R, hit) + .0045 + .0030 * k * np.sin(a / 9 + 2 * k) * ss(150, 90, a)
    P = np.stack([R * np.sin(th), Y, R * np.cos(th)], -1)
    along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[2], axis=0), axis=1))]
    U = np.stack(np.broadcast_arrays(along[None], -k * .13), -1)
    out = np.tile(np.stack([np.sin(th), 0 * th, np.cos(th)], 1), (len(k), 1))
    return dict(mask=finish(X.grid(s.world(P), U, True), out))


# ---------- kính ----------
def wire(path, r, sides=4):
    m = H.tube(path, np.full((len(path), 2), r), sides)
    return finish(m, m.normals())


def glasses(c, cfg, head):
    """Kính lão: hai vòng gọng, cầu quấn chỉ, càng trái còn, càng phải gãy thay bằng sợi chỉ vòng qua tai."""
    tree = B.bvh(head.P, head.tri()[0])
    t, parts = np.linspace(0, 2 * np.pi, 15), []
    front = lambda q: (lambda hit: -9. if hit is None else hit[2])(tree.ray_cast([q[0], q[1], .5], (0, 0, -1), 1.)[0])
    shape = np.stack([np.sign(np.cos(t)) * np.abs(np.cos(t)) ** .7 * .0235, np.sign(np.sin(t)) * np.abs(np.sin(t)) ** .8 * .0175], 1)
    rims = [np.c_[J_EYE[0] * s + shape[:, 0] * s, J_EYE[1] - .006 + shape[:, 1], 0 * t] for s in (1, -1)]
    z = max(front(q) for r in rims for q in r if abs(q[0]) < J_EYE[0] + .012) + .0025
    for r in rims:
        r[:, 2] = z - .9 * np.maximum(np.abs(r[:, 0]) - .035, 0) ** 1.3
        parts.append(wire(r, .0017))
    x0 = J_EYE[0] - .0235
    k = np.linspace(-1, 1, 5)
    parts.append(wire(np.stack([k * x0, J_EYE[1] + .001 + .004 * (1 - k ** 2), 0 * k + z + .0015], 1), .0022))
    ear = np.array([.078, J_EYE[1] - .002, J_EYE[2] - .088])
    side = lambda y, zz: (lambda hit: .07 if hit is None else hit[0])(tree.ray_cast([.2, y, zz], (-1, 0, 0), .2)[0])
    hinge = np.array([J_EYE[0] + .0235, J_EYE[1] + .004, z - .9 * .0245 ** 1.3])
    u = np.linspace(0, 1, 6)[:, None]
    arm = hinge + (ear - hinge) * u
    arm[1:, 0] = [max(x, side(y, zz) + .0025) for x, y, zz in arm[1:]]
    parts.append(wire(np.concatenate([arm, arm[-1:] + [0, -.016, -.010]]), .0016))
    cord = arm * [-1, 1, 1] - np.sin(u * np.pi) * [0, .004, 0]
    threads = [wire(np.concatenate([cord, cord[-1:] + [0, -.020, -.006]]), .0008, 3)]
    for o in (hinge * [-1, 1, 1], np.array([0, J_EYE[1] + .005, z + .0015])):        # hai chỗ quấn chỉ
        threads.append(wire(o + np.array([[-.004, 0, 0], [0, 0, 0], [.004, 0, 0]]), .0030, 5))
    return dict(glasses=join(parts), thread=join(threads))


def join(ms):
    """Gộp các ống; mỗi ống một chỗ riêng trên UV."""
    for i, m in enumerate(ms):
        m.T = m.T + [i * 1., 0]
    m = X.join(*ms)
    m.pat = m.T.copy()
    return m


def pencil(c, cfg, head):
    """Bút chì thợ mộc gài trên vành tai trái: thân sáu cạnh, đầu gọt nhọn chĩa ra trước."""
    a = np.radians(np.arange(7) * 60)
    mid = np.array([.0, .012, -.010]) + [0, J_EYE[1], J_EYE[2] - .088]
    side = head.P[(np.abs(head.P - mid)[:, 1:] < .012).all(1)][:, 0].max() + .004
    rows = np.array([(-.085, .0036), (-.085, .0038), (.055, .0038), (.072, .0006)])
    along, up = unit(np.array([.10, -.16, 1.])), unit(np.array([0, 1., .16]))
    out = np.cross(up, along)
    P = np.array([mid * [0, 1, 1] + [side, 0, 0] + along * z + r * (np.cos(a)[:, None] * up + np.sin(a)[:, None] * out) for z, r in rows])
    m = X.grid(P, np.stack(np.broadcast_arrays(rows[:, :1], a[None] * .004), -1))
    return dict(pencil=finish(m, (P - P.mean(1, keepdims=True)).reshape(-1, 3)))


KINDS = dict(but_chi=pencil, non_la=non_la, tai_beo=brimmed, luoi_trai=cap, khan_dau=head_cloth, mask=face_cloth, glasses=glasses)


def make(c, head):
    return {name: m for k, cfg in getattr(c, 'HEADWEAR', {}).items() for name, m in KINDS[k](c, cfg, head).items()}


def hides(c, head):
    """-> hàm P -> True ở chỗ tóc nằm dưới nón mũ."""
    worn = [cfg.get('band', .045) for k, cfg in getattr(c, 'HEADWEAR', {}).items() if k in ('non_la', 'tai_beo', 'luoi_trai')]
    return lambda P: P[:, 1] > J_EYE[1] + min(worn) if worn else np.zeros(len(P), bool)


# ---------- màu ----------
def paint(name, c, m, p, n, at, ao):
    u, _ = G.on_pattern(m, p, at['tri'])
    worn = c.HEADWEAR
    if name in ('glasses', 'thread'):
        col = lin(worn['glasses']['color' if name == 'glasses' else 'thread'])
        return np.tile(col, (len(p), 1)) * (.7 + .5 * fbm(p * 200, 2, 5))[:, None], np.full(len(p), .35 if name == 'glasses' else .9), 0 * ao
    if name == 'pencil':
        wood, lead = ss(.054, .056, u[:, 0]), ss(.066, .068, u[:, 0])
        return mix(mix(np.tile(lin(worn['but_chi'].get('color', 'a8452e')), (len(p), 1)), lin('c9a673'), wood), lin('2a2826'), lead), .5 + 0 * ao, 0 * ao
    if name.startswith('khan') or name == 'mask':
        return checks(worn['mask'] if name == 'mask' else worn['khan_dau'], u, p, n, at, ao)
    if name == 'strap':
        return G.fabric(dict(color=worn['non_la']['strap'], fade=.6, thread=.0014), p, u, n, ao, 61)[:3]
    if 'non_la' in worn:
        return paint_leaf(name, u, p, n, ao)
    return paint_hat(name, worn.get('tai_beo') or worn['luoi_trai'], 'luoi_trai' in worn, u, p, n, ao)


def checks(cfg, u, p, n, at, ao):
    """Ô khăn rằn dùng chung cách vẽ với khăn quàng cổ."""
    from types import SimpleNamespace
    proxy = SimpleNamespace(WEAR=dict(scarf=dict(wide=9., check=cfg.get('check', .0105))))
    return X.paint_scarf(proxy, u, 0 * ao, p, n, dict(at, end=np.ones((len(p), 1))), ao)


def paint_leaf(name, u, p, n, ao):
    """Lá nón khâu theo mười sáu vành nan: lá khô vàng mốc, chóp và mép sẫm, vết ố mưa."""
    r, a = np.hypot(*u.T), np.arctan2(u[:, 0], u[:, 1])
    leaf = a / (2 * np.pi) * 34 + .15 * np.sin(r * 40)
    edge, tone = np.abs(leaf - np.round(leaf)), noise(np.stack([np.floor(leaf + .5) % 34 * 1.7, 0 * a, 0 * a], 1), 3)
    vein = noise(np.stack([leaf * 26, r * 9, 0 * a], 1), 5)
    hoop = (r / .0155) % 1
    ridge, thread = G.line(hoop - .5, .16), G.line(hoop - .5, .05) * ss(.3, .6, np.abs((a * r / .011) % 1 - .5) * 2)
    big = fbm(p * 14, 4, 7)
    base = mix(lin('b79f68'), lin('d3c292'), np.clip(tone * .8 + vein * .35, 0, 1)) if name == 'hat' else mix(lin('8d7443'), lin('a98f5c'), vein)
    col = base * (.55 + .5 * ao)[:, None] * (1 - .30 * ss(.06, 0, edge))[:, None] * (1 - .12 * ridge)[:, None]
    col = mix(col, lin('6b5836'), ss(.55, .78, big) * .45)
    col = mix(col, lin('5d4a2c'), np.clip(ss(.035, .012, r) + ss(.255, .262, r), 0, 1) * .7)
    return mix(col, lin('e4dcc0'), thread * .5), .62 - .10 * vein, ridge * (1.0 if name == 'hat' else 1.8) + vein * .25 - ss(.08, 0, edge) * .5


def paint_hat(name, cfg, capped, u, p, n, ao):
    """Mũ vải phơi nắng nhiều năm: bạc ở đỉnh, vành có đường chỉ, vòng mồ hôi quanh chỏm."""
    r = np.hypot(*(u - np.round(u * [1, 0])).T)
    col, rough, h, big, mid = G.fabric(dict(dict(fade=.9, thread=.0019, relief=.25), **cfg), p, u, n, ao, 71)
    if name == 'hat':
        y = p[:, 1] - J_EYE[1] - cfg.get('band', .048)
        sweat = G.line(y - .012 - .010 * big, .010)
        col = mix(col, col * [.62, .56, .46], sweat * .6)
        if capped:
            a = np.arctan2(u[:, 0], u[:, 1]) / (2 * np.pi) * 6
            d = np.abs(a - np.round(a)) * 2 * np.pi / 6 * r
            col, h = col * (1 - .35 * G.line(d, .0012))[:, None], h - G.line(d, .0014) * 1.1 + G.line(d - .004, .002) * .5
            col = mix(col, lin(cfg['color']) * .6, ss(.010, .008, r))
        else:
            rows = (y < .002) * G.line(((r / .0075) % 1 - .5) * .0075, .0007) * ss(.3, .6, np.abs((np.arctan2(*u.T) * r / .004) % 1 - .5) * 2)
            col, h = col * (1 - .18 * rows)[:, None], h - rows * .6 - 1.2 * G.line(y, .0016)
    return (col if name != 'lining' else col * .75), rough, h
