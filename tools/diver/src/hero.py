"""Bảy, 24 tuổi: thân trần sáu múi, tóc, quần đùi, găng len. build() trả về 'body' và 'outfit_start'.

Dùng lại công cụ của body.py. Lưới dày có cơ tạc bằng muscle.py, nướng sang lưới nhẹ chung UV.
"""
import numpy as np, bpy
import body as B
import muscle
import skeleton as S
from bakelib import fbm, lin, mix, noise, ss

J, EYE, unit, lerp = B.J, B.J_EYE, B.unit, B.lerp
SKIN = 2048
KY = muscle.KY
ARMPIT = np.array([.155 / muscle.KX, .395 / KY])


def skin_region():
    """Da nhìn thấy: bỏ phần nằm sâu trong quần, trong găng, hốc mắt trong và khoang miệng."""
    u, c = S.VT[B.BUV].mean(1), B.CEN
    inner = (u[:, 0] < .16) & (u[:, 1] > .54) & (u[:, 1] < .64) | (u[:, 0] > .755) & (u[:, 1] < .142)
    inner &= B.W_HEAD[B.BF].mean(1) > .5
    t = np.where(c[:, 0] > 0, B.arm_t(c, 'l'), B.arm_t(c, 'r'))
    in_glove = (B.ON_ARM > .9) & (t > B.CUFF + .07)
    in_shorts = (c[:, 1] < B.SHORTS_TOP - .03) & (c[:, 1] > B.SHORTS_HEM + .09) & (B.ON_ARM < .3)
    return ~(inner | in_glove | in_shorts)


def make_skin():
    m = B.region(skin_region())
    dent = ss(.05, .02, np.abs(m.P[:, 0])) * ss(-.0, -.02, m.P[:, 2]) * ss(.09, .12, m.P[:, 1]) * ss(.27, .23, m.P[:, 1])
    m.P = lerp(m.P, m.smooth(m.P, 10), dent[:, None])                     # target cơ để lại một hố ở thắt lưng
    m = B.subdivide(m, 2)
    n = unit(m.smooth(m.normals(), 6))
    h = m.smooth(muscle.sculpt(m.P, n, m.A['W'], 1.15), 1)
    m.A['crease'] = np.clip((m.smooth(h, 14) - h) / 3, -1, 1)           # dương: khe, âm: gồ
    tuck = ss(B.SHORTS_TOP + .002, B.SHORTS_TOP - .014, m.P[:, 1]) * (m.P[:, 1] > B.SHORTS_TOP - .2) * ss(.5, .3, m.A['arm'].max(1))
    m.P = m.P + n * (h * .001 * (1 - tuck) - .007 * tuck)[:, None]         # da chui vào trong cạp quần
    line = B.hairline(m.P) + .007 * (fbm(m.P * 80, 3) - .5)
    q = np.abs(m.P - [0, EYE[1] - .005, .03])
    ear = (q[:, 0] > .070) & (q[:, 1] < .037) & (q[:, 2] < .034)
    hair = np.where(ear | (m.P[:, 1] < EYE[1] - .09), 0, m.smooth(ss(-.002, .012, line), 1))
    a, r = B.hair_field(m.P)
    lump = fbm(np.stack([np.cos(a) * 5, np.sin(a) * 5, r * 12], 1), 2, 3) - .5
    m.A['hair'] = hair
    m.P = m.P + m.normals() * (hair * (.006 + .008 * lump + .006 * ss(.0, .06, line)))[:, None]
    return m


def hair_strands(m, strips, count):
    """Tóc ướt dày, vuốt ra sau và xoã lọn ở trán. Dùng hair_locks của body.py trên vùng đầu."""
    faces = np.flatnonzero(m.A['hair'][m.Q].max(1) > .05)
    return B.hair_locks(m.take(faces), strips, count)


