"""Bản nhẹ cho điện thoại, dựng từ cùng một Creature đã có.

from lite import build_lite
build_lite(C, 'ten_lite.glb', tris=4000, size=512)
"""
from critlib import np


def _triangles(C):
    return sum(2 * (len(s.us) - 1) * (len(s.vs) - 1) * (2 if s.mirror else 1) for s in C.surfs)


def _thin(values, step, least):
    count = max(least, int(round((len(values) - 1) / step)) + 1)
    if count >= len(values): return values
    return values[np.unique(np.round(np.linspace(0, len(values) - 1, count)).astype(int))]


def build_lite(C, path, tris=4000, size=512, drop=('spine',), keep_every=3, **write):
    """Bỏ bớt chi tiết có tên bắt đầu bằng `drop` (giữ 1 trên keep_every), rồi thưa lưới dần tới số tam giác."""
    small = [s for s in C.surfs if s.name.startswith(tuple(drop))]
    kept = {id(s) for s in small[::keep_every]}
    C.surfs = [s for s in C.surfs if s not in small or id(s) in kept]
    full = [(s, s.us, s.vs) for s in C.surfs]
    for step in np.arange(1, 5, .1):
        for s, us, vs in full:
            s.us, s.vs = _thin(us, step, 3), np.linspace(0, 1, max(3, int(round((len(vs) - 1) / step))) + 1)
        if _triangles(C) <= tris: break
    C.build(path, size, aod=write.pop('aod', .06), aosize=size, ormsize=size // 2, **write)
