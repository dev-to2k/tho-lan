"""Dep lao troi: de xop trang xanh, quai xanh, mot goc bi sut, hau bam mat duoi. python3 flipflop.py"""
from kit import *
reset(); Ln = .262
half = [(0, .004), (.006, .016), (.02, .026), (.06, .035), (.11, .0325), (.16, .037), (.20, .043), (.235, .035), (.255, .016), (.262, .001)]
from numpy import interp
t = np.array([p[0] for p in half]); w = np.array([p[1] for p in half])
def side(n, sg, bulge): s = np.linspace(0, 1, n); x = (1 - np.cos(s * np.pi)) / 2 * Ln; r_ = np.sqrt(np.maximum(interp(x, t, w ** 2), 0)) ; return [(a, sg * b * (1 + bulge * math.sin(a / Ln * 9 - 4.2) * .5)) for a, b in zip(x, r_)]
def sole(n, z0, z1, grow_, lo):
    pts = side(n, 1, .18) + side(n, -1, -.10)[::-1][1:-1]; c = np.mean(pts, axis=0); pts = [(c[0] + (a - c[0]) * (1 + grow_ / .13), c[1] + (b - c[1]) * (1 + grow_ / .04)) for a, b in pts]
    o = outline(pts, z0, z1, 'de', 0 if lo else .0016, 2); return o
def bend(p): return V((p.x - .131, p.y, p.z + .030 * ((p.x - .11) / .15) ** 2 * (1 if p.x > .11 else .35) + .010 * math.sin(p.y * 30) * (p.x / Ln)))
def grid_cut(o, k):
    for ax, n in (((1, 0, 0), k), ((0, 1, 0), k // 3)):
        for v_ in np.linspace(-.02 if ax[0] else -.045, Ln if ax[0] else .045, n): bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=V(ax) * v_, plane_no=V(ax)); bm.to_mesh(o.data); bm.free()
    return o
top, mid = grid_cut(sole(40, .0095, .0175, 0, 0), 40), grid_cut(sole(40, 0, .0097, -.0002, 0), 40); low = grid_cut(sole(24, 0, .0175, .0004, 1), 8)
def strap(sg, n, seg, k=1.0):
    a, b = V((.205, .003, .010)), V((.088, .0245 * sg, .005)); pts = []
    for s in np.linspace(0, 1, n): p = a.lerp(b, s); p.z += .046 * math.sin(s * math.pi * 1.0) ** .7 if 0 < s < 1 else 0; p.y += .016 * sg * math.sin(s * math.pi) * .8; pts.append(p)
    o = tube(pts, [.0052 * k + .0030 * math.sin(s * 3.14) for s in np.linspace(0, 1, n)], seg); return o
S = [strap(g, 40, 14) for g in (1, -1)] + [tube([(.205, .003, .004), (.205, .003, .024)], .0042, 14)]; SL = [strap(g, 15, 8, 1.03) for g in (1, -1)]
for g in (1, -1): bpy.ops.mesh.primitive_cylinder_add(radius=.0090, depth=.003, vertices=28, location=(.088, .0245 * g, -.0005)); o = C.object; apply(o); mod(o, 'BEVEL', width=.0008, segments=2, limit_method='ANGLE'); S.append(o)
low = join([low] + SL, 'low'); straps = join(S, 'quai'); hi = [top, mid, straps]; keep(*hi)
bite = lambda p: p + V((0, 0, 0)) - V((1, .55, 0)) * max(0, 1 - (p - V((.0, -.024, .01))).length / .030) * -.014      # got bi mon sut
for o in hi + [low]: deform(o, lambda p: bend(bite(p)))
def eva(name, col, worn, seed, tread=False):
    m = mat(name); n = K(m); co = n.rest(); x, y, z = n.xyz(co); f = n.noise(26, co, 6, .65, seed); c = n.mix(col, worn, n.ss(.42, .68, f)); h = n.noise(320, co, 2, .5, seed)
    if tread: d = n.n('TexVoronoi', feature='F1', i={'Vector': n.scaled(co, (1, 1, 0)), 'Scale': 210., 'Randomness': 0.}).outputs[0]; h = n.add(n.mul(h, .15), n.mul(n.ss(.32, .22, d), .8)); foot = n.ss(.030, .0, n.math('ABSOLUTE', n.add(y, .0))); c = n.mix(c, (.27, .23, .15), n.mul(foot, .35))
    grow(m, c, co, .10, seed, .45, .80, h, .50); return m
put(top, eva('xop_trang', (.56, .54, .47), (.42, .36, .24), 2, True)); put(mid, eva('xop_xanh', (.050, .185, .34), (.11, .24, .30), 3)); put(straps, eva('quai', (.045, .165, .32), (.12, .25, .31), 5))
bn = put(barnacles(mid, 90, .0036, 4, lambda p, q: (q.z < -.3) + .25 * (abs(q.z) < .5)), mat_barnacle(1, .09))
L = build('flipflop', hi + [bn], low, 1024, ext=.006, lods=(.35, .12)); export(L, 'flipflop.glb', 62); [setattr(o, 'hide_render', True) for o in L[1:]]
pics('flipflop', [((.18, -.34, .24), (0, 0, .015), 45), ((-.27, -.14, .13), (-.01, 0, .02), 42), ((.30, .10, .12), (.02, 0, .02), 45), ((.02, -.02, .44), (.0, 0, 0), 45)]); report('flipflop.glb')
