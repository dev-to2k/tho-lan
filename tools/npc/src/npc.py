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
    if name in ('top', 'trousers'):
        return garments.paint(name, getattr(c, name.upper()), p, n, at, ao)
    return H.paint_skin(c, p, n, ao)


def remember(name, cfg, run):
    """Thả vải mất một, hai phút: nhớ kết quả theo số đo và mã nguồn."""
    here = os.path.dirname(os.path.abspath(__file__))
    code = b''.join(open(os.path.join(here, f), 'rb').read() for f in ('garments.py', '../mh/%s.target' % NAME))
    key = hashlib.sha1(code + repr(cfg).encode()).hexdigest()[:16]
    path = os.path.join(tempfile.gettempdir(), f'tholan-npc-{name}-{key}.pkl')
    if not os.path.exists(path):
        m = run()
        with open(path + '.tmp', 'wb') as f:
            pickle.dump((m.P, m.Q, m.T, m.A), f)
        os.replace(path + '.tmp', path)
    with open(path, 'rb') as f:
        P, Q, T, A = pickle.load(f)
    return B.Mesh(P, Q, T, **A)


def make():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    near = B.BP, B.BF[B.W_HEAD[B.BF].mean(1) < .9]
    tree = B.bvh(B.BP, B.Mesh(B.BP, B.BF, B.S.VT[B.BUV]).tri()[0])
    trousers = remember('trousers', c.TROUSERS, lambda: garments.trousers(c.TROUSERS, tree, [near]))
    top = remember('top', (c.TOP, c.TROUSERS), lambda: garments.top(c.TOP, tree, [near], trousers))
    B.pack([top, trousers], [1.1, .9])
    strips = H.hair_strips(c)
    skin = dict(head=H.make_head(c), eyes=H.make_eyes(), tail=H.tied_hair(c), strips=strips, feet=H.make_feet(c))
    skin = {k: m for k, m in skin.items() if m is not None} | {'hand_' + s: m for s, m in zip('lr', H.make_hands(c))}
    weight = dict(head=1.7, eyes=1.6, tail=.8, strips=1.2, feet=.7, hand_l=.9, hand_r=.9)
    B.pack(list(skin.values()), [weight[k] for k in skin], 'CONCAVE')
    wear = dict(top=top, trousers=trousers)
    B.add_ao(list((wear | skin).items()), [B.bvh(m.P, m.tri()[0]) for k, m in (wear | skin).items() if k not in ('eyes', 'strips')])
    count = dict(top=4200, trousers=2600, feet=1400, hand_l=1100, hand_r=1100)
    lows = H.lower_skin(c, skin, count)
    body = B.finish('body', lows, B.bake(list(skin.items()), paint), flat=[strips])
    lows = [l for k, m in wear.items() for l in B.lower(m, count[k], True)]
    return [body, B.finish('wear', lows, B.bake(list(wear.items()), paint), True)]


if __name__ == '__main__':
    parts = make()
    from skeleton import JOINTS, NAMES, PARENT
    pickle.dump(dict(parts=[dict(vars(p)) for p in parts], joints=JOINTS, names=NAMES, parent=PARENT, eye=B.J_EYE), open(OUT.replace('.glb', '.pkl'), 'wb'))
    build(OUT, lod.levels(parts, 'npc_' + NAME), for_person(c, getattr(c, 'CLIPS', ('stand', 'talk', 'walk'))))
