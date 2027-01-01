"""Mây, 18 tuổi, em gái Bảy. Mặt tạm, chờ chân dung của phòng đồ họa."""
from target import both

BODY = [('macrodetails/asian-female-young', 1.), ('macrodetails/universal-female-young-averagemuscle-averageweight', .55),
        ('macrodetails/universal-female-young-averagemuscle-minweight', .45),
        ('macrodetails/height/female-young-averagemuscle-averageweight-maxheight', .22)]
FACE = [('head/head-oval', .40), ('head/head-fat-incr', .12), ('head/head-age-decr', .30), ('chin/chin-width-decr', .15), ('chin/chin-height-decr', .22), ('chin/chin-triangle', .12),
        ('forehead/forehead-scale-vert-decr', .15), ('nose/nose-point-up', .22), ('nose/nose-hump-decr', .25), ('nose/nose-volume-decr', .18), ('nose/nose-point-width-decr', .15),
        ('mouth/mouth-upperlip-volume-incr', .35), ('mouth/mouth-lowerlip-volume-incr', .40), ('mouth/mouth-cupidsbow-incr', .25), ('mouth/mouth-angles-up', .30),
        ('mouth/mouth-dimples-in', .30), ('eyebrows/eyebrows-trans-up', .25)]
FACE += both('cheek', 'cheek-volume-incr', .22) + both('cheek', 'cheek-trans-up', .25)
FACE += both('eyes', 'eye-height1-incr', .22) + both('eyes', 'eye-height2-incr', .45) + both('eyes', 'eye-height3-incr', .25) + both('eyes', 'eye-bag-decr', .35) + both('eyes', 'eye-corner2-up', .12)
EXPRESSION = [('eye-left-opened-up', .30), ('eye-right-opened-up', .30), ('mouth-corner-puller', .42), ('eyebrows-left-up', .12), ('eyebrows-right-up', .12)]
STYLE = dict(eye=1.13, nose=.92, mouth=.97)
SKIN = dict(age=.03, tan=(.50, .30, .205), spots=3, beard_tint=0, lip_tint=(.95, .40, .42), micro_k=.5, soft=.6, lines=.2)
IRIS = (.050, .020, .008)
HAIR = dict(style='ponytail', dark='0c0a0a', light='332a26', thick=.010, line=([0, 15, 30, 42, 52, 60, 68, 75, 85, 100, 120, 180],
            [7.18, 7.20, 7.16, 7.05, 6.88, 6.60, 6.48, 6.72, 6.72, 6.35, 6.0, 5.85]))
BROW = dict(color='1a1412', width=.7, strength=.8)
TOP = dict(sleeve=.72, hem=-.14, v=(.045, .040), neck=.060, ease=1.12, color='c9d6d2')
TROUSERS = dict(hem=-.745, ease=1.25, color='3a4a63')
MOTION = dict(stoop=0, sway=1.1, energy=1.2)
