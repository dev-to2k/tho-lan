"""Pha dáng người cho chars/v_*.py theo tuổi, cơ, cân nặng, chiều cao. Chạy thẳng: figure.py ghi lại mh/v_vai.target."""
import os

SLOPE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh', 'v_vai')      # target vai xuôi
AGES = (('baby', 1), ('child', 10), ('young', 25), ('old', 90))
LEVELS = (('min', 0.), ('average', .5), ('max', 1.))


def blend(marks, x):
    """Hai mốc kề nhau và phần của mỗi mốc: blend(AGES, 40) -> [('young', .77), ('old', .23)]"""
    for (a, lo), (b, hi) in zip(marks, marks[1:]):
        if lo <= x <= hi:
            t = (x - lo) / (hi - lo)
            return [(n, w) for n, w in ((a, 1 - t), (b, t)) if w > .005]
    raise ValueError(f'{x} nằm ngoài các mốc')


def figure(sex, age, muscle=.5, weight=.5, height=0., cup=.5, firm=.5):
    """Danh sách target BODY, pha như MakeHuman. muscle, weight, cup, firm: 0..1; height: -1 thấp nhất .. 1 cao nhất."""
    out = []
    for a, wa in blend(AGES, age):
        out.append((f'macrodetails/asian-{sex}-{a}', wa))
        for m, wm in blend(LEVELS, muscle):
            for k, wk in blend(LEVELS, weight):
                shape, w = f'{m}muscle-{k}weight', wa * wm * wk
                out.append((f'macrodetails/universal-{sex}-{a}-{shape}', w))
                if height:
                    out.append((f'macrodetails/height/{sex}-{a}-{shape}-{"max" if height > 0 else "min"}height', w * abs(height)))
                if sex == 'female' and a != 'baby':
                    out += [(f'breast/female-{a}-{shape}-{c}cup-{f}firmness', w * wc * wf) for c, wc in blend(LEVELS, cup) for f, wf in blend(LEVELS, firm)
                            if (c, f) != ('average', 'average')]
    return out



def write_slope():
    """Target vai xuôi: vai và cả cánh tay hạ xuống, cơ cầu vai đổ dốc. Lưới gốc MakeHuman đứng như đang gồng vai."""
    import numpy as np
    import target
    V, _ = target.base_mesh()
    ease = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    x, y, shoulder = np.abs(V[:, 0]), V[:, 1], 5.2                         # dm
    w = ease(.35, 1.75, x) * np.maximum(ease(shoulder - 2.2, shoulder - .6, y), ease(2.0, 2.6, x) * (y > -1))
    d = w[:, None] * np.stack([-.05 * np.sign(V[:, 0]), 0 * y - .25, 0 * y], 1)
    with open(SLOPE + '.target', 'w') as f:
        f.write('# Vai xuôi, sinh bằng src/figure.py\n')
        f.writelines('%d %.3f %.3f %.3f\n' % (i, *d[i]) for i in np.flatnonzero(w > .004))


if __name__ == '__main__':
    write_slope()
