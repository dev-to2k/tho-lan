"""Đồ lặn khô của Bảy: node 'suit_dry'. Vải ba lớp dày đen cam, khoá kéo chéo ngực, van bơm ở ngực, van xả ở tay trái,
cổ và cổ tay cao su, găng dày và ủng liền. Mặc thay 'suit'; bên trong tắt skin, hands, shorts, gloves như khi mặc 'suit'.
"""
from dataclasses import replace
import numpy as np, bpy
from PIL import Image
import body as B
import gear as G
import skeleton as S
import suit
from bakelib import fbm, img, lin, mix, noise, ss

J, unit, lerp = B.J, B.unit, B.lerp
NECK, WRIST, ORANGE = suit.NECK, suit.WRIST, 'd2581a'
SHAFT = -.845                    # miệng ủng
METAL = 10.                      # paint cộng số này vào độ nhám ở chỗ là kim loại, build() tách ra
ZIP = np.array([.082, .482]), np.array([-.118, .118])


def weight_of(W, *names):
    return W[:, [S.NAMES.index(n) for n in names]].sum(1)


def limb_rest(P, joints, w, along, wide):
    """Hình nghỉ của một khúc tay, chân: dài hơn và rộng hơn để vải dồn nếp."""
    a, b, c = joints
    u = (P - a) @ (b - a) / ((b - a) @ (b - a))
    v = (P - b) @ (c - b) / ((c - b) @ (c - b))
    x = np.where(v > 0, 1 + v, np.minimum(u, 1))[:, None]
    axis = np.where(x < 1, a + (b - a) * x, b + (c - b) * (x - 1))
    far = np.where(x < 1, a + (b - a) * x * along, a + (b - a) * along + (c - b) * (x - 1) * along)
    return w[:, None] * (far + (P - axis) * wide)


def strap_lane(P):
    """1 ở dải ngực, vai, lưng có dây đeo bình đi qua."""
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    chest = ss(.168, .150, x) * ss(.040, .062, x) * ss(.27, .33, y)             # giữa ngực để vải phồng ra giữa hai quai
    return np.maximum.reduce([chest, ss(.168, .150, x) * ss(.44, .48, y), ss(.140, .115, x) * ss(-.02, -.05, z) * ss(.11, .15, y)])


def cinch(y):
    """1 ở dải thắt lưng, chỗ đai treo đồ siết vải."""
    return ss(.024, .034, y) * ss(.090, .078, y)


def air(P, out, on_arm, t):
    """Độ dày lớp khí dưới vải (m): phồng ở bụng dưới, mông, đùi, bắp chân; thắt nhẹ ở đai, gối, cổ ủng."""
    y = P[:, 1]
    leg = np.interp(y, [SHAFT + .03, -.74, -.60, -.46, -.38, -.20, -.02, .012, .034, .078, .10, .14, .18, .30, .36, .42], [.004, .019, .028, .016, .024, .040, .033, .024, .007, .007, .020, .021, .016, .014, .013, .009])
    leg = leg * (1 - .60 * ss(.0, .7, -out[:, 0] * np.sign(P[:, 0])) * ss(.03, -.03, y))    # mặt trong đùi mỏng, hai ống không dính nhau
    arm = np.interp(t, [.15, .45, .85, 1.02, 1.25, 1.62, 1.75], [.006, .015, .016, .011, .016, .014, .004])
    lump = .80 + .40 * fbm(P * 9, 2, 441)
    return lerp(leg, arm, ss(.3, .8, on_arm)) * lump * (1 - strap_lane(P))


def big_folds(P, t, at, width, freq, seed):
    """Nếp to và ít: mỗi nếp chạy gần nửa vòng quanh ống vải, đỉnh tròn, rãnh sâu. 0..1"""
    warp = fbm(P * 7, 2, seed) * 2.4
    ridge = .5 + .5 * np.cos((t * freq + warp) * 2 * np.pi)
    return np.exp(-((t - at) / width) ** 2) * ridge ** 1.6 * ss(.30, .55, fbm(P * 9, 2, seed + 3))


