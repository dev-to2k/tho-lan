"""Lon nuoc mop va chai nhua ep, khong nhan hieu. python3 trash.py"""
from kit import *
reset(); OUTS = []; HI = []
def dent(o, seed, amp, spots):
    """Mop: day mat vao trong quanh vai diem."""
    def fn(p):
        for c, r_, d in spots:
            e = (p - V(c)).length / r_
            if e < 1: k = (1 - e * e) ** 2 * d; n = V((c[0], c[1], 0)).normalized(); p = p - n * k
        return p + V((nz(p, 28, seed), nz(p, 28, seed + 1), 0)) * amp
    return deform(o, fn)
def film(m, base, rough, scale, seed, amount, silt, bump=None):
    n = K(m); grow(m, base, n.rest(), scale, seed, amount, rough, bump, silt); return m
# ---- lon ----
def can(lo):
    s = 20 if lo else 96; p = [(0, .004), (.019, .0045), (.0235, .001), (.0262, .0), (.0285, .0035), (.0328, .0125)] + [(.0330, z) for z in np.linspace(.016, .101, 4 if lo else 40)] + [(.0318, .1075), (.0272, .1135), (.0268, .1158), (.0254, .1158), (.0248, .1118), (0, .1118)]
    o = lathe(p, s, 'lon'); dent(o, 1, .0022, [((.033, .004, .055), .040, .017), ((-.020, -.028, .080), .030, .010), ((-.03, .016, .03), .028, .008)])
    return deform(o, lambda q: V((q.x + .10 * (q.z - .05) ** 2 * 3, q.y + (q.z > .06) * .16 * (q.z - .06), q.z)))
low, hi = can(True), can(False); mod(hi, 'SUBSURF', levels=1)
bpy.ops.mesh.primitive_torus_add(major_radius=.0068, minor_radius=.0011, major_segments=32, minor_segments=8, location=(.004, 0, .1135)); tab = C.object; tab.scale = (1.5, 1, .8); apply(tab); deform(tab, lambda q: V((q.x, q.y + (q.z - .06) * .16, q.z + q.x * .25)))
bpy.ops.mesh.primitive_cylinder_add(radius=.0085, depth=.0012, vertices=32, location=(-.0115, 0, .1117)); hole = C.object; apply(hole); deform(hole, lambda q: V((q.x, q.y + .0083, q.z)))
keep(hi); m = mat('lon'); n = K(m); co = n.rest(); x, y, z = n.xyz(co); ch = n.noise(38, co, 6, .7, 2)
al = n.mix((.42, .42, .40), (.25, .25, .23), n.noise(55, co, 5, .65, 1)); pc = n.mix((.055, .235, .205), (.60, .47, .15), n.ss(.0725, .0732, n.add(z, n.mul(x, .35)))); pc = n.mix(pc, (.60, .58, .50), n.mul(n.ss(.0690, .0696, n.add(z, n.mul(x, .35))), n.ss(.0762, .0756, n.add(z, n.mul(x, .35)))))
c = n.mix(al, pc, n.mul(n.mul(n.ss(.60, .54, ch), n.ss(.0135, .0150, z)), n.ss(.1065, .1050, z))); film(m, c, .55, .085, 4, .62, .75, n.mul(ch, .5)); put(hi, m)
mt = mat('tab'); K(mt).b.inputs['Base Color'].default_value = (.36, .36, .34, 1); K(mt).b.inputs['Roughness'].default_value = .5; put(tab, mt); mh = mat('lo'); K(mh).b.inputs['Base Color'].default_value = (.015, .015, .013, 1); put(hole, mh)
bn = put(barnacles(hi, 46, .0030, 3, lambda p, q: p.z < .10), mat_barnacle(1, .08)); R = Euler((math.radians(88), 0, math.radians(25))).to_matrix()
G = [hi, tab, hole, bn]; [deform(o, lambda q: R @ q) for o in G + [low]]; dz = -coords(hi)[:, 2].min() - .007; [deform(o, lambda q: q + V((0, 0, dz))) for o in G + [low]]
OUTS += build('can', G, low, 512, ext=.006, lods=(.35, .12)); HI += G
# ---- chai ----
def bottle(lo):
    s = 20 if lo else 96; rib = lambda z: .0325 - (0 if lo else .0016 * max(0, math.sin((z - .03) * 420)) * (.03 < z < .125))
    p = [(0, .008), (.014, .0055), (.024, 0), (.0305, .004), (.0325, .013)] + [(rib(z), z) for z in np.linspace(.02, .130, 6 if lo else 90)] + [(.0318, .145), (.0265, .165), (.0180, .182), (.0135, .192), (.0130, .197), (.0165, .1985), (.0165, .2015), (.0130, .203), (.0130, .206), (.0152, .2065), (.0152, .222), (.0135, .2235), (0, .2235)]
    o = lathe(p, s, 'chai'); return dent(o, 5, .0020, [((.033, 0, .075), .060, .030), ((-.030, .012, .105), .050, .020), ((-.01, -.032, .045), .040, .013), ((.02, .028, .135), .035, .012)])
low, hi = bottle(True), bottle(False)
keep(hi); m = mat('chai'); n = K(m); co = n.rest(); x, y, z = n.xyz(co); f = n.noise(24, co, 6, .65, 2)
c = n.mix((.33, .46, .44), (.56, .64, .60), n.ss(.35, .65, f)); c = n.mix(c, (.16, .17, .08), n.mul(n.ss(.48, .66, n.noise(13, co, 5, .65, 4)), .75)); c = n.mix(c, (.050, .19, .36), n.ss(.2058, .2062, z)); c = n.mix(c, (.60, .58, .50), n.mul(n.mul(n.ss(.060, .061, z), n.ss(.105, .104, z)), n.mul(n.ss(.50, .46, n.noise(30, co, 5, .7, 7)), .75)))
film(m, c, .38, .12, 9, .50, .7, n.mul(n.noise(170, co, 2, .5, 1), .25)); put(hi, m); bn = put(barnacles(hi, 60, .0034, 8, lambda p, q: p.z < .20), mat_barnacle(2, .08)); R = Euler((math.radians(86), 0, math.radians(-70))).to_matrix()
G = [hi, bn]; [deform(o, lambda q: R @ q) for o in G + [low]]; dz = -coords(hi)[:, 2].min() - .008; [deform(o, lambda q: q + V((0, 0, dz))) for o in G + [low]]
OUTS += build('bottle', G, low, 512, ext=.008, lods=(.35, .12)); HI += G
export(OUTS, 'trash.glb', 70)
for o in OUTS[1:3] + OUTS[4:]: o.hide_render = True
for o in OUTS[3:]: o.location = (.14, .16, 0)
pics('trash', [((.02, -.42, .26), (.05, .06, .03), 45), ((-.16, -.17, .09), (0, .04, .03), 42), ((.33, -.06, .13), (.07, .15, .03), 42), ((-.1, .45, .2), (.06, .07, .02), 42)]); report('trash.glb')
