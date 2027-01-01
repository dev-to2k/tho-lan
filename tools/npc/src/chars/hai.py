"""Hải "Cá Mập", chừng 30 tuổi, chủ ghe, đối thủ của Bảy. Mặt theo studio/art/portraits/src/chars/npc_hai.py."""
from target import both

BODY = [('macrodetails/asian-male-young', .93), ('macrodetails/asian-male-old', .07), ('macrodetails/universal-male-young-maxmuscle-averageweight', .5),
        ('macrodetails/universal-male-young-averagemuscle-averageweight', .3), ('macrodetails/universal-male-old-averagemuscle-averageweight', .2),
        ('macrodetails/height/male-young-maxmuscle-averageweight-maxheight', .06)]
FACE = [('head/head-square', .15), ('head/head-rectangular', .25), ('head/head-fat-decr', .4), ('head/head-scale-horiz-decr', .15), ('forehead/forehead-scale-vert-decr', .25),
        ('eyebrows/eyebrows-trans-down', .3), ('eyebrows/eyebrows-trans-forward', .45),
        ('nose/nose-width3-decr', .25), ('nose/nose-point-width-decr', .2), ('nose/nose-trans-out', .05), ('nose/nose-hump-incr', .35), ('nose/nose-scale-vert-decr', .15),
        ('mouth/mouth-lowerlip-volume-incr', .42), ('mouth/mouth-lowerlip-height-incr', .35), ('mouth/mouth-upperlip-volume-incr', .2),
        ('mouth/mouth-laugh-lines-out', .3), ('mouth/mouth-scale-horiz-incr', .45),
        ('chin/chin-height-incr', .25), ('chin/chin-bones-incr', .5), ('chin/chin-width-decr', .3), ('chin/chin-prominent-incr', .25), ('neck/neck-scale-horiz-incr', .45)]
FACE += both('cheek', 'cheek-bones-incr', .58, .62) + both('cheek', 'cheek-volume-decr', .4, .45)
FACE += both('eyes', 'eye-bag-decr', .6) + both('eyes', 'eye-eyefold-angle-down', .14, .1) + both('ears', 'ear-scale-decr', .1)
EXPRESSION = [('eyebrows-left-down', .30), ('eyebrows-right-down', .15), ('eye-left-opened-up', .15), ('eye-right-opened-up', .15), ('mouth-corner-puller', .32)]
PORTRAIT = 1024                                               # mặt nướng từ chân dung, cạnh ảnh
BAKE = dict(tu=BODY[:-1] + FACE, ex=[('expression/units/asian/' + t, w) for t, w in EXPRESSION], skin=(.262, .130, .080), pores=.35)
LIPS = (.190, .078, .062)
EYES = '3a2315'
STYLE = dict(eye=1.17, eye_open=1.06, nose=.87, mouth=.97)
SKIN = dict(age=.24, lines=.3, tan=(.262, .130, .080), spots=26, beard_tint=.30, lip_tint=(.80, .56, .56), red=.2, soft=.5, seed=40)
RAM = .7
IRIS = (.062, .023, .009)
IRIS_SIZE, LID, LASH = .50, .60, .0035
HAIR = dict(style='crop', swept=True, tie='1c1511', dark='0d0b0a', light='2b2420', thick=.006, line=([0, 10, 22, 31, 38, 46, 54, 60, 70, 80, 95, 110, 140, 180],
            [7.26, 7.27, 7.29, 7.27, 7.12, 6.98, 6.84, 6.38, 6.36, 6.72, 6.68, 6.28, 5.95, 5.9]))
MANE = dict(mau='17100c', mau_ngon='2c1f17', chan=[[0, 10, 22, 31, 38, 46, 54, 60, 70, 80, 95, 110, 140, 180], [.607, .617, .637, .617, .467, .327, .187, -.27, -.29, .07, .03, -.37, -.70, -.75]],
            cao_sat=[[0, 35, 48, 60, 90, 140, 180], [.44, .46, .43, .44, .47, .36, .30]], chai=dict(sau=1, toa=0, xuong=0, ngang=.22, re=-3), dai=dict(tran=.95, dinh=.85, ben=.6, gay=.6),
            bong=1., xoan=[1.2, 55], day=.8, roi=.16)                                                                            # the_toc.hair
BROW = dict(color='17110e', width=1.0, strength=.9, line=([5, 12, 20, 27, 33], [6.755, 6.79, 6.835, 6.825, 6.77], [.018, .030, .029, .018, .006]))
BEARD = '4a3427'
TOP = dict(sleeve=.78, hem=-.13, v=(.018, .050), neck=.064, ease=1.14, box=1.06, hip=1.10, armhole=.150, drop=.022, slit=-.10, bicep=.44, cuff=.42, stiff=.08, crease=.08, h=.016,
           color='5f3a36', faded='a88478', fade=.35, salt=.25, dirt=.5, button='3a2422')
WEAR = dict(necklace=True, shoes=dict(kind='lao', sole=.018, top='2c2b2a', side='1d1c1c', strap='1f1e1e', rough=.55))
TROUSERS = dict(hem=-.74, h=.017, crease=.08, leg=.40, ease=1.08, stiff=.07, color='3b3a34', faded='8d897c', fade=.5, salt=.35, mud=.35)
MOTION = dict(stoop=0, sway=1.15, energy=.95)
CLIPS = ('stand', 'talk', 'walk', 'carry', 'sit')
