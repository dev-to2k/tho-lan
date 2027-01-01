"""Như bake_face.portrait nhưng cho chân dung của ông Tư, Hải (studio/art/portraits/src/scene.py, khác bộ với nu/)."""
import os, sys
import numpy as np

HERE = os.environ.get('CHAN_DUNG_NAM', '/mnt/project-files/studio/art/portraits/src')
NAMES = 'tu', 'hai'
FILES = [os.path.join(HERE, f) for f in ('scene.py', 'skinmap.py', 'style.py', 'chars/npc_tu.py', 'chars/npc_hai.py')] + [os.path.abspath(__file__)]
TINT = dict(tu=((.20, .194, .18), (.075, .070, .064), .62), hai=((.008, .0068, .006), (.020, .016, .0135), .8))       # hai màu tóc nướng, phần của màu đầu


def configure(cfg, change):
    """change dùng chung tên với chân dung nữ: tu, ex, skin, sk, pores, style"""
    cfg.SKIN = {**cfg.SKIN, **change.get('sk', {}), **({'tan': change['skin']} if 'skin' in change else {})}
    cfg.STYLE = {**getattr(cfg, 'STYLE', {}), **change.get('style', {})}
    cfg.TARGETS = [tuple(x) for x in change.get('tu', cfg.TARGETS)]
    cfg.EXPRESSION = [tuple(x) for x in change.get('ex', cfg.EXPRESSION)]
    cfg.PORES = change.get('pores', getattr(cfg, 'PORES', .7))


def portrait(targets, name, change):
    sys.path.insert(0, HERE)
    os.environ['CHAR'] = 'npc_' + name
    text = open(os.path.join(HERE, 'scene.py')).read().replace('def curves(', 'def curves_goc(').replace("_ey=np.unique", "VR,*_=base.load(OLD);_ey=np.unique")
    cut = lambda a, b: text[text.index(a):text.index(b)]
    import base, importlib
    cfg = importlib.import_module('chars.npc_' + name)
    old = list(importlib.import_module('chars.npc_tu').TARGETS)        # khuôn toạ độ của bản đồ da: luôn là mặt gốc ông Tư
    configure(cfg, change)
    still = type('Still', (dict,), {'__missing__': lambda s, k: np.eye(4)})
    base.pose = lambda V, B, W, R: (V.copy(), still())
    base.T = targets if os.path.isdir(targets) else base.T
    plain = base.load

    def load(tg):                                                      # chân dung gọi 'expression/x', bộ MakeHuman đủ để trong units/asian
        fix = lambda t: t.replace('expression/', 'expression/units/asian/') if os.path.isdir(targets) and 'units' not in t else t
        return plain([(fix(t), w) for t, w in tg])
    base.load = load
    sys.argv = ['scene.py', '/tmp/tholan-face/x.png', '100', '8', '3']
    kept = []

    def curves(root, tip, L, r0, mix, bend=None, K=5):
        t = np.linspace(0, 1, K)[None, :, None]
        p = root[:, None] + tip[:, None] * L[:, None, None] * t + (0 if bend is None else bend[:, None] * L[:, None, None] * t ** 2)
        a, z = np.abs(np.degrees(np.arctan2(root[:, 0], -(root[:, 1] + .2)))), root[:, 2]
        brow = (a > 4) & (a < 38) & (z > 6.66) & (z < 6.94) & (name != 'tu')                # lông mày vẽ ở phía game; mày rậm bạc của ông Tư thì nướng từng sợi
        kept.append((p[~brow], r0 * .7, False))
    ns = dict(__file__=os.path.join(HERE, 'scene.py'), __name__='chandung', curves=curves, OLD=old)
    exec(compile(cut('"""Shared', '# ---------- eyes'), 'scene.py', 'exec'), ns)
    exec(compile(cut('# ---------- hair\n', '# dark-skin plug'), 'scene.py', 'exec'), ns)
    cfg.hair(ns['NS']())
    lip = ns['SM'].sample(ns['lip'], ns['pang'], ns['pz'])
    ns['me'].attributes.new('lip', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(lip, 0, 1).astype('f'))
    c0, c1, share = TINT[name]
    body, hf = ns['F']['body'], {tuple(q) for q in ns['hf']}
    ns.update(ear=np.zeros(len(ns['co'])), Ng=ns['N'] / (np.linalg.norm(ns['N'], axis=1)[:, None] + 1e-9), cfg=dict(mix=(share,), hair=c0, hair2=c1),
              sel=[i for i, q in enumerate(body) if tuple(q) in hf])
    return ns, kept + [(kept[0][0][:1], .001, True)]
