"""Khuôn mặt của Bảy: màu da mặt, môi, viền mi, chân tóc và nhãn cầu. Hình dáng nằm ở mh/mat.json (xem target.py), tóc và lông mày ở toc.py."""
import numpy as np
import body as B
import toc
from bakelib import fbm, lin, mix, noise, ss

EYE, unit, lerp = B.J_EYE, B.unit, B.lerp
IRIS = .62                                                    # bán kính mống mắt, radian trên nhãn cầu


def eyeballs():
    """Nửa trước hai nhãn cầu, mịn và tròn đều. Thuộc tính eye: hướng trên nhãn cầu, trục z là hướng nhìn."""
    Q = toc.group_faces('helper-l-eye', 'helper-r-eye')
    P = B.BP.copy()
    Q = Q[P[Q].mean(1)[:, 2] > EYE[2] + .0]
    m = B.Mesh(P, Q, P[Q][..., :2], W=B.head_only(len(P))).take(np.arange(len(Q)))
    m = B.subdivide(m, 2)
    dirs, r = np.zeros_like(m.P), None
    for s in (1, -1):
        on = m.P[:, 0] * s > 0
        c = np.array([s * EYE[0], EYE[1], EYE[2]])
        d = unit(m.P[on] - c)
        r = np.linalg.norm(m.P[on] - c, axis=1).mean() * 1.012
        m.P[on] = c + d * r
        dirs[on] = d
    m.A['eye'] = dirs
    return m


def paint_eye(p, at):
    d = unit(at['eye'])
    gaze = unit(np.array([0, .035, 1.]))                      # nhìn thẳng, hơi ngước để mí trên che đỉnh mống
    a = np.arccos(np.clip(d @ gaze, -1, 1))
    up, side = d[:, 1] - gaze[1], d[:, 0]
    t, turn = a / IRIS, np.arctan2(up, side)
    ray = .5 + .25 * np.sin(turn * 41 + 3 * np.sin(turn * 5)) + .25 * np.sin(turn * 23 + t * 6)
    iris = lin('6b3d22') * ((.65 + .6 * ray) * np.clip(1.0 - 1.1 * up / np.sin(IRIS), .30, 1.9))[:, None]
    iris = mix(iris, lin('0d0705'), ss(.80, .98, t))
    white = mix(lin('e9dfd8'), lin('b99c90'), np.maximum(ss(.55, 1., np.abs(side)), ss(.02, .24, up) * .75))      # bóng mi trên
    c = mix(mix(iris, white, ss(.96, 1.05, t)), lin('040303'), ss(.44, .37, t))
    for x, y, r, k in ((-.17, .17, .085, 1.), (.16, -.20, .045, .45)):                                                # đốm sáng trong mắt
        c = mix(c, lin('ffffff'), ss(r, r * .7, np.hypot(side - x, up - y)) * k)
    return c, np.full(len(p), .12), a * 0


def paint(p, skin, r, h, at, fine):
    """Vẽ thêm lên màu da thân để mặt cùng tông với người"""
    x, y, z = np.abs(p[:, 0]), p[:, 1] - EYE[1], p[:, 2] - EYE[2]
    g = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) * (z > -.045)
    skin = mix(skin, lin('d08a70'), np.clip(g(.044, -.030, .020, .014) * .9 + g(0, -.036, .013, .012), 0, 1) * .34)
    skin = mix(skin, lin('cf8068'), ss(.066, .074, x) * ss(-.05, -.04, y) * ss(.03, .015, y) * (z < -.04) * .35)         # tai
    skin = mix(skin, lin('b5886c'), g(.030, .012, .017, .006) * .30)                                                      # hốc mắt
    lip = at['lip'][:, 0]
    skin = mix(skin, lin('b06a5c') * (.94 + .12 * fine)[:, None], ss(.15, .75, lip) * .72)
    skin = mix(skin, lin('1c120f'), toc.brow_mask(p) * .50)
    skin = mix(skin, lin('120b0a'), at['lash'][:, 0] * .85)
    hair, top = at['hair'][:, 0], at['top'][:, 0]
    s = B.strands(np.arctan2(p[:, 0], .10 + 0 * x), p[:, 2], 71)                                                         # vệt chải dọc từ trán ra sau
    dots = noise(p * 1500, 72)
    shave = np.clip(hair * (.80 + .35 * (dots - .5) + .12 * (fine - .5)), 0, .92)
    skin = mix(skin, lin('17120f') * (.8 + .5 * dots)[:, None], shave)
    skin = mix(skin, lin('0b0a0b') * (.5 + 1.5 * s)[:, None], ss(.25, .75, top + (s - .5) * .5))
    dry = np.maximum(hair * .8, top)
    return skin, lerp(r - .10 * ss(.3, .8, lip), .62, dry), lerp(h, (dots - .5) * .5 * hair + s * 1.6 * top, dry)