def make_shell(body_tree, near):
    c = B.CEN
    t = np.where(c[:, 0] > 0, B.arm_t(c, 'l'), B.arm_t(c, 'r'))
    keep = ((c - NECK[0]) @ NECK[1] < 0) & (c[:, 1] > SHAFT - .035) & ~((B.ON_ARM > .9) & (t > WRIST + .02)) & (B.W_HEAD[B.BF].mean(1) < .5)
    m = B.region(keep)
    B.snap(m, [NECK, (np.array([0, SHAFT - .030, 0]), np.array([0, 1., 0]))] + [(J['forearm_' + s] + (J['hand_' + s] - J['forearm_' + s]) * (WRIST - 1), unit(J['hand_' + s] - J['forearm_' + s])) for s in 'lr'])
    m.A['limb'] = m.smooth(m.A['arm'].max(1), 14)
    # lớp vải phồng đều, cơ bắp mờ đi; bó ở cổ, cổ tay, thắt lưng, ủng
    border = m.border()
    y = m.P[:, 1]
    t = np.where(m.P[:, 0] > 0, B.arm_t(m.P, 'l'), B.arm_t(m.P, 'r'))
    edge, neck = m.distance(border), (np.abs(m.P[:, 0]) < .15) & (y > .3)
    loft = .0100 - np.where(neck, .003, .0065) * ss(.03, .0, edge) - .003 * np.exp(-((y - .055) / .03) ** 2) * (m.A['limb'] < .5)
    limbs = np.maximum(m.A['limb'], ss(-.02, -.14, y)) * ss(.02, .09, edge)
    loft = loft + .0055 * limbs * (1 - strap_lane(m.P)) - .0035 * strap_lane(m.P) * ss(.02, .05, edge)                                                # tay, ống quần rộng hơn thân
    loft = np.maximum(loft, .8 * air(m.P, m.normals(), m.A['limb'], t) * ss(.02, .09, edge))
    P = m.smooth(m.P, 10, border) + unit(m.smooth(m.normals(), 6)) * loft[:, None]
    for _ in range(3):
        P = B.keep_out(m.smooth(P, 4, border), body_tree, loft * .85)
    m.P = P
    # đường trải UV lấy theo lưới phẳng này
    B.unwrap(m, suit.cuts(m))
    hi = B.subdivide(m, 1)
    P, W = hi.P.copy(), hi.A['W']
    wl = {s: np.clip(weight_of(W, *(f'{b}_{s}' for b in ('upperarm', 'forearm', 'hand', 'fingers'))), 0, 1) for s in 'lr'}
    wg = {s: np.clip(weight_of(W, f'thigh_{s}', f'shin_{s}', f'foot_{s}'), 0, 1) for s in 'lr'}
    rest = (1 - sum(wl.values()) - sum(wg.values())).clip(0, 1)[:, None] * ((P - [0, .3, .03]) * [1.20, 1.11, 1.20] + [0, .3, .03])
    for s in 'lr':
        rest += limb_rest(P, [J[f'{b}_{s}'] for b in ('upperarm', 'forearm', 'hand')], wl[s], 1.17, 1.34)
        rest += limb_rest(P, [J[f'{b}_{s}'] for b in ('thigh', 'shin', 'foot')], wg[s], 1.17, 1.42)
    t = np.where(P[:, 0] > 0, B.arm_t(P, 'l'), B.arm_t(P, 'r'))
    hi.A['edge'] = hi.distance(hi.border())
    on_arm = np.maximum(wl['l'], wl['r'])
    belt = np.exp(-((P[:, 1] - .055) / .012) ** 2) * (on_arm < .5)
    pin = np.maximum.reduce([ss(.030, .012, hi.A['edge']), ss(SHAFT + .035, SHAFT + .005, P[:, 1]), ss(1.68, 1.78, t) * (on_arm > .9), .6 * belt])
    hi.A['P0'] = P.copy()
    print('mô phỏng vải,', len(P), 'đỉnh', flush=True)
    hi.P = B.cloth(hi, rest, pin, [near], steps=36, gravity=-.1, bend=.9)
    move = hi.P - P                                                          # vải xê dịch tối đa cỡ 25 mm, không tuột qua cổ tay, cổ ủng
    hi.P = P + move / np.sqrt(1 + (move ** 2).sum(1, keepdims=True) / .034 ** 2)
    hi.P = lerp(hi.P, P, ss(.6, 1., pin)[:, None])
    # dây đeo bình đi trên ngực và vai: vải chỗ đó bị ép còn 8,5 mm
    near_p, out = (np.array(a) for a in zip(*(body_tree.find_nearest(p)[:2] for p in hi.P.tolist())))
    d = ((hi.P - near_p) * out).sum(1)
    trunk = np.maximum(ss(.85, .25, on_arm) * ss(.10, .16, P[:, 1]), strap_lane(P))
    cap = lerp(lerp(lerp(.050, .029, ss(.5, .9, on_arm)), .030, trunk), .0085, strap_lane(P))
    cap = np.where((on_arm < .5) & (P[:, 1] > .1), np.minimum(cap, lerp(.030, .0165, ss(.12, .17, P[:, 1]))), cap)    # dưới quai bên sườn
    cap = lerp(cap, .0085, cinch(P[:, 1]) * (on_arm < .5))
    wrist = np.maximum(ss(1.66, 1.80, t) * (on_arm > .9), ss(SHAFT + .045, SHAFT, P[:, 1]))   # cổ tay áo ép mỏng và ống quần để lọt trong găng, ủng
    cap = lerp(cap, .0035, wrist)
    low = np.minimum(np.where((np.abs(P[:, 0]) < .15) & (P[:, 1] > .3), .0062, .0025 + .004 * ss(.0, .03, hi.A['edge'])), cap)
    low = np.maximum(low, np.minimum(air(P, out, on_arm, t) * ss(.01, .05, hi.A['edge']), cap))
    push = out * (np.clip(d, low, cap) - d)[:, None]
    hi.P = hi.P + .5 * push + .5 * hi.smooth(push, 5)
    hi.P = hi.smooth(hi.P, 2, hi.border(), .5)
    fine = B.subdivide(hi, 1)
    fine.P = B.smooth_border(fine, 6)
    fine.P = fine.P + unit(fine.smooth(fine.normals(), 3)) * (fine.smooth(creases(fine), 1) * .001)[:, None]
    fine.A['limb'] = fine.smooth(fine.A['limb'], 80)
    return fine


