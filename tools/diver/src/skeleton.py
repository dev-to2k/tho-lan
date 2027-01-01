"""Bộ xương thợ lặn: hợp đồng chung giữa diver.py (lưới, skin) và clips.py (chuyển động).

Mét, Y lên, mặt hướng +Z, bên TRÁI là +X. Gốc toạ độ ở hông. Mọi xương có phép xoay nghỉ = đơn vị,
nên góc xoay trong clip viết thẳng theo trục của model, so với xương cha.
"""
import numpy as np
from mhload import load

V, VT, FACES, FACES_UV, MH, MH_WEIGHTS = load()
ORIGIN = MH['upperleg01.L'][0] * [0, .1, .1]
to_model = lambda p: np.asarray(p) * .1 - ORIGIN
head = lambda n: to_model(MH[n][0])
tail = lambda n: to_model(MH[n][1])

BONES = [('hips', None, np.zeros(3)), ('spine', 'hips', head('spine04')), ('chest', 'spine', head('spine02')),
         ('neck', 'chest', head('neck01')), ('head', 'neck', head('head'))]
for side, S in (('l', 'L'), ('r', 'R')):
    toe = np.mean([to_model(MH[f'toe{i}-1.{S}'][0]) for i in range(1, 6)], 0)
    along = toe - head('foot.' + S)
    along /= np.linalg.norm(along)
    BONES += [(f'shoulder_{side}', 'chest', head('clavicle.' + S)), (f'upperarm_{side}', f'shoulder_{side}', head('upperarm01.' + S)),
              (f'forearm_{side}', f'upperarm_{side}', head('lowerarm01.' + S)), (f'hand_{side}', f'forearm_{side}', head('wrist.' + S)),
              (f'fingers_{side}', f'hand_{side}', to_model(MH['finger3-1.' + S][0])),
              (f'thigh_{side}', 'hips', head('upperleg01.' + S)), (f'shin_{side}', f'thigh_{side}', head('lowerleg01.' + S)),
              (f'foot_{side}', f'shin_{side}', head('foot.' + S)),
              # lá chân vịt: fin1 ở mũi bàn chân, fin2 cách 0,25 m, lá dài tổng 0,55 m tính từ fin1, theo hướng FIN_DIR
              (f'fin1_{side}', f'foot_{side}', toe), (f'fin2_{side}', f'fin1_{side}', toe + along * .25)]
NAMES = [b[0] for b in BONES]
PARENT = [NAMES.index(b[1]) if b[1] else -1 for b in BONES]
JOINTS = np.array([b[2] for b in BONES])
FIN_DIR = {s: (JOINTS[NAMES.index('fin2_' + s)] - JOINTS[NAMES.index('fin1_' + s)]) / .25 for s in 'lr'}


def mh_to_bone(name):
    """Tên xương MakeHuman -> xương của mình, để cộng dồn trọng số (MH_WEIGHTS)."""
    base, _, S = name.partition('.')
    side = S.lower()
    rules = [('finger', f'fingers_{side}'), ('metacarpal', f'hand_{side}'), ('wrist', f'hand_{side}'), ('lowerarm', f'forearm_{side}'),
             ('upperarm', f'upperarm_{side}'), ('shoulder', f'shoulder_{side}'), ('clavicle', f'shoulder_{side}'),
             ('upperleg', f'thigh_{side}'), ('lowerleg', f'shin_{side}'), ('foot', f'foot_{side}'), ('toe', f'foot_{side}'),
             ('pelvis', 'hips'), ('root', 'hips'), ('spine05', 'hips'), ('spine04', 'spine'), ('spine03', 'spine'),
             ('spine', 'chest'), ('breast', 'chest'), ('neck', 'neck')]
    return next((bone for prefix, bone in rules if base.startswith(prefix)), 'head')


def skin_weights():
    """(số đỉnh MakeHuman, số xương), mỗi hàng tổng 1."""
    w = np.zeros((len(V), len(NAMES)))
    for name, pairs in MH_WEIGHTS.items():
        bone = NAMES.index(mh_to_bone(name))
        for index, value in pairs:
            w[int(index), bone] += value
    return w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def body_vertices():
    return V * .1 - ORIGIN


if __name__ == '__main__':
    for n, p, j in zip(NAMES, PARENT, JOINTS):
        print(f'{n:12} {NAMES[p] if p >= 0 else "-":12} {j.round(3)}')
    used = np.unique(FACES)
    w = skin_weights()[used]
    print('mắt ở', head('eye.L'), 'đỉnh không trọng số', int((w.sum(1) < .99).sum()), 'FIN_DIR', FIN_DIR)
