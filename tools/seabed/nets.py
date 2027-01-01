"""Luoi ma (tam luoi mac can, phao keo mep tren) va long bay cu. Chung mot tam luoi dan lap lai. python3 nets.py"""
from kit import *
from PIL import Image
reset(); HI = []
def net_texture(px=512, cells=8):
    """Mat luoi hinh thoi co nut that, tao bam thanh bui. Lap lai khong lo mep."""
    s = px // cells; yy, xx = np.mgrid[0:px, 0:px].astype(np.float32); r = np.random.default_rng(3); tw = 2 * np.pi / px
    wob = lambda a, k1, k2, q: a * (np.sin(k1 * tw * xx + k2 * tw * yy + q) + .6 * np.sin((k2 + 2) * tw * xx - (k1 + 1) * tw * yy + 2 * q)); u = (xx + yy + wob(3.0, 3, 5, 1.)) / s % 2; v = (xx - yy + wob(3.0, 5, 2, 4.)) / s % 2     # hai ho soi cheo
    du = np.minimum(u, 2 - u) * s / 1.414; dv = np.minimum(v, 2 - v) * s / 1.414; k = np.exp(-(du ** 2 + dv ** 2) / 34.); fz = np.zeros((px, px), np.float32)
    for _ in range(26): cx, cy, rr = r.uniform(0, px, 2).tolist() + [r.uniform(14, 46)]; dx = (xx - cx + px / 2) % px - px / 2; dy = (yy - cy + px / 2) % px - px / 2; fz = np.maximum(fz, np.exp(-(dx ** 2 + dy ** 2) / rr ** 2))
    gr = r.random((px, px)).astype(np.float32); gr = sum(np.roll(gr, (i, j), (0, 1)) for i in range(3) for j in range(3)) / 9; gr = (gr - .5) * 5
    half = 2.7 + 2.3 * fz + 1.4 * gr * (fz + .15); d = np.minimum(du, dv); h = np.maximum(np.clip(1 - (du / half) ** 2, 0, 1), np.clip(1 - (dv / half) ** 2, 0, 1)) ** .5; h = np.maximum(h, np.clip(k * 1.6, 0, 1)); hair = (fz > .72) * (gr > .25) * np.clip(1 - d / 11, 0, 1); alpha = np.clip((h - .05) * 6, 0, 1); alpha = np.maximum(alpha, (hair > .25) * 1.)
    st = .82 + .18 * np.sin(np.where(du < dv, v, u) * 40); base = np.array([.24, .52, .46]) * (.85 + .3 * np.clip(h, 0, 1))[..., None] * st[..., None]; alg = np.array([.38, .36, .20]) * (.8 + .5 * np.clip(gr + .3, 0, 1))[..., None]; w = np.clip(fz * 1.5 + gr * .35, 0, 1)[..., None]; c = base * (1 - w) + alg * w; c = c * (1 - .25 * np.clip(k, 0, 1)[..., None])
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 1.6; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 1.6; n = np.stack([-gx, gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=2, keepdims=True); P = {'color': TMP + 'net_color.png', 'normal': TMP + 'net_normal.png'}
    Image.fromarray((np.dstack([np.clip(c, 0, 1), alpha]) * 255).astype('uint8'), 'RGBA').save(P['color']); Image.fromarray(((n * .5 + .5) * 255).astype('uint8')).save(P['normal']); return P
NET = net_texture()
def netmat(o): m = pbr(o, 'net', NET, alpha=True, double=True) if 'net' not in D.materials else put(o, D.materials['net']).data.materials[0]; N(m).b.inputs['Roughness'].default_value = .9; return o
CELL = .46                                               # met cho mot o texture, mat luoi khoang 8 cm theo duong cheo
def sheet_net(n, m, fn, uv, drop=None, name='net'):
    v = [tuple(fn(i / n, j / m)) for i in range(n + 1) for j in range(m + 1)]; f = []; w = m + 1
    for i in range(n):
        for j in range(m):
            if not (drop and drop((i + .5) / n, (j + .5) / m)): f.append((i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j))
    o = obj(name, v, f); l = o.data.uv_layers.new(name='UVMap')
    for p in o.data.polygons:
        for li in p.loop_indices: k = o.data.loops[li].vertex_index; l.data[li].uv = uv(k // w / n, k % w / m)
    return o
# ---- luoi ma: mo phong vai ----
LEN, TALL = 5.6, 2.25; NX, NY = 70, 34
def top(s):
    """Day phao: mac cao o mot phan ba, xe xuong day o cuoi."""
    z = 1.72 * math.exp(-((s - .30) / .155) ** 2) + .62 * math.exp(-((s - .74) / .10) ** 2) + .07; return V((-1.75 + 3.5 * s + .10 * math.sin(s * 9), .38 * math.sin(s * 4.2) + .10 * math.sin(s * 13), z))
start = lambda a, b: top(a) + V((.03 * math.sin(a * 40) * b, -TALL * b, .02 + .10 * b))
net = sheet_net(NX, NY, start, lambda a, b: (a * LEN / CELL, b * TALL / CELL)); g = net.vertex_groups.new(name='pin'); g.add([i * (NY + 1) for i in range(NX + 1)], 1, 'REPLACE')
bpy.ops.mesh.primitive_plane_add(size=14, location=(0, 0, 0)); fl = C.object; fl.modifiers.new('c', 'COLLISION'); fl.collision.thickness_outer = .012; fl.collision.cloth_friction = 30
bpy.ops.mesh.primitive_ico_sphere_add(radius=.30, subdivisions=3, location=(-.55, -.50, .05)); rk = C.object; rk.modifiers.new('c', 'COLLISION'); rk.collision.thickness_outer = .012
md = net.modifiers.new('vai', 'CLOTH'); cs = md.settings; cs.quality = 7; cs.mass = .25; cs.vertex_group_mass = 'pin'; cs.tension_stiffness = cs.compression_stiffness = 12; cs.shear_stiffness = 2; cs.bending_stiffness = .06; cs.air_damping = 2.5; md.collision_settings.distance_min = .01; md.collision_settings.use_self_collision = True; md.collision_settings.self_distance_min = .012
C.scene.frame_end = 90; md.point_cache.frame_end = 90
for fr in range(1, 91): C.scene.frame_set(fr)
ev = net.evaluated_get(C.evaluated_depsgraph_get()); me = D.meshes.new_from_object(ev); O = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', O); O = O.reshape(-1, 3); print('luoi', O.min(0), O.max(0), flush=True)
for o in (net, fl, rk): D.objects.remove(o)
tear = lambda a, b: math.hypot((a - .46) / .085, (b - .45) / .24) + .5 * nz((a * 14, b * 7, 0), 1, 5) < 1 or math.hypot((a - .70) / .06, (b - .35) / .22) + .5 * nz((a * 14, b * 7, 3), 1, 6) < 1 or nz((a * 9, b * 5, 1), 1, 9) > .68
P_ = lambda a, b: V(O[round(a * NX) * (NY + 1) + round(b * NY)])
lod = []
for i, (n_, m_) in enumerate(((NX, NY), (35, 17), (14, 7))): o = netmat(sheet_net(n_, m_, P_, lambda a, b: (a * LEN / CELL, b * TALL / CELL), tear, f'ghost_net_LOD{i}')); smooth(o); lod.append(o)
# day phao, day chi, phao xop, mot moi day thua
topline = [P_(i / NX, 0) for i in range(NX + 1)]; leadline = [P_(i / NX, 1) for i in range(NX + 1)]; tail = [topline[-1] + V((.09 * i, .05 * math.sin(i * .9) + .02 * i, max(.012, .07 - .03 * i) - topline[-1].z * min(1, i / 3))) for i in range(1, 12)]
H = [tube(topline + tail, .0085, 8), tube(leadline, .0075, 8)]; Lw = [tube(topline[::2] + tail[1::2], .0095, 4), tube(leadline[::2], .0085, 4)]; fo = []
for i, s in enumerate((.04, .13, .215, .30, .385, .47, .60, .74, .90)):
    c = P_(s, 0); d = (P_(min(1, s + .02), 0) - P_(max(0, s - .02), 0)).normalized(); R = d.to_track_quat('Z', 'Y').to_matrix(); pr = [(0, -.078), (.016, -.077), (.031, -.062), (.040, -.028), (.040, .028), (.031, .062), (.016, .077), (0, .078)]
    for dst, sg in ((fo, 40), (Lw, 10)): o = lathe(pr, sg); deform(o, lambda p: c + R @ p); dst.append(o)
for i in range(1, NX, 5):                                # chi buoc
    for ln in (topline, leadline): c = ln[i]; d = (ln[i + 1] - ln[i - 1]).normalized(); e = d.orthogonal().normalized(); q = d.cross(e); H.append(tube([c + (e * math.cos(a) + q * math.sin(a)) * .011 + d * .004 * k for k, a in enumerate(np.linspace(0, 12.5, 24))], .0022, 5))
rope = join(H, 'day'); foam = join(fo, 'phao'); low = join(Lw, 'low')
mr = mat('day'); n = K(mr); co = n.co(); f = n.noise(40, co, 6, .65, 1); c = n.mix((.30, .28, .20), (.16, .22, .19), n.ss(.4, .62, f)); grow(mr, c, co, .28, 3, .85, .9, n.mul(n.noise(230, co, 2, .5, 2), .9), .5); put(rope, mr)
mf = mat('phao'); n = K(mf); co = n.co(); f = n.noise(22, co, 6, .68, 4); c = n.mix((.66, .20, .045), (.62, .36, .15), n.ss(.40, .62, f)); c = n.mix(c, (.20, .12, .07), n.mul(n.ss(.60, .74, n.noise(45, co, 5, .7, 7)), .7)); grow(mf, c, co, .24, 6, .62, .85, n.add(f, n.mul(n.noise(190, co, 2, .5, 3), .35)), .7); put(foam, mf)
bn = put(barnacles(foam, 110, .0075, 5), mat_barnacle(1, .2)); S = build('ghost_net_rope', [rope, foam, bn], low, 512, ext=.022, lods=(.45, .18)); HI += [rope, foam, bn]
for a, b in zip(lod, S): a.select_set(False); nm = a.name; x = join([b, a], nm)
export([D.objects[f'ghost_net_LOD{i}'] for i in range(3)], 'ghost_net.glb', 68); gone_ = [D.objects[f'ghost_net_LOD{i}'] for i in range(3)]
for o in gone_[1:]: o.hide_render = True
# ---- long bay: khung sat uon cong, boc luoi, phieu vao ----
W_, D_, H_ = .92, .60, .40; cr = lambda p: V((p.x + .05 * p.z * math.sin(p.y * 4), p.y + .03 * math.sin(p.x * 5), p.z * (1 - .30 * math.exp(-((p.x - .28) ** 2 + (p.y + .2) ** 2) / .05)) + .012))      # mot goc bep xuong
bars = []
for x in (-W_ / 2, -W_ / 6, W_ / 6, W_ / 2): bars.append(([V((x, -D_ / 2, 0)), V((x, D_ / 2, 0)), V((x, D_ / 2, H_ * .7)), V((x, D_ / 4, H_)), V((x, -D_ / 4, H_)), V((x, -D_ / 2, H_ * .7))], True))
for y, z in ((-D_ / 2, 0), (D_ / 2, 0), (D_ / 2, H_ * .7), (-D_ / 2, H_ * .7), (D_ / 4, H_), (-D_ / 4, H_)): bars.append(([V((-W_ / 2, y, z)), V((W_ / 2, y, z))], False))
bars.append(([V((-W_ / 2 + .22, .10 * math.cos(a), .19 + .10 * math.sin(a))) for a in np.linspace(0, 6.283, 12, False)], True))
def dense(p, closed, st): q = p + [p[0]] if closed else p; out = []; [out.extend(a.lerp(b, i / max(1, int((b - a).length / st))) for i in range(max(1, int((b - a).length / st)))) for a, b in zip(q, q[1:])]; return out if closed else out + [q[-1]]
H = [tube([cr(q) for q in dense(p, c_, .02)], .0100, 10, c_) for p, c_ in bars]; Lw = [tube([cr(q) for q in dense(p, c_, .16)], .0110, 5, c_) for p, c_ in bars]
bridle = [cr(V((-W_ / 6, 0, H_))) + V((.33 * t, .10 * math.sin(t * 6), .10 * math.sin(t * 3.14) + .01)) for t in np.linspace(0, 1, 16)] + [V((.28 + .07 * i, -.10 - .09 * i, .0 + max(.012, .30 - .10 * i))) for i in range(1, 8)]; H.append(tube(bridle, .007, 8)); Lw.append(tube(bridle[::2] + [bridle[-1]], .008, 4))
iron = join(H, 'khung'); low = join(Lw, 'low'); rough_up(iron, .004, 22, 2); mi = mat('khung'); n = K(mi); co = n.co(); f = n.noise(24, co, 7, .66, 1); c = n.mix((.155, .068, .035), (.30, .135, .058), n.ss(.36, .62, f)); c = n.mix(c, (.062, .042, .034), n.ss(.54, .68, n.noise(60, co, 5, .7, 2))); grow(mi, c, co, .30, 5, .80, .9, f, .65); put(iron, mi)
bn = put(barnacles(iron, 260, .0070, 7, lambda p, q: p.z > .015), mat_barnacle(2, .2)); T = build('trap', [iron, bn], low, 512, ext=.016, lods=(.45, .2)); HI += [iron, bn]
prof = [V((0, -D_ / 2, 0)), V((0, -D_ / 2, H_ * .7)), V((0, -D_ / 4, H_)), V((0, D_ / 4, H_)), V((0, D_ / 2, H_ * .7)), V((0, D_ / 2, 0))]; cum = np.r_[0, np.cumsum([(b - a).length for a, b in zip(prof, prof[1:])])]
def at(b): d = b * cum[-1]; i = min(4, int(np.searchsorted(cum, d, 'right') - 1)); return prof[i].lerp(prof[i + 1], (d - cum[i]) / (cum[i + 1] - cum[i]))
def skin(n_, m_):
    sag = lambda a: abs(math.sin(a * 3 * math.pi)); hole = lambda a, b: math.hypot((a - .80) / .13, (b - .30) / .16) + .5 * nz((a * 8, b * 8, 0), 1, 3) < 1
    def body(a, b): p = at(b); p = V((W_ * (a - .5), p.y, p.z)); k = .022 * sag(a) * math.sin(b * 15.7) ** 2; return cr(V((p.x, p.y * (1 - k * 2.4), p.z * (1 - k * 2.4))))
    def end(sx, cone=False):
        def fn(a, b): y = D_ * (a - .5); top_ = H_ * (1 if abs(y) < D_ / 4 else 1 - .3 * (abs(y) - D_ / 4) / (D_ / 4)); z = top_ * b; x = sx * W_ / 2; return cr(V((x + (-sx) * .02 * math.sin(a * 3.14) * math.sin(b * 3.14), y, z)))
        return fn
    def funnel(a, b): th = a * 6.283; e = V((-W_ / 2, D_ / 2 * .96 * math.cos(th), .19 + .185 * math.sin(th))); i = V((-W_ / 2 + .22, .10 * math.cos(th), .19 + .10 * math.sin(th))); return cr(e.lerp(i, b))
    q = max(3, m_ // 2); return [sheet_net(n_, m_, body, lambda a, b: (a * W_ / CELL * 1.5, b * cum[-1] / CELL * 1.5), hole), sheet_net(q, q, end(1), lambda a, b: (a * 2, b * 1.3)), sheet_net(max(6, n_ * 2 // 3), 2 if n_ > 6 else 1, funnel, lambda a, b: (a * 4, b * .8))]
for i, (a_, b_) in enumerate(((18, 20), (9, 10), (6, 5))): parts = [netmat(o) for o in skin(a_, b_)]; [smooth(o) for o in parts]; join(parts + [T[i]], f'trap_LOD{i}')
TR = [D.objects[f'trap_LOD{i}'] for i in range(3)]; export(TR, 'trap.glb', 68); print('tris', [tris(o) for o in gone_ + TR], flush=True)
for o in TR[1:]: o.hide_render = True
for o in HI: o.hide_render = True
TR[0].hide_render = True; pics('ghost_net', [((.3, -4.2, 1.5), (-.1, 0, .7), 32), ((-2.6, -1.5, 1.2), (-.6, 0, .9), 32), ((-.2, -1.3, 1.5), (-.7, .1, 1.3), 35), ((2.6, 1.6, 1.1), (.2, .1, .5), 30)], samples=20)
gone_[0].hide_render = True; TR[0].hide_render = False; F = []
for i, (a, b) in enumerate((((-1.1, -1.0, .75), (0, 0, .18)), ((1.0, -1.0, .6), (.05, 0, .16)))): shot(f'{PRE}t{i}.png', a, b, 42); F.append(f'{PRE}t{i}.png')
sheet(F, PRE + 'trap.png'); [os.remove(f) for f in F]; report('ghost_net.glb'); report('trap.glb')
