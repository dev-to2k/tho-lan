"""Ráp thợ lặn: body.py + gear.py + clips.py -> diver.glb. Chạy: build.py <file ra>

Hợp đồng
- body.build() và gear.build() trả về list Part. gear thiếu thì bỏ qua.
- clips.CLIPS = {tên: (giây, số khoá, pose)}; pose(u), u trong [0,1], trả về {xương: vector xoay (radian, theo trục model, so với xương cha)}
  và có thể có 'root': độ dời hông (mét). Clip lặp thì pose(0) == pose(1).
"""
import importlib, os, sys
from dataclasses import dataclass
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bakelib import GLB, webp
from skeleton import JOINTS, NAMES, PARENT


@dataclass
class Part:
    name: str            # tên node, diver.ts bật tắt theo tên này
    P: np.ndarray        # (n,3) mét, toạ độ nghỉ của skeleton.py
    N: np.ndarray        # (n,3)
    UV: np.ndarray       # (n,2) v hướng lên
    F: np.ndarray        # (m,3) ngược chiều kim đồng hồ nhìn từ ngoài
    J: np.ndarray        # (n,4) chỉ số xương theo NAMES
    W: np.ndarray        # (n,4) tổng mỗi hàng = 1
    color: Image.Image   # sRGB
    normal: Image.Image  # OpenGL, Y+
    orm: Image.Image     # R = AO, G = roughness, B = metallic
    double: bool = False
    parent: str = None   # node cha: con ẩn hiện theo cha
    blend: object = False  # trong suốt theo kênh alpha của ảnh màu: True = BLEND (kính), 'MASK' = cắt ở 0,5 (tóc)


def material(g, part, seen):
    def texture(image):
        # các món đồ lặn dùng chung một ảnh: chỉ nhúng một lần
        if id(image) not in seen:
            seen[id(image)] = g.tex(webp(image, 84))
        return seen[id(image)]
    t = [texture(im) for im in (part.color, part.normal, part.orm)]
    return dict(name=part.name, doubleSided=part.double, **(dict(alphaMode='MASK', alphaCutoff=.5) if part.blend == 'MASK' else dict(alphaMode='BLEND') if part.blend else {}),
                pbrMetallicRoughness=dict(baseColorTexture=dict(index=t[0]), metallicRoughnessTexture=dict(index=t[2]), metallicFactor=1, roughnessFactor=1),
                normalTexture=dict(index=t[1]), occlusionTexture=dict(index=t[2]))


def animation(g, name, duration, keys, pose):
    times = g.acc(np.linspace(0, duration, keys).astype('f'), 'SCALAR', mm=True)
    frames = [pose(k / (keys - 1)) for k in range(keys)]
    an = dict(name=name, channels=[], samplers=[])

    def channel(node, path, values, kind):
        an['samplers'].append(dict(input=times, output=g.acc(values.astype('f'), kind), interpolation='LINEAR'))
        an['channels'].append(dict(sampler=len(an['samplers']) - 1, target=dict(node=node, path=path)))
    for i, bone in enumerate(NAMES):
        q = Rotation.from_rotvec([np.asarray(f.get(bone, (0, 0, 0)), float) for f in frames]).as_quat()
        for k in range(1, keys):
            if q[k] @ q[k - 1] < 0:
                q[k] *= -1
        channel(i, 'rotation', q, 'VEC4')
    channel(0, 'translation', JOINTS[0] + np.array([f.get('root', (0, 0, 0)) for f in frames], float), 'VEC3')
    return an


def build(path, parts, clips):
    g = GLB('diver - tools/diver/src/build.py')
    j = g.j
    for i, name in enumerate(NAMES):
        p = PARENT[i]
        node = dict(name=name, translation=(JOINTS[i] - (JOINTS[p] if p >= 0 else 0)).tolist())
        kids = [k for k, q in enumerate(PARENT) if q == i]
        if kids:
            node['children'] = kids
        j['nodes'].append(node)
    inverse = np.tile(np.eye(4, dtype='f'), (len(NAMES), 1, 1))
    inverse[:, 3, :3] = -JOINTS
    j['skins'] = [dict(joints=list(range(len(NAMES))), skeleton=0, inverseBindMatrices=g.acc(inverse.reshape(-1, 16), 'MAT4'))]
    j['materials'] = []
    j['scenes'][0]['nodes'] = [0]
    seen = {}
    for part in parts:
        j['materials'].append(material(g, part, seen))
        j['meshes'].append(dict(name=part.name, primitives=[g.prim(part.P, part.N, part.UV, part.F, len(j['materials']) - 1, J=part.J, Wt=part.W)]))
        parent = next((n for n in j['nodes'] if part.parent and n['name'] == part.parent), None)
        (j['scenes'][0]['nodes'] if parent is None else parent.setdefault('children', [])).append(len(j['nodes']))
        j['nodes'].append(dict(name=part.name, mesh=len(j['meshes']) - 1, skin=0))
    j['animations'] = [animation(g, n, *c) for n, c in clips.items()]
    g.save(path)
    print(path, os.path.getsize(path) // 1024, 'KB,', sum(len(p.F) for p in parts), 'tam giác')


def plain_body():
    """Lưới MakeHuman thô một màu, để thử clip và code khi body.py chưa xong."""
    import skeleton as s
    from bakelib import vnormals
    used, q = np.unique(s.FACES, return_inverse=True)
    q = q.reshape(-1, 4)
    f = np.concatenate([q[:, :3], q[:, [0, 2, 3]]])
    f = f[(f[:, 0] != f[:, 2]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 1])]
    p = s.body_vertices()[used]
    w = s.skin_weights()[used]
    ix = np.argsort(-w, 1)[:, :4]
    wt = np.take_along_axis(w, ix, 1)
    flat = lambda c: Image.new('RGB', (4, 4), c)
    return [Part('body', p, vnormals(p, f), np.zeros((len(p), 2)), f, ix, wt / wt.sum(1, keepdims=True), flat('#3f6f86'), flat((128, 128, 255)), flat((255, 200, 0)))]


if __name__ == '__main__':
    def optional(name):
        try:
            return importlib.import_module(name)
        except ModuleNotFoundError as error:
            if error.name != name:
                raise
            return None
    body, gear, clips = (None if 'tho' in sys.argv and n == 'hero' else optional(n) for n in ('hero', 'gear', 'clips'))
    parts = (body.build() if body else plain_body()) + (gear.build() if gear else [])
    if gear:
        parts += importlib.import_module('mask_old').build()
    build(sys.argv[1], parts, clips.CLIPS if clips else {})
