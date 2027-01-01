"""Chuyển động của thợ lặn. Hợp đồng ở build.py: CLIPS = {tên: (giây, số khoá, pose)}.

Thân luôn DỰNG ĐỨNG trong file (đầu +Y), game tự đặt nằm ngang khi bơi. Mọi thứ là tổng sin tần số nguyên nên clip lặp khít.
Dấu góc quanh +X: gập gối +, duỗi mũi chân +, đùi đưa ra trước -, ngửa đầu -. Lá chân vịt trễ ra sau (-Z) là +.
Tay giải bằng IK hai khúc trong hệ của xương chest: cho chỗ cổ tay, hướng khuỷu, hướng bàn tay và lòng bàn tay.
"""
import numpy as np
from scipy.spatial.transform import Rotation as R
from skeleton import FIN_DIR, JOINTS, MH, NAMES, to_model

TAU = 2 * np.pi
sin, cos = np.sin, np.cos
SIDES = (('l', 1), ('r', -1))
J = dict(zip(NAMES, JOINTS))
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
rot = lambda axis, deg: R.from_rotvec(np.asarray(axis, float) * np.radians(deg))
rx, ry, rz = (lambda d, a=a: rot(a, d) for a in np.eye(3))
FIN_HINGE = {s: unit(np.cross((0, 1, 0), FIN_DIR[s])) for s in 'lr'}


def frame(a, b):
    """Ma trận cột: a, phần của b vuông góc a, tích có hướng."""
    a = unit(a)
    b = unit(b - a * (a @ b))
    return np.stack([a, b, np.cross(a, b)], 1)


def palm_rest(s):
    i, p = (to_model(MH[f'finger{k}-1.{s.upper()}'][0]) - J['hand_' + s] for k in (2, 5))
    return unit(np.cross(p, i) if s == 'l' else np.cross(i, p))


ARM = {}
for _s, _ in SIDES:
    _u, _f, _h = J['forearm_' + _s] - J['upperarm_' + _s], J['hand_' + _s] - J['forearm_' + _s], J['fingers_' + _s] - J['hand_' + _s]
    _hinge, _palm = np.cross(_u, _f), palm_rest(_s)
    ARM[_s] = dict(lu=np.linalg.norm(_u), lf=np.linalg.norm(_f), U=frame(_u, _hinge), F=frame(_f, _hinge), H=frame(_h, _palm), f=unit(_f), curl=unit(np.cross(_h, _palm)))


def arm(out, s, wrist, pole, fingers, palm, clavicle=R.identity(), curl=14., share=.55):
    """wrist/pole/fingers/palm viết cho tay TRÁI (+X ra ngoài), tay phải tự lật gương."""
    a, k = ARM[s], np.array([1 if s == 'l' else -1, 1, 1])
    wrist, pole, fingers, palm = (np.asarray(v, float) * k for v in (wrist, pole, fingers, palm))
    sh = J['shoulder_' + s] + clavicle.apply(J['upperarm_' + s] - J['shoulder_' + s])
    to = wrist - sh
    d = min(np.linalg.norm(to), .992 * (a['lu'] + a['lf']))
    to = unit(to)
    along = (a['lu'] ** 2 - a['lf'] ** 2 + d * d) / (2 * d)
    side = unit(pole - to * (to @ pole))
    u = to * along + side * np.sqrt(a['lu'] ** 2 - along ** 2)
    f = to * d - u
    hinge = np.cross(u, f)
    Ru = R.from_matrix(frame(u, hinge) @ a['U'].T)
    Rf = R.from_matrix(frame(f, hinge) @ a['F'].T)
    Rh = R.from_matrix(frame(fingers, palm) @ a['H'].T)
    # chia phần vặn (sấp/ngửa) của bàn tay cho cẳng tay, cổ tay đỡ bị xoắn
    q = (Rf.inv() * Rh).as_quat()
    q = q if q[3] >= 0 else -q
    Rf = Rf * R.from_rotvec(a['f'] * 2 * np.arctan2(q[:3] @ a['f'], q[3]) * share)
    for bone, r in (('shoulder', clavicle), ('upperarm', clavicle.inv() * Ru), ('forearm', Ru.inv() * Rf), ('hand', Rf.inv() * Rh), ('fingers', rot(a['curl'], curl))):
        out[f'{bone}_{s}'] = r.as_rotvec()


