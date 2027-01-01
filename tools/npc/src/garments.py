"""Quần áo cắt từ lưới cơ thể rồi thả vải cho rủ. Mọi số đo tính từ khớp xương nên người cao hay thấp đều vừa."""
import numpy as np
import body as B
from bakelib import fbm, lin, mix, ss
from body import BP, CEN, J, ON_ARM, W_HEAD, Mesh, arm_t, cloth, keep_out, lerp, region, smooth_border, snap, subdivide, transfer, unit, unwrap

WAIST = -.045      # dưới mức này hai đùi đã tách, áo phải nối thêm thành ống


def neckline(P, cfg):
    """> 0 là chỗ không có vải: vòng quanh cổ bán kính neck, và cổ chữ V v = (sâu, nửa rộng) ở phía trước."""
    c, (deep, half) = J['neck'], cfg['v']
    ring = np.where(P[:, 1] > J['upperarm_l'][1], cfg.get('neck', .068) - np.hypot(P[:, 0], P[:, 2] - c[2] + .012), -1)
    x = np.abs(P[:, 0])
    vee = np.minimum(half - x, P[:, 1] - (c[1] - .045 - deep * (1 - x / half)))
    return np.maximum(ring, np.where(P[:, 2] > c[2], vee, -1))


def to_neckline(P, cfg, rounds=6):
    """Kéo các điểm ở mép cổ về đúng đường cổ áo."""
    e = .002
    for _ in range(rounds):
        f = neckline(P, cfg)
        g = np.stack([(neckline(P + e * d, cfg) - neckline(P - e * d, cfg)) / (2 * e) for d in np.eye(3)], 1)
        step = (f / np.maximum((g * g).sum(1), .25))[:, None] * g
        P = P - np.clip(step, -.02, .02)
    return P


def skirt(m, bottom, flare, rows=5):
    """Nối viền dưới của thân áo thành ống tới độ cao bottom."""
    e, c = m.edges()
    low = (m.P[:, 1] < WAIST + .004)
    e = e[(c == 1) & low[e].all(1)]
    ring = np.unique(e)
    new = -np.ones(len(m.P), int)
    P, Q, prev = [m.P], [m.Q], np.arange(len(m.P))
    centre = m.P[ring].mean(0)
    # chiều của cạnh lấy theo mặt đang chứa nó để mặt mới quay cùng phía
    loops = np.concatenate([m.Q[:, [i, (i + 1) % 4]] for i in range(4)])
    directed = {tuple(x) for x in loops.tolist()}
    e = np.array([(a, b) if (a, b) in directed else (b, a) for a, b in e.tolist()])
    for k in range(1, rows + 1):
        t = k / rows
        p = m.P[ring].copy()
        p[:, 1] = WAIST + (bottom - WAIST) * t
        p[:, [0, 2]] = centre[[0, 2]] + (p[:, [0, 2]] - centre[[0, 2]]) * (1 + flare * t)
        cur = new.copy()
        cur[ring] = sum(len(x) for x in P) + np.arange(len(ring))
        Q.append(np.stack([prev[e[:, 1]], prev[e[:, 0]], cur[e[:, 0]], cur[e[:, 1]]], 1))
        P.append(p)
        prev = cur
    P, Q = np.concatenate(P), np.concatenate(Q)
    out = Mesh(P, Q, np.zeros((len(Q), 4, 2)))
    out.A = {k: np.concatenate([v] + [v[ring]] * rows) for k, v in m.A.items()}
    return out


def top(cfg, body_tree, colliders, under=None):
    """Áo: sleeve 0 vai .. 1 khuỷu .. 2 cổ tay, hem độ cao gấu áo, v cổ áo, ease độ rộng so với người."""
    t = np.where(CEN[:, 0] > 0, arm_t(CEN, 'l'), arm_t(CEN, 'r'))
    on_arm = (ON_ARM > .6) & (np.abs(CEN[:, 0]) > J['upperarm_l'][0] * .95)
    ok = np.where(on_arm, t < cfg['sleeve'], (CEN[:, 1] > WAIST) & (neckline(CEN, cfg) < 0))
    m = region(ok & (W_HEAD[B.BF].mean(1) < .5))
    planes = [(np.array([0, WAIST, 0]), np.array([0, 1., 0]))]
    for s in 'lr':
        k = int(cfg['sleeve'])
        a, b = (J['upperarm_' + s], J['forearm_' + s]) if k == 0 else (J['forearm_' + s], J['hand_' + s])
        planes.append((a + (b - a) * (cfg['sleeve'] - k), unit(b - a)))
    neck = m.border() & (np.abs(m.P[:, 0]) < J['upperarm_l'][0] * .9) & (m.P[:, 1] > WAIST + .05)
    keep = to_neckline(m.P[neck], cfg)
    snap(m, planes)
    m.P[neck] = keep
    m.P = smooth_border(m, 6)
    n0 = m.normals()
    if cfg['hem'] < WAIST - .01:
        m = skirt(m, cfg['hem'], cfg.get('flare', .10))
        n0 = m.normals()
    border = m.border()
    neck = border & (np.abs(m.P[:, 0]) < J['upperarm_l'][0] * .9) & (m.P[:, 1] > J['chest'][1])
    P = m.P + n0 * np.where(neck, .004, .012)[:, None]
    for _ in range(4):                                   # vải bắc qua chỗ lõm chứ không ôm sát từng đường cong
        P = keep_out(m.smooth(P, 20, border, .6), body_tree, .008)
    m.P = P
    c, n = m.P[m.Q].mean(1), m.normals()[m.Q].mean(1)
    arm = m.A['arm'][m.Q].mean(1)
    label = (c[:, 2] < J['upperarm_l'][2]).astype(int)
    for k, s in enumerate('lr'):
        out = unit(np.array([.55 if s == 'l' else -.55, .6, -.55]))
        label = np.where(arm[:, k] > .62, 2 + 2 * k + (n @ out < 0), label)
    unwrap(m, label)
    hi = subdivide(m, cfg.get('detail', 2))
    b = hi.border()
    at_neck = b & (np.abs(hi.P[:, 0]) < J['upperarm_l'][0] * .9) & (hi.P[:, 1] > J['chest'][1])
    at_hem = b & (hi.P[:, 1] < WAIST + .02)
    hi.A |= dict(collar=hi.distance(at_neck), hem=hi.distance(at_hem), cuff=hi.distance(b & ~at_neck & ~at_hem))
    w = np.clip(hi.A['arm'], 0, 1)
    e, o = cfg['ease'], np.array([0, J['neck'][1] - .06, J['chest'][2]])
    rest = ((hi.P - o) * [e, 1.04, e] + o) * (1 - w.sum(1, keepdims=True).clip(0, 1))
    for k, s in enumerate('lr'):
        a, b_, c_ = J['upperarm_' + s], J['forearm_' + s], J['hand_' + s]
        x = arm_t(hi.P, s)[:, None]
        axis = np.where(x < 1, a + (b_ - a) * x, b_ + (c_ - b_) * (x - 1))
        rest += w[:, [k]] * (axis + (hi.P - axis) * (e + .25))
    hi.P = cloth(hi, rest, ss(.020, .004, hi.A['collar']), colliders, steps=cfg.get('steps', 30), gravity=-4, bend=cfg.get('bend', .3))
    hi.P = keep_out(hi.smooth(hi.P, 2, None, .4), body_tree, .003)
    hi.P = smooth_border(hi)
    if under is not None:
        hi.P = B.push_out(hi, B.bvh(under.P, under.tri()[0]), .006, ss(.03, 0, hi.P[:, 1]))
        follow = ss(.03, -.03, hi.P[:, 1])[:, None]
        hi.A['W'] = lerp(hi.A['W'], transfer(hi.P, Mesh(under.P, under.Q, under.T, W=under.A['W']))['W'], follow)
    return hi


