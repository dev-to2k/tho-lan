"""Chú Ba, 61 tuổi, gác bến. Người cũ của tàu cá: ngực thùng, vai bè, lưng thẳng, hàm bạnh, râu mép muối tiêu."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 56, muscle=.72, weight=.68, height=0.09)
BODY += [('macrodetails/universal-male-old-maxmuscle-maxweight', .35), ('torso/torso-scale-depth-incr', .55), ('torso/torso-scale-horiz-incr', .40)]
BODY += [(SLOPE, 0.70)]
FACE = [('head/head-square', .60), ('head/head-age-incr', .35), ('chin/chin-width-incr', .45), ('chin/chin-bones-incr', .40), ('chin/chin-cleft-incr', .25), ('eyebrows/eyebrows-trans-down', .45), ('eyebrows/eyebrows-trans-forward', .45), ('eyebrows/eyebrows-angle-up', .30),
        ('nose/nose-scale-horiz-incr', .30), ('nose/nose-width1-incr', .25), ('nose/nose-hump-incr', .20), ('mouth/mouth-angles-down', .20), ('mouth/mouth-laugh-lines-in', .40), ('mouth/mouth-upperlip-volume-decr', .30)]
FACE += both('eyes', 'eye-bag-incr', .45) + both('eyes', 'eye-height2-decr', .20) + both('cheek', 'cheek-bones-incr', .25)
EXPRESSION = [('eyebrows-left-down', .30), ('eyebrows-right-down', .25), ('eye-left-slit', .12), ('eye-right-slit', .15), ('mouth-compression', .15)]
STYLE = dict(eye=1.07, nose=1., mouth=1., targets=[])
SKIN = dict(age=.72, tan=(.300, .157, .100), spots=40, beard_tint=.45, seed=79)
IRIS = (.058, .023, .010)
IRIS_SIZE, LID, LASH = .47, .50, .0030
HAIR = dict(style='crop', dark='3a3632', light='9c968c', thick=.008, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.26, 7.27, 7.32, 7.36, 7.18, 7.02, 6.84, 6.48, 6.44, 6.72, 6.70, 6.40, 6.05, 6.00]))
BROW = dict(color='4a433c', width=1.35, strength=.85)
BEARD = '6f685f'
ATLAS = 1
TOP = dict(sleeve=1.05, hem=-.17, v=(.06, .050), neck=.072, ease=1.14, box=1.08, hip=1.12, armhole=.155, drop=.025, slit=-.17, bicep=.44, cuff=.40, stiff=.12, crease=.08,
           color='5d6142', faded='a5a283', fade=.6, salt=.4, dirt=.3, button='4c452f', pockets=[(.090, .17, .052, .056, 0), (-.090, .17, .052, .056, 1)])
WEAR = dict(collar=dict(stand=.022, fall=.046, point=.022, **{'from': .03}), shoes=dict(kind='lao', sole=.016, top='3b3a36', side='2b2a28', strap='2f3436'))
TROUSERS = dict(hem=-.77, leg=.44, ease=1.10, stiff=.09, crease=.06, color='34392c', faded='7d7f6a', fade=.5, mud=.25)
HEADWEAR = dict(luoi_trai=dict(color='2c3b50', faded='8f9aa2'))
MOTION = dict(stoop=3, sway=.7, energy=.8)
CLIPS = ('stand', 'sit', 'talk', 'walk', 'carry')
