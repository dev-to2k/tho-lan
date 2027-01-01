"""Gộp các target MakeHuman (CC0) và khuôn mặt thành một file hình dáng của Bảy. Chạy: target_bay.py <thư mục targets của MakeHuman>

Mặt nằm ở mục "dang" của mh/nguoi/bay.json, đơn vị dm, toạ độ [ngang, lên, ra trước] tính từ tâm nhãn cầu (ngang tính từ giữa mặt). Áp theo thứ tự:
- targets: [tên, trọng số]; 'hai:' là áp cho cả hai bên, @ thay bằng left/right.
- sculpt: [ngang, lên, trước, bán kính, dời ngang, dời lên, dời trước], đối xứng hai bên.
- zoom: phóng quanh tâm, hết tác dụng dần từ bán kính trong ra bán kính ngoài.
- cang (làm cuối, không bắt buộc): [ngang, lên, trước, bán kính ngang, lên, trước, mức 0..1]: căng da phẳng trơn trong vùng, hết chỗ hóp.
- them (làm sau cùng, không bắt buộc): [file trong mh/, mức 0..1]: cộng thẳng độ dời đỉnh.
- mid: rút ngắn khoảng mắt tới miệng; cổ kéo bù nên thân không dời.
"""
import json, os, sys
import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve

MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh')
both = lambda group, name, w: [(f'{group}/{s}-{name}', w) for s in 'lr']
BODY = [('macrodetails/asian-male-young', 1), ('macrodetails/universal-male-young-maxmuscle-averageweight', .7),
        ('macrodetails/universal-male-young-maxmuscle-minweight', .3),
        ('macrodetails/height/male-young-maxmuscle-averageweight-maxheight', .25),
        ('macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions', .7),
        ('torso/torso-vshape-incr', .6), ('torso/torso-muscle-pectoral-incr', .6), ('torso/torso-muscle-dorsi-incr', .55),
        ('stomach/stomach-tone-incr', 1.), ('hip/hip-scale-horiz-decr', .15)]
BODY += both('armslegs', 'upperarm-shoulder-muscle-incr', .7) + both('armslegs', 'upperarm-muscle-incr', .65)
BODY += both('armslegs', 'lowerarm-muscle-incr', .5) + both('armslegs', 'upperleg-muscle-incr', .4) + both('armslegs', 'lowerleg-muscle-incr', .3)


def read(path):
    rows = [l.split() for l in open(path) if l[0] not in '#\n']
    return np.array([int(r[0]) for r in rows]), np.array([[float(x) for x in r[1:4]] for r in rows])


def expand(targets):
    for name, w in targets:
        if not name.startswith('hai:'):
            yield name, w
        elif '@' in name:
            yield from ((name[4:].replace('@', s), w) for s in ('left', 'right'))
        else:
            yield from both(*name[4:].split('/'), w)


def base():
    """-> đỉnh gốc và chỉ số đỉnh hai nhãn cầu"""
    V, eyes, group = [], {'helper-l-eye': set(), 'helper-r-eye': set()}, None
    for line in open(os.path.join(MH, 'base.obj')):
        a = line.split()
        if a[:1] == ['v']:
            V.append([float(x) for x in a[1:4]])
        elif a[:1] == ['g']:
            group = a[1]
        elif a[:1] == ['f'] and group in eyes:
            eyes[group] |= {int(x.split('/')[0]) - 1 for x in a[1:]}
    return np.array(V), [sorted(e) for e in eyes.values()]