def creases(m):
    """Nếp gãy nhỏ ở khuỷu, nách, gối, bẹn, eo, cổ ủng (mm): mô phỏng chỉ cho nếp lớn."""
    P, W = m.A['P0'], m.A['W']
    h = np.zeros(len(P))
    for k, s in enumerate('lr'):
        arm, leg = weight_of(W, f'upperarm_{s}', f'forearm_{s}'), weight_of(W, f'thigh_{s}', f'shin_{s}', f'foot_{s}')
        ta = B.arm_t(P, s)
        tl = np.where(P[:, 1] > J['shin_' + s][1], suit.axis_t(P, J['thigh_' + s], J['shin_' + s]), 1 + suit.axis_t(P, J['shin_' + s], J['foot_' + s]))
        h += ss(.4, .8, arm) * sum(a * big_folds(P, ta, at, w, f, seed + k) for a, at, w, f, seed in ((13., 1.02, .26, 5.5, 411), (8., .26, .15, 5, 415), (7., 1.58, .12, 7, 419)))
        h += ss(.4, .8, leg) * sum(a * big_folds(P, tl, at, w, f, seed + k) for a, at, w, f, seed in ((16., 1.04, .20, 7, 423), (13., .14, .15, 6, 427), (12., 1.70, .15, 7.5, 431)))
    trunk = (m.A['limb'] < .5) * ss(.10, .04, np.abs(P[:, 1] - .09))
    return h * (1 - cinch(P[:, 1]) * (m.A['limb'] < .5)) + 10. * trunk * (1 - cinch(P[:, 1])) * big_folds(P, P[:, 1], .09, .07, 11, 435)


