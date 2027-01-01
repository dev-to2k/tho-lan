"""Đứng nghỉ và nói chuyện, mỗi người một kiểu theo nghề và tính cách. clips.py lấy ở đây cho clip 'stand' và 'talk'.

Mỗi người khai bốn đường theo giây: weight (dồn trọng tâm, 1 trái, -1 phải), look (quay, cúi, nghiêng đầu, độ), l và r (tay trái, phải).
Một khoá là (giây bắt đầu, giá trị...): từ giây đó chuyển dần sang giá trị mới rồi giữ tới khoá sau; hết vòng thì nối về khoá đầu.
Tay đi qua các thế trong POSES; thế viết cho tay trái, tay phải tự lật gương, gắn với hông hoặc ngực nên người đổi dáng mà tay không rời chỗ tựa.
"""
from types import SimpleNamespace as NS
import numpy as np
from rig import ARM, GRIP, GROUND, HANG, HIP, J, LEG_LENGTH, R, SIDES, STYLE, TAU, arm, body, cos, flesh, foot, frame, gaze, hang, rx, ry, rz, settle, sin, trunk, world

FPS = 8
_torso = flesh('hips', 'spine', 'chest', 'thigh_l', 'thigh_r')
_skull = flesh('head')
CLOTH = .020                                               # vải và lòng bàn tay dày chừng này, mét


def skin(height, around, out=0.):
    """Điểm trên mặt thân ở độ cao height (0 ở khớp hông, 1 ở cổ), around độ từ giữa bụng vòng sang trái; out: cách thêm bao nhiêu mét."""
    y = height * J['neck'][1]
    q = _torso[abs(_torso[:, 1] - y) < .03]
    middle = (q[:, 2].min() + q[:, 2].max()) / 2
    way = np.array([sin(np.radians(around)), cos(np.radians(around))])
    far = ((q[:, [0, 2]] - [0, middle]) @ way).max()
    return np.array([*(way * (far + CLOTH + out)), y])[[0, 2, 1]] + [0, 0, middle]


def face(up, side, ahead):
    """Điểm quanh đầu: up 0 ở cằm, 1 ở đỉnh; side ra trái, ahead ra trước, tính theo nửa bề đầu."""
    low, high = _skull.min(0), _skull.max(0)
    return np.array([side * high[0], low[1] + up * (high[1] - low[1]), (low[2] + high[2]) / 2 + ahead * (high[2] - low[2]) / 2])


def pose(bone, at, fingers, palm, elbow, curl=42, shrug=0., rub=(0, 0, 0), turns=0, lag=0.):
    """Lòng bàn tay đặt ở at trong hệ của xương bone. rub: biên độ xoa (mét), turns: số vòng xoa trong một clip."""
    return NS(bone=bone, at=np.asarray(at, float), fingers=fingers, palm=palm, elbow=elbow, curl=curl, shrug=shrug, rub=np.asarray(rub, float), turns=turns, lag=lag)


