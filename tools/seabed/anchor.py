"""Mo neo sat co thanh ngang, mot mo cam xuong cat, kem doan xich dut. python3 anchor.py"""
from kit import *
reset(); P = []
def reg(o): P.append(o); return o
# than: tiet dien hoi det, phinh o de
reg(tube([(0, 0, z) for z in np.linspace(.05, 1.28, 30)], [.045 - .014 * t for t in np.linspace(0, 1, 30)], 14))
# hai tay cong
arc = [V((math.sin(a) * .47, 0, .47 - math.cos(a) * .47)) for a in np.linspace(-1.16, 1.16, 41)]
reg(tube(arc, [.030 + .022 * (1 - abs(t)) ** .7 for t in np.linspace(-1, 1, 41)], 14)); reg(tube([(0, 0, -.045), (0, 0, .09)], [.045, .060], 14))
for sd in (1, -1):                                       # luoi neo hinh la
    a = 1.02 * sd; c = V((math.sin(a) * .445, 0, .47 - math.cos(a) * .445)); d = V((math.cos(a), 0, math.sin(a))) * sd; up = V((-math.sin(a), 0, math.cos(a)))
    w = [(-.15, .045), (-.10, .105), (-.02, .125), (.07, .100), (.14, .050), (.185, .004)]; pts = [(x, y) for x, y in w] + [(x, -y) for x, y in w[::-1]]
    o = outline(pts, -.018, .018, 'luoi', .008); R = Matrix((d, V((0, 1, 0)), d.cross(V((0, 1, 0))))).transposed(); deform(o, lambda p: c + up * .018 + R @ p); reg(o)
ys = np.linspace(-.52, .52, 31); reg(tube([(0, y, 1.10 + .012 * math.sin(y * 9)) for y in ys], [.031 - .009 * abs(y / .52) for y in ys], 12))
for y in (-.53, .53): bpy.ops.mesh.primitive_uv_sphere_add(radius=.036, segments=20, ring_count=12, location=(0, y, 1.10)); apply(C.object); reg(C.object)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 1.10)); o = C.object; o.scale = (.095, .095, .10); apply(o); mod(o, 'BEVEL', width=.012, segments=2); reg(o)
ring = [V((.088 * math.cos(a), .004, 1.335 + .088 * math.sin(a))) for a in np.linspace(0, 2 * np.pi, 28, False)]; ringo = reg(tube(ring, .015, 10, True))
TILT = Euler((math.radians(7), math.radians(99), math.radians(0))).to_matrix(); AT = V((-.55, 0, .235))      # mot mo cam xuong, thanh ngang nam tren cat
for o in P: deform(o, lambda p: TILT @ p + AT)
def link(c, d, side, lo=False, L=.062, W=.034, r=.0108):     # mat xich bau duc
    d = d.normalized(); side = (side - d * side.dot(d)).normalized(); pts = []
    for a in np.linspace(0, 2 * np.pi, 8 if lo else 20, False) + (.3927 if lo else .157): x = math.cos(a); pts.append(c + d * ((L - W) * (1 if x > 0 else -1) + x * W) + side * math.sin(a) * W)
    return tube(pts, r * (1.08 if lo else 1), 4 if lo else 8, True)
h = V((.9, .45, 0)).normalized(); p = TILT @ V((0, 0, 1.335)) + AT + h * .09; p.z = .05; path = []
for i in range(17): path.append(p.copy()); h = Matrix.Rotation(.30 * math.sin(i * .8) - .12, 3, 'Z') @ h; p = V((p.x + h.x * .079, p.y + h.y * .079, .018 + .010 * math.sin(i * 2.1)))
def chain(lo): return [link((a + b) / 2, b - a, V((0, 0, 1)) + V((.5, .3, 0)) if i % 2 else (b - a).cross(V((0, 0, 1))) + V((0, 0, .25)), lo) for i, (a, b) in enumerate(zip(path, path[1:]))]
ring_lo = [TILT @ q + AT for q in ring[::3]]; low = join([dup(o) for o in P if o is not ringo], 'low'); P += chain(False)
core = join(P, 'neo'); remesh(core, .0052); rough_up(core, .016, 7, 1); rough_up(core, .006, 30, 2)
remesh(low, .0095); rough_up(low, .016, 7, 1); decimate(low, 3800); low = join([tube(ring_lo, .017, 5, True)] + chain(True) + [low], 'low')
m = mat('ri'); n = K(m); co = n.co(); a = n.noise(9, co, 7, .65, 1); b = n.noise(26, co, 6, .7, 2); st = n.noise(1, n.scaled(co, (30, 30, 6)), 5, .6, 3)
c = n.mix((.150, .066, .034), (.250, .112, .050), n.ss(.36, .62, a)); c = n.mix(c, (.085, .050, .036), n.mul(n.ss(.50, .68, b), .8)); c = n.mix(c, (.36, .185, .075), n.mul(n.ss(.60, .74, st), .6))
v = n.n('TexVoronoi', feature='F1', i={'Vector': co, 'Scale': 55.}).outputs[0]; grow(m, c, co, .42, 3, .85, .88, n.add(n.mul(a, 1.1), n.mul(v, .7)), .7); put(core, m)
bn = put(barnacles(core, 520, .0105, 4, lambda p, q: (.3 + .7 * (q.z < .3)) * (p.z > .01)), mat_barnacle(1, .3))
L = build('anchor', [core, bn], low, 1024, ext=.02); export(L, 'anchor.glb', 62)
for o in L[1:]: o.hide_render = True
pics('anchor', [((1.35, -1.9, .95), (.1, 0, .22), 40), ((-1.45, -1.0, .6), (-.3, 0, .28), 42), ((-.05, -.75, .5), (-.5, 0, .3), 45), ((.95, .35, .55), (-.3, 0, .32), 38)]); report('anchor.glb')
