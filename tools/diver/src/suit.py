"""Bộ đồ lặn neoprene ôm người của Bảy: node 'suit', mặc khi mua đồ lặn hoặc xuống vùng lạnh. Thay cho 'skin' và 'outfit_start'."""
import numpy as np
import body as B
import muscle
import skeleton as S
from bakelib import fbm, lin, mix, noise, ss

J, unit, lerp = B.J, B.unit, B.lerp
NECK = np.array([0, .590, .0]), unit(np.array([0, 1, .30]))
WRIST = 1.93


def axis_t(P, a, b):
    d = b - a
    return (P - a) @ d / (d @ d)


def folds(P, t, at, width, freq, seed):
    """nếp dồn vòng quanh khúc tay chân, gần khớp; mm"""
    w = np.exp(-((t - at) / width) ** 2)
    warp = fbm(P * 14, 3, seed) * 1.6
    ridge = 1 - np.abs(np.sin((t * freq + warp) * np.pi)) ** .7
    return w * ridge * ss(.25, .7, fbm(P * 22, 2, seed + 3))


def make_suit():
    c = B.CEN
    t = np.where(c[:, 0] > 0, B.arm_t(c, 'l'), B.arm_t(c, 'r'))
    keep = ((c - NECK[0]) @ NECK[1] < 0) & ~((B.ON_ARM > .9) & (t > WRIST + .02)) & (B.W_HEAD[B.BF].mean(1) < .5)
    m = B.region(keep)
    planes = [NECK] + [(J['forearm_' + s] + (J['hand_' + s] - J['forearm_' + s]) * (WRIST - 1), unit(J['hand_' + s] - J['forearm_' + s])) for s in 'lr']
    B.snap(m, planes)
    foot = m.A['W'][:, [S.NAMES.index(f'foot_{s}') for s in 'lr']].sum(1)
    toes = ss(.05, .12, m.P[:, 2]) * ss(.6, .9, foot)
    shut = m.smooth(m.P, 220, toes < .01, .6)                               # giày: ngón chân chập làm một
    m.P = lerp(m.P, shut + unit(m.smooth(m.normals(), 60)) * .004, toes[:, None])
    m.A['limb'] = m.smooth(m.A['arm'].max(1), 14)
    m = B.subdivide(m, 2)
    n = unit(m.smooth(m.normals(), 6))
    h = m.smooth(muscle.sculpt(m.P, n, m.A['W'], .8), 5)
    foot = m.A['W'][:, [S.NAMES.index(f'foot_{s}') for s in 'lr']].sum(1)
    h = h + 4.5 - 2.5 * ss(.3, .8, foot)                                     # giày mỏng để lọt trong chân vịt
    x, y = np.abs(m.P[:, 0]), m.P[:, 1]
    for k, s in enumerate('lr'):
        arm = m.A['W'][:, [S.NAMES.index(f'{b}_{s}') for b in ('upperarm', 'forearm')]].sum(1)
        ta = B.arm_t(m.P, s)
        h = h + ss(.4, .8, arm) * (6.0 * folds(m.P, ta, 1.0, .22, 8, 11 + k) + 4.2 * folds(m.P, ta, .16, .15, 7, 15 + k) + 3.0 * folds(m.P, ta, 1.85, .12, 11, 19 + k))
        leg = m.A['W'][:, [S.NAMES.index(f'{b}_{s}') for b in ('thigh', 'shin', 'foot')]].sum(1)
        tl = np.where(y > J['shin_' + s][1], axis_t(m.P, J['thigh_' + s], J['shin_' + s]), 1 + axis_t(m.P, J['shin_' + s], J['foot_' + s]))
        h = h + ss(.4, .8, leg) * (19.0 * folds(m.P, tl, 1.0, .17, 8, 23 + k) + 5.0 * folds(m.P, tl, .12, .14, 8, 27 + k) + 4.4 * folds(m.P, tl, 1.9, .10, 13, 31 + k))
    waist = ss(.6, .9, 1 - m.A['arm'].max(1)) * ss(.5, .3, x / .3)
    h = h + 15.0 * waist * folds(m.P, y, .14, .06, 18, 35)
    m.P = m.P + n * (m.smooth(h, 1) * .001)[:, None]
    b = m.border()
    m.A['edge'] = m.distance(b)
    m.A['limb'] = m.smooth(m.A['limb'], 80)
    m.P = B.smooth_border(m, 6)
    return m