FRONT = max(skin(y, 0)[2] for y in np.linspace(.1, .55, 10))          # chỗ nhô nhất của bụng
POSES = dict(
    # chống nạnh: ngón ra trước, cổ tay gập trên mào chậu
    hip=pose('hips', skin(.20, 78, .016), (-.45, -.55, 1), (-1, -.15, -.25), (1, .1, -.55), 34, 2),
    back_hip=pose('hips', skin(.13, 138, .024), (-.6, -1, -.15), (-.45, 0, 1), (.55, -.35, -1), 30, 1),          # đỡ thắt lưng
    wipe=pose('hips', skin(-.02, 34, .012), (-.35, -1, .25), (-.3, 0, -1), (1, .1, -.35), 24, 1, (.012, .045, 0), 9),     # lau vào tạp dề, vạt áo
    thigh=pose('hips', skin(-.16, 62, .012), (-.1, -1, .25), (-1, 0, -.35), (.8, .1, -.8), 26, 1, (0, .035, .018), 8),
    behind=pose('hips', [.030, .10 * J['neck'][1], skin(.10, 180, .030)[2]], (-1, -.55, 0), (0, .1, -1), (1, .1, -.5), 48),
    behind_over=pose('hips', [.022, .15 * J['neck'][1], skin(.15, 180, .066)[2]], (-1, -.35, .1), (.1, -.5, -1), (1, .1, -.5), 54),
    clasp=pose('hips', [.018, .10 * J['neck'][1], FRONT + .028], (-1, -.45, .30), (-.15, .35, -1), (.7, -.8, -.7), 50, 0, (.004, .006, .003), 11),
    clasp_over=pose('hips', [.006, .12 * J['neck'][1], FRONT + .064], (-1, -.60, .20), (-.1, -.45, -1), (.7, -.8, -.7), 54, 0, (.007, .008, .004), 11, 1.5),
    fold=pose('chest', [-.085, .50 * J['neck'][1], FRONT + .088], (-1, .30, -.35), (-.35, -.1, -1), (.8, -1, .15), 34, 1),
    fold_under=pose('chest', [-.060, .46 * J['neck'][1], FRONT + .026], (-1, .18, -.25), (-.2, -.2, -1), (1, -1, .05), 30, 1),
    hold_arm=pose('chest', [-.120, .36 * J['neck'][1], FRONT + .036], (-1, .05, -.1), (-.1, .1, -1), (1, -.7, 0), 44),     # ôm khuỷu tay kia
    hem=pose('hips', skin(-.07, 66, .010), (-.15, -1, .25), (-1, 0, -.4), (.7, -.3, -.9), 58, 0, (.006, .010, .004), 8),                   # nắm gấu áo
    shoulder=pose('chest', J['upperarm_l'] * [-.62, 1, 1] + [0, .125, .052], (-.35, .25, -1), (-.1, -1, -.1), (.35, -.6, 1), 46, 2, (.012, .004, .012), 9),   # bóp vai bên kia
    nape=pose('head', face(-.04, .74, -1.18), (-.8, .25, -.7), (-.55, .1, 1), (.9, .05, .8), 40, 5, (.010, .010, 0), 8),
    brow=pose('head', face(.72, .30, 1.48), (-1, .18, .05), (0, -.15, -1), (1, -.25, .45), 34, 5, (.030, 0, 0), 4),
    shade=pose('head', face(.80, .42, 1.42), (-1, .12, .25), (0, -1, -.15), (1, -.2, .35), 16, 5),
    chin=pose('head', face(.02, .10, 1.10), (-.45, 1, -.30), (-.3, .25, -1), (.5, -1, .35), 56, 1, (.004, .008, 0), 6),
    hair=pose('head', face(.52, 1.12, .25), (-.15, .75, -1), (-1, .1, -.1), (.9, -.6, .5), 40, 4, (0, .012, .018), 4),
    belly=pose('hips', [.055, .24 * J['neck'][1], skin(.24, 22, .010)[2]], (-1, -.15, .1), (-.1, 0, -1), (.7, -.8, -.5), 30, 0, (.028, .018, 0), 8),
    # lúc nói: lòng tay ngửa chếch, hai nhịp nhấn
    offer=pose('chest', [.16, .36 * J['neck'][1], FRONT + .16], (-.05, .15, 1), (-.45, 1, -.15), (.5, -1, -.5), 30, 1, (.012, .020, .012), 5),
    wide=pose('chest', [.27, .34 * J['neck'][1], FRONT + .12], (.35, .10, 1), (-.55, 1, -.1), (.7, -1, -.6), 32, 3, (.010, .016, .010), 5),
    chop=pose('chest', [.10, .44 * J['neck'][1], FRONT + .13], (-.35, .25, 1), (-1, -.05, -.25), (.8, -1, -.2), 36, 1, (.006, .034, .010), 6),
    point=pose('chest', [.24, .60 * J['neck'][1], FRONT + .17], (.35, .25, 1), (-.9, -.5, 0), (.9, -.9, -.3), 30, 4, (.008, .010, 0), 4),
    low=pose('chest', [.15, .22 * J['neck'][1], FRONT + .10], (-.25, -.15, 1), (-.9, .45, -.2), (.7, -1, -.6), 44, 0, (.008, .010, .004), 5),
)
HANGING = 'hang'


