"""Ráp một người ở bến: npc.py <tên> <file .glb>. Ghi thêm .pkl cạnh đó cho lineup.py."""
import hashlib, os, pickle, sys, tempfile
import person

NAME, OUT = sys.argv[1:3]
c = person.use(NAME)
from clips import for_person          # phải trước body: thư mục của thợ lặn cũng có clips.py
import bpy
import numpy as np
import body as B
import garments
import head as H
import lod
from build import build


def paint(name, p, n, at):
    ao = at['ao'][:, 0]
    if name in ('head', 'eyes', 'tail', 'strips'):
        return H.paint(name, c, p, n, at, ao)
    return H.paint_skin(c, p, n, ao)


def remember(run):
    """May và thả vải mất một, hai phút: nhớ kết quả theo số đo và mã nguồn."""
    here = os.path.dirname(os.path.abspath(__file__))
    code = b''.join(open(os.path.join(here, f), 'rb').read() for f in ('garments.py', 'accessories.py', '../mh/%s.target' % NAME))
    key = hashlib.sha1(code + repr((c.TOP, c.TROUSERS, c.WEAR)).encode()).hexdigest()[:16]
    path = os.path.join(tempfile.gettempdir(), f'tholan-npc-{NAME}-{key}.pkl')
    if not os.path.exists(path):
        wear = run()
        with open(path + '.tmp', 'wb') as f:
            pickle.dump(wear, f)
        os.replace(path + '.tmp', path)
    with open(path, 'rb') as f:
        return pickle.load(f)


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    wear = remember(lambda: garments.dress(c))
    if getattr(c, 'ATLAS', 0):
        import village
        return village.one(c, wear)
    garments.pack(wear)
    strips = H.hair_strips(c)
    skin = dict(head=H.make_head(c), eyes=H.make_eyes(), tail=H.tied_hair(c), strips=strips, feet=H.make_feet(c))
    face, head = [], None
    if getattr(c, 'PORTRAIT', 0):                # mặt nướng từ chân dung, thành một phần riêng
        import bake_face
        head = skin.pop('head')
        face = [bake_face.face_part(NAME, c, head, skin.pop('eyes'), 5000, c.PORTRAIT)]
    if hasattr(c, 'MANE'):
        import mane
        face.append(mane.part(c, skin['head'] if head is None else head))
    skin = {k: m for k, m in skin.items() if m is not None} | {'hand_' + s: m for s, m in zip('lr', H.make_hands(c))}
    weight = dict(head=1.7, eyes=1.6, tail=.8, strips=1.2, feet=.7, hand_l=1.4, hand_r=1.4)
    B.pack(list(skin.values()), [weight[k] for k in skin], 'CONCAVE')
    B.add_ao(list(skin.items()), [B.bvh(m.P, m.tri()[0]) for k, m in (wear | skin | ({} if head is None else dict(head=head))).items() if k not in ('eyes', 'strips')])
    count = dict(feet=1400, hand_l=1100, hand_r=1100)
    lows = H.lower_skin(c, skin, count, head)
    body = B.finish('body', lows, B.bake(list(skin.items()), paint), flat=[strips])
    return face + [body, garments.bake_wear(c, wear)]


if __name__ == '__main__':
    parts = make()
    from skeleton import JOINTS, NAMES, PARENT
    pickle.dump(dict(parts=[dict(vars(p)) for p in parts], joints=JOINTS, names=NAMES, parent=PARENT, eye=B.J_EYE), open(OUT.replace('.glb', '.pkl'), 'wb'))
    build(OUT, lod.levels(parts, 'npc_' + NAME), for_person(c, getattr(c, 'CLIPS', ('stand', 'talk', 'walk'))))
    if getattr(c, 'ATLAS', 0):
        import village
        village.slim(OUT)
