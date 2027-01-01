"""Chị Hoa, 25 tuổi, mẹ bỉm. Dong dỏng, vai nhỏ, mặt trái xoan hơi dài, mắt hiền thiếu ngủ, tóc búi lỏng."""
from target import both
from figure import SLOPE, figure

BODY = figure('female', 25, muscle=.30, weight=.12, height=0.11, cup=0.14, firm=0.35)
BODY += [('measure/measure-shoulder-dist-decr', .20), ('neck/neck-scale-vert-incr', .25), ('stomach/stomach-tone-decr', .30)]
BODY += [(SLOPE, 1.10)]
FACE = [('head/head-oval', .70), ('head/head-scale-vert-incr', .20), ('nose/nose-scale-vert-incr', .15), ('nose/nose-point-width-decr', .25), ('nose/nose-width3-decr', .15), ('mouth/mouth-scale-horiz-decr', .20), ('mouth/mouth-upperlip-volume-incr', .20), ('mouth/mouth-lowerlip-volume-incr', .30),
        ('chin/chin-width-decr', .20), ('eyebrows/eyebrows-angle-down', .30)]
FACE += both('cheek', 'cheek-volume-decr', .15) + both('eyes', 'eye-corner2-down', .25) + both('eyes', 'eye-bag-incr', .13) + both('eyes', 'eye-height2-incr', .20)
EXPRESSION = [('mouth-corner-puller', .30), ('eyebrows-left-inner-up', .20), ('eyebrows-right-inner-up', .20)]
STYLE = dict(eye=1.14, nose=.89, mouth=.97)
SKIN = dict(age=.03, tan=(.545, .330, .232), spots=3, beard_tint=0, lip_tint=(.98, .44, .44), micro_k=.5, soft=.6, lines=.1, seed=83)
IRIS = (.070, .028, .012)
IRIS_SIZE, LID, LASH = .47, .85, .0056
HAIR = dict(style='bun', dark='15100d', light='4c382b', thick=.014, part=-.018, shine=.150,
            line=([0, 12, 25, 38, 48, 56, 64, 70, 78, 88, 100, 120, 180], [7.20, 7.19, 7.14, 7.03, 6.89, 6.69, 6.50, 6.62, 6.72, 6.68, 6.10, 5.92, 5.85]),
            loose=[(47, 7.02, .170, .006), (-46, 7.02, .150, .007), (62, 6.78, .100, .003), (-64, 6.76, .100, .003), (150, 6.02, .070, -.002), (-140, 6.02, .060, -.002)])
MANE = dict(roi=.16, toa=.8, bui=dict(co=[.050, .044, .034], so=20, lech=[0, -.008, -.024]))      # búi lỏng
BROW = dict(color='2c1e17', width=.78, strength=.65)
ATLAS = 1
TOP = dict(print=dict(kind='floral', color=('f0e8d2', 'a8443c'), size=.030), form=True, sleeve=1.15, hem=-.19, last=-.178, v=(.042, .048), neck=.052, ease=1.22, waist=1.36, box=1.15, hip=1.18, armhole=.13, drop=.020, slit=-.16, bicep=.34, cuff=.30, stiff=.04, crease=.11,
           color='c79a45', faded='e3cf9c', fade=.5, salt=.1, dirt=.25, button='efe6cf')
WEAR = dict(shoes=dict(kind='lao', sole=.012, top='cfc6b4', side='8c7f6c', strap='b56a6a'))
TROUSERS = dict(hem=-.70, leg=.40, ease=1.16, stiff=.04, crease=.08, color='6a4a54', faded='ab939a', fade=.4, salt=.1, mud=.1)
MOTION = dict(stoop=2, sway=1.0, energy=.8)
CLIPS = ('stand', 'talk', 'walk', 'scrub', 'dry')