def foot_points():
    """Mẫu dày trên da bàn chân trái, tính theo trục bàn chân: ngang, cao, dọc."""
    f = B.BF[(weight_of(S.skin_weights(), 'foot_l', 'shin_l')[B.BF].mean(1) > .5) & (B.CEN[:, 1] < -.76)]
    u, v = (a.ravel()[:, None, None] for a in np.meshgrid(np.linspace(0, 1, 7), np.linspace(0, 1, 7)))
    a, b, c, e = (B.BP[f[:, k]][None] for k in range(4))
    p = ((a * (1 - u) + b * u) * (1 - v) + (e * (1 - u) + c * u) * v).reshape(-1, 3)
    d = S.FIN_DIR['l']
    fwd = unit(np.array([d[0], 0, d[2]]))
    side, base = np.array([fwd[2], 0, -fwd[0]]), J['foot_l'] * [1, 0, 1]
    return np.stack([(p - base) @ side, p[:, 1], (p - base) @ fwd], -1), side, fwd, base


def make_boot():
    """Ủng trái: lát cắt ngang ống chân, xoay quanh cổ chân rồi chạy thẳng tới mũi; mỗi lát là bao lồi nên ngón chân chập lại."""
    q, side, fwd, base = foot_points()
    sides = 18
    a = np.linspace(-np.pi / 2, 1.5 * np.pi, sides, endpoint=False)
    sole, toe = q[:, 1].min(), q[:, 2].max()
    pivot = np.array([sole + .088, .078])                                     # cao, dọc: ngay trên nếp cổ chân
    cuts = [(np.array([y, pivot[1]]), np.array([0, -1.]), off) for y, off in ((SHAFT + .004, .0065), (SHAFT + .0045, .0100), (SHAFT - .007, .0100), (SHAFT - .009, .0068), (SHAFT - .034, .0060))]
    cuts += [(pivot, np.array([-np.sin(k), -np.cos(k)]), .0032) for k in np.radians([8, 22, 35, 46, 57, 72, 90])]
    cuts += [(np.array([pivot[0], z]), np.array([-1., 0]), .0032) for z in np.linspace(pivot[1] + .024, toe - .016, 4)]
    rows, R, C, axes = [], [], [], []
    for p0, d, off in cuts:
        d = np.array([0, -1.]) if (d == [0, -1.]).all() else d
        n = np.array([-d[1], d[0]])
        rel = q[:, 1:] - p0
        r = rel @ d
        on = (np.abs(rel @ n) < .005) & (r > -.045)
        s = np.stack([q[on, 0], -r[on]], 1)
        c = (s.min(0) + s.max(0)) / 2
        R.append(G.hull_radius(s, c, a) + off)
        C.append(c)
        axes.append((p0, d))
    R = np.array(R)
    for r, c, (p0, d) in zip(R, C, axes):
        x, up = c[0] + r * np.cos(a), c[1] + r * np.sin(a)
        yz = p0 - up[:, None] * d
        rows.append(base + x[:, None] * side + yz[:, :1] * [0, 1, 0] + yz[:, 1:] * fwd)
    last, mid = rows[-1], rows[-1].mean(0) - [0, .010, 0]
    for k, z in ((.93, .010), (.74, .0165), (.40, .0195), (0, .020)):
        rows.append(mid + (last - mid) * k + fwd * z)
    return G.Patch(G.close(np.array(rows)), None, lambda p: G.skin_near(p, ('shin_l', 'foot_l')), density=1.)


def make_glove(side):
    """Găng khô dày: lưới găng của body.py nới thêm, ngón mập, cổ găng trùm lên vòng khoá."""
    g = B.make_glove(side)
    t = B.arm_t(g.P, side)
    g.P = g.smooth(g.P, 2, g.border(), .5) + g.normals() * (.0032 + .003 * ss(2.0, 1.86, t))[:, None]
    g = B.subdivide(g, 1)
    g.A['edge'] = g.distance(g.border())
    return g


def make_seal():
    """Cổ cao su ôm sát da, thò lên khỏi cổ áo."""
    d = (B.CEN - NECK[0]) @ NECK[1]
    m = B.region((d > -.030) & (d < .030) & (np.abs(B.CEN[:, 0]) < .12))
    B.snap(m, [(NECK[0] + NECK[1] * k, NECK[1]) for k in (-.030, .030)])
    m.P = B.smooth_border(m, 6) + unit(m.smooth(m.normals(), 4)) * .0042
    m = B.subdivide(m, 1)
    m.A['edge'] = m.distance(m.border())
    return m


