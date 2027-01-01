"""Thằng Tí, 16 tuổi, bốc vác. Cao ngổng, tay chân dài, vai xuôi, cổ dài, tai vểnh, tóc bờm xờm."""
from target import both
from figure import SLOPE, figure

BODY = figure('male', 17.5, muscle=.35, weight=.0, height=0.29)
BODY += [('neck/neck-scale-vert-incr', .50), ('measure/measure-shoulder-dist-decr', .25), ('measure/measure-lowerarm-length-incr', .25)] + both('armslegs', 'hand-scale-incr', .35) + both('armslegs', 'foot-scale-incr', .30)
BODY += [(SLOPE, 1.20)]
FACE = [('head/head-oval', .30), ('head/head-age-decr', .20), ('head/head-fat-decr', .15), ('chin/chin-width-decr', .25), ('chin/chin-prominent-decr', .15), ('nose/nose-width3-incr', .20), ('nose/nose-point-up', .25),
        ('mouth/mouth-scale-horiz-incr', .20), ('mouth/mouth-upperlip-volume-incr', .30), ('mouth/mouth-trans-forward', .15), ('eyebrows/eyebrows-trans-up', .15)]
FACE += both('ears', 'ear-wing-incr', .70) + both('ears', 'ear-scale-incr', .35) + both('eyes', 'eye-height2-incr', .20)
EXPRESSION = [('mouth-corner-puller', .45), ('eyebrows-left-up', .20), ('eye-left-opened-up', .15), ('eye-right-opened-up', .15)]
STYLE = dict(eye=1.14, nose=.90, mouth=.98)
SKIN = dict(age=.0, tan=(.340, .178, .112), spots=4, beard_tint=.05, lip_tint=(.92, .46, .44), micro_k=.6, soft=.6, lines=.1, seed=47)
IRIS = (.065, .026, .010)
IRIS_SIZE, LID, LASH = .47, .70, .0046
HAIR = dict(style='crop', dark='0e0b0a', light='3d2b20', thick=.020, line=([0, 10, 22, 33, 42, 50, 58, 64, 70, 80, 95, 110, 140, 180],
            [7.02, 7.06, 7.00, 7.05, 6.92, 6.80, 6.66, 6.38, 6.40, 6.66, 6.55, 6.15, 5.80, 5.72]))
MANE = dict(chai=dict(sau=0, toa=1, xuong=.55, ngang=.25, re=.1), dai=dict(tran=.62, dinh=.75, ben=.55, gay=.6), bong=1.05, roi=.34, xoan=[2, 45])      # bờm xờm, mái rủ
BROW = dict(color='1c130f', width=.95, strength=.78, lift=.008)
ATLAS = 1
TOP = dict(print=dict(kind='tee', hinh='so', color=('efe4c4', '2f4650'), size=.075), sleeve=.95, hem=-.20, last=-0.188, v=(.03, .050), neck=.072, ease=1.30, box=1.27, hip=1.24, armhole=.15, drop=.050, slit=-.20, bicep=.44, cuff=.42, stiff=.05, crease=.10,
           color='b5622f', faded='d9a27a', fade=.7, salt=.5, dirt=.8)
WEAR = dict()
TROUSERS = dict(hem=-.42, leg=.50, ease=1.20, stiff=.05, crease=.08, color='26302f', faded='6c7672', fade=.5, mud=.5)
MOTION = dict(stoop=5, sway=1.1, energy=1.35)
CLIPS = ('carry', 'run', 'stand', 'talk', 'walk')
