"""Cô Tám, 46 tuổi, gánh cá. Thấp, chắc nịch, vai ngang hông rộng, bắp chân to, hàm vuông, da sạm."""
from target import both
from figure import SLOPE, figure

BODY = figure('female', 42, muscle=.78, weight=.66, height=0.04, cup=0.1, firm=0.2)
BODY += [('hip/hip-scale-horiz-incr', .30), ('measure/measure-shoulder-dist-incr', .45), ('measure/measure-calf-circ-incr', .30)]
BODY += [(SLOPE, 0.90)]
FACE = [('head/head-square', .55), ('head/head-age-incr', .18), ('chin/chin-width-incr', .40), ('chin/chin-height-decr', .15), ('nose/nose-width3-incr', .35), ('nose/nose-volume-incr', .20),
        ('nose/nose-scale-vert-decr', .20), ('mouth/mouth-scale-horiz-incr', .30), ('mouth/mouth-lowerlip-volume-incr', .20), ('mouth/mouth-laugh-lines-in', .20), ('eyebrows/eyebrows-trans-down', .20)]
FACE += both('cheek', 'cheek-bones-incr', .55) + both('eyes', 'eye-height2-decr', .10) + both('eyes', 'eye-bag-incr', .09)
EXPRESSION = [('eye-left-slit', .07), ('eye-right-slit', .06), ('mouth-corner-puller', .30)]
STYLE = dict(eye=1.12, nose=.92, mouth=1.)
SKIN = dict(age=.20, tan=(.335, .178, .112), spots=22, beard_tint=0, lip_tint=(.95, .46, .44), micro_k=.5, soft=.7, lines=.6, seed=37)
IRIS = (.055, .022, .009)
IRIS_SIZE, LID, LASH = .47, .80, .0046
HAIR = dict(style='bun', dark='100d0b', light='3a2c22', thick=.011, shine=.155,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.24, 7.22, 7.16, 7.05, 6.90, 6.70, 6.50, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(52, 6.95, .060, .004), (-57, 6.90, .070, .005)])
MANE = dict(bui=dict(co=[.040, .036, .028], so=18))
BROW = dict(color='231813', width=1.0, strength=.75)
ATLAS = 1
TRIS = dict(all=5780)
TOP = dict(print=dict(kind='floral', color=('cfc0cf', 'a98fae'), size=.034), form=True, sleeve=1.90, hem=-.21, v=(.042, .040), neck=.052, ease=1.2, waist=1.34, box=1.06, hip=1.18, flare=.014, armhole=.135, drop=.006, slit=-.06, last=-.198, bicep=.38, cuff=.28, stiff=.05, crease=.12,
           color='6d5e74', faded='b3a6a6', fade=.8, salt=.9, dirt=.45, button='b9adb5', patches=[(-.10, -.02, .030, .034, 1, '544a66', 5)])
WEAR = dict(shoes=dict(kind='nhua', sole=.014, top='6b4a3a', side='4e362a', strap='86624a'))
TROUSERS = dict(hem=-.52, leg=.40, ease=1.14, stiff=.05, crease=.08, color='27262a', faded='66625f', fade=.45, mud=.5)
HEADWEAR = dict(non_la=dict(strap='a8736f'), mask=dict(wide=.60))
MOTION = dict(stoop=4, sway=1.15, energy=1.15)
CLIPS = ('yoke', 'scrub', 'stand', 'talk', 'walk')
