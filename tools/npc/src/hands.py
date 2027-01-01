"""Bàn tay nghỉ. Lưới gốc MakeHuman xòe thẳng năm ngón mà bộ xương chỉ có một khớp cho cả bốn ngón, nên phải khép và cong sẵn ngay trong lưới."""
import numpy as np
from scipy.spatial.transform import Rotation as R

CLOSE = .8                                                 # khép bao nhiêu phần góc xòe so với ngón giữa
BEND = {2: (3, 20, 14), 3: (6, 24, 16), 4: (10, 27, 18), 5: (14, 28, 18)}      # độ cong từng đốt, ngón út cong nhất
THUMB = 14                                                 # ngón cái áp về phía ngón trỏ


def relax(V, MH, weights):
    """Sửa tại chỗ các đỉnh V và khớp MH của hai bàn tay. Gốc bốn ngón đứng yên nên chỗ cầm đồ không đổi."""
    unit = lambda v: v / np.linalg.norm(v)
    moved = np.zeros_like(V)
    for S in 'LR':
        at = lambda i, k: MH[f'finger{i}-{k}.{S}'][0]
        wrist = MH['wrist.' + S][0]
        palm = unit(np.cross(at(2, 1) - wrist, at(5, 1) - wrist)) * (-1 if S == 'L' else 1)
        flat = lambda v: unit(v - palm * (v @ palm))
        middle = flat(at(3, 3) - at(3, 1))
        for i in range(1, 6):
            along = flat(at(i, 3) - at(i, 1))
            to = np.arctan2(np.cross(along, middle) @ palm, along @ middle)
            turn = R.from_rotvec(palm * (to * CLOSE if i > 1 else np.sign(to) * np.radians(THUMB)))
            hinge = np.cross(turn.apply(along), palm)
            pivot, M = at(i, 1).copy(), turn
            old = [at(i, k).copy() for k in (1, 2, 3)]
            for k in (1, 2, 3):
                if i > 1:
                    M = R.from_rotvec(hinge * np.radians(BEND[i][k - 1])) * M
                name = f'finger{i}-{k}.{S}'
                put = lambda p, M=M, a=old[k - 1], b=pivot: M.apply(p - a) + b
                index, w = np.array(weights[name]).T
                index = index.astype(int)
                moved[index] += w[:, None] * (put(V[index]) - V[index])
                tail = put(MH[name][1])
                MH[name] = (pivot, tail, *MH[name][2:])
                if k < 3:
                    pivot = put(old[k])
    V += moved
