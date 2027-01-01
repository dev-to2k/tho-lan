"""Grey reef shark, 2 m, from Poly Haven's CC0 'Bronze Shark Statue': stand removed, body straightened, repainted as a living animal."""
import json, sys, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.ndimage import distance_transform_edt, gaussian_filter
from critlib import *
d = '/root/w/ref/decor/bronze_shark_statue/2k/'; g = json.load(open(d + 'bronze_shark_statue_2k.gltf')); raw = open(d + 'bronze_shark_statue.bin', 'rb').read(); DBG = '--dbg' in sys.argv
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    return np.frombuffer(raw, dt, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
p = g['meshes'][0]['primitives'][0]; P = acc(p['attributes']['POSITION']).astype(float); UV = acc(p['attributes']['TEXCOORD_0']).astype(float); F = acc(p['indices']).reshape(-1, 3).astype(int)
_, inv = np.unique(P.round(6), axis=0, return_inverse=True); inv = inv.ravel(); G = inv[F]; m = inv.max() + 1
_, lab = connected_components(coo_matrix((np.ones(len(G) * 2), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), (m, m))); big = np.bincount(lab[inv]).argmax()
F = F[lab[inv][F[:, 0]] == big]; use = np.unique(F); mp = -np.ones(len(P), int); mp[use] = np.arange(len(use)); F = mp[F]; P, UV, inv = P[use], UV[use], inv[use]
# nose direction: body slices, girth centre line (trimmed so the fins do not pull it)
def centre(q):
    for _ in range(12):
        zs = np.linspace(P[:, 2].min(), P[:, 2].max(), 40); return zs
z0, z1 = P[:, 2].min(), P[:, 2].max(); cs = []
for z in np.linspace(z0 + .004, z1 - .004, 46):
    s = np.abs(P[:, 2] - z) < .011; Q = P[s]
    if len(Q) < 6: continue
    o = np.median(Q[:, [0, 1]], 0)
    for _ in range(15):
        w = np.linalg.norm(Q[:, [0, 1]] - o, axis=1); k = w <= np.percentile(w, 80) * 1.02; o = (Q[k][:, [0, 1]].min(0) + Q[k][:, [0, 1]].max(0)) / 2 * .5 + o * .5
    cs.append((z, *o))
cs = np.array(cs)
if DBG: print(cs.round(3)[::3]); 
from numpy.polynomial import polynomial as pl
nose_hi = P[P[:, 2] > z1 - .05][:, 1].ptp() if hasattr(np.ndarray, 'ptp') else np.ptp(P[P[:, 2] > z1 - .05][:, 1]); tail_hi = np.ptp(P[P[:, 2] < z0 + .05][:, 1]); nose = 1 if nose_hi < tail_hi else -1
if DBG: print('nose sign', nose, nose_hi, tail_hi)
kk = (cs[:, 0] < -.02) | (cs[:, 0] > .19); cx = pl.Polynomial.fit(cs[kk, 0], cs[kk, 1], 5); cyf = pl.Polynomial.fit(cs[:, 0], cs[:, 2], 2)
zz = np.linspace(z0 - .01, z1 + .01, 1200); cu = np.stack([cx(zz), zz], -1); al = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(cu, axis=0), axis=1))])
_, i = cKDTree(cu).query(P[:, [0, 2]]); T = unit(np.gradient(cu, axis=0)); rel = P[:, [0, 2]] - cu[i]; lat = rel[:, 0] * T[i, 1] - rel[:, 1] * T[i, 0]; along = al[i] + (rel * T[i]).sum(1)
Q = np.stack([lat, P[:, 1] - (cyf(cu[i, 1]) - cyf(0)) * .6, along - al.mean()], -1)
if DBG:
    yc = np.median(Q[:, 1])
    for z in np.linspace(Q[:, 2].min() + .02, Q[:, 2].max() - .02, 22):
        q = Q[np.abs(Q[:, 2] - z) < .012]; t_ = q[q[:, 1].argsort()]; h = np.ptp(q[:, 1]); q3 = [q[np.abs(q[:, 1] - (q[:, 1].min() + h * f)) < h * .12][:, 0] for f in (.1, .35, .6, .9)]
        print(round(z, 3), 'y', t_[0, 1].round(3), t_[-1, 1].round(3), 'mid x at heights', [(round((k.min() + k.max()) / 2, 3) if len(k) else None) for k in q3])