# ---------- món cứng gắn trên áo ----------
def solid(patch, W=None):
    """Mảnh của gear.py -> lưới của body.py, trọng số một giá trị hoặc theo đỉnh."""
    P, F = patch.P.reshape(-1, 3), patch.F
    uv = np.stack(np.meshgrid(patch.u, patch.v), -1).reshape(-1, 2)
    Q = F[:, [0, 1, 2, 2]]
    N = patch.N.reshape(-1, 3)
    W = patch.W.reshape(-1, len(S.NAMES)) if W is None else W
    m = B.Mesh(P, Q, (uv * patch.size)[Q], W=np.broadcast_to(W, (len(P), len(S.NAMES))).copy(), uv=uv)
    m.normals = lambda: N
    return m


def on_surface(m, point, look):
    """Điểm trên áo nhìn từ hướng look qua point -> chỗ chạm, hướng ra, trọng số quanh đó"""
    f = m.tri()[0]
    loc, _, _, _ = B.bvh(m.P, f).ray_cast((np.array(point) + unit(np.array(look, float)) * .3).tolist(), (-unit(np.array(look, float))).tolist())
    loc = np.array(loc)
    near = np.linalg.norm(m.P - loc, axis=1) < .022
    n = unit(m.normals()[near].mean(0))
    top = ((m.P[near] - loc) @ n).max()
    return loc + n * top * .6, n, m.A['W'][near].mean(0)


def knob(m, point, look, prof, sides=14):
    p, n, w = on_surface(m, point, look)
    return solid(G.tube([p + n * h for h, _ in prof], np.array([r for _, r in prof]), None, lambda q: np.zeros((*q.shape[:-1], 1)), sides=sides, caps=False), w), p, n, w


def wrist_ring(glove, side, at, r):
    """Vòng khoá găng: ống tròn quanh cổ tay."""
    a, b = J['forearm_' + side], J['hand_' + side]
    axis, c = unit(b - a), a + (b - a) * (at - 1)
    x = unit(np.cross(axis, [0, 1., 0]))
    y = np.cross(axis, x)
    q = glove.P[np.abs((glove.P - c) @ axis) < .006] - c
    ang = np.linspace(0, 2 * np.pi, 19)
    rad = G.hull_radius(np.stack([q @ x, q @ y], 1), np.zeros(2), ang) + r * .45
    path = c + rad[:, None] * (np.cos(ang)[:, None] * x + np.sin(ang)[:, None] * y)
    w = np.zeros(len(S.NAMES))
    w[S.NAMES.index('forearm_' + side)] = 1
    sec = np.linspace(0, 2 * np.pi, 7)
    out = unit(path - c)
    P = path[None] + r * (np.cos(sec)[:, None, None] * out + 1.7 * np.sin(sec)[:, None, None] * axis)
    return solid(G.Patch(P, None, lambda q: np.zeros((*q.shape[:-1], 1)), outward=P - path[None]), w)


def collar_ring(m):
    """Viền cổ bằng neoprene, che mép vải."""
    b = m.P[m.border() & (np.abs(m.P[:, 0]) < .2) & (m.P[:, 1] > .3)]
    c = b.mean(0)
    a = np.linspace(0, 2 * np.pi, 23)
    turn = lambda t: (t + np.pi) % (2 * np.pi) - np.pi
    w = np.exp(-(turn(np.arctan2(b[:, 2] - c[2], b[:, 0] - c[0])[None] - a[:, None]) / .14) ** 2)
    path = (w / w.sum(1, keepdims=True)) @ b
    path[-1] = path[0]
    out = unit((path - c) * [1, 0, 1])
    sec = np.linspace(0, 2 * np.pi, 7)
    P = path[None] + .0052 * np.cos(sec)[:, None, None] * out + .0095 * np.sin(sec)[:, None, None] * NECK[1] - NECK[1] * .003
    k = np.linalg.norm(m.P[None] - path[:, None], axis=2).argmin(1)
    W = np.broadcast_to(m.A['W'][k], (len(sec), len(a), len(S.NAMES)))
    return solid(G.Patch(P, None, lambda q: W, outward=P - path[None]))


