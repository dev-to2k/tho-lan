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
EXPRESSION = [('eyebrows-left-down', .20), ('eyebrows-right-down', .32), ('eye-left-slit', .15), ('eye-right-slit', .12), ('mouth-corner-puller', .30), ('mouth-compression', .08)]
STYLE = dict(eye=1.06, nose=.98, mouth=1., targets=[])
SKIN = dict(age=1., tan=(.292, .152, .099), spots=60)
IRIS = (.046, .017, .0065)
IRIS_SIZE, LID, LASH = .47, .45, .0032
HAIR = dict(style='crop', dark='57524b', light='b9b2a6', thick=.007, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.34, 7.35, 7.46, 7.44, 7.22, 7.05, 6.82, 6.45, 6.42, 6.72, 6.70, 6.3, 5.95, 5.9]))
BROW = dict(color='8d867b', width=1.1, strength=.75)
BEARD = '9d968a'
TOP = dict(sleeve=1.35, hem=-.16, v=(.135, .060), ease=1.20, color='6d6c52')
TROUSERS = dict(hem=-.64, ease=1.3, color='2b2d33')
MOTION = dict(stoop=14, sway=.7, energy=.7)
CLIPS = ('stand', 'talk', 'walk', 'mend', 'sit')
