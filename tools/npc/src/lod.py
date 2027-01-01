"""Bản nhẹ của một Part để vẽ người ở xa: ít tam giác hơn, dùng chung ảnh với bản gốc nên file gần như không nặng thêm."""
from dataclasses import replace
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
import body as B


def eye_faces(P, F):
    """Mặt thuộc các mảnh nhỏ nằm trong hốc mắt: giảm chung với cả người thì mắt mất, nhìn xuyên đầu."""
    e = np.concatenate([F[:, :2], F[:, 1:]])
    _, piece = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(P),) * 2), directed=False)
    far = np.linalg.norm(np.abs(P) - np.abs(B.J_EYE), axis=1)
    reach = np.zeros(piece.max() + 1)
    np.maximum.at(reach, piece, far)
    return reach[piece[F[:, 0]]] < .025


def lighter(part, target, name):
    """Gộp đỉnh trùng vị trí rồi giảm lưới, để đường cắt UV không hở."""
    _, first, same = np.unique(np.round(part.P, 5), axis=0, return_index=True, return_inverse=True)
    F = same.reshape(-1)[part.F]
    ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    _, once = np.unique(np.sort(F[ok], 1), axis=0, return_index=True)       # vải hai mặt: bỏ tam giác nằm trùng nhau
    F, UV = F[ok][once], part.UV[part.F[ok][once]]
    W = np.zeros((len(part.P), len(B.S.NAMES)))
    np.put_along_axis(W, part.J, part.W, 1)
    m = B.Mesh(part.P[first], F[:, [0, 1, 2, 2]], UV[:, [0, 1, 2, 2]], W=W[first])
    eyes = eye_faces(m.P, F)
    lows = [B.lower(m.take(np.flatnonzero(k)), t)[0] for k, t in ((~eyes, target), (eyes, 40)) if k.any()]
    off = np.cumsum([0] + [len(l[0]) for l in lows])
    P, N, UV, W = (np.concatenate([l[i] for l in lows]) for i in (0, 1, 2, 4))
    F = np.concatenate([l[3] + k for l, k in zip(lows, off)])
    J = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, J, 1)
    return replace(part, name=name, P=P, N=N, UV=UV, F=F, J=J, W=w / w.sum(1, keepdims=True))


def without_cards(part):
    """Bỏ thẻ tóc: giảm lưới thì thẻ thành gai lởm chởm, mà ở xa chỏm tóc vẽ sẵn đã đủ."""
    F = part.F
    e = np.concatenate([F[:, :2], F[:, 1:]])
    _, piece = connected_components(coo_matrix((np.ones(len(e)), e.T), shape=(len(part.P),) * 2), directed=False)
    label = piece[F[:, 0]]
    on_head = (part.W * (part.J == B.S.NAMES.index('head'))).sum(1)[F[:, 0]] > .9
    return replace(part, F=F[~(on_head & (np.bincount(label)[label] < 40))])


def levels(parts, name, far=1400):
    """-> các Part tên <name>_<phần>_LOD0 và _LOD1; cả người ở mức 1 còn khoảng far tam giác."""
    total = sum(len(p.F) for p in parts)
    near = [replace(p, name=f'{name}_{p.name}_LOD0') for p in parts]

    def one(p):
        label = f'{name}_{p.name}_LOD1'
        if hasattr(p, 'far'):                  # mặt đã có sẵn bản nhẹ, xem bake_face.face_part
            return replace(p, name=label, **p.far)
        return lighter(without_cards(p) if p.name == 'body' else p, far * len(p.F) / total, label)
    return near + [one(p) for p in parts]