def zip_xy(P):
    """-> khoảng lệch ngang và vị trí dọc (0..1) so với khoá kéo, tính trên mặt trước"""
    d = ZIP[1] - ZIP[0]
    L = np.linalg.norm(d)
    q = P[:, :2] - ZIP[0]
    return (q @ np.array([-d[1], d[0]])) / L, q @ d / L / L, L


def details(shell, gloves):
    out = {}
    out['chest'], *_ = knob(shell, (-.052, .392, .2), (0, 0, 1), [(-.006, .024), (.004, .025), (.0065, .0235), (.007, .0165), (.014, .0160), (.0155, .0145), (.0157, 0)])
    arm = J['upperarm_l'] + (J['forearm_l'] - J['upperarm_l']) * .50
    out['arm'], *_ = knob(shell, arm, (.55, .75, .35), [(-.006, .029), (.004, .030), (.0065, .0285), (.007, .0245), (.0165, .0235), (.0185, .021), (.0188, 0)])
    # đầu khoá và dây kéo
    low = ZIP[1]
    p, n, w = on_surface(shell, (low[0], low[1], .2), (0, 0, 1))
    d = unit(np.array([*(ZIP[1] - ZIP[0]), 0.]))
    d = unit(d - n * (d @ n))
    none = lambda q: np.zeros((*q.shape[:-1], 1))
    out['slider'] = solid(G.box(p + n * .006, [d, np.cross(n, d), n], (.017, .0095, .0045), None, none, small=True), w)
    out['pull'] = solid(G.box(p + n * .006 + d * .034, [d, np.cross(n, d), n], (.019, .0065, .0030), None, none, small=True), w)
    for s, g in zip('lr', gloves):
        out['ring_' + s] = wrist_ring(g, s, 1.855, .0058)
    out['collar'] = collar_ring(shell)
    boot = make_boot()
    out['boot_l'], out['boot_r'] = solid(boot), solid(boot.mirrored())
    return out


