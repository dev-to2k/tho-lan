"""Màu da mặt, môi, viền mi, chân tóc. Vẽ thêm lên màu da thân nên mặt cùng tông với người."""
import numpy as np
import body as B
import mat
from bakelib import lin, mix, noise, ss

EYE, lerp = B.J_EYE, B.lerp


def paint(p, skin, r, h, at, fine, nguoi):
    """Vẽ thêm lên màu da thân để mặt cùng tông với người"""
    mau = nguoi['mau']
    x, y, z = np.abs(p[:, 0]), p[:, 1] - EYE[1], p[:, 2] - EYE[2]
    g = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) * (z > -.045)
    skin = mix(skin, lin(mau['ma']), np.clip(g(.044, -.030, .020, .014) * .9 + g(0, -.036, .013, .012), 0, 1) * .34)
    skin = mix(skin, lin('cf8068'), ss(.066, .074, x) * ss(-.05, -.04, y) * ss(.03, .015, y) * (z < -.04) * .35)         # tai
    skin = mix(skin, lin('b5886c'), g(.030, .012, .017, .006) * .30)                                                      # hốc mắt
    lip = at['lip'][:, 0]
    skin = mix(skin, lin(mau['moi']) * (.94 + .12 * fine)[:, None], ss(.15, .75, lip) * .72)
    skin = mix(skin, lin(mau['long_may']), mat.brow_mask(p, nguoi['long_may']) * .50)
    skin = mix(skin, lin('120b0a'), at['lash'][:, 0] * .85)
    skin = mix(skin, lin('3a1a16'), at['slit'][:, 0] * .8)
    hair, top = at['hair'][:, 0], at['top'][:, 0]
    s = B.strands(np.arctan2(p[:, 0], .10 + 0 * x), p[:, 2], 71)                                                         # vệt chải dọc từ trán ra sau
    dots = noise(p * 1500, 72)
    shave = np.clip(hair * (.90 + .25 * (dots - .5) + .12 * (fine - .5)), 0, .95)
    skin = mix(skin, lin('100e0e') * (.8 + .5 * dots)[:, None], shave)
    skin = mix(skin, lin('0b0a0b') * (.5 + 1.5 * s)[:, None], ss(.25, .75, top + (s - .5) * .5))
    dry = np.maximum(hair * .8, top)
    return skin, lerp(r - .10 * ss(.3, .8, lip), .62, dry), lerp(h, (dots - .5) * .5 * hair + s * 1.6 * top, dry)
