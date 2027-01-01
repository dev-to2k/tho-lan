"""Gộp các target MakeHuman (CC0) thành một file hình dáng của Bảy. Chạy: target.py <thư mục targets của MakeHuman> [mat.json]

mat.json: danh sách [target, trọng số] của khuôn mặt đã chọn, cộng thêm vào thân.
"""
import json, os, sys
import numpy as np

both = lambda group, name, w: [(f'{group}/{s}-{name}', w) for s in 'lr']
BODY = [('macrodetails/asian-male-young', 1), ('macrodetails/universal-male-young-maxmuscle-averageweight', .7),
        ('macrodetails/universal-male-young-maxmuscle-minweight', .3),
        ('macrodetails/height/male-young-maxmuscle-averageweight-maxheight', .15),
        ('macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions', .55),
        ('torso/torso-vshape-incr', .45), ('torso/torso-muscle-pectoral-incr', .45), ('torso/torso-muscle-dorsi-incr', .45),
        ('stomach/stomach-tone-incr', 1.), ('hip/hip-scale-horiz-decr', .15)]
BODY += both('armslegs', 'upperarm-shoulder-muscle-incr', .5) + both('armslegs', 'upperarm-muscle-incr', .45)
BODY += both('armslegs', 'lowerarm-muscle-incr', .4) + both('armslegs', 'upperleg-muscle-incr', .25) + both('armslegs', 'lowerleg-muscle-incr', .3)


def read(path):
    rows = [l.split() for l in open(path) if l[0] not in '#\n']
    return np.array([int(r[0]) for r in rows]), np.array([[float(x) for x in r[1:4]] for r in rows])


if __name__ == '__main__':
    face = json.load(open(sys.argv[2])) if len(sys.argv) > 2 else []
    total = np.zeros((19158, 3))
    for name, w in BODY + [tuple(f) for f in face]:
        ix, d = read(os.path.join(sys.argv[1], name + '.target'))
        total[ix] += w * d
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'bay.target')
    with open(out, 'w') as f:
        f.write('# Hình dáng Bảy, gộp từ các target MakeHuman CC0 bằng src/target.py\n')
        for i in np.flatnonzero(np.abs(total).max(1) > 5e-4):
            f.write('%d %.3f %.3f %.3f\n' % (i, *total[i]))
