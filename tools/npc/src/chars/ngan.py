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
SKIN = dict(age=.32, tan=(.43, .25, .165), spots=10, beard_tint=0, lip_tint=(.95, .42, .42), micro_k=.8, soft=.6)
IRIS = (.040, .016, .007)
HAIR = dict(style='bun', dark='0d0b0b', light='2f2723', thick=.011, line=([0, 15, 30, 42, 52, 60, 68, 75, 85, 100, 120, 180],
            [7.22, 7.24, 7.20, 7.08, 6.90, 6.62, 6.50, 6.72, 6.72, 6.35, 6.0, 5.85]))
BROW = dict(color='1a1412', width=.75, strength=.85)
TOP = dict(sleeve=1.72, hem=-.22, v=(.070, .045), neck=.064, ease=1.12, color='7d2f45')
TROUSERS = dict(hem=-.72, ease=1.3, color='16161a')
MOTION = dict(stoop=3, sway=1.25, energy=1.1)
