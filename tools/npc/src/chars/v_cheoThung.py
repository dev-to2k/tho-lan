"""Anh Lực, 34 tuổi, chèo thúng. Vai u thịt bắp, lưng chữ V, cháy nắng sậm nhất làng, tóc húi sát."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 29, muscle=.98, weight=.55, height=0.07)
BODY += [('torso/torso-vshape-incr', .70), ('macrodetails/universal-male-young-maxmuscle-averageweight', .25), ('measure/measure-shoulder-dist-incr', .40), ('neck/neck-scale-horiz-incr', .30)] + both('armslegs', 'lowerarm-muscle-incr', .50) + both('armslegs', 'upperarm-shoulder-muscle-incr', .40)
BODY += [(SLOPE, 0.60)]
FACE = [('head/head-rectangular', .35), ('chin/chin-bones-incr', .40), ('chin/chin-prominent-incr', .25), ('chin/chin-cleft-incr', .30), ('eyebrows/eyebrows-trans-down', .25), ('eyebrows/eyebrows-trans-forward', .30),
        ('nose/nose-width1-incr', .20), ('nose/nose-width3-incr', .25), ('nose/nose-scale-vert-incr', .05), ('mouth/mouth-scale-horiz-incr', .35), ('mouth/mouth-lowerlip-volume-incr', .15)]
FACE += both('cheek', 'cheek-bones-incr', .35) + both('cheek', 'cheek-volume-decr', .25) + both('eyes', 'eye-corner2-up', .15)
EXPRESSION = [('mouth-corner-puller', .50), ('eye-left-slit', .05), ('eye-right-slit', .05)]
STYLE = dict(eye=1.12, nose=.92, mouth=.99)
SKIN = dict(age=.22, tan=(.235, .116, .070), spots=6, beard_tint=.45, lip_tint=(.85, .48, .46), micro_k=.8, soft=.7, lines=.4, seed=43)
IRIS = (.049, .019, .007)
IRIS_SIZE, LID, LASH = .47, .65, .0038
HAIR = dict(style='crop', dark='0c0a09', light='2a211b', thick=.006, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.22, 7.22, 7.25, 7.26, 7.12, 6.98, 6.84, 6.50, 6.46, 6.74, 6.74, 6.45, 6.10, 6.05]))
MANE = dict(chai=dict(sau=.3, toa=1, xuong=.1, ngang=0), dai=dict(tran=.28, dinh=.24, ben=.18, gay=.18), bong=.32, xoan=[0, 40])      # húi sát
BROW = dict(color='17100c', width=1.25, strength=.90)
ATLAS = 1
TRIS = dict(all=5700, hand=430)
TOP = dict(print=dict(kind='tee', color='b9b6aa', size=.004), sleeve=.0, hem=-.13, last=-0.118, v=(.06, .060), neck=.095, ease=1.06, box=1.0, hip=1.08, armhole=.17, drop=-.045, slit=-.12, bicep=.40, cuff=.40, stiff=.05, crease=.08,
           color='b9b6aa', faded='d8d4c4', fade=.5, salt=.5, dirt=.9)
WEAR = dict()
TROUSERS = dict(hem=-.44, leg=.52, ease=1.12, stiff=.06, crease=.08, color='2f3d4d', faded='8b9499', fade=.7, salt=1., mud=.3, patches=[(-.11, -.20, .040, .036, 1, '5b5848', 8)])
MOTION = dict(stoop=0, sway=1.1, energy=1.2)
CLIPS = ('stand', 'talk', 'walk', 'carry', 'scrub', 'sit')