def paint_suit(p, n, at):
    ao, mid, fine = at['ao'][:, 0], fbm(p * 46, 4, 52), fbm(p * 420, 2, 53)
    x, y = np.abs(p[:, 0]), p[:, 1]
    base = mix(lin('25292e'), lin('3a4047'), ss(.3, .8, fbm(p * 9, 3, 51)) * .6)
    arm = at['limb'][:, 0]
    ty = np.where(p[:, 0] > 0, B.arm_t(p, 'l'), B.arm_t(p, 'r'))
    # mảng xanh biển: hông sườn, vai và ngoài cẳng tay; viền chỉ may sáng
    side_line = np.interp(y, [-.95, -.5, -.05, .10, .25, .40, .52], [.9, .9, .125, .105, .112, .135, .150])
    hole = (x - J['upperarm_l'][0]) * .9 + (y - J['upperarm_l'][1]) * .43                         # mặt phẳng nách áo
    d_side = np.minimum(np.minimum(x - side_line, -hole - .01), (y + .055) * .8)
    d_arm = np.minimum((ty - .42) * .3, (arm - .8) * .2)
    blue = np.clip(ss(-.001, .001, d_side) + ss(-.001, .001, d_arm) * ss(1.52, 1.50, ty), 0, 1)
    c = mix(base, mix(lin('1e5a78'), lin('2f7c98'), mid), blue)
    seam = np.minimum(np.abs(d_side), np.minimum(np.abs(d_arm), np.abs(ty - 1.51) * .25 + 9 * (arm < .5)))
    dash = ss(-.2, .2, np.sin((p[:, 0] + p[:, 1] * 1.3 + p[:, 2]) * 1500))                     # chỉ may đôi, đứt đoạn
    stitch = np.maximum(np.exp(-(seam / .0011) ** 2), np.exp(-((seam - .0042) / .0008) ** 2) * dash)
    h = (fine - .5) * .22 + (mid - .5) * .35 - np.exp(-(seam / .0016) ** 2) * 1.4 + .9 * np.exp(-((seam - .0042) / .0022) ** 2)
    c = mix(c, lin('8fa3aa'), stitch * .45)
    # miếng chống mòn ở gối và đế giày
    for s in 'lr':
        k = J['shin_' + s]
        q = np.hypot((p[:, 0] - k[0]) / .052, (y - k[1] + .01) / .085)
        pad = ss(1.02, .98, q) * (n[:, 2] > .1)
        c = mix(c, lin('15181b'), pad * .85)
        h = h + pad * (.9 + .5 * np.cos((p[:, 0] + y) * 900) * np.cos((p[:, 0] - y) * 900))
    sole = ss(-.4, -.8, n[:, 1]) * (y < J['foot_l'][1])
    c = mix(c, lin('101214'), sole * .9)
    # khoá kéo sau lưng
    zipper = ss(.010, .008, x) * (n[:, 2] < -.2) * ss(.10, .12, y)
    teeth = ss(.0035, .002, x) * (n[:, 2] < -.2) * ss(.10, .12, y)
    c = mix(mix(c, lin('0e1012'), zipper * .9), lin('8d9499') * (.5 + .5 * np.sign(np.sin(y * 1500)))[:, None], teeth * .8)
    h = h + zipper * .8 + teeth * .7
    # phù hiệu tự thiết kế trên ngực trái: vòng tròn và con sóng, mòn
    lx, ly = p[:, 0] - .088, y - .455
    ring = np.exp(-((np.hypot(lx, ly) - .021) / .0016) ** 2) + np.exp(-((ly - .006 * np.sin(lx * 300)) / .0018) ** 2) * (np.hypot(lx, ly) < .020)
    worn = np.clip(ring, 0, 1) * (n[:, 2] > .2) * ss(.30, .55, fbm(p * 130, 3, 58))
    c, h = mix(c, lin('d6dcd8'), worn * .85), h + worn * .3
    cuff = ss(.012, .010, at['edge'][:, 0])
    c, h = mix(c, lin('121416'), cuff * .8), h + cuff * .7
    c = mix(c, c * 1.6, ss(.60, .80, fbm(p * 160, 3, 57)) * ss(.5, .9, mid) * .35)            # chỗ cọ xước, mịn
    c = c * (.80 + .22 * ao)[:, None] * (.94 + .12 * fine)[:, None]
    return c, .36 + .16 * mid + .10 * (fine - .5) + .15 * stitch, h + (noise(p * 1500, 59) - .5) * .12


def paint_glove(side, p, n, at):
    a, b = J['hand_' + side], J['fingers_' + side]
    mid, fine = fbm(p * 60, 4, 62), fbm(p * 420, 2, 63)
    c = mix(lin('22262a'), lin('343a40'), mid)
    v = (p - a) @ unit(b - a)
    palm = ss(-.1, -.5, n @ np.cross(unit(np.cross(unit(b - a), [0, 1., 0])), unit(b - a)))
    c = mix(c, lin('171a1c'), palm * .7)
    grip = palm * ss(.02, .04, v) * (np.cos(v * 1400) * np.cos((p @ np.array([1., 0, 0])) * 1400) > .1)
    c = mix(c, lin('1e5a78'), np.exp(-((B.arm_t(p, side) - 1.84) / .02) ** 2) * .8)
    return c * (.74 + .28 * at['ao'])[:, :1], .66 + .1 * mid, (fine - .5) * .2 + grip * .6


def paint(name, p, n, at):
    return paint_suit(p, n, at) if name == 'suit' else paint_glove(name[-1], p, n, at)


def cuts(m):
    """nhãn mảnh trải: trước/sau theo trục của từng khúc, để đường nối nằm dọc hai bên"""
    c = m.P[m.Q].mean(1)
    up = m.normals()[m.Q].mean(1)[:, 1]
    left = c[:, 0] > 0
    arm = m.A['limb'][m.Q].mean(1) > .5
    foot = m.A['W'][:, [S.NAMES.index(f'foot_{s}') for s in 'lr']].sum(1)[m.Q].mean(1) > .5
    hip, knee, heel = J['thigh_l'], J['shin_l'], J['foot_l']
    label = (c[:, 2] > np.interp(c[:, 1], [heel[1], knee[1], hip[1], .3], [heel[2], knee[2], .03, .03])).astype(int)
    leg = (c[:, 1] < -.10) & ~foot
    label = np.where(leg, 2 + label + 2 * left, label)
    ax = np.abs(c[:, 0])
    line = np.interp(ax, [J['upperarm_l'][0], J['forearm_l'][0], J['hand_l'][0]], [J[k][1] for k in ('upperarm_l', 'forearm_l', 'hand_l')])
    label = np.where(arm, 6 + (c[:, 1] > line) + 2 * left, label)
    inner = ax < J['foot_l'][0]
    return np.where(foot, 10 + np.where(up > -.35, 1 + inner, 0) + 3 * left, label)