# ---------- màu ----------
def paint_shell(p, n, at):
    q = at['P0']
    ao, mid, fine = at['ao'][:, 0], fbm(q * 40, 4, 352), fbm(q * 520, 2, 353)
    x, y, arm = np.abs(q[:, 0]), q[:, 1], at['limb'][:, 0]
    ty = np.where(q[:, 0] > 0, B.arm_t(q, 'l'), B.arm_t(q, 'r'))
    weave = (np.sin((q[:, 0] + q[:, 1]) * 2600) * np.sin((q[:, 1] - q[:, 0] + q[:, 2]) * 2600))
    c = mix(lin('24282c'), lin('343a3f'), ss(.3, .75, fbm(q * 8, 3, 351)))
    # cầu vai và bắp tay cam; sọc cam ngoài ống chân
    yoke = np.where(arm > .5, (1.02 - ty) * .28, y - np.interp(x, [0, .09, .2], [.445, .405, .345]))
    axis_z = np.interp(y, [J['foot_l'][1], J['shin_l'][1], J['thigh_l'][1]], [J['foot_l'][2], J['shin_l'][2], J['thigh_l'][2]])
    axis_x = np.interp(y, [J['foot_l'][1], J['shin_l'][1], J['thigh_l'][1]], [J['foot_l'][0], J['shin_l'][0], J['thigh_l'][0]])
    dx, dz = x - axis_x, q[:, 2] - axis_z
    stripe = np.minimum(.013 - np.hypot(dx, dz) * np.abs(np.arctan2(dz, dx) - .66), np.minimum(y - SHAFT - .006, -.11 - y))
    d = np.where(arm > .5, yoke, np.maximum(yoke, stripe))
    orange = ss(-.0012, .0012, d)
    c = mix(c, mix(lin(ORANGE), lin('e8762e'), mid * .6), orange)
    tape = ss(.0075, .0065, np.abs(d))                                       # băng dán đường may
    c = mix(c, lin('15181a'), tape)
    h = .10 * weave + (mid - .5) * .5 + tape * .7
    stitch = np.exp(-((np.abs(d) - .0095) / .0009) ** 2) * (np.sin((q[:, 0] + q[:, 1] + q[:, 2]) * 1900) > -.2)
    c = mix(c, lin('9aa1a3'), stitch * .5)
    rough = .62 + .10 * mid - .04 * orange
    for s in 'lr':                                                            # miếng gối cao su đúc ô
        k = J['shin_' + s]
        u, v = (q[:, 0] - k[0]) / .047, (y - k[1] + .005) / .088
        r = (np.abs(u) ** 4 + np.abs(v) ** 4) ** .25
        pad = ss(1.02, .98, r) * (n[:, 2] > .1)
        groove = np.maximum(np.exp(-((np.abs(v * 4) % 1 - .5) / .09) ** 2), np.exp(-((r - .90) / .03) ** 2))
        c, rough = mix(c, lin('1b1f21') * (1.15 - .5 * groove)[:, None], pad), lerp(rough, .58, pad)
        h = h * (1 - pad) + pad * (1.9 - 1.1 * groove)
    # khoá kéo: nắp cao su, hai đường chỉ, răng đồng
    off, v, L = zip_xy(p)
    front = (n[:, 2] > .1) * (arm < .5)
    length = np.minimum(v + .03, 1.05 - v) * L
    flap = ss(-.001, .001, np.minimum(.021 - np.abs(off), length)) * front
    teeth = ss(.0052, .0044, np.abs(off)) * ss(.0, .004, length - .012) * front
    bite = .5 + .5 * np.sign(np.sin(v * L * 1500) * np.sign(off))
    c = mix(c, lin('15181a'), flap)
    c = mix(c, lin('9aa1a3'), flap * np.exp(-((np.abs(off) - .0165) / .0008) ** 2) * (np.sin(v * L * 1900) > -.2) * .6)
    c = mix(c, lin('c9a25a') * (.35 + .75 * bite)[:, None], teeth)
    h = h * (1 - flap) + flap * (1.6 - 1.0 * np.exp(-((np.abs(off) - .0165) / .0012) ** 2)) + teeth * (.5 * bite - .2)
    rough = lerp(lerp(rough, .55, flap), .32, teeth)
    cuff = ss(.017, .015, at['edge'][:, 0])
    c, h, rough = mix(c, lin('15181a'), cuff), h + cuff * .9, lerp(rough, .5, cuff)
    c = c * (.72 + .30 * ao)[:, None] * (.94 + .12 * fine)[:, None] * (1 + .05 * weave)[:, None]
    return c, rough + METAL * (teeth > .5), h


def paint_glove(side, p, n, at):
    a, b = J['hand_' + side], J['fingers_' + side]
    mid, fine = fbm(p * 50, 3, 362), fbm(p * 500, 2, 363)
    axis = unit(b - a)
    palm = ss(-.1, -.5, n @ np.cross(unit(np.cross(axis, [0, 1., 0])), axis))
    v = (p - a) @ axis
    c = mix(lin('262b2e'), lin('343a3e'), mid)
    dots = np.cos(v * 1300) * np.cos(p[:, 0] * 1300 + p[:, 2] * 900) > .15
    grip = palm * ss(-.01, .01, v) * dots
    c = mix(c, lin('15181a'), palm * .6)
    knuckle = ss(1.0, .9, np.hypot((v - .083) / .030, ((p - a) @ unit(np.cross(axis, [0, 1., 0]))) / .046)) * (1 - palm) * ss(.1, .4, n[:, 1])
    c = mix(c, lin(ORANGE), knuckle * .9)
    return c * (.74 + .28 * at['ao'])[:, :1], .52 + .1 * mid, (fine - .5) * .15 + grip * .7 + knuckle * .8