def trousers(cfg, body_tree, colliders):
    """Quần dài: hem độ cao gấu quần."""
    up = cfg.get('top', .03)
    m = region((CEN[:, 1] < up) & (CEN[:, 1] > cfg['hem']) & (ON_ARM < .3))
    snap(m, [(np.array([0, y, 0]), np.array([0, 1., 0])) for y in (up, cfg['hem'])])
    border, edge_y = m.border(), m.P[:, 1].copy()
    down = ss(0, -.35, m.P[:, 1])
    n = unit(m.smooth(m.normals(), 4) * [1, .1, 1])
    room = cfg.get('room', .030)
    P = m.smooth(m.P + n * (.004 + room * down)[:, None], 12, border, .6)
    m.P = keep_out(P, body_tree, .004 + .008 * down)
    m.P[border, 1] = edge_y[border]
    c = m.P[m.Q].mean(1)
    mid = np.interp(c[:, 1], [J['foot_l'][1], J['shin_l'][1], 0], [J['foot_l'][2], J['shin_l'][2], .0])
    unwrap(m, (c[:, 2] < mid).astype(int) + 2 * (c[:, 0] > 0))
    hi = subdivide(m, 2)
    b = hi.border()
    hi.A['hem'] = hi.distance(b & (hi.P[:, 1] < -.2))
    hi.A['side'] = np.abs(hi.P[:, 2] - np.interp(hi.P[:, 1], [J['foot_l'][1], J['shin_l'][1], 0], [J['foot_l'][2], J['shin_l'][2], .0]))
    rest = hi.P * [1, 1.05, 1]
    for s, sg in (('l', 1), ('r', -1)):
        y = hi.P[:, 1]
        ctr = np.stack([np.interp(y, [J['foot_' + s][1], J['shin_' + s][1], 0], [J[k + s][i] for k in ('foot_', 'shin_', 'thigh_')]) for i in (0, 1, 2)], 1)
        k = .02 + (cfg['ease'] - 1.02) * ss(0, -.25, y)[:, None]
        rest = np.where(hi.P[:, [0]] * sg > 0, rest + (hi.P - ctr) * [1, 0, 1] * k, rest)
    hi.P = cloth(hi, rest, ss(up - .03, up - .006, hi.P[:, 1]), colliders, steps=cfg.get('steps', 30), gravity=-4)
    hi.P = keep_out(hi.smooth(hi.P, 2, None, .4), body_tree, .004)
    hi.P = smooth_border(hi, 6)
    return hi


# ---------- màu ----------
def paint(name, cfg, p, n, at, ao):
    big, mid, fine = fbm(p * 7, 4, 1), fbm(p * 38, 4, 2), fbm(p * 260, 3, 3)
    col = lin(cfg['color']) * (.72 + .36 * ss(.3, .95, ao))[:, None] * (.88 + .16 * mid + .10 * fine)[:, None]
    col = mix(col, col * 1.35 + .02, ss(.45, .9, big * .4 + .5 * (n[:, 1] * .5 + .5)) * .5)        # bạc nắng ở chỗ hướng lên
    h = (fbm(p * [34, 26, 34], 4, 5) - .5) * 1.8 + (fine - .5) * .25
    for key in ('collar', 'cuff', 'hem'):
        if key in at:
            d = at[key][:, 0]
            band, stitch = ss(.0175, .0160, d), np.exp(-((d - .0145) / .0011) ** 2)
            h, col = h + band * .8 - stitch * .9, col * (1 - .25 * stitch - .06 * band)[:, None]
    return col, .68 + .14 * mid, h
