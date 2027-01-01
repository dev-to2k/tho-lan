"""Nhãn cầu: mống mắt nhiều thớ, viền mống, lòng trắng có bóng mí và gân mờ, giác mạc ướt.

Chỉ dùng màu, normal, độ nhám glTF thường. Giác mạc là một vòm nướng trong normal, nhám .06 nên tự bắt nắng và bầu trời;
thêm một đốm sáng nhỏ nướng trong màu để mắt vẫn có hồn khi ngược sáng hoặc dưới nước.
Màu: mau.mong_mat. Tuỳ chọn mau.long_trang, da_mat.mat_do 0..1 (mắt đỏ, già).
"""
import numpy as np
import body as B
from bakelib import fbm, lin, mix, noise, ss

unit = B.unit
IRIS = .55                                                    # bán kính mống mắt, radian trên nhãn cầu
PUPIL = .36                                                   # đồng tử so với mống
GAZE = unit(np.array([0, .06, 1.]))                           # hơi ngước để mí trên che đỉnh mống
LID = {}                                                      # mép mí trên: bên -> (ngang, lên) tính theo hướng trên nhãn cầu


def set_lids(rims):
    """rims: skin.rims, hai đường mép mí trên. Gọi trước khi nướng để bóng mí đổ đúng chỗ."""
    for rim in rims:
        s = np.sign(rim[:, 0].mean())
        d = unit(rim - [s * B.J_EYE[0], *B.J_EYE[1:]])
        k = np.argsort(d[:, 0])
        LID[s] = d[k, 0], d[k, 1]


def paint(p, at, nguoi):
    mau = nguoi['mau']
    red = nguoi.get('da_mat', {}).get('mat_do', .15)
    d = unit(at['eye'])
    a = np.arccos(np.clip(d @ GAZE, -1, 1))
    up, side = d[:, 1] - GAZE[1], d[:, 0]
    t, turn = a / IRIS, np.arctan2(up, side)
    ring = np.stack([np.cos(turn), np.sin(turn)], 1)
    at['ao'] = 1 - .45 * (1 - at['ao'])

    # thớ mống: sợi dài uốn nhẹ từ đồng tử ra viền, xen hốc tối
    fiber = lambda k, along, seed: noise(np.c_[ring * k, t * along], seed)
    bend = .10 * (fbm(np.c_[ring * 3, t * 3], 2, 1) - .5)
    ring2 = np.stack([np.cos(turn + bend), np.sin(turn + bend)], 1)
    fine = noise(np.c_[ring2 * 17, t * 2.2], 2) * .55 + noise(np.c_[ring2 * 34, t * 3.0], 3) * .45
    wide = fiber(5.5, 2.5, 4)
    light = .34 + .52 * ss(.25, .85, fine) * (.65 + .5 * wide)
    light *= 1 - .35 * ss(.62, .85, fiber(8, 5, 5)) * ss(.5, .7, t)
    base = lin(mau['mong_mat'])
    base = mix(base, np.full(3, base @ [.2126, .7152, .0722]), .22) * .88                          # nắng gắt làm nâu ngả đỏ cam, kéo bớt về nâu trầm
    warm = base * [1.05, 1.2, 1.25]
    collar = np.exp(-((t - .52 - .05 * (fine - .5)) / .07) ** 2)                                  # vành hoa quanh đồng tử
    iris = mix(base, warm, np.clip(collar * .8 + .25 * wide, 0, 1)) * light[:, None]
    iris = iris * np.clip(1.10 - .95 * up / np.sin(IRIS), .45, 1.6)[:, None]                     # sáng xuyên giác mạc dồn xuống dưới
    iris = mix(iris, base * .10, ss(.74, 1.0, t) * .88)                                           # viền mống
    iris = mix(iris, lin('060404'), ss(PUPIL + .035, PUPIL - .025, t + .02 * (fine - .5)))

    # lòng trắng: ngà, hồng dần về khoé, gân mảnh
    edge = ss(.50, 1.15, a)
    white = mix(lin(mau.get('long_trang', 'e4dcd3')), lin('c99a8c'), edge * (.45 + .35 * red))
    white = white * (.94 + .10 * fbm(d * 5, 3, 7))[:, None]
    vein = ss(.05, .012, np.abs(fbm(np.c_[d[:, 0] * 5, d[:, 1] * 15, d[:, 2] * 5], 3, 8) - .5)) * ss(.62, .95, a)
    white = mix(white, lin('b8584c'), vein * (.16 + .5 * red))
    c = mix(iris, white, ss(.95, 1.07, t))

    # bóng mí trên đổ xuống, mềm
    lid = np.full(len(p), .22)
    for s, (lx, ly) in LID.items():
        k = p[:, 0] * s > 0
        lid[k] = np.interp(side[k], lx, ly)
    drop = lid - d[:, 1]                                                                           # cách mép mí trên, hướng xuống
    shade = ss(.25, -.02, drop)
    c = c * mix(np.ones(3), lin('85706c'), shade * .92)

    # đốm sáng nướng: một ô mềm phía nắng, một vệt mờ đối diện
    spot = lambda x, y, rx, ry: ss(1.25, .70, ((np.abs(side - x) / rx) ** 2.6 + (np.abs(up - y) / ry) ** 2.6) ** (1 / 2.6))
    c = mix(c, lin('f4f7fa'), np.clip(spot(-.13, .005, .058, .060) * .80 + spot(.17, -.19, .050, .032) * .16, 0, 1))

    c = c * mix(lin('6b4f49'), np.ones(3), ss(.2, 3.2, at['mep'][:, 0]))                          # bóng mi cả trên lẫn dưới
    wet = ss(1.22, 1.0, t)
    dome = .0 + 1.1 * np.sqrt(np.clip(1 - (t / 1.18) ** 2, 0, 1)) * wet                            # mm
    return c, .42 - .36 * wet, dome + .03 * vein
