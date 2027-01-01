"""Mây, 18 tuổi, em gái Bảy. Mặt theo studio/art/portraits/src/nu/chars.py."""
from target import both

BODY = [('macrodetails/asian-female-young', 1.), ('macrodetails/universal-female-young-averagemuscle-averageweight', .55),
        ('macrodetails/universal-female-young-averagemuscle-minweight', .45),
        ('macrodetails/height/female-young-averagemuscle-averageweight-maxheight', .22)]
HEAD = [('macrodetails/asian-female-young', 1.), ('macrodetails/universal-female-young-averagemuscle-averageweight', .85), ('macrodetails/universal-female-young-averagemuscle-minweight', .15)]      # như chân dung
FACE = [('head/head-oval', .25), ('nose/nose-width3-incr', .08), ('nose/nose-point-up', .12), ('mouth/mouth-trans-backward', .35), ('mouth/mouth-scale-depth-decr', .25), ('mouth/mouth-angles-up', .55),
        ('mouth/mouth-scale-horiz-incr', .22), ('mouth/mouth-upperlip-volume-decr', .15), ('mouth/mouth-lowerlip-volume-decr', .10)]
FACE += both('cheek', 'cheek-bones-incr', .15, .10) + both('cheek', 'cheek-volume-incr', .15) + both('cheek', 'cheek-trans-up', .20) + both('ears', 'ear-wing-incr', .05)
FACE += both('eyes', 'eye-height1-incr', .40) + both('eyes', 'eye-height2-incr', .48, .55) + both('eyes', 'eye-height3-incr', .30) + both('eyes', 'eye-scale-incr', .45)
EXPRESSION = [('mouth-corner-puller', .26), ('eye-left-slit', .05), ('eye-right-slit', .05), ('eyebrows-left-up', .15), ('eyebrows-right-up', .10)]
PORTRAIT = 1024                                               # mặt nướng từ chân dung, cạnh ảnh
BAKE = dict(tu=HEAD + FACE, ex=[('expression/units/asian/' + t, w) for t, w in EXPRESSION], skin=(.385, .22, .145), pores=.18, style=dict(lash_line=.003),
            sk=dict(age=.04, micro=.42, spots=24, melasma=.10, under=.10, smile=.35, mottle=.055, smax=.0085))
LIPS = (.290, .092, .078)
EYES = '39210f'
STYLE = dict(eye=1.12, jaw=.96)
SKIN = dict(age=.0, tan=(.49, .285, .190), spots=0, beard_tint=0, lip_tint=(.94, .46, .58), micro_k=.22, red=1.2, soft=.6, lines=.1, seed=23, moles=[(13, 6.2, .007)])
RAM = .55
IRIS = (.085, .034, .013)
IRIS_ANGLE = .43
IRIS_SIZE, LID, LASH = .47, .95, .0068
HAIR = dict(style='ponytail', tie_at=(-.010, .030), dark='0d0a09', light='2c1f19', thick=.011, tie='c4574a', shine=.135,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.28, 7.28, 7.25, 7.13, 6.97, 6.74, 6.54, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(50, 7.02, .125, .006), (-47, 7.06, .145, .008), (60, 6.78, .085, .002), (-62, 6.75, .075, .003), (150, 6.02, .045, -.002), (-145, 6.02, .040, -.002)])
MANE = dict(mau='1b120d', mau_ngon='30211a', ngoi=-.005, toa=.45, roi=.12, bac=0, day=.7)      # the_toc.py
BROW = dict(color='21150f', width=1., strength=.88, line=([6, 10, 16, 23, 29, 34, 38], [6.780, 6.794, 6.816, 6.836, 6.834, 6.806, 6.776], [.024, .031, .033, .028, .021, .013, .006]))
TOP = dict(sleeve=.74, hem=-.10, v=(.030, .030), neck=.050, cut=.9, open=.018, ease=1.15, waist=1.24, hip=1.12, armhole=.120, drop=.008, slit=-.07, last=-.06, bicep=.34, cuff=.32, stiff=.07, crease=.12,
           h=.016, color='aebfbb', faded='dcd8c8', fade=.45, slub=.5, rumple=.35, salt=.08, dirt=.10, button='d8d2c0', thread=.0017, relief=.10, pockets=[(.080, .245, .044, .050, 0)])
WEAR = dict(collar=dict(stand=.020, fall=.040, point=.016, **{'from': .004}), shoes=dict(kind='nhua', sole=.014, top='b9ae98', side='a3977f', strap='c4baa4', rough=.5))
TROUSERS = dict(hem=-.765, leg=.40, ease=1.12, stiff=.05, crease=.12, h=.017, color='384250', faded='8b949c', fade=.55, salt=.2, mud=.12)
MOTION = dict(stoop=0, sway=1.1, energy=1.2)
CLIPS = ('stand', 'talk', 'walk', 'run', 'carry')