def ease(x):
    x = np.clip(x, 0, 1)
    return x * x * x * (10 - 15 * x + 6 * x * x)


def segment(keys, t, seconds, move):
    """(giá trị cũ, giá trị mới, phần đã chuyển) ở giây t."""
    i = max(k for k, key in enumerate(keys) if key[0] <= t % seconds)
    return keys[i - 1][1:], keys[i][1:], ease((t % seconds - keys[i][0]) / move)


def glide(keys, t, seconds, move):
    a, b, x = segment(keys, t, seconds, move)
    return np.add(a, np.subtract(b, a) * x)


def hand(o, s, C, name, u, swing, thick):
    """Thế tay -> (cổ tay, khuỷu, ngón, lòng tay, gập ngón, nhún vai) trong hệ của ngực, viết cho tay trái."""
    k = np.array([1 if s == 'l' else -1, 1, 1])
    if name == HANGING:
        # buông theo trọng lực, khuỷu gập nhẹ, lòng tay quay vào đùi
        a = ARM[s]
        down = lambda ahead, out: C.inv().apply((rx(-ahead) * rz(out)).apply([0, -1, 0]) * k) * k
        upper, fore = down(1 + swing, HANG + 1 + 110 * thick), down(17 + 1.6 * swing, HANG * .35 + 110 * thick)
        return J['upperarm_l'] + a['lu'] * upper + a['lf'] * fore, upper - fore + [.05, 0, -.1], down(25 + 2 * swing, -3), (-1, 0, -.35), 54., 0.
    p = POSES[name]
    at, turn = world(o, p.bone)
    chest = world(o, 'chest')[0]
    w = TAU * p.turns * u + p.lag
    spot = p.at + p.rub * [cos(w), sin(w), cos(w)]
    if not name.startswith('behind'):
        spot = spot - thick * np.asarray(p.palm) / np.linalg.norm(p.palm)
    local = lambda v: C.inv().apply(turn.apply(np.asarray(v, float) * k)) * k
    fingers, palm = local(p.fingers), local(p.palm)
    grip = C.inv().apply(at + turn.apply((spot - J[p.bone]) * k) - chest) * k + J['chest']
    wrist = grip - R.from_matrix(frame(fingers, palm) @ ARM['l']['H'].T).apply(GRIP['l'])
    return wrist, local(p.elbow), fingers, palm, p.curl, p.shrug


def place(o, s, C, keys, t, seconds, move, swing, breath, thick):
    old, new, x = segment(keys, t, seconds, move)
    a, b = (hand(o, s, C, v[0], t / seconds, swing, thick) for v in (old, new))
    unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
    wrist, elbow, fingers, palm, curl, shrug = (np.asarray(p if i in (0, 4, 5) else unit(p), float) * (1 - x) + np.asarray(q if i in (0, 4, 5) else unit(q), float) * x
                                                for i, (p, q) in enumerate(zip(a, b)))
    # giữa đường tay vòng ra ngoài và ra trước cho khỏi quệt qua người; đổi ra sau lưng thì chỉ vòng ra ngoài
    away = max(4 * x * (1 - x), 0) ** .6 * min(1., np.linalg.norm(a[0] - b[0]) / .25)
    is_behind = min(a[0][2], b[0][2]) < J['chest'][2] - .04
    is_high = max(a[0][1], b[0][1]) > J['neck'][1]
    wrist = wrist + away * np.array([.21 + 2 * thick, 0, -.02] if is_behind else [.13, 0, .15] if is_high else [.05, 0, .07])
    k = 1 if s == 'l' else -1
    arm(o, s, wrist, elbow, fingers, palm, rz(k * (shrug + .7 * breath)), curl)


