"""Bé Na, 8 tuổi. Mặt tròn, má phính, mắt to, chân tay mảnh, tóc hai bím."""
from target import both
from figure import figure

BODY = [('head/head-scale-%s-incr' % k, w) for k, w in (('vert', .30), ('horiz', .45), ('depth', .45))]
BODY += figure('female', 7.0, muscle=.45, weight=.42, height=0.68, cup=0., firm=.5)
FACE = [('head/head-round', .45), ('chin/chin-height-decr', .15), ('nose/nose-point-up', .20), ('mouth/mouth-upperlip-volume-incr', .25), ('mouth/mouth-lowerlip-volume-incr', .20), ('mouth/mouth-angles-up', .25), ('eyebrows/eyebrows-trans-up', .20)]
FACE += both('cheek', 'cheek-volume-incr', .40) + both('eyes', 'eye-height2-incr', .30) + both('ears', 'ear-wing-decr', .30)
EXPRESSION = [('eye-left-opened-up', .20), ('eye-right-opened-up', .20), ('mouth-corner-puller', .35)]
STYLE = dict(eye=1.13, nose=.95, mouth=.98, targets=[])
SKIN = dict(age=.0, tan=(.440, .248, .165), spots=0, beard_tint=0, lip_tint=(.98, .42, .42), micro_k=.3, soft=.5, lines=0, seed=61)
IRIS = (.072, .029, .012)
IRIS_SIZE, LID, LASH = .51, .80, .0054
HAIR = dict(style='ponytail', dark='0e0b0a', light='3a2a20', thick=.010, tie='c8443a', part=.0, shine=.120,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.06, 7.08, 7.08, 7.00, 6.86, 6.66, 6.50, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(46, 6.98, .060, .004), (-50, 6.96, .050, .004)])
BROW = dict(color='2a1c15', width=.75, strength=.62, lift=.010)
ATLAS = 1
TOP = dict(sleeve=.78, hem=-.10, v=(.035, .030), neck=.060, ease=1.26, box=1.20, hip=1.22, armhole=.105, drop=.010, slit=-.10, bicep=.28, cuff=.27, stiff=.06, crease=.07, h=.015,
           color='cbc8bb', faded='e0dccb', fade=.3, salt=.1, dirt=.35, button='efe9da', gap=.055, thread=.0015, pockets=[(.060, .10, .032, .036, 0)])
WEAR = dict(collar=dict(stand=.012, fall=.030, point=.008, **{'from': .02}), shoes=dict(kind='nhua', sole=.012, top='a86a72', side='874f58', strap='c0808a'))
TROUSERS = dict(hem=-.50, leg=.28, ease=1.16, stiff=.05, crease=.07, h=.015, color='323c4f', faded='7f8797', fade=.5, mud=.35)
MOTION = dict(stoop=0, sway=1.2, energy=1.4)
CLIPS = ('play', 'stand', 'talk', 'walk', 'run')
