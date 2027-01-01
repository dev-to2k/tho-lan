"""Ông Năm, 74 tuổi, khách quen của quán. Tay chân khẳng khiu, bụng phệ, tai to, má xệ, mắt sụp hiền."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 76, muscle=.05, weight=.14, height=-0.12)
BODY += [('stomach/stomach-pregnant-incr', .55), ('stomach/stomach-tone-decr', .30), ('torso/torso-muscle-pectoral-decr', .40), ('head/head-trans-forward', .25)]
BODY += [(SLOPE, 1.30)]
FACE = [('head/head-age-incr', .60), ('head/head-triangular', .40), ('head/head-fat-incr', .15), ('neck/neck-double-incr', .35), ('nose/nose-volume-incr', .35), ('nose/nose-point-width-incr', .45), ('nose/nose-point-down', .25),
        ('nose/nose-scale-vert-incr', .15), ('mouth/mouth-upperlip-volume-decr', .50), ('mouth/mouth-laugh-lines-in', .60), ('mouth/mouth-philtrum-volume-incr', .25), ('chin/chin-prominent-decr', .20)]
FACE += both('ears', 'ear-scale-incr', .60) + both('ears', 'ear-lobe-incr', .80) + both('cheek', 'cheek-trans-down', .35) + both('eyes', 'eye-eyefold-angle-down', .42) + both('eyes', 'eye-bag-incr', .48) + both('eyes', 'eye-eyefold-down', .14)
EXPRESSION = [('mouth-corner-puller', .50), ('eyebrows-left-up', .35), ('eyebrows-right-up', .30), ('eye-left-slit', .04), ('eye-right-slit', .04)]
STYLE = dict(eye=1.12, nose=.95, mouth=1., targets=[])
SKIN = dict(age=.85, tan=(.430, .250, .172), spots=80, beard_tint=.15, soft=.55, seed=59)
IRIS = (.060, .034, .020)
IRIS_SIZE, LID, LASH = .47, .40, .0026
HAIR = dict(style='crop', dark='8f8a82', light='dad5ca', thick=.006, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.72, 7.74, 7.78, 7.72, 7.50, 7.15, 6.85, 6.50, 6.45, 6.72, 6.70, 6.30, 5.95, 5.90]))
MANE = dict(chai=dict(sau=.6, toa=.5, xuong=.3, ngang=0), dai=dict(tran=.5, dinh=.5, ben=.5, gay=.5), bong=.5, xoan=[2, 40])
BROW = dict(color='b5afa4', width=1.25, strength=.65)
ATLAS = 1
TOP = dict(print=dict(kind='check', color='8a9180', size=.040), sleeve=.94, hem=-.16, last=-.148, v=(.08, .055), neck=.055, ease=1.24, box=1.15, hip=1.18, armhole=.14, drop=.026, slit=-.13, round=.02, bicep=.40, cuff=.39, stiff=.07, crease=.09,
           color='c0b8a2', faded='ddd6c4', fade=.5, salt=.2, dirt=.3, button='8f8672', pockets=[(.085, .17, .050, .055, 0), (-.085, .17, .050, .055, 1)])
WEAR = dict(collar=dict(stand=.022, fall=.045, point=.020, **{'from': .03}), shoes=dict(kind='lao', sole=.014, top='8a8272', side='5b5446', strap='3f5a52'))
TROUSERS = dict(hem=-.68, leg=.42, ease=1.14, stiff=.05, crease=.08, color='655a4c', faded='a29880', fade=.5, mud=.25)
HEADWEAR = dict(tai_beo=dict(band=.066, tilt=-1, brim=.044, color='7d7f63', faded='b9b596'))
MOTION = dict(stoop=12, sway=.6, energy=.8)
CLIPS = ('sit', 'stand', 'talk', 'walk')