def perform(c, clip):
    """Kịch bản của một người -> (giây, số khoá, pose)"""
    seconds, breaths, base = c['seconds'], round(c['seconds'] / 3.3), c.get('lean', 0)
    (lx, lz, lyaw), (rx_, rz_, ryaw) = c.get('feet', ((1.25, .05, 16), (1.25, -.02, 12)))

    def at(u):
        t, e, o = seconds * u, STYLE['energy'], {}
        wave = sin(TAU * u + 1)
        breath = sin(TAU * breaths * u)
        side = glide(c['weight'], t, seconds, 1.3)[0]
        yaw, pitch, tilt = glide(c['look'], t, seconds, .75)
        slow_yaw = glide(c['look'], t - .25, seconds, 1.2)[0]                  # vai theo sau mắt
        o['root'] = np.array([(.42 * side + .03 * wave) * HIP, 0, .012 * sin(TAU * u) - .0012 * STYLE['stoop']])
        drop = STYLE['sway'] * 4.5 * side
        body(o, hips=rx(1.5 + .3 * base) * ry(.10 * slow_yaw) * rz(drop))
        settle(o, [foot('l', lx * HIP, lz * LEG_LENGTH, yaw=lyaw), foot('r', rx_ * HIP, rz_ * LEG_LENGTH, yaw=ryaw)], .997)
        C = trunk(o, ry(.10 * slow_yaw) * rz(-.75 * drop) * rx(.35 * base - .5 * breath),
                  ry(.14 * slow_yaw) * rz(-.70 * drop) * rx(.35 * base - 1.5 * breath))
        # cổ quay tới đâu cũng còn thoải mái; đầu thở theo ngực một chút
        gaze(o, C, pitch + .6 * breath, yaw + 1.5 * wave, tilt)
        for s, _ in SIDES:
            place(o, s, C, c[s], t, seconds, c.get('move', 1.0), 2.5 * e * sin(TAU * 2 * u + (.6 if s == 'l' else 2.2)), breath, c.get('thick', 0))
        return o
    return seconds, round(seconds * FPS) + 1, at


def still(*look):
    return [(0, *look)]


