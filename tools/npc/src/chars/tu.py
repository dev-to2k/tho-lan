"""Ông Tư Rạn, 65 tuổi, thầy lặn. Mặt theo studio/art/portraits/src/chars/npc_tu.py."""
from target import both

BODY = [('macrodetails/asian-male-old', 1.), ('macrodetails/universal-male-old-averagemuscle-minweight', .75),
        ('macrodetails/universal-male-old-averagemuscle-averageweight', .25),
        ]
FACE = [('head/head-age-incr', .55), ('head/head-fat-decr', .45), ('head/head-rectangular', .25), ('forehead/forehead-temple-decr', .5),
        ('eyebrows/eyebrows-trans-down', .35), ('eyebrows/eyebrows-trans-forward', .3),
        ('nose/nose-width2-incr', .25), ('nose/nose-width3-incr', .3), ('nose/nose-hump-incr', .25), ('nose/nose-trans-in', .06), ('nose/nose-point-down', .2),
        ('mouth/mouth-upperlip-volume-decr', .45), ('mouth/mouth-lowerlip-volume-decr', .35), ('mouth/mouth-laugh-lines-in', .6),
        ('mouth/mouth-angles-up', .12), ('mouth/mouth-scale-horiz-incr', .2),
        ('chin/chin-bones-incr', .3), ('chin/chin-prominent-incr', .15), ('neck/neck-double-decr', .3)]
FACE += both('cheek', 'cheek-bones-incr', .55) + both('cheek', 'cheek-volume-decr', .48, .55) + both('cheek', 'cheek-inner-decr', .25)
FACE += both('eyes', 'eye-bag-incr', .6, .5) + both('eyes', 'eye-height2-decr', .42, .35) + both('eyes', 'eye-eyefold-angle-down', .6, .5)
FACE += both('eyes', 'eye-eyefold-down', .3) + both('ears', 'ear-scale-incr', .3) + both('ears', 'ear-lobe-incr', .5)
EXPRESSION = [('eyebrows-left-down', .20), ('eyebrows-right-down', .32), ('eye-left-slit', .05), ('eye-right-slit', .05), ('mouth-corner-puller', .30), ('mouth-compression', .08)]
PORTRAIT = 1024                                               # mặt nướng từ chân dung, cạnh ảnh
BAKE = dict(tu=BODY + FACE, ex=[('expression/units/asian/' + t, w) for t, w in EXPRESSION], skin=(.292, .152, .099), pores=.45)
LIPS = (.205, .084, .066)
EYES = '3b2416'
STYLE = dict(eye=1.06, nose=.98, mouth=1., targets=[])
SKIN = dict(age=1., tan=(.335, .172, .110), spots=45, soft=.62)
RAM = .9
IRIS = (.075, .028, .011)
IRIS_SIZE, LID, LASH = .46, .40, .0030
HAIR = dict(style='crop', goatee=True, dark='3b3731', light='857e75', thick=.0045, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.34, 7.35, 7.46, 7.44, 7.22, 7.05, 6.82, 6.45, 6.42, 6.72, 6.70, 6.3, 5.95, 5.9]))
BROW = dict(color='8d867b', width=1.1, strength=.75, line=([6, 12, 20, 27, 33, 37], [6.765, 6.795, 6.825, 6.810, 6.765, 6.735], [.030, .042, .040, .030, .016, .006]))
BEARD = '9d968a'
TOP = dict(sleeve=1.25, hem=-.13, v=(.11, .060), neck=.058, ease=1.22, box=1.15, hip=1.18, armhole=.135, drop=.030, slit=-.11, round=.03, bicep=.40, cuff=.36, stiff=.08, crease=.08, h=.016, color='6b6856', faded='c2bda4', fade=.75, salt=1., dirt=.6, button='b9ad92',
           pockets=[(.085, .205, .055, .062, 0)], patches=[(-.10, .035, .040, .032, 1, '5d6b70', 9), (.09, .22, .050, .038, 2, '7c7458', -6)])
WEAR = dict(collar=dict(stand=.022, fall=.045, point=.022, **{'from': .07}), roll_arm=.034, roll_leg=.045, scarf=dict(wide=.26, low=(.10, .17)), shoes=dict(kind='lao', sole=.014, top='8f9a98', side='2f5f8a', strap='2f5f8a', rough=.6))
TROUSERS = dict(hem=-.52, h=.017, crease=.07, leg=.42, ease=1.12, stiff=.05, color='2b2d33', faded='8e9092', fade=.6, mud=.6, patches=[(.085, -.34, .042, .050, 0, '4b4a45', 5)])
MOTION = dict(stoop=14, sway=.7, energy=.7)
CLIPS = ('stand', 'talk', 'walk', 'mend', 'sit')