def stretch(V, mask, amount):
    """Thay vùng mask bằng mặt cong trơn nhất nối liền với da quanh đó (song điều hoà), hai bên đối xứng vì lưới gốc đối xứng."""
    F, group = [], None
    for line in open(os.path.join(MH, 'base.obj')):
        a = line.split()
        if a[:1] == ['g']:
            group = a[1]
        elif a[:1] == ['f'] and group == 'body':
            F.append([int(x.split('/')[0]) - 1 for x in a[1:5]])
    F = np.array([f if len(f) == 4 else f + f[-1:] for f in F])
    e = np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)])
    e = np.concatenate([e, e[:, ::-1]])
    e = np.unique(e[e[:, 0] != e[:, 1]], axis=0)
    w = 1 / np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1)
    A = sp.csr_matrix((w, (e[:, 0], e[:, 1])), (len(V), len(V)))
    d = np.asarray(A.sum(1)).ravel()
    L = sp.diags((d > 0) * 1.) - sp.diags(1 / np.where(d > 0, d, 1)) @ A
    B, on = (L.T @ L).tocsr(), np.flatnonzero(mask & (d > 0))
    off = np.setdiff1d(np.arange(len(V)), on)
    new = V.copy()
    new[on] = spsolve(B[on][:, on].tocsc(), -(B[on][:, off] @ V[off]))
    return V + (new - V) * amount


def shape(folder, body, face, neck=True):
    """Đỉnh MakeHuman (dm) sau khi áp body và khuôn mặt."""
    V, eyes = base()
    for name, w in list(body) + list(expand(face['targets'])):
        ix, d = read(os.path.join(folder, name + '.target'))
        V[ix] += w * d
    center = lambda e: (V[e].max(0) + V[e].min(0)) / 2
    _, ey, ez = center(eyes[0])
    V0 = V.copy()
    for x, y, z, r, *d in face['sculpt']:
        for s in (1, -1) if x else (1,):
            V += np.exp(-((V0 - [s * x, ey + y, ez + z]) ** 2).sum(1) / r ** 2)[:, None] * d * [s, 1, 1]
    zoom = [dict(face['zoom']['eye'], at=center(e)) for e in eyes]
    zoom += [dict(z, at=np.array(z['at']) + [0, ey, ez]) for k, z in face['zoom'].items() if k != 'eye']
    V0 = V.copy()
    for z in zoom:
        t = np.clip((np.linalg.norm(V0 - z['at'], axis=1) - z['r'][0]) / (z['r'][1] - z['r'][0]), 0, 1)
        V += (V0 - z['at']) * (np.array(z['scale']) - 1) * (1 - t * t * (3 - 2 * t))[:, None]
    up = face['mid'] * np.clip(ey - .10 - V[:, 1], 0, .56)
    if neck:
        t = np.clip((ey - 1.15 - V[:, 1]) / .55, 0, 1)
        up *= 1 - t * t * (3 - 2 * t)
    V[:, 1] += up
    for x, y, z, a, b, c, amount in face.get('cang', ()):
        V = stretch(V, (((np.abs(V[:, 0]) - x) / a) ** 2 + ((V[:, 1] - ey - y) / b) ** 2 + ((V[:, 2] - ez - z) / c) ** 2) < 1, amount)
    for name, amount in face.get('them', ()):                                # độ dời đã tính sẵn trong mh/, áp sau cùng
        ix, d = read(os.path.join(MH, name))
        V[ix] += d * amount
    return V


if __name__ == '__main__':
    face = json.load(open(os.path.join(MH, 'nguoi', 'bay.json')))['dang']
    total = shape(sys.argv[1], BODY, face) - base()[0]
    lips = np.zeros(len(total))
    for name in ('mouth/mouth-upperlip-volume-incr', 'mouth/mouth-lowerlip-volume-incr'):
        ix, d = read(os.path.join(sys.argv[1], name + '.target'))
        d = np.linalg.norm(d, axis=1)
        lips[ix] = np.maximum(lips[ix], np.clip(d / d.max() / .55, 0, 1))
    with open(os.path.join(MH, 'moi.txt'), 'w') as f:            # vùng môi để tô màu
        f.writelines('%d %.2f\n' % (i, lips[i]) for i in np.flatnonzero(lips > .05))
    with open(os.path.join(MH, 'bay.target'), 'w') as f:
        f.write('# Hình dáng Bảy, gộp từ các target MakeHuman CC0 và mh/nguoi/bay.json bằng src/target_bay.py\n')
        for i in np.flatnonzero(np.abs(total).max(1) > 5e-4):
            f.write('%d %.3f %.3f %.3f\n' % (i, *total[i]))
