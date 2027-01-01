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
SKIN = dict(age=.0, tan=(.52, .305, .210), spots=2, beard_tint=0, lip_tint=(.98, .36, .38), micro_k=.5, soft=.6, lines=.1, seed=11)
IRIS = (.050, .020, .008)
IRIS_SIZE, LID, LASH = .52, .95, .0068
HAIR = dict(style='ponytail', dark='0d0a09', light='3a2a22', thick=.011, tie='c4574a', shine=.135,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.18, 7.19, 7.15, 7.05, 6.90, 6.68, 6.50, 6.55, 6.66, 6.62, 6.35, 6.0, 5.85]),
            loose=[(50, 7.02, .125, .006), (-47, 7.06, .145, .008), (60, 6.78, .085, .002), (-62, 6.75, .075, .003), (150, 6.02, .045, -.002), (-145, 6.02, .040, -.002)])
BROW = dict(color='241812', width=.86, strength=.72, lift=.012)
TOP = dict(sleeve=.72, hem=-.14, v=(.045, .040), neck=.060, ease=1.12, color='c9d6d2')
TROUSERS = dict(hem=-.745, ease=1.25, color='3a4a63')
MOTION = dict(stoop=0, sway=1.1, energy=1.2)
CLIPS = ('stand', 'talk', 'walk', 'run', 'carry')
