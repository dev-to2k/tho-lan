"""Chị Ba Ngân, khoảng 40 tuổi, chủ vựa. Mặt tạm, chờ chân dung của phòng đồ họa."""
from target import both

BODY = [('macrodetails/asian-female-young', .62), ('macrodetails/asian-female-old', .38),
        ('macrodetails/universal-female-young-averagemuscle-averageweight', .62), ('macrodetails/universal-female-old-averagemuscle-averageweight', .30),
        ('macrodetails/universal-female-old-averagemuscle-maxweight', .08),
        ('macrodetails/height/female-young-averagemuscle-averageweight-maxheight', .14)]
FACE = [('head/head-round', .28), ('head/head-fat-incr', .22), ('head/head-age-decr', .15), ('chin/chin-width-incr', .12), ('chin/chin-height-decr', .12),
        ('nose/nose-width3-incr', .18), ('nose/nose-volume-incr', .10), ('nose/nose-hump-decr', .2),
        ('mouth/mouth-upperlip-volume-incr', .25), ('mouth/mouth-lowerlip-volume-incr', .35), ('mouth/mouth-angles-up', .30), ('mouth/mouth-scale-horiz-incr', .15)]
FACE += both('cheek', 'cheek-bones-incr', .30) + both('cheek', 'cheek-volume-incr', .20)
FACE += both('eyes', 'eye-height1-incr', .15) + both('eyes', 'eye-height2-incr', .35) + both('eyes', 'eye-height3-incr', .20) + both('eyes', 'eye-corner2-up', .10) + both('eyes', 'eye-bag-decr', .15)
EXPRESSION = [('eye-left-opened-up', .18), ('eye-right-opened-up', .18), ('mouth-corner-puller', .45), ('eyebrows-left-extern-up', .18), ('eyebrows-right-extern-up', .10)]
STYLE = dict(eye=1.11, nose=.95, mouth=.98)
SKIN = dict(age=.16, tan=(.455, .258, .170), spots=7, beard_tint=0, lip_tint=(.98, .40, .40), micro_k=.6, soft=.6, lines=.4, seed=23)
IRIS = (.040, .016, .007)
IRIS_SIZE, LID, LASH = .51, .90, .0060
HAIR = dict(style='bun', dark='0d0b0a', light='33271f', thick=.013, part=.020, shine=.155, earrings=True,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.22, 7.22, 7.18, 7.07, 6.92, 6.70, 6.50, 6.55, 6.66, 6.62, 6.35, 6.0, 5.85]),
            loose=[(54, 6.95, .080, .004), (-56, 6.90, .100, .005), (140, 6.02, .050, -.002), (-150, 6.02, .045, -.002)])
BROW = dict(color='221712', width=.90, strength=.78, lift=.006)
TOP = dict(sleeve=1.72, hem=-.22, v=(.070, .045), neck=.064, ease=1.12, color='7d2f45')
TROUSERS = dict(hem=-.72, ease=1.3, color='16161a')
MOTION = dict(stoop=3, sway=1.25, energy=1.1)
CLIPS = ('stand', 'talk', 'walk', 'carry')
