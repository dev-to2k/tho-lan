"""Vật liệu nhãn cầu: mống mắt, lòng trắng, đốm sáng."""
import numpy as np
import body as B
from bakelib import lin, mix, ss

unit = B.unit
IRIS = .62                                                    # bán kính mống mắt, radian trên nhãn cầu


def paint(p, at, nguoi):
    d = unit(at['eye'])
    gaze = unit(np.array([0, .035, 1.]))                      # nhìn thẳng, hơi ngước để mí trên che đỉnh mống
    a = np.arccos(np.clip(d @ gaze, -1, 1))
    up, side = d[:, 1] - gaze[1], d[:, 0]
    t, turn = a / IRIS, np.arctan2(up, side)
    ray = .5 + .25 * np.sin(turn * 41 + 3 * np.sin(turn * 5)) + .25 * np.sin(turn * 23 + t * 6)
    iris = lin(nguoi['mau']['mong_mat']) * ((.65 + .6 * ray) * np.clip(1.0 - 1.1 * up / np.sin(IRIS), .30, 1.9))[:, None]
    iris = mix(iris, lin('0d0705'), ss(.80, .98, t))
    white = mix(lin('e9dfd8'), lin('b99c90'), np.maximum(ss(.55, 1., np.abs(side)), ss(.02, .24, up) * .75))      # bóng mi trên
    c = mix(mix(iris, white, ss(.96, 1.05, t)), lin('040303'), ss(.44, .37, t))
    for x, y, r, k in ((-.17, .17, .085, 1.), (.16, -.20, .045, .45)):                                                # đốm sáng trong mắt
        c = mix(c, lin('ffffff'), ss(r, r * .7, np.hypot(side - x, up - y)) * k)
    return c, np.full(len(p), .12), a * 0
