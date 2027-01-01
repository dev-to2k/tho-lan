"""Bà Hai, 69 tuổi, đi mua cá. Lùn nhất làng, lưng còng, người tròn nhỏ, miệng móm, tóc búi trắng."""
from target import both
from figure import SLOPE, figure

BODY = figure('female', 74, muscle=.25, weight=.82, height=-0.10, cup=0.0, firm=0.0)
BODY += [('torso/torso-scale-vert-decr', .30), ('hip/hip-scale-horiz-incr', .30), ('head/head-trans-forward', .40), ('neck/neck-scale-vert-decr', .35)]
BODY += [(SLOPE, 1.20)]
FACE = [('head/head-age-incr', .70), ('head/head-diamond', .35), ('mouth/mouth-trans-backward', .28), ('mouth/mouth-upperlip-volume-decr', .35), ('mouth/mouth-lowerlip-volume-decr', .25), ('mouth/mouth-laugh-lines-in', .70),
        ('chin/chin-prognathism-incr', .35), ('chin/chin-prominent-incr', .30), ('chin/chin-jaw-drop-decr', .30), ('nose/nose-point-down', .10), ('nose/nose-width3-incr', .12)]
FACE += both('cheek', 'cheek-bones-incr', .50) + both('cheek', 'cheek-volume-decr', .30) + both('eyes', 'eye-bag-incr', .36) + both('eyes', 'eye-eyefold-down', .16) + both('ears', 'ear-lobe-incr', .70)
EXPRESSION = [('eye-left-slit', .08), ('eye-right-slit', .06), ('eyebrows-left-up', .15), ('eyebrows-right-up', .22), ('mouth-corner-puller', .35)]
STYLE = dict(eye=1.12, nose=.93, mouth=.96, targets=[])
SKIN = dict(age=1., tan=(.460, .272, .190), spots=55, beard_tint=0, lip_tint=(.90, .50, .48), micro_k=1.2, soft=.9, seed=71)
WRINKLE = .48                                                 # nhăn vừa phải, không thành sẹo giữa trán
IRIS = (.050, .026, .015)
IRIS_SIZE, LID, LASH = .47, .50, .0028
HAIR = dict(style='bun', dark='a09a92', light='e8e4da', thick=.009, shine=.155, earrings=True,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.36, 7.36, 7.30, 7.18, 7.00, 6.74, 6.50, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]), loose=[(-57, 6.90, .045, .004)])
BROW = dict(color='5f564d', width=.80, strength=.70)
ATLAS = 1
TOP = dict(print=dict(kind='floral', color=('e6dcc0', 'd9a04c', 'e6dcc0'), size=.040), form=True, sleeve=1.45, hem=-.20, last=-.188, v=(.042, .040), neck=.060, ease=1.20, waist=1.32, box=1.05, hip=1.14, armhole=.105, drop=.010, slit=-.16, bicep=.38, cuff=.32, stiff=.05, crease=.10,
           color='2f6f6c', faded='8fb0a4', fade=.5, salt=.1, dirt=.1, button='d9d2bd')
WEAR = dict(shoes=dict(kind='nhua', sole=.014, top='7a2f33', side='55262a', strap='8e3f42'))
TROUSERS = dict(print=dict(kind='floral', color=('e6dcc0', 'd9a04c', 'e6dcc0'), size=.040), hem=-.62, leg=.44, ease=1.10, stiff=.05, crease=.07, color='2f6f6c', faded='8fb0a4', fade=.4, salt=.1, mud=.1)
MOTION = dict(stoop=22, sway=.8, energy=.8)
CLIPS = ('stand', 'talk', 'walk')
