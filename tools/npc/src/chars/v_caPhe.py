"""Chị Út, 31 tuổi, bán cà phê. Đầy đặn, eo thon, mặt trái tim, môi dày hay cười, tóc đuôi ngựa."""
from target import both
from figure import SLOPE, figure

BODY = figure('female', 27, muscle=.45, weight=.74, height=0.09, cup=0.16, firm=0.35)
BODY += [('bodyshapes/bodyshapes-elvs-fem-neat-hourglass', .55)]
BODY += [(SLOPE, 1.00)]
FACE = [('head/head-invertedtriangular', .45), ('head/head-fat-incr', .20), ('chin/chin-triangle', .35), ('chin/chin-width-decr', .25), ('nose/nose-point-width-decr', .10), ('nose/nose-hump-decr', .25), ('nose/nose-scale-vert-decr', .15),
        ('mouth/mouth-upperlip-volume-incr', .50), ('mouth/mouth-lowerlip-volume-incr', .55), ('mouth/mouth-angles-up', .35), ('mouth/mouth-scale-horiz-incr', .20), ('mouth/mouth-dimples-in', .45)]
FACE += both('cheek', 'cheek-bones-incr', .25) + both('cheek', 'cheek-volume-incr', .25) + both('eyes', 'eye-height2-incr', .30) + both('eyes', 'eye-corner2-up', .30) + both('eyes', 'eye-height3-incr', .15)
EXPRESSION = [('mouth-corner-puller', .55), ('eye-left-opened-up', .15), ('eye-right-opened-up', .15), ('eyebrows-right-up', .15)]
STYLE = dict(eye=1.14, nose=.89, mouth=1.)
SKIN = dict(age=.05, tan=(.480, .278, .188), spots=5, beard_tint=0, lip_tint=(.98, .36, .38), micro_k=.5, soft=.6, lines=.2, seed=53)
IRIS = (.067, .026, .010)
IRIS_SIZE, LID, LASH = .47, .92, .0062
HAIR = dict(style='ponytail', dark='120d0a', light='4a3324', thick=.015, tie='d8a13a', shine=.140,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.16, 7.18, 7.16, 7.06, 6.92, 6.69, 6.52, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(48, 7.02, .150, .010), (-52, 7.00, .120, .008)])
BROW = dict(color='2a1b13', width=.80, strength=.78, lift=.014)
ATLAS = 1
TOP = dict(form=True, sleeve=.82, hem=-.22, v=(.042, .048), neck=.052, ease=1.2, waist=1.34, box=1.04, hip=1.16, armhole=.13, drop=.004, slit=-.16, last=-.208, bicep=.35, cuff=.34, stiff=.05, crease=.12, belt=.050,
           color='bc928f', faded='d9c4b8', fade=.6, salt=.15, dirt=.15, button='efe4d8')
WEAR = dict(apron=dict(waist=.055, wide=.44, tall=.24, color='5d7263', print=dict(kind='floral', color=('f1e7d4', 'e0a0a0', 'e2b95e'), size=.046)), shoes=dict(kind='nhua', sole=.018, top='8c4f4a', side='6e3c39', strap='a8625a'))
TROUSERS = dict(hem=-.68, leg=.40, ease=1.12, stiff=.04, crease=.08, color='515c6e', faded='9aa0a4', fade=.5, mud=.15)
MOTION = dict(stoop=0, sway=1.35, energy=1.2)
CLIPS = ('pour', 'scrub', 'stand', 'talk', 'walk')
