"""Dì Chín, 55 tuổi, phơi cá. Tròn trịa, bụng và hông đầy, mặt bánh bao, cằm đôi, búi tóc lốm đốm bạc."""
from target import both
from figure import SLOPE, figure

BODY = figure('female', 52, muscle=.40, weight=.86, height=0.02, cup=0.1, firm=0.05)
BODY += [('macrodetails/universal-female-old-averagemuscle-maxweight', .30), ('stomach/stomach-pregnant-incr', .22), ('hip/hip-scale-horiz-incr', .40), ('stomach/stomach-tone-decr', .40)]
BODY += [(SLOPE, 1.00)]
FACE = [('head/head-round', .65), ('head/head-fat-incr', .50), ('neck/neck-double-incr', .45), ('chin/chin-height-decr', .25), ('nose/nose-scale-horiz-incr', .20), ('nose/nose-point-width-incr', .25),
        ('nose/nose-scale-depth-decr', .20), ('mouth/mouth-scale-horiz-decr', .10), ('mouth/mouth-lowerlip-volume-incr', .20), ('mouth/mouth-laugh-lines-in', .35), ('mouth/mouth-dimples-in', .30)]
FACE += both('cheek', 'cheek-volume-incr', .55) + both('eyes', 'eye-eyefold-angle-down', .15) + both('eyes', 'eye-corner2-down', .15) + both('ears', 'ear-lobe-incr', .30)
EXPRESSION = [('mouth-corner-puller', .55), ('eye-left-slit', .08), ('eye-right-slit', .08), ('eyebrows-left-up', .15), ('eyebrows-right-up', .15)]
STYLE = dict(eye=1.12, nose=.92, mouth=.98, targets=[])
SKIN = dict(age=.30, tan=(.420, .235, .155), spots=16, beard_tint=0, lip_tint=(.95, .45, .44), micro_k=.8, soft=.75, lines=.6, seed=41)
IRIS = (.058, .023, .010)
IRIS_SIZE, LID, LASH = .47, .75, .0042
HAIR = dict(style='bun', dark='2b2724', light='7d766e', thick=.012, part=-.004, shine=.155,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.30, 7.28, 7.22, 7.10, 6.93, 6.70, 6.50, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(58, 6.88, .050, .004), (145, 6.02, .045, -.002)])
BROW = dict(color='3a302a', width=.85, strength=.60)
ATLAS = 1
TOP = dict(form=True, sleeve=1.55, hem=-.22, last=-.208, v=(.042, .045), neck=.060, ease=1.18, waist=1.30, box=1.0, hip=1.10, armhole=.15, drop=.012, slit=-.06, bicep=.42, cuff=.32, stiff=.05, crease=.10,
           color='7c8a72', faded='c9ccb6', fade=.95, salt=.8, dirt=.5, button='c9c6b2', patches=[(.10, .00, .034, .030, 0, '8d8468', -7)])
WEAR = dict(shoes=dict(kind='lao', sole=.014, top='4a5a62', side='37444a', strap='3c5866'))
TROUSERS = dict(hem=-.64, leg=.46, ease=1.08, stiff=.05, crease=.07, color='2e2b2c', faded='6e6964', fade=.5, salt=.7, mud=.3)
HEADWEAR = dict(khan_dau=dict())
MOTION = dict(stoop=6, sway=1.3, energy=.9)
CLIPS = ('dry', 'scrub', 'stand', 'talk', 'walk')
