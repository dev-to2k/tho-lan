"""Cu Bi, 6 tuổi. Ở trần, đen nhẻm, xương sườn lộ, bụng ỏng, đầu to húi cua, sún răng."""
from target import both
from figure import figure

BODY = [('head/head-scale-%s-incr' % k, w) for k, w in (('vert', .35), ('horiz', .50), ('depth', .55))]
BODY += figure('male', 5.2, muscle=.45, weight=.22, height=0.52)
BODY += [('stomach/stomach-pregnant-incr', .06)]
FACE = [('head/head-square', .15), ('head/head-round', .30), ('chin/chin-height-decr', .20), ('nose/nose-width3-incr', .15), ('mouth/mouth-scale-horiz-incr', .25), ('mouth/mouth-angles-up', .25), ('chin/chin-width-incr', .10)]
FACE += both('ears', 'ear-wing-incr', .55) + both('ears', 'ear-scale-incr', .15) + both('cheek', 'cheek-volume-incr', .32)
EXPRESSION = [('mouth-corner-puller', .45), ('eye-left-opened-up', .15), ('eye-right-opened-up', .15), ('eyebrows-right-up', .25)]
STYLE = dict(eye=1.12, nose=.96, mouth=1., targets=[])
SKIN = dict(age=.0, tan=(.285, .144, .088), spots=0, beard_tint=0, lip_tint=(.90, .48, .46), micro_k=.3, soft=.5, lines=0, seed=67)
IRIS = (.058, .023, .009)
IRIS_SIZE, LID, LASH = .51, .65, .0044
HAIR = dict(style='crop', dark='120e0c', light='4a3628', thick=.005, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.12, 7.12, 7.14, 7.14, 7.02, 6.90, 6.78, 6.48, 6.46, 6.72, 6.70, 6.40, 6.05, 6.00]))
MANE = dict(chai=dict(sau=.1, toa=1, xuong=.35, ngang=0), dai=dict(tran=.26, dinh=.24, ben=.18, gay=.18), bong=.35, xoan=[0, 40])      # húi cua
BROW = dict(color='1e1410', width=.85, strength=.68)
ATLAS = 1
TOP = dict(bare=True, sleeve=.25, neck=.050, v=(.03, .030))
WEAR = dict()
TROUSERS = dict(hem=-.20, leg=.36, ease=1.20, stiff=.05, crease=.10, h=.015, top=.070, color='955049', faded='c79b88', fade=.7, salt=1., mud=.5, patches=[(.06, -.12, .026, .024, 2, '5a6a78', 10)])
MOTION = dict(stoop=0, sway=1.3, energy=1.5)
CLIPS = ('play', 'stand', 'talk', 'run', 'walk')
