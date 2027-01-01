"""Chuyển động của thợ lặn: bốn clip bơi ở đây, đứng, đi, đi nhanh, chạy, bưng lấy từ land.py. Hợp đồng ở build.py: CLIPS = {tên: (giây, số khoá, pose)}.

Khi bơi, thân luôn DỰNG ĐỨNG trong file (đầu +Y), game tự đặt nằm ngang khi bơi. Mọi thứ là tổng sin tần số nguyên nên clip lặp khít.
Dấu góc quanh +X: gập gối +, duỗi mũi chân +, đùi đưa ra trước -, ngửa đầu -. Lá chân vịt trễ ra sau (-Z) là +.
Tay giải bằng IK hai khúc trong hệ của xương chest: cho chỗ cổ tay, hướng khuỷu, hướng bàn tay và lòng bàn tay.
"""
import numpy as np
import land
from rig import SIDES, TAU, arm, body, cos, leg, rx, ry, rz, sin



def idle(u):
    t, o = TAU * u, {}
    breath = sin(t)
    sway = lambda amp, lag: amp * sin(t - lag)                 # người đu đưa từ hông lên đầu, khúc sau trễ hơn khúc trước
    # đầu ngẩng thêm 15 độ cho mặt ra khỏi bóng, người bù lại 2, 3 cm để mắt đứng chỗ cũ (góc thứ nhất bám theo mắt)
    o['root'] = [.010 * sin(t + .5), .016 * sin(t - .6) - .022, .008 * sin(2 * t) + .025]
    body(o, hips=rx(3 + sway(1.5, -1)) * ry(3 + sway(2.5, 0)) * rz(-2 + sway(1.5, 0)),
         spine=rx(.5 + 1.6 * breath) * rz(1 + sway(1.5, .5)), chest=rx(-1 - 3.6 * breath) * ry(-5 + sway(2.5, .8)) * rz(2 + sway(1.8, .9)),
         neck=rx(-16.5 + 1.6 * sin(t - .5)) * ry(1 + sway(2.5, 1.3)), head=rx(-17.5 + 1.5 * sin(t - .9)) * ry(2 + sway(4, 1.7)) * rz(-2 + sway(1.8, 1.8)))
    # chân trái co phía trước quạt nhẹ, chân phải thả dài phía sau, hai bên lệch pha không tròn nửa vòng
    for s, lag, flex, kick, knee, bend in (('l', 0, 27, 8, 44, 11), ('r', 2.5, 7, 10, 19, 9)):
        w = 2 * t - lag
        leg(o, s, flex + kick * sin(w) + 2 * sin(t - lag), knee + bend * cos(w + np.pi - .5), 42 + 7 * cos(w - .4),
            10 + 9 * cos(w - .5), 2 + 12 * cos(w - 1.1), abd=3 + 1.5 * cos(w), twist=-2)
    # tay trái khoả số 8 nhỏ trước bụng, lòng bàn tay nghiêng theo chiều quét
    a = 2 * t
    arm(o, 'l', [.340 + .060 * sin(a), .235 + .022 * sin(2 * a), .330 + .025 * cos(a)], [.3, -.9, -.3],
        [.14 + .22 * sin(a - .5), -.05 + .10 * sin(2 * a - .6), 1], [-.42 * cos(a), -1, .1 - .1 * sin(2 * a)],
        rz(2 + 3 * breath), 26 + 5 * sin(a - .9))
    # tay phải buông nửa duỗi, trôi theo thân: cổ tay trễ hơn ngực, bàn tay trễ hơn cổ tay
    arm(o, 'r', [.315 + .022 * sin(t - 1.4), .055 + .012 * sin(t - .8), .150 + .035 * sin(t - 1.7)], [.5, -.1, -1],
        [.02 + .10 * sin(t - 2.2), -1, .62 + .18 * sin(t - 2.5)], [-1, -.1, -.45], rz(1 - 3 * breath), 25 + 5 * sin(t - 2.6))
    return o


def swim(u):
    t, o = TAU * u, {}
    c = 2 * t
    breath = sin(t)
    o['root'] = [0, -.002, .012 * sin(2 * c + .6) + .035]       # bù chỗ mắt như ở idle
    roll = sin(c - .25)                                        # chân trái đưa trước thì hông trái đưa trước
    body(o, hips=ry(-4.5 * roll) * rz(1.2 * cos(c)), spine=ry(1.5 + 3 * roll) * rx(-2 + breath), chest=ry(3 + 4.5 * sin(c - .55)) * rx(-4 - 2.2 * breath) * rz(-2 + sin(t - .6)),
         neck=rx(-31.5 + .8 * breath) * ry(-2 - 1.5 * sin(c - .5)), head=rx(-37.5 + 1.2 * sin(2 * c)) * ry(-2 - 1.5 * sin(c - .5) + 1.5 * sin(t - 1)))
    for s, k in SIDES:
        w = c + (0 if k > 0 else np.pi)
        bend = (1 + cos(w + np.pi / 2 - .35)) / 2              # gối gập quanh lúc đùi ở sau cùng, duỗi thẳng khi quất tới
        leg(o, s, 7 + 19 * sin(w), 5 + 20 * bend ** 2, 54 + 7 * cos(w - .3), 11 + 17 * cos(w - .65), 24 * cos(w - 1.35), abd=-2)
    # tay trái đưa tới trước dẫn hướng, khuỷu hơi gập, lòng bàn tay úp xuống đáy
    arm(o, 'l', [.265 + .018 * sin(t - .5), .965 + .008 * sin(t), .205 + .022 * sin(t - 1.2)], [.45, 0, .9],
        [-.04 + .08 * sin(t - 1.3), 1, .16 + .10 * sin(t - 2)], [-.15 + .12 * sin(t - 1.6), -.1, 1], rz(20 + 2 * breath), 20 + 4 * sin(t - 2.4))
    # tay phải thả dọc thân, lòng bàn tay áp về đùi, lắc nhẹ theo nhịp lăn của ngực
    arm(o, 'r', [.308 + .008 * sin(t - 1), -.030, .030 + .018 * sin(c - 1.2)], [.55, .1, -1],
        [-.02, -1, .14 + .07 * sin(c - 1.8)], [-1, -.05, -.25], rz(4 - 1.5 * breath), 28 + 4 * sin(c - 2.3))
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
    # tay trái quạt nước vòng rộng bên hông, tay phải thấp và gần người hơn, quạt nhỏ, trễ nhịp
    a = 2 * t
    arm(o, 'l', [.435 + .035 * sin(a), .235 + .015 * sin(2 * a), .255 + .06 * cos(a)], [.45, -.8, -.5],
        [.55 + .22 * sin(a - .5), -.06, 1], [-.35 * cos(a), -1, .05], rz(4 + 2 * sin(t)), 22 + 5 * sin(a - .9))
    a = 2 * t - 2.1
    arm(o, 'r', [.370 + .030 * sin(a), .105 + .015 * sin(2 * a), .225 + .035 * cos(a)], [.45, -.6, -.8],
        [.30 + .18 * sin(a - .5), -.50 + .08 * sin(a), 1], [-.25 - .30 * cos(a), -1, -.35], rz(-1 - 2 * sin(t - .4)), 28 + 5 * sin(a - .9))
    return o


CLIPS = {'idle': (4.0, 41, idle), 'swim': (2.0, 33, swim), 'sprint': (1.2, 31, sprint), 'surface': (3.0, 31, surface),
         **{name: land.CLIPS[name] for name in ('stand', 'walk', 'stride', 'run', 'carry')}}