# ---------- màu da ----------
def paint_skin(p, n, at):
    x, y = np.abs(p[:, 0]), p[:, 1] * KY
    big, mid, fine = fbm(p * 9, 4, 41), fbm(p * 52, 4, 42), fbm(p * 330, 3, 43)
    ao, crease = at['ao'][:, 0], at['crease'][:, 0]
    sun = ss(-.35, .95, n[:, 1] * .75 - n[:, 2] * .25 + .35 * (big - .5))                     # vai, lưng, gáy cháy nắng
    c = mix(lin('b88058'), lin('8a5636'), sun * .75)
    c = mix(c, lin('a85f45'), (.5 * ss(.45, .75, mid) + .3 * ss(.4, .7, big)) * .35)          # máu dưới da
    c = mix(c, lin('8d5138'), np.clip(crease, 0, 1) * .8)
    c = c * (1 + .14 * np.clip(-crease, 0, 1))[:, None]
    c = c * (.93 + .14 * mid)[:, None] * (.95 + .10 * fine)[:, None] * (.80 + .20 * ao)[:, None]
    # quầng ngực
    d = np.hypot((x * muscle.KX - .104), (y - .398)) * (1 + .5 * (mid - .5))
    front = ss(.2, .5, n[:, 2])
    c = mix(c, lin('6e3c2c'), ss(.0125, .0095, d) * front * .8)
    # tàn nhang, nốt ruồi trên vai và lưng
    spot = noise(p * 210, 91)
    c = mix(c, lin('6a3d28'), ss(.80, .88, spot) * ss(.2, .8, sun) * .35)
    c = mix(c, lin('2c1810'), ss(.965, .985, noise(p * 62, 97)) * .7)
    wet = .40 + .16 * mid + .10 * (fine - .5)
    h = (fine - .5) * .16 + (mid - .5) * .30 + (noise(p * 760, 5) - .5) * .10
    h = h + 1.1 * ss(.0055, .003, d) * front
    low = ss(.0, -.1, p[:, 1]) * ss(.5, .7, at['leg'][:, 0])
    legs, rl, hl = B.paint_legs(p * [1, 1 / (-J['foot_l'][1] / .857), 1], n, c, wet, h)
    c, wet, h = mix(c, legs, low), lerp(wet, rl, low), lerp(h, hl, low)
    face = at['headw'][:, 0]
    fc, fr, fh = B.paint_head(p, c, wet, h, at['hair'][:, 0], fine)
    return mix(c, fc, face), lerp(wet, fr, face), lerp(h, fh, face)


def paint(name, p, n, at):
    if name == 'strips':
        return B.paint_strip(at)
    return B.paint_eye(p) if name == 'eyes' else paint_skin(p, n, at)


def make_parts():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    near = B.BP, B.BF[B.W_HEAD[B.BF].mean(1) < .9]
    body_tree = B.bvh(B.BP, B.Mesh(B.BP, B.BF, S.VT[B.BUV]).tri()[0])
    shorts = B.make_shorts(body_tree, [near])
    gloves = [B.make_glove(s) for s in 'lr']
    B.pack([shorts] + gloves, [.9, 1.1, 1.1])
    skin, eyes, strips = make_skin(), B.eyeballs(), B.hair_strips()
    W = skin.A['W']
    skin.A['leg'] = W[:, [S.NAMES.index(f'{b}_{s}') for b in ('thigh', 'shin', 'foot') for s in 'lr']].sum(1)
    skin.A['headw'] = ss(.5, .9, W[:, S.NAMES.index('head')])
    B.pack([skin, eyes, strips], [1., 1.3, 1.9], 'CONCAVE')
    outfit = [('shorts', shorts), ('glove_l', gloves[0]), ('glove_r', gloves[1])]
    body = [('skin', skin), ('eyes', eyes), ('strips', strips)]
    B.add_ao(outfit + body, [B.bvh(m.P, m.tri()[0]) for m in (shorts, *gloves, skin)], 16000)

    lows = B.lower(shorts, 1900, True) + B.lower(gloves[0], 800, True) + B.lower(gloves[1], 800, True)
    clothes = B.finish('outfit_start', lows, B.bake(outfit, B.paint_outfit), True)
    lows = B.lower(skin, 10500) + B.lower(eyes, 120) + [hair_strands(skin, strips, 420)]
    B.SIZE = SKIN
    baked = B.bake(body, paint)
    part = B.finish('body', lows, baked, flat=[strips])
    return [part, clothes]


def build():
    return make_parts()
