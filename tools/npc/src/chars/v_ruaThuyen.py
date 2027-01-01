"""Anh Đực, 28 tuổi, rửa thuyền. To con nhất làng, bụng bia, mặt phúng phính, mắt ti hí, cổ ngắn."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 29, muscle=.62, weight=.92, height=0.16)
BODY += [('macrodetails/universal-male-young-averagemuscle-maxweight', .45), ('stomach/stomach-pregnant-incr', .38), ('stomach/stomach-tone-decr', .40), ('neck/neck-scale-vert-decr', .25)]
BODY += [(SLOPE, 0.90)]
FACE = [('head/head-round', .50), ('head/head-fat-incr', .55), ('head/head-scale-horiz-incr', .20), ('neck/neck-double-incr', .55), ('chin/chin-height-decr', .20), ('nose/nose-scale-vert-decr', .30), ('nose/nose-flaring-incr', .30), ('nose/nose-point-width-incr', .35),
        ('mouth/mouth-lowerlip-volume-incr', .40), ('mouth/mouth-scale-horiz-decr', .15), ('eyebrows/eyebrows-trans-up', .20)]
FACE += both('cheek', 'cheek-volume-incr', .65) + both('eyes', 'eye-scale-decr', .14) + both('ears', 'ear-scale-decr', .15)
EXPRESSION = [('mouth-corner-puller', .45), ('eye-left-slit', .03), ('eye-right-slit', .03)]
STYLE = dict(eye=1.12, nose=.93, mouth=.98, targets=[])
SKIN = dict(age=.08, tan=(.385, .206, .132), spots=4, beard_tint=.20, lip_tint=(.90, .46, .45), micro_k=.6, soft=.6, lines=.2, seed=73)
IRIS = (.055, .022, .009)
IRIS_SIZE, LID, LASH = .47, .65, .0036
HAIR = dict(style='crop', dark='0d0b0a', light='33271f', thick=.013, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.14, 7.13, 7.16, 7.18, 7.04, 6.92, 6.78, 6.45, 6.44, 6.72, 6.68, 6.35, 5.98, 5.92]))
MANE = dict(chai=dict(sau=.25, toa=.3, xuong=.25, ngang=.5, re=-.25), dai=dict(tran=.7, dinh=.7, ben=.42, gay=.4), bong=.8)      # rẽ ngôi lệch
BROW = dict(color='1c130f', width=1.05, strength=.70, lift=.006)
ATLAS = 1
TOP = dict(print=dict(kind='tee', hinh='ca', color=('e6dfc8', 'c9a13c'), size=.095), sleeve=.90, hem=-.13, last=-0.118, v=(.02, .060), neck=.076, ease=1.08, box=1.0, hip=1.10, armhole=.17, drop=.020, slit=-.13, bicep=.46, cuff=.44, stiff=.05, crease=.09,
           color='3d5f4c', faded='93a58c', fade=.6, salt=.6, dirt=1.)
WEAR = dict(roll_leg=.050)
TROUSERS = dict(hem=-.46, leg=.50, ease=1.10, stiff=.06, crease=.08, color='47403b', faded='8d8474', fade=.6, mud=.7)
MOTION = dict(stoop=3, sway=1.35, energy=.85)
CLIPS = ('scrub', 'stand', 'talk', 'walk', 'carry')