def leg(out, s, flex, knee, ankle, fin1, fin2, abd=0., twist=0.):
    k = 1 if s == 'l' else -1
    for bone, r in (('thigh', rz(k * abd) * rx(-flex) * ry(k * twist)), ('shin', rx(knee)), ('foot', rot(FIN_HINGE[s], ankle)),
                    ('fin1', rot(FIN_HINGE[s], fin1)), ('fin2', rot(FIN_HINGE[s], fin2))):
        out[f'{bone}_{s}'] = r.as_rotvec()


def body(out, **rotations):
    out.update({bone: r.as_rotvec() for bone, r in rotations.items()})


def idle(u):
    t, o = TAU * u, {}
    breath = sin(t)
    o['root'] = [.008 * sin(t + .5), .018 * sin(t - .6), .010 * sin(2 * t)]
    body(o, hips=rx(3 + 1.5 * sin(t + 1)) * ry(2 * sin(t)) * rz(1.2 * sin(t + 2)),
         spine=rx(-1 - 1.2 * breath), chest=rx(1 - 2.0 * breath) * ry(-1.5 * sin(t)),
         neck=rx(-3 + 2 * sin(t - .5)) * ry(3 * sin(t + .9)), head=rx(-3 + 1.5 * sin(t - .9)) * ry(5 * sin(t + .6)) * rz(1.5 * sin(t + 2)))
    for s, k in SIDES:
        w = 2 * t + (0 if k > 0 else np.pi)
        leg(o, s, 15 + 12 * sin(w) + 2 * k * sin(t), 24 + 13 * cos(w + np.pi - .5), 42 + 7 * cos(w - .4),
            10 + 10 * cos(w - .5), 2 + 13 * cos(w - 1.1), abd=2.5 + 2 * cos(w), twist=-2)
        # tay khoả số 8 trước bụng, lòng bàn tay nghiêng theo chiều quét
        a = 2 * t + .35 * k
        arm(o, s, [.325 + .075 * sin(a), .215 + .028 * sin(2 * a), .315 + .03 * cos(a)], [.75, -.55, -.45],
            [.22 + .22 * sin(a - .5), -.12 + .10 * sin(2 * a - .6), 1], [-.42 * cos(a), -1, .1 - .1 * sin(2 * a)],
            rz(k * (2 + 2 * breath)), 16 + 4 * sin(a - .9))
    return o


def swim(u):
    t, o = TAU * u, {}
    c = 2 * t
    o['root'] = [0, 0, .012 * sin(2 * c + .6)]
    roll = sin(c - .25)                                        # chân trái đưa trước thì hông trái đưa trước
    body(o, hips=ry(-4.5 * roll) * rz(1.2 * cos(c)), spine=ry(3 * roll) * rx(-2), chest=ry(4.5 * sin(c - .55)) * rx(-4),
         neck=rx(-19) * ry(-1.5 * sin(c - .5)), head=rx(-25 + 1.2 * sin(2 * c)) * ry(-1.5 * sin(c - .5)))
    for s, k in SIDES:
        w = c + (0 if k > 0 else np.pi)
        bend = (1 + cos(w + np.pi / 2 - .35)) / 2              # gối gập quanh lúc đùi ở sau cùng, duỗi thẳng khi quất tới
        leg(o, s, 7 + 22 * sin(w), 5 + 23 * bend ** 2, 54 + 7 * cos(w - .3), 11 + 17 * cos(w - .65), 24 * cos(w - 1.35), abd=-2)
        arm(o, s, [.312 + .008 * sin(t + k), -.038, .035 - .022 * k * sin(c - .9)], [.55, .1, -1],
            [-.02, -1, .10 - .08 * k * sin(c - 1.4)], [-1, -.05, -.25], rz(-k * 4), 18 + 3 * sin(c + k))
    return o


