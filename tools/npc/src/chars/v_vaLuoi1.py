"""Chú Sáu, 58 tuổi, vá lưới. Gầy nhẳng, lưng cong vì ngồi cúi cả đời, mặt dài hóp má, hói hai bên trán."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 62, muscle=.25, weight=.0, height=-0.11)
BODY += [('torso/torso-scale-horiz-decr', .30), ('neck/neck-scale-vert-incr', .35), ('head/head-trans-forward', .35)]
BODY += [(SLOPE, 1.30)]
FACE = [('head/head-age-incr', .50), ('head/head-oval', .45), ('head/head-scale-vert-incr', .35), ('head/head-fat-decr', .45), ('forehead/forehead-temple-decr', .55),
        ('eyebrows/eyebrows-angle-down', .45), ('nose/nose-scale-vert-incr', .30), ('nose/nose-hump-incr', .35), ('nose/nose-width3-incr', .15), ('nose/nose-point-down', .30),
        ('mouth/mouth-upperlip-volume-decr', .40), ('mouth/mouth-laugh-lines-in', .45), ('mouth/mouth-scale-horiz-decr', .15), ('chin/chin-width-decr', .35), ('chin/chin-height-incr', .15)]
FACE += both('cheek', 'cheek-bones-incr', .40) + both('cheek', 'cheek-volume-decr', .60) + both('eyes', 'eye-eyefold-angle-down', .30) + both('eyes', 'eye-bag-incr', .27)
FACE += both('ears', 'ear-wing-incr', .35)
EXPRESSION = [('eye-left-slit', .06), ('eye-right-slit', .08), ('mouth-corner-puller', .35), ('eyebrows-left-inner-up', .25), ('eyebrows-right-inner-up', .25)]
STYLE = dict(eye=1.12, nose=.93, mouth=1., targets=[])
SKIN = dict(age=.66, tan=(.330, .176, .112), spots=34, soft=.58, seed=31)
IRIS = (.067, .026, .010)
IRIS_SIZE, LID, LASH = .47, .45, .0032
HAIR = dict(style='crop', dark='2e2a27', light='8d867c', thick=.009, line=([0, 10, 18, 26, 34, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.46, 7.48, 7.58, 7.66, 7.58, 7.36, 7.06, 6.80, 6.45, 6.42, 6.72, 6.68, 6.25, 5.90, 5.85]))
MANE = dict(chai=dict(sau=1, toa=.1, xuong=.1, ngang=.1, re=0), dai=dict(tran=.75, dinh=.7, ben=.5, gay=.5), bong=.55)                        # thưa, chải ngược
BROW = dict(color='4c453e', width=.95, strength=.70)
ATLAS = 1
TOP = dict(print=dict(kind='stripe', color='e9e3d0', size=.024), sleeve=.88, hem=-.14, last=-.128, v=(.10, .055), neck=.054, ease=1.30, box=1.18, hip=1.22, armhole=.135, drop=.030, slit=-.11, round=.02, bicep=.38, cuff=.37, stiff=.07, crease=.09,
           color='8496a0', faded='c3c6bd', fade=.85, salt=.7, dirt=.5, button='d8d2c0', pockets=[(-.085, .17, .050, .055, 1)], patches=[(.11, .02, .035, .030, 0, '6f7c70', 8)])
WEAR = dict(collar=dict(stand=.018, fall=.040, point=.018, **{'from': .05}), shoes=dict(kind='lao', sole=.012, top='5b6a70', side='3c474c', strap='47606e'))
TROUSERS = dict(hem=-.50, leg=.44, ease=1.18, stiff=.05, crease=.07, color='595044', faded='a39a84', fade=.6, mud=.5, patches=[(.10, -.33, .040, .045, 0, '6d6a5a', -6)])
HEADWEAR = dict(glasses=dict(color='3a2a20', thread='c9c2b0'))
MOTION = dict(stoop=17, sway=.5, energy=.6)
CLIPS = ('mend', 'sit', 'stand', 'talk', 'walk')
