"""Chụp mọi người đứng cạnh nhau: lineup.py <ảnh ra> <full|face|back> <a.pkl> [b.pkl ...]. File .pkl do npc.py ghi cạnh .glb."""
import os, pickle, sys, tempfile
import numpy as np
from scipy.spatial.transform import Rotation as R
sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'diver', 'preview-tool')]
import render as V

out, mode, files = sys.argv[1], sys.argv[2], sys.argv[3:]


def relax(part, joints, parent, names):
    """Hạ hai tay xuống từ thế nghỉ chữ A, khuỷu hơi gập."""
    pose = {}
    for s, sg in (('l', 1), ('r', -1)):
        a, b, h = (joints[names.index(k + s)] for k in ('upperarm_', 'forearm_', 'hand_'))

        def aim(frm, to):
            frm, to = frm / np.linalg.norm(frm), np.array(to, float) / np.linalg.norm(to)
            v = np.cross(frm, to)
            return R.from_rotvec(v / np.linalg.norm(v) * np.arccos(np.clip(frm @ to, -1, 1)))
        up = aim(b - a, [.20 * sg, -1, -.02])
        pose['upperarm_' + s] = up
        pose['forearm_' + s] = aim(h - b, up.inv().apply([.10 * sg, -1, .28]))
    G = []
    for i, n in enumerate(names):
        M = np.eye(4)
        M[:3, :3] = pose.get(n, R.identity()).as_matrix()
        M[:3, 3] = joints[i] - (joints[parent[i]] if parent[i] >= 0 else 0)
        G.append(M if parent[i] < 0 else G[parent[i]] @ M)
    G = np.array(G)[part['J']]
    q = part['P'][:, None] - joints[part['J']]
    P = np.einsum('nk,nkij,nkj->ni', part['W'], G[..., :3, :3], q) + np.einsum('nk,nki->ni', part['W'], G[..., :3, 3])
    return P, np.einsum('nk,nkij,nj->ni', part['W'], G[..., :3, :3], part['N'])


w, h = {'full': (1600, 1000), 'back': (1600, 1000), 'face': (1600, 700)}[mode]
V.scene(w, h, int(os.environ.get('SAMPLES', 16)))
import bpy
bpy.data.worlds['w'].node_tree.nodes['Background'].inputs[0].default_value = (.42, .44, .46, 1)
tmp = tempfile.mkdtemp()
step = {'full': .95, 'back': .95, 'face': .42}[mode]
for k, f in enumerate(files):
    d = pickle.load(open(f, 'rb'))
    joints, parent, names = d['joints'], d['parent'], d['names']
    foot = min(p['P'][:, 1].min() for p in d['parts'])
    eye = d['eye'][1]
    turn = R.from_euler('y', {'full': -12, 'back': 160, 'face': -22}[mode], degrees=True).as_matrix()
    for i, p in enumerate(d['parts']):
        names_ = []
        for key in ('color', 'normal', 'orm'):
            names_.append(f'{tmp}/{k}_{i}_{key}.png')
            p[key].save(names_[-1])
        P, N = relax(p, joints, parent, names)
        P = P - [0, eye if mode == 'face' else foot, 0]
        V.mesh(f'{k}_{i}', P @ turn.T + [(k - (len(files) - 1) / 2) * step, 0, 0], p['F'], N @ turn.T, p['UV'], V.mat_tex(*names_))
if mode != 'face':
    V.mesh('dat', np.array([[-9, 0, -9], [9, 0, -9], [9, 0, 9], [-9, 0, 9.]]), np.array([[0, 2, 1], [0, 3, 2]]), mat=V.mat_flat((.32, .30, .27), .9))
V.cam((0, -.05, 0) if mode == 'face' else (0, .84, 0), (0, .03, 1) if mode == 'face' else (0, .08, 1), max(step * len(files), .5) if mode == 'face' else 3.1)
V.render(out)
