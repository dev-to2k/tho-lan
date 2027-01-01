"""Chị Ba Ngân, khoảng 40 tuổi, chủ vựa. Mặt theo studio/art/portraits/src/nu/chars.py."""
from target import both

BODY = [('macrodetails/asian-female-young', .62), ('macrodetails/asian-female-old', .38),
        ('macrodetails/universal-female-young-averagemuscle-averageweight', .62), ('macrodetails/universal-female-old-averagemuscle-averageweight', .30),
        ('macrodetails/universal-female-old-averagemuscle-maxweight', .08),
        ('macrodetails/height/female-young-averagemuscle-averageweight-maxheight', .14)]
HEAD = [('macrodetails/asian-female-young', .68), ('macrodetails/asian-female-old', .32),          # như chân dung, trẻ hơn vài tuổi
        ('macrodetails/universal-female-young-averagemuscle-averageweight', .70), ('macrodetails/universal-female-old-averagemuscle-averageweight', .30)]
FACE = [('head/head-round', .10), ('head/head-oval', .15), ('chin/chin-width-incr', .05), ('nose/nose-width3-incr', .12),
        ('mouth/mouth-trans-backward', .35), ('mouth/mouth-scale-depth-decr', .25), ('mouth/mouth-angles-up', .60), ('mouth/mouth-lowerlip-volume-incr', .12),
        ('mouth/mouth-upperlip-height-decr', .35), ('mouth/mouth-lowerlip-height-decr', .25), ('mouth/mouth-scale-horiz-incr', .25), ('neck/neck-scale-horiz-decr', .15)]
FACE += both('cheek', 'cheek-bones-incr', .28, .35) + both('cheek', 'cheek-trans-up', .30, .35) + both('ears', 'ear-wing-decr', .30)
FACE += both('eyes', 'eye-bag-decr', .15) + both('eyes', 'eye-height1-incr', .10) + both('eyes', 'eye-height2-incr', .12, .18) + both('eyes', 'eye-scale-incr', .25)
EXPRESSION = [('mouth-corner-puller', .22), ('eye-left-slit', .10), ('eye-right-slit', .10)]
PORTRAIT = 1024           # mặt nướng từ chân dung, cạnh ảnh
BAKE = dict(tu=HEAD + FACE, ex=[('expression/units/asian/' + t, w) for t, w in EXPRESSION], skin=(.37, .207, .133), pores=.24, style=dict(lash_line=.003),
            sk=dict(age=.22, micro=.55, spots=75, melasma=.35, under=.28, smile=.8))
LIPS = (.235, .070, .060)                                     # hồng đất, sậm hơn da
STYLE = dict(eye=1.11, eye_open=1.05, jaw=.97)
SKIN = dict(age=.16, freckles=110, tan=(.395, .212, .160), spots=0, beard_tint=0, lip_tint=(.78, .36, .44), micro_k=.28, red=1.1, soft=.6, lines=.5, seed=11, neck=.5, moles=[(-24, 6.12, .011)])
RAM = .75
IRIS = (.040, .017, .008)
EYES = '6b432b'                                               # màu mống mắt, mat_cau.py
IRIS_SIZE, LID, LASH = .43, .90, .0070
HAIR = dict(style='bun', tie_at=(-.014, -.046), dark='0d0b0a', light='1b1310', thick=.017, part=.020, shine=.155, earrings=True,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.27, 7.27, 7.24, 7.13, 6.97, 6.74, 6.54, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(54, 6.95, .080, .004), (-56, 6.90, .100, .005), (140, 6.02, .050, -.002), (-150, 6.02, .045, -.002)])
MANE = dict(mau='1f1610', mau_ngon='34251b', ngoi=.020, toa=.6, roi=.10, bac=0, day=.75, bui=dict(co=[.048, .042, .030]))      # the_toc.py
BROW = dict(color='21150f', width=1., strength=.88, line=([6, 10, 16, 23, 29, 34, 38], [6.765, 6.778, 6.800, 6.824, 6.824, 6.798, 6.766], [.023, .030, .032, .028, .021, .013, .006]))
TOP = dict(sleeve=1.62, hem=-.17, form=True, v=(.040, .045), neck=.050, open=.006, cut=.62, ease=1.21, waist=1.36, hip=1.20, flare=.012, armhole=.125, drop=.006, slit=.04, last=-.02,
           bicep=.335, cuff=.265, stiff=.05, crease=.14, h=.016, belt=.055, print=(('cfc6b2', 'cfc6b2', 'bd6f52'), .050, .0096), chi='b98a84', color='5f2230', faded='a08078', fade=.55, slub=.9, salt=.25, dirt=.25, button='c9a9a0', gap=.07, thread=.0017, relief=.14,
           pockets=[(.118, -.065, .062, .066, 0), (-.118, -.065, .062, .066, 1)])
WEAR = dict(piping=True, apron=dict(waist=.055, wide=.48, tall=.27, color='3d5d5b'), shoes=dict(kind='nhua', sole=.016, top='6a3b2c', side='56301f', strap='7a4632', rough=.46))
TROUSERS = dict(hem=-.725, leg=.50, ease=1.14, stiff=.03, crease=.08, h=.017, color='16161a', faded='5a5a62', fade=.45, rough=.84, relief=.14, slub=.8, salt=.2, mud=.15)
MOTION = dict(stoop=3, sway=1.25, energy=1.1)
CLIPS = ('stand', 'talk', 'walk', 'carry')
