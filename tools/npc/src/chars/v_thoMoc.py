"""Chú Tư Búa, 51 tuổi, thợ mộc. Cao gầy, tay dài gân guốc, mặt ngựa, gò má và sống mũi cao, tóc rẽ dày."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 48, muscle=.66, weight=.16, height=0.21)
BODY += [('torso/torso-scale-horiz-incr', .10), ('measure/measure-lowerarm-length-incr', .20)] + both('armslegs', 'hand-scale-incr', .25) + both('armslegs', 'lowerarm-muscle-incr', .35)
BODY += [(SLOPE, 1.00)]
FACE = [('head/head-rectangular', .60), ('head/head-scale-vert-incr', .45), ('head/head-scale-horiz-decr', .20), ('head/head-age-incr', .25), ('head/head-fat-decr', .30), ('nose/nose-scale-vert-incr', .30), ('nose/nose-scale-depth-incr', .30), ('nose/nose-hump-incr', .30), ('nose/nose-width3-decr', .10),
        ('chin/chin-height-incr', .35), ('chin/chin-prominent-incr', .20), ('mouth/mouth-scale-horiz-incr', .20), ('mouth/mouth-laugh-lines-in', .40), ('mouth/mouth-upperlip-volume-decr', .20)]
FACE += both('cheek', 'cheek-bones-incr', .55) + both('cheek', 'cheek-volume-decr', .45) + both('eyes', 'eye-trans-in', .10) + both('ears', 'ear-scale-vert-incr', .35)
EXPRESSION = [('mouth-corner-puller', .25), ('eye-left-slit', .06), ('eye-right-slit', .03), ('eyebrows-left-up', .20)]
STYLE = dict(eye=1.12, nose=.95, mouth=1., targets=[])
SKIN = dict(age=.52, tan=(.365, .198, .127), spots=18, beard_tint=.40, seed=89)
IRIS = (.058, .023, .010)
IRIS_SIZE, LID, LASH = .47, .55, .0034
HAIR = dict(style='crop', dark='1a1614', light='5c5148', thick=.018, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.24, 7.24, 7.28, 7.34, 7.15, 6.98, 6.80, 6.44, 6.42, 6.68, 6.60, 6.20, 5.85, 5.78]))
MANE = dict(chai=dict(sau=.55, toa=.2, xuong=.2, ngang=.55, re=.22), dai=dict(tran=.95, dinh=.9, ben=.6, gay=.6), bong=1.15, xoan=[2, 50])      # rẽ ngôi, dày
BROW = dict(color='2e2620', width=1.1, strength=.80, lift=.006)
ATLAS = 1
TOP = dict(print=dict(kind='check', color='2b2422', size=.050), sleeve=1.30, hem=-.19, last=-.178, v=(.07, .050), neck=.068, ease=1.20, box=1.15, hip=1.16, armhole=.15, drop=.030, slit=-.15, round=.03, bicep=.40, cuff=.36, stiff=.10, crease=.08,
           color='7c3a34', faded='b98d7c', fade=.6, salt=.1, dirt=.5, button='cbbfa6', pockets=[(-.090, .17, .050, .055, 1)])
WEAR = dict(collar=dict(stand=.022, fall=.045, point=.022, **{'from': .06}), roll_arm=.036, shoes=dict(kind='lao', sole=.016, top='6b5138', side='4b3a29', strap='5b4630'))
TROUSERS = dict(hem=-.82, leg=.42, ease=1.12, stiff=.10, crease=.06, color='3b4b62', faded='8f9dab', fade=.8, mud=.2, salt=.1, patches=[(.10, -.40, .045, .050, 0, '5c6674', 5)])
HEADWEAR = dict(but_chi=dict(color='c08a2c'))
MOTION = dict(stoop=7, sway=.9, energy=1.0)
CLIPS = ('stand', 'talk', 'walk', 'carry', 'scrub')