zc = np.linspace(Q[:, 2].min() + .02, Q[:, 2].max() - .02, 24); md = []
for z in zc:
    q = Q[np.abs(Q[:, 2] - z) < .014]; h = np.ptp(q[:, 1]); k = q[np.abs(q[:, 1] - q[:, 1].min() - h * .6) < h * .14][:, 0]; md.append((k.min() + k.max()) / 2)
Q[:, 0] -= PchipInterpolator(zc, gaussian_filter(np.array(md), 2.))(np.clip(Q[:, 2], zc[0], zc[-1]))
ROLL = [(-.45, -.13), (.20, -.13), (.30, 0), (.45, .0)]
a = np.interp(Q[:, 2], *np.array(ROLL).T); yc = np.interp(Q[:, 2], cs[:, 0], cs[:, 2]); x, y = Q[:, 0], Q[:, 1] - yc; Q = np.stack([x * np.cos(a) - y * np.sin(a), x * np.sin(a) + y * np.cos(a) + yc, Q[:, 2]], -1)
if nose < 0: Q[:, [0, 2]] *= -1
Q[:, 2] -= (Q[:, 2].max() + Q[:, 2].min()) / 2; S = 2. / np.ptp(Q[:, 2]); Q *= S; Q[:, 1] -= np.median(Q[np.abs(Q[:, 2] - .3) < .15][:, 1]); 
for z in np.linspace(-.8, .9, 9) if DBG else (): q = Q[np.abs(Q[:, 2] - z) < .06]; print(round(z, 2), q.min(0).round(3), q.max(0).round(3))
# smooth normals over welded vertices
n = np.cross(Q[F[:, 1]] - Q[F[:, 0]], Q[F[:, 2]] - Q[F[:, 0]]); acc_ = np.zeros((m, 3)); [np.add.at(acc_, inv[F[:, k]], n) for k in range(3)]; N = unit(acc_[inv])
# per-texel position by rasterising the original UVs
Z = 1024; pos = np.zeros((Z, Z, 3)); nn = np.zeros((Z, Z, 3)); hit = np.zeros((Z, Z), bool); uvp = (UV % 1.0000001) * Z
for f in F:
    a_, b_, c_ = uvp[f]; lo = np.maximum(np.floor(np.minimum(np.minimum(a_, b_), c_)).astype(int) - 1, 0); hi = np.minimum(np.ceil(np.maximum(np.maximum(a_, b_), c_)).astype(int) + 1, Z)
    if (hi <= lo).any(): continue
    X_, Y_ = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); det = (b_[1]-c_[1])*(a_[0]-c_[0]) + (c_[0]-b_[0])*(a_[1]-c_[1])
    if abs(det) < 1e-9: continue
    l0 = ((b_[1]-c_[1])*(X_-c_[0]) + (c_[0]-b_[0])*(Y_-c_[1])) / det; l1 = ((c_[1]-a_[1])*(X_-c_[0]) + (a_[0]-c_[0])*(Y_-c_[1])) / det; l2 = 1 - l0 - l1; k = (l0 > -.02) & (l1 > -.02) & (l2 > -.02)
    yy, xx = Y_[k].astype(int), X_[k].astype(int); L = np.stack([l0[k], l1[k], l2[k]], -1); pos[yy, xx] = L @ Q[f]; nn[yy, xx] = L @ N[f]; hit[yy, xx] = True
