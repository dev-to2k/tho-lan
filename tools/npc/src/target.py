"""Gộp các target MakeHuman (CC0) của một người thành mh/<tên>.target. Chạy: target.py <thư mục targets của MakeHuman> <tên>

Mặt lấy đúng số của chân dung thoại (studio/art/portraits/src/chars), chép vào chars/<tên>.py, rồi phóng mắt, mũi, miệng như style.py bên đó.
"""
import importlib, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
EYE_Z = 6.653          # độ cao mắt trong chân dung, dm
DIVER_MH = os.path.join(HERE, '..', '..', 'diver', 'mh')
STYLE = dict(eye=1.11, eye_open=1.02, nose=.94, mouth=.96, jaw=1.,
             targets=[('head/head-fat-decr', .10), ('neck/neck-double-decr', .25), ('chin/chin-bones-incr', .10)])


def both(group, name, w, right=None):
    return [(f'{group}/l-{name}', w), (f'{group}/r-{name}', w if right is None else right)]


def read(path):
    rows = [l.split() for l in open(path) if l[0] not in '#\n']
    return np.array([int(r[0]) for r in rows], dtype=int), np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1, 3)


def base_mesh():
    V, groups, g = [], {}, None
    for l in open(os.path.join(DIVER_MH, 'base.obj')):
        a = l.split()
        if not a:
            continue
        if a[0] == 'v':
            V.append([float(x) for x in a[1:4]])
        elif a[0] == 'g':
            g = a[1]
        elif a[0] == 'f':
            groups.setdefault(g, set()).update(int(x.split('/')[0]) - 1 for x in a[1:])
    return np.array(V), {k: np.array(sorted(v)) for k, v in groups.items()}


def fade(d, a, b):
    t = np.clip((b - d) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def stylize(V, groups, s):
    """Nét anime nhẹ: mắt to hơn, mũi và miệng gọn hơn. Cùng công thức với chân dung."""
    O, V = V, V.copy()
    eyes = [(groups[g], (O[groups[g]].max(0) + O[groups[g]].min(0)) / 2) for g in ('helper-l-eye', 'helper-r-eye')]
    face, mid = O[:, 2] > .35, (eyes[0][1] + eyes[1][1]) / 2
    for c, k, rx, ry in ((mid + [0, -.37, .32], s['nose'], .21, .30), (mid + [0, -.72, .25], s['mouth'], .26, .15)):
        w = fade(np.hypot((O[:, 0] - c[0]) / rx, (O[:, 1] - c[1]) / ry), .75, 1.6) * face
        V += (O - c) * [k - 1, (k - 1) * .6, (k - 1) * .6] * w[:, None]
    deep = 1 + (s['eye'] - 1) * .55
    for ix, c in eyes:
        w = fade(np.hypot(O[:, 0] - c[0], (O[:, 1] - c[1]) * 1.15), .20, .40) * face
        V += (O - c) * (np.array([s['eye'], s['eye'] * s['eye_open'], deep]) - 1) * w[:, None]
        V[ix] = c + (O[ix] - c) * deep
    y = V[:, 1] + EYE_Z - (eyes[0][1][1] + eyes[1][1][1]) / 2             # thon hàm như chân dung
    V[:, 0] *= 1 - (1 - s['jaw']) * fade(y, 5.90, 6.35) * fade(-y, -5.60, -5.35) * (V[:, 2] > -.15)
    return V


if __name__ == '__main__':
    folder, name = sys.argv[1:3]
    c = importlib.import_module('chars.' + name)
    style = {**STYLE, **getattr(c, 'STYLE', {})}
    base, groups = base_mesh()
    face = c.FACE + style['targets'] + [(f'expression/units/asian/{t}', w) for t, w in c.EXPRESSION]

    def shape(body):
        V = base.copy()
        for target, w in body + face:
            ix, d = read(os.path.join(folder, target + '.target'))
            V[ix] += w * d
        return stylize(V, groups, style)
    V = shape(c.BODY)
    if hasattr(c, 'HEAD'):                     # đầu đúng hình chân dung, chuyển dần sang thân người ở cổ
        H, eyes = shape(c.HEAD), np.concatenate([groups['helper-l-eye'], groups['helper-r-eye']])
        H += V[eyes].mean(0) - H[eyes].mean(0)
        V = V + (H - V) * fade(V[eyes, 1].mean() - V[:, 1], .95, 1.5)[:, None] * (np.abs(V[:, :1]) < 1.2)
    total = V - base
    with open(os.path.join(HERE, '..', 'mh', name + '.target'), 'w') as f:
        f.write(f'# Hình dáng {name}, gộp từ các target MakeHuman CC0 bằng src/target.py\n')
        for i in np.flatnonzero(np.abs(total).max(1) > 5e-4):
            f.write('%d %.3f %.3f %.3f\n' % (i, *total[i]))