H = HANGING
# {người: {clip: kịch bản}}
PEOPLE = {
    'ngan': dict(
        stand=dict(seconds=11., thick=0.008, weight=[(0, -1), (4.3, .2), (8.2, -1)], look=[(0, 8, 2, 0), (1.9, 38, -1, 2), (4.4, 2, 20, 0), (7.6, -34, 0, -3), (9.9, 8, 2, 0)],
                   l=[(0, 'hip'), (4.4, 'wipe'), (8.3, 'hip')], r=[(0, H), (4.2, 'wipe'), (7.9, H)]),
        talk=dict(seconds=9., thick=0.008, weight=[(0, -1), (4.6, .5), (8, -1)], look=[(0, 0, 3, 2), (1.6, 4, 7, -2), (2.6, 2, 1, 2), (4.9, -14, 2, -4), (6.4, 2, 6, 2), (7.6, 0, 3, 2)],
                  l=[(0, 'hip')], r=[(0, 'offer'), (2.7, 'low'), (4.7, 'point'), (6.8, H)], move=.8)),
    'may': dict(
        stand=dict(seconds=10., thick=0.006, weight=[(0, 1), (4.9, -1)], look=[(0, 4, 9, 3), (1.5, -42, -2, -4), (3.6, 6, 14, 4), (5.4, 40, -4, 4), (7.8, 24, -2, 9), (9.2, 4, 9, 3)],
                   l=[(0, 'clasp')], r=[(0, 'clasp_over'), (6.6, 'hair'), (8.7, 'clasp_over')], feet=((1.15, .10, 20), (1.1, .0, 14)), move=.9),
        talk=dict(seconds=8., thick=0.006, weight=[(0, 1), (4., -.8)], look=[(0, 2, 2, 5), (1.5, 2, 8, -3), (2.5, 2, 0, 4), (4.1, 18, -3, -6), (5.6, 0, 7, 5), (6.7, 2, 2, 5)],
                  l=[(0, 'clasp'), (1., 'low'), (4.7, 'clasp')], r=[(0, 'clasp_over'), (.8, 'offer'), (2.8, 'low'), (4.8, 'clasp_over')], feet=((1.15, .10, 20), (1.1, .0, 14)), move=.75)),
    'tu': dict(
        stand=dict(seconds=12., weight=[(0, .6), (6, -.6)], look=[(0, 0, 4, 0), (2., 40, -3, 2), (5.6, 10, 12, 0), (7.4, -38, -2, -2), (10.6, 0, 4, 0)],
                   l=[(0, 'behind')], r=[(0, 'behind_over')], feet=((1.4, .03, 20), (1.4, -.03, 20))),
        talk=dict(seconds=10., weight=[(0, .5), (5, -.5)], look=[(0, 0, 4, 0), (2., 0, 9, 2), (3.3, 0, 2, -2), (5.4, 16, 0, 0), (7.6, 0, 7, 2), (8.9, 0, 4, 0)],
                  l=[(0, 'behind')], r=[(0, 'low'), (1.6, 'chop'), (5.2, 'low'), (7.9, H)], feet=((1.4, .03, 20), (1.4, -.03, 20)), move=1.1)),
    'hai': dict(
        stand=dict(seconds=10., weight=[(0, -1), (5.2, 1)], look=[(0, 0, -5, 0), (1.8, 42, -4, 3), (4.4, 6, 2, -4), (6.2, -36, -5, -3), (8.6, 0, -5, 0)],
                   l=[(0, 'fold')], r=[(0, 'fold_under')], lean=-4, feet=((1.55, .05, 24), (1.55, -.02, 22))),
        talk=dict(seconds=8., weight=[(0, -1), (4, .7)], look=[(0, 0, -4, 4), (1.4, 0, 3, 0), (2.4, 0, -5, 3), (4.2, 14, -3, -5), (6.2, 0, -4, 4)],
                  l=[(0, 'hip')], r=[(0, H), (1., 'chop'), (3.9, 'point'), (5.9, H)], lean=-3, feet=((1.55, .05, 24), (1.55, -.02, 22)), move=.7)),
    # ---------- dân làng ----------
    'v_be1': dict(
        stand=dict(seconds=8., weight=[(0, 1), (2, -1), (4, 1), (6, -1)], look=[(0, 20, -4, 6), (1.8, -36, -6, -6), (4., 30, -12, 6), (6., -12, 6, -5)],
                   l=[(0, 'hem')], r=[(0, 'hem')], feet=((1.2, .02, 2), (1.2, .0, 2))),
        talk=dict(seconds=8., weight=[(0, 1), (2.6, -1), (5.3, .6)], look=[(0, 0, -8, 6), (2., 0, -2, -6), (3.6, 0, -10, 5), (6., 12, -6, -5)],
                  l=[(0, 'hem')], r=[(0, 'hem'), (1.2, 'offer'), (3.2, 'point'), (5.4, 'hem')], feet=((1.2, .02, 2), (1.2, .0, 2)), move=.7)),
    'v_be2': dict(
        stand=dict(seconds=8., weight=[(0, -1), (2.6, 1), (5.2, -.5)], look=[(0, -30, -6, -5), (1.6, 34, -10, 5), (3.4, 6, 24, 0), (5.4, -44, -4, -6)],
                   l=[(0, H), (5.2, 'nape'), (7., H)], r=[(0, H), (2.6, 'belly'), (5.4, H)], feet=((1.3, .06, 24), (1.3, -.02, 6)), move=.7),
        talk=dict(seconds=8., weight=[(0, -1), (3, 1), (6, -.4)], look=[(0, 0, -12, -6), (1.8, 0, -4, 5), (3.6, 20, -10, 6), (5.6, 0, -12, -6)],
                  l=[(0, H), (1., 'wide'), (3.6, H)], r=[(0, 'belly'), (3., 'point'), (5.8, 'belly')], feet=((1.3, .06, 24), (1.3, -.02, 6)), move=.6)),
    'v_boiVac': dict(
        stand=dict(seconds=9., weight=[(0, 1), (4.4, -1)], look=[(0, 14, 2, 4), (2.2, -34, 2, -8), (4.8, 30, -4, 3), (7.2, 0, 14, 0)],
                   l=[(0, 'back_hip'), (4.6, H)], r=[(0, H), (1.6, 'shoulder'), (5., H)], feet=((1.5, .08, 20), (1.4, -.02, 18))),
        talk=dict(seconds=8., weight=[(0, 1), (4., -.7)], look=[(0, 0, 2, 4), (1.6, 0, 8, -3), (2.8, 0, 0, 3), (4.8, -20, -2, -4), (6.6, 0, 2, 4)],
                  l=[(0, H)], r=[(0, 'nape'), (1.8, 'offer'), (4.4, 'point'), (6.4, 'nape')], feet=((1.5, .08, 20), (1.4, -.02, 18)), move=.8)),
    'v_caPhe': dict(
        stand=dict(seconds=10., thick=0.014, weight=[(0, 1), (3.6, -.3), (7., 1)], look=[(0, 30, -2, 5), (2., 0, 4, 0), (3.8, -4, 24, 0), (6.4, -38, -2, -5), (8.6, 30, -2, 5)],
                   l=[(0, H), (3.4, 'wipe'), (6.6, H)], r=[(0, 'hip'), (3.6, 'wipe'), (7., 'hip')]),
        talk=dict(seconds=8., thick=0.014, weight=[(0, 1), (4, -.8)], look=[(0, 0, 0, 7), (1.5, 0, 6, -2), (2.6, 0, -2, 6), (4.3, -16, 0, -6), (6., 0, 4, 4)],
                  l=[(0, 'offer'), (2.8, 'wipe'), (6.6, 'offer')], r=[(0, 'hip')], move=.8)),
    'v_cheoThung': dict(
        stand=dict(seconds=10., weight=[(0, -1), (5, 1)], look=[(0, -10, 0, 0), (1.9, 36, -4, 0), (5.9, -40, 2, 0), (8.3, -10, 0, 0)],
                   l=[(0, 'hip'), (1.5, 'shade'), (5.4, 'hip')], r=[(0, 'hip')], lean=-3, feet=((1.6, .04, 26), (1.6, -.02, 24))),
        talk=dict(seconds=8., weight=[(0, -1), (4, .8)], look=[(0, 0, 0, 0), (1.4, 0, 7, 0), (2.5, 0, -2, 0), (4.3, 24, -4, 0), (6.4, 0, 0, 0)],
                  l=[(0, H), (.9, 'chop'), (4., 'point'), (6.2, H)], r=[(0, 'hip')], lean=-2, feet=((1.6, .04, 26), (1.6, -.02, 24)), move=.7)),
    'v_gacCan': dict(
        stand=dict(seconds=12., thick=0.035, weight=[(0, -.5), (6, .5)], look=[(0, -42, -2, 0), (2.9, 0, 0, 0), (4.6, 44, -2, 0), (8.2, 8, 6, 0), (10.3, -42, -2, 0)],
                   l=[(0, 'hip'), (8.4, 'belly'), (11, 'hip')], r=[(0, 'back_hip')], lean=-4, feet=((1.6, .0, 26), (1.6, .0, 26))),
        talk=dict(seconds=9., thick=0.035, weight=[(0, -.5), (4.5, .5)], look=[(0, 0, 0, 0), (2., 0, 8, 0), (3.2, 0, -2, 0), (5., 30, -2, 0), (7.2, 0, 0, 0)],
                  l=[(0, 'low'), (1.4, 'chop'), (4.8, 'point'), (7., 'low')], r=[(0, 'back_hip')], lean=-3, feet=((1.6, .0, 26), (1.6, .0, 26)))),
    'v_ganhCa': dict(
        stand=dict(seconds=10., weight=[(0, 1), (5, -1)], look=[(0, -6, 4, 0), (2.2, -32, 2, -8), (5.2, 36, 0, 0), (7.8, 8, 16, 0)],
                   l=[(0, 'hip'), (1.4, 'shoulder'), (5.2, 'hip')], r=[(0, 'hip')], feet=((1.5, .05, 22), (1.5, -.02, 20))),
        talk=dict(seconds=8., weight=[(0, 1), (4, -.8)], look=[(0, 0, 3, 0), (1.4, 0, 9, 3), (2.5, 0, 0, -3), (4.2, -22, 0, 0), (6.2, 0, 3, 0)],
                  l=[(0, 'hip')], r=[(0, 'chop'), (2.8, 'wide'), (4.4, 'point'), (6.2, 'hip')], feet=((1.5, .05, 22), (1.5, -.02, 20)), move=.7)),
    'v_khach1': dict(
        stand=dict(seconds=12., thick=0.012, weight=[(0, .5), (6, -.5)], look=[(0, 0, 8, 0), (2.6, -34, 0, -3), (6., 4, 16, 0), (8., 34, 2, 4), (10.8, 0, 8, 0)],
                   l=[(0, 'back_hip')], r=[(0, 'belly'), (6.2, 'chin'), (10., 'belly')], feet=((1.3, .02, 22), (1.3, .0, 22)), move=1.3),
        talk=dict(seconds=10., thick=0.012, weight=[(0, .5), (5, -.5)], look=[(0, 0, 2, 0), (2.2, 0, 9, 3), (4., 0, 0, -3), (6., -14, 0, 0), (8.3, 0, 2, 0)],
                  l=[(0, 'back_hip')], r=[(0, 'belly'), (1.8, 'low'), (4.2, 'offer'), (7., 'belly')], feet=((1.3, .02, 22), (1.3, .0, 22)), move=1.1)),
    'v_muaCa': dict(
        stand=dict(seconds=11., thick=0.026, weight=[(0, -.5), (5.5, .5)], look=[(0, 0, 10, 0), (2.2, 32, 16, 4), (5., 0, 0, 0), (7., -36, 10, -4), (9.6, 0, 10, 0)],
                   l=[(0, 'clasp')], r=[(0, 'clasp_over'), (5., 'back_hip'), (8.6, 'clasp_over')], feet=((1.1, .02, 14), (1.1, -.02, 14)), move=1.3),
        talk=dict(seconds=9., thick=0.026, weight=[(0, -.5), (4.5, .5)], look=[(0, 0, -4, 3), (2., 0, 5, -3), (3.6, 0, -6, 3), (5.6, 16, 2, 0), (7.4, 0, -4, 3)],
                  l=[(0, 'clasp'), (1.4, 'low'), (5., 'clasp')], r=[(0, 'back_hip')], feet=((1.1, .02, 14), (1.1, -.02, 14)))),
    'v_noiTro': dict(
        stand=dict(seconds=10., thick=0.012, weight=[(0, -1), (3.4, .8), (6.8, -.6)], look=[(0, 0, 12, 5), (2., 34, 2, 4), (4.8, 0, 16, -4), (7., -36, 0, -5), (9., 0, 12, 5)],
                   l=[(0, 'hold_arm')], r=[(0, H), (4.6, 'brow'), (6.8, H)], feet=((1.1, .06, 14), (1.1, .0, 10))),
        talk=dict(seconds=8., thick=0.012, weight=[(0, -1), (4, .7)], look=[(0, 0, 4, 5), (1.8, 0, 9, -3), (3.2, 0, 2, 4), (5., -14, 6, -4), (6.6, 0, 4, 5)],
                  l=[(0, 'hold_arm')], r=[(0, H), (1.2, 'low'), (3.6, 'offer'), (5.6, H)], feet=((1.1, .06, 14), (1.1, .0, 10)), move=.9)),
    'v_phoiCa': dict(
        stand=dict(seconds=11., thick=0.012, weight=[(0, -1), (3.8, .4), (7.6, -1)], look=[(0, -30, 0, -3), (2.4, 2, 18, 0), (6., 36, -2, 4), (9., -30, 0, -3)],
                   l=[(0, 'back_hip'), (3., 'thigh'), (6., 'back_hip')], r=[(0, 'back_hip'), (2.8, 'thigh'), (5.8, H), (8.6, 'back_hip')], lean=-3, feet=((1.4, .04, 20), (1.4, -.02, 20))),
        talk=dict(seconds=9., thick=0.012, weight=[(0, -1), (4.5, .6)], look=[(0, 0, 0, 4), (1.8, 0, 8, -3), (3., 0, -2, 4), (5., 20, 0, 4), (7., 0, 0, 4)],
                  l=[(0, 'wide'), (2.6, 'low'), (5., 'point'), (7.2, H)], r=[(0, 'back_hip')], feet=((1.4, .04, 20), (1.4, -.02, 20)))),
    'v_ruaThuyen': dict(
        stand=dict(seconds=10., thick=0.03, weight=[(0, 1), (5, -1)], look=[(0, 20, 0, 0), (2.4, 0, 20, 0), (5.2, -40, -2, 0), (7.8, 20, 0, 0)],
                   l=[(0, 'belly'), (5., H)], r=[(0, H), (5.4, 'nape'), (8.2, H)], feet=((1.6, .03, 26), (1.5, -.02, 24)), lean=-3),
        talk=dict(seconds=8., thick=0.03, weight=[(0, 1), (4, -.8)], look=[(0, 0, 0, -3), (1.8, 0, 6, 3), (3.4, 0, -4, -3), (5.4, 14, 0, 3)],
                  l=[(0, H)], r=[(0, 'belly'), (1.6, 'wide'), (4., 'nape'), (6.4, 'belly')], feet=((1.6, .03, 26), (1.5, -.02, 24)), move=.9)),
    'v_thoMoc': dict(
        stand=dict(seconds=11., weight=[(0, -1), (5.5, .8)], look=[(0, 10, 14, 4), (3., 34, 4, 6), (5.6, -6, 20, -3), (8., -36, -3, -3), (10., 10, 14, 4)],
                   l=[(0, 'hold_arm')], r=[(0, 'chin')], feet=((1.4, .07, 20), (1.3, -.02, 14))),
        talk=dict(seconds=9., weight=[(0, -1), (4.5, .6)], look=[(0, 0, 5, 3), (1.9, 0, 10, 0), (3.1, 0, 1, -3), (5., -18, 4, 0), (7., 0, 5, 3)],
                  l=[(0, 'hip')], r=[(0, 'chin'), (1.6, 'chop'), (4.8, 'point'), (7., 'chin')], feet=((1.4, .07, 20), (1.3, -.02, 14)))),
    'v_vaLuoi1': dict(
        stand=dict(seconds=12., weight=[(0, .6), (6, -.6)], look=[(0, 0, 12, 0), (2.4, -30, 4, -3), (5.4, 0, -6, 0), (8.2, 32, 6, 4), (10.8, 0, 12, 0)],
                   l=[(0, 'clasp'), (4.4, 'back_hip'), (9.2, 'clasp')], r=[(0, 'clasp_over'), (4.6, 'back_hip'), (9., 'clasp_over')], feet=((1.2, .02, 18), (1.2, .0, 18)), move=1.4),
        talk=dict(seconds=10., weight=[(0, .5), (5, -.5)], look=[(0, 0, 2, 0), (2.2, 0, 8, 0), (4., 0, 0, 3), (6., 12, 6, 0), (8.2, 0, 2, 0)],
                  l=[(0, 'low'), (5., 'clasp')], r=[(0, 'low'), (2., 'offer'), (4.8, 'clasp_over')], feet=((1.2, .02, 18), (1.2, .0, 18)), move=1.1)),
}


def clips(name):
    return {clip: perform(script, clip) for clip, script in PEOPLE.get(name, {}).items()}