ix = distance_transform_edt(~hit, return_indices=True)[1]; pos = pos[tuple(ix)]; nn = unit(nn[tuple(ix)])
img = lambda k: np.asarray(Image.open(d + f'textures/bronze_shark_statue_{k}_2k.jpg').resize((Z, Z), Image.LANCZOS), float) / 255; diff, nor, arm = img('diff'), img('nor_gl') * 2 - 1, img('arm')
H = hexc; x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]; f1 = fbm(pos, 4, 4, 1); f2 = fbm(pos, 22, 4, 2); f3 = fbm(pos, 130, 3, 3); up = nn[..., 1]
np.savez('/tmp/shark.npz', Q=Q, pos=pos, hit=hit, diff=diff, arm=arm, nn=nn)
edge = -.030 + .05 * sstep(.2, .9, z) * 1. - .035 * sstep(-.1, -.6, z) * 0 + .030 * (f1 - .5) + .012 * (f2 - .5)
# flank line follows the real body axis: use local mid height
mid = np.interp(z, np.linspace(-.95, .98, 40), gaussian_filter([np.median(Q[np.abs(Q[:, 2] - q) < .06][:, 1]) for q in np.linspace(-.95, .98, 40)], 1.5)); ry = y - mid
back = sstep(-.035, .050, ry + .05 * (f1 - .5) + .035 * up); c = mix(H('bdb8aa'), H('545955'), back); c = mix(c, H('343a3b'), sstep(.06, .22, ry + .05 * (f2 - .5)) * .8)
fin = np.abs(x) > .17; c = mix(c, mix(H('b0ab9e'), H('454b4a'), sstep(-.2, .2, up)), fin * 1.)
c = mix(c, H('4a504f') * (.8 + .4 * f2)[..., None], sstep(-.66, -.76, z) * .75)
tip = sstep(-.80, -.93, z + .25 * np.maximum(y - .2, 0) * 0 + .03 * (f2 - .5)); c = mix(c, H('15191b'), tip * .95)           # black trailing edge of the tail
c = mix(c, H('1b2022'), sstep(.30, .36, np.abs(x) + .02 * (f2 - .5)) * .8)                                                      # pectoral tips
c = c * (.78 + .30 * f2 + .14 * f3)[..., None]; c = mix(c, c * 1.18, sstep(.64, .72, fbm(pos, 9, 3, 30)) * .4)
sc = gauss(fbm(pos * V(1, 1, .25), 60, 2, 44) - .5, .006) * sstep(.58, .68, fbm(pos, 5, 2, 45)); c = mix(c, H('b5b3aa'), sc * .35)   # faint scars
lum = diff.mean(-1); hp = lum - gaussian_filter(lum, 14); ao = arm[..., 0]; cav = np.clip((ao - gaussian_filter(ao, 10)) * 2.2, -1, .2); head = z > .30
c = c * (1 + np.clip(cav * 1.6, -.75, .1) + np.clip(hp * 1.2, -.35, .0) * head)[..., None]
E = pos[[655, 933], [355, 355]]; print('eyes', E.round(3).tolist()); rough = .47 + .22 * (f2 - .5) + .05 * (f3 - .5)
for e in E:
    r = np.linalg.norm((pos - e) * V(.6, 1.15, 1), axis=-1) / .0145; c = mix(c, H('2c2f2e'), sstep(1.5, 1.05, r)); c = mix(c, H('97937c') * (.7 + .6 * f3)[..., None], sstep(1.0, .9, r)); c = mix(c, H('050606'), sstep(.66, .56, np.linalg.norm((pos - e) * V(.6, .75, 1.5), axis=-1) / .0145)); rough = np.where(r < 1, .08, rough)
# keep sculpted forms (gills, mouth, eye sockets), drop the cast-bronze cobble pattern from the flanks
k = np.where(head & (ry < .12), .5, .14)[..., None]; k = gaussian_filter(k[..., 0], 8)[..., None]; low = np.stack([gaussian_filter(nor[..., i], 2.2) for i in range(3)], -1); nr = low * 1. + (nor - low) * k; nr[..., 2] = np.maximum(nr[..., 2], .3)
mic = fbm(pos, 420, 2, 60); gy, gx = np.gradient(mic); nr = unit(unit(nr) + np.stack([-gx, gy, gx * 0], -1) * .35)
C = Creature('shark'); C.static = True; C.size = Z; C.tex = dict(col=np.clip(c, 0, 1), nor=nr, rough=np.clip(rough, .05, 1), ao=np.clip(ao * .5 + .5, 0, 1))
M = dict(P=Q, N=N, UV=UV, F=F, J=np.zeros((len(Q), 4), int), W=np.tile([1., 0, 0, 0], (len(Q), 1)), uniq=np.ones(len(F), bool)); C.mesh = lambda: M
C.write('/root/w/tho-lan/public/assets/creatures/shark.glb', 1024, aomul=.2, qn=84)