def paint_boot(p, n, at):
    """Cao su đúc: mũi và gót bọc dày, viền đế cam, đế khía."""
    u, y = at['uv'][:, 0], p[:, 1] - B.BP[:, 1].min()
    z = (p - J['foot_l'] * [1, 0, 1]) @ [0, 0, 1.]
    mid, fine = fbm(p * 45, 4, 372), fbm(p * 400, 2, 373)
    c = mix(lin('24292c'), lin('30363a'), mid)
    guard = np.maximum(ss(.118, .122, z) * ss(.050, .046, y), ss(-.030, -.034, z) * ss(.052, .048, y))
    sole = ss(.0115, .0100, y)
    line = np.exp(-((y - .0135) / .0016) ** 4)
    hem = ss(SHAFT - .012, SHAFT - .010, p[:, 1])
    c = mix(mix(c, lin('1a1d1f'), np.maximum(guard, hem) * .8), lin(ORANGE), line)
    c = mix(c, lin('15181a'), sole)
    bars = ss(-.3, .3, np.sin(z * 2 * np.pi / .013))
    h = (mid - .5) * .3 + guard * .9 + line * .5 + sole * 1.2 * bars + hem * .5
    return c * (.74 + .28 * at['ao']) * (.95 + .1 * fine)[:, None], .50 + .10 * mid + .08 * sole, h


def paint_hard(name, n, at):
    u, v = at['uv'][:, 0], at['uv'][:, 1]
    black, bars = np.tile(lin('202427'), (len(u), 1)), np.sin(u * 14 * 2 * np.pi)
    if name.startswith('ring'):
        return mix(black, lin(ORANGE), ss(.01, .0, np.abs(v - .5) - .5) * .95), np.full(len(u), .42), .25 * (np.sin(u * 60 * np.pi) > 0) + 0 * u
    if name == 'collar':
        return black, np.full(len(u), .6), .5 * np.sin(u * 90 * 2 * np.pi)
    if name in ('slider', 'pull'):
        metal = name == 'slider'
        return np.tile(lin('c9a25a' if metal else ORANGE), (len(u), 1)), np.full(len(u), .32 + METAL if metal else .6), 0 * u
    face = ss(.74, .76, v)
    c = mix(mix(black, lin(ORANGE), ss(.45, .5, v) * (1 - face) * (name == 'arm')), lin('b9bfc2') if name == 'chest' else lin('25292c'), face)
    steel = (face > .5) & (name == 'chest')
    return c, .45 - .2 * face + METAL * steel, .8 * (bars > 0) * ss(.45, .5, v) * (1 - face)


def paint(name, p, n, at):
    if name == 'shell':
        return paint_shell(p, n, at)
    if name.startswith('glove'):
        return paint_glove(name[-1], p, n, at)
    if name.startswith('boot'):
        return paint_boot(p, n, at)
    if name == 'seal':
        rib = np.sin(at['edge'][:, 0] * 1100)
        return lin('1a1d1f') * (.75 + .3 * at['ao']), np.full(len(p), .38), .25 * rib
    return paint_hard(name, n, at)


def flat_low(m):
    ix, uv, f = B.weld_split(m)
    return m.P[ix], m.normals()[ix], uv, f, m.A['W'][ix], False


def build(size=1536):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    B.SIZE = size
    tree = B.bvh(B.BP, B.Mesh(B.BP, B.BF, S.VT[B.BUV]).tri()[0])
    shell = make_shell(tree, (B.BP, B.BF[B.W_HEAD[B.BF].mean(1) < .9]))
    gloves, seal = [make_glove(s) for s in 'lr'], make_seal()
    hard = details(shell, gloves)
    soft = [('shell', shell), ('glove_l', gloves[0]), ('glove_r', gloves[1]), ('seal', seal)]
    pieces = soft + list(hard.items())
    B.pack([m for _, m in pieces], [1., .85, .85, .6] + [.8 if n.startswith('boot') else 1.2 for n in hard])
    trees = [B.bvh(m.P, m.tri()[0]) for _, m in pieces]
    B.add_ao(pieces, trees, 14000)
    color, rough, *rest, mask = B.bake(pieces, paint)
    metal = B.fill((rough > METAL / 2).astype(float), mask)
    rough = np.where(rough > METAL / 2, rough - METAL, rough)
    lows = B.lower(shell, 5450, True) + B.lower(gloves[0], 720) + B.lower(gloves[1], 720) + B.lower(seal, 260, True) + [flat_low(m) for m in hard.values()]
    part = B.finish('suit_dry', lows, (color, rough, *rest, mask), True)
    orm = np.asarray(part.orm) / 255.
    orm[..., 2] = np.asarray(img(metal).resize(part.orm.size, Image.LANCZOS)) / 255.
    return replace(part, orm=img(orm))