# sprint: cổ tay (x ra ngoài, z) của hai tay chồng nhau, tay trái nằm phía bụng
STACK = dict(l=(0, .075), r=(0, .025))
TILT = dict(l=.02, r=-.08)                                  # bàn tay chúi ra trước (+) hay ngả ra sau (-)


def sprint(u):
    t, o = TAU * u, {}
    # góc tuyệt đối của từng khúc: sóng chạy từ ngực xuống chót lá, khúc sau trễ hơn khúc trước
    wave = lambda amp, lag: amp * sin(t - lag)
    chest, spine, hips, thigh, shin = wave(7, 0), wave(8, .45), wave(11, .95), wave(20, 1.55) - 11, wave(31, 2.45) + 18
    o['root'] = [0, .008 * cos(2 * t), -.05 * cos(t - .95)]
    body(o, hips=rx(hips), spine=rx(spine - hips), chest=rx(chest - spine),
         neck=rx(-7 - .35 * chest), head=rx(-9 - .35 * chest - 1.5 * sin(t - .4)))
    v = t + 1.0                                                # cos(v) cùng pha với vận tốc bàn chân
    for s, k in SIDES:
        leg(o, s, hips - thigh, shin - thigh, 53 + 7 * cos(v - .25), 11 + 18 * cos(v - .55), 26 * cos(v - 1.3), abd=-1.5)
        # hai tay giữ mũi tên: ngực cúi/ngửa bao nhiêu thì tay bù lại phần lớn
        fix = rx(-.7 * chest + 2 * sin(t + .6))
        aim = lambda v, pivot=np.array([0, .5, .03]): fix.apply(np.subtract(v, pivot)) + pivot
        x, z = STACK[s]
        arm(o, s, aim([x, .998, z]), fix.apply([1, -.1, -.25]), fix.apply([-.13, 1, TILT[s]]), fix.apply([.1, 0, 1]), rz(k * 24), 4)
    return o


def surface(u):
    t, o = TAU * u, {}
    o['root'] = [.008 * sin(t), .014 * sin(2 * t + .4) + .008 * sin(t), .008 * cos(t)]
    body(o, hips=rx(7 + 1.2 * sin(2 * t)) * ry(2.5 * sin(2 * t)) * rz(1.2 * sin(t)), spine=rx(-3 - sin(t)), chest=rx(-3 - 1.5 * sin(t)) * ry(-2 * sin(2 * t)),
         neck=rx(-3 + sin(t + 1)) * ry(3 * sin(t)), head=rx(-2 + 1.5 * sin(t + .4)) * ry(5 * sin(t - .3)) * rz(-1.2 * sin(t)))
    for s, k in SIDES:
        w = 2 * t + (0 if k > 0 else np.pi)
        leg(o, s, 48 + 9 * sin(w), 66 + 24 * cos(w), 34 + 9 * sin(w - .9), 8 + 11 * cos(w - 1.5), 14 * cos(w - 2.2),
            abd=12 + 5 * cos(w + .8), twist=-2 - 13 * sin(w + .3))
        a = 2 * t + .25 * k
        arm(o, s, [.575 - .02 * sin(a) ** 2, .375 + .012 * sin(2 * a), .17 + .10 * sin(a)], [.15, -.8, -.6],
            [1, -.04, .42 + .30 * sin(a - .5)], [0, -1, .40 * cos(a)], rz(k * (5 + 2 * sin(t))), 13 + 4 * sin(a - .9))
    return o


CLIPS = {'idle': (4.0, 41, idle), 'swim': (2.0, 33, swim), 'sprint': (1.2, 31, sprint), 'surface': (3.0, 31, surface)}
