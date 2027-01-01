"""Dong ho lan cu, nap lung khac chu H (manh moi). python3 watch.py"""
from kit import *
reset(); HI = []; LO = []
def ring(p, s_hi, s_lo): HI.append(lathe(p, s_hi)); LO.append(lathe(p, s_lo)); return HI[-1]
def cyl(r, d, loc, rot=(0, 0, 0), v=48, vl=10, bev=.0004): 
    for k, L_ in ((v, HI), (vl, LO)):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, vertices=k, location=loc, rotation=rot); o = C.object; apply(o)
        if L_ is HI: mod(o, 'BEVEL', width=bev, segments=3, limit_method='ANGLE')
        L_.append(o)
    return HI[-1]
# vo: day -> than -> vanh -> mat so lom
ring([(0, -.0062), (.0165, -.0062), (.0172, -.0058), (.0178, -.0046), (.0208, -.0040), (.0212, -.0030), (.0212, .0022), (.0206, .0030), (.0186, .0032)], 160, 48)
bz = lathe([(.0186, .0028), (.0219, .0030), (.0223, .0036), (.0222, .0054), (.0212, .0064), (.0172, .0070), (.0166, .0066), (.0164, .0040), (0, .0040)], 480); deform(bz, lambda p: p if math.hypot(p.x, p.y) < .0209 else V((p.x, p.y, 0)) * (1 - .018 * (math.sin(math.atan2(p.y, p.x) * 48) > .1)) + V((0, 0, p.z))); HI.append(bz); BZ = len(HI) - 1
LO.append(lathe([(.0186, .0028), (.0221, .0034), (.0220, .0055), (.0210, .0065), (.0170, .0070), (.0164, .0040), (0, .0040)], 48))
cyl(.0034, .0052, (.0238, 0, -.0006), (0, math.pi / 2, 0)); cr = HI[-1]; deform(cr, lambda p: p)
for sx in (1, -1):
    for sy in (1, -1):                                   # tai day
        pts = [(sx * .0098, sy * .0150), (sx * .0146, sy * .0150), (sx * .0142, sy * .0240), (sx * .0128, sy * .0262), (sx * .0104, sy * .0262)]; 
        for L_, b in ((HI, .0007), (LO, 0)): o = outline(pts, -.0046, .0016, 'tai', b, 3); deform(o, lambda p: p - V((0, 0, max(0, abs(p.y) - .018) * .55))); L_.append(o)
STEEL = list(HI); HI = []
# mat so: vach gio va kim
marks = []
for k in range(12):
    a = k * math.pi / 6; d = V((math.sin(a), math.cos(a), 0))
    if k % 3: bpy.ops.mesh.primitive_cylinder_add(radius=.00105, depth=.0004, vertices=24, location=d * .0132 + V((0, 0, .0042)))
    else: bpy.ops.mesh.primitive_cube_add(size=1, location=d * .0126 + V((0, 0, .0042)), rotation=(0, 0, -a)); C.object.scale = (.0017, .0042, .0004)
    apply(C.object); marks.append(C.object)
for a, ln, wd in ((math.radians(305), .0076, .0017), (math.radians(62), .0118, .0013)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, ln / 2 - .001, .0047)); o = C.object; o.scale = (wd, ln, .0004); apply(o); deform(o, lambda p: Euler((0, 0, -a)).to_matrix() @ p); marks.append(o); LO.append(dup(o))
bpy.ops.mesh.primitive_cylinder_add(radius=.0013, depth=.0012, vertices=24, location=(0, 0, .0048)); apply(C.object); marks.append(C.object); bpy.ops.mesh.primitive_cylinder_add(radius=.0014, depth=.0013, vertices=8, location=(0, 0, .0048)); apply(C.object); LO.append(C.object)
# day cao su: mot nua dai uon nam tren cat, mot nua dut ngan
def strap(sg, n, ln, lo, torn):
    g = []; w0 = .0098; m_ = 2 if lo else 14
    for i in range(n + 1):
        s = i / n; y = .0238 + ln * s; z = -.0020 - .0085 * smooth01(s * ln / .030) + .010 * math.sin(s * 2.6) * (ln > .05); wd = w0 - .0018 * s
        g.append([(x * wd, y + (.0045 * math.sin(x * 5 + 1) * (i == n) if torn else -.006 * x * x * (i == n)), z + .0030 * math.sin(s * 3) * x * (ln > .05)) for x in np.linspace(-1, 1, m_ + 1)])
    th = .0030; v = [p for r in g for p in r] + [(x, y, z - th) for r in g for x, y, z in r]; w = m_ + 1; N0 = (n + 1) * w; f = []
    for i in range(n):
        for k in range(m_): a = i * w + k; f += [(a, a + 1, a + w + 1, a + w), (N0 + a, N0 + a + w, N0 + a + w + 1, N0 + a + 1)]
        for k in (0, m_): a = i * w + k; f.append((a, a + w, N0 + a + w, N0 + a))
    for i in (0, n):
        for k in range(m_): a = i * w + k; f.append((a, a + 1, N0 + a + 1, N0 + a))
    o = obj('day', [(x, y * sg, z) for x, y, z in v], f); fix_normals(o); return o
def smooth01(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)
ST = [strap(1, 90, .078, False, False), strap(-1, 40, .030, False, True)]; LO += [strap(1, 12, .078, True, False), strap(-1, 5, .030, True, True)]
for o in ST: mod(o, 'BEVEL', width=.0005, segments=2, limit_method='ANGLE', angle_limit=math.radians(50))
steel = join(STEEL, 'thep'); marks = join(marks, 'vach'); rub = join(ST, 'caosu'); keep(steel, marks, rub); low = join(LO, 'low')
# thep xin + vanh xoay den phai + mat so den + chu H khac tay
m = mat('thep'); n = K(m); co = n.rest(); x, y, z = n.xyz(co); rr = n.math('SQRT', n.add(n.mul(x, x), n.mul(y, y))); f = n.noise(190, co, 6, .65, 1); sc = n.noise(260, n.scaled(co, (1, 9, 1)), 5, .7, 2)
c = n.mix((.34, .335, .315), (.20, .19, .165), n.ss(.40, .66, f)); c = n.mix(c, (.50, .49, .46), n.mul(n.ss(.60, .68, sc), .6)); c = n.mix(c, (.19, .095, .045), n.mul(n.ss(.60, .72, n.noise(120, co, 5, .7, 4)), .7))
inb = n.mul(n.mul(n.ss(.0168, .0171, rr), n.ss(.0212, .0209, rr)), n.ss(.0054, .0058, z)); ang = n.math('ARCTAN2', x, y); tick = n.mul(n.ss(.90, .94, n.math('COSINE', n.mul(ang, 12.))), n.ss(.0178, .0180, rr)); bzc = n.mix((.035, .052, .062), (.10, .115, .115), n.ss(.45, .7, f)); bzc = n.mix(bzc, (.55, .52, .42), n.mul(tick, .85)); c = n.mix(c, bzc, inb)
dial = n.mul(n.ss(.0165, .0163, rr), n.ss(.0036, .0038, z)); dc = n.mix((.030, .060, .070), (.085, .095, .075), n.ss(.42, .66, n.noise(110, co, 5, .6, 6))); dc = n.mix(dc, (.30, .26, .18), n.mul(n.ss(-.004, -.013, n.add(y, n.mul(n.sub(f, .5), .012))), .8)); mn = n.mul(n.ss(.93, .96, n.math('COSINE', n.mul(ang, 60.))), n.mul(n.ss(.0150, .0151, rr), n.ss(.0160, .0159, rr))); dc = n.mix(dc, (.50, .47, .36), n.mul(mn, .8)); c = n.mix(c, dc, dial)
wob = n.mul(n.sub(n.noise(260, co, 2, .5, 8), .5), .0011); ax = n.math('ABSOLUTE', n.add(x, wob)); ay = n.math('ABSOLUTE', n.add(y, wob)); near = lambda v_, c_, h: n.ss(h, h * .62, n.math('ABSOLUTE', n.sub(v_, c_)))
bar = n.mul(near(ax, .0052, .00125), n.ss(.0079, .0076, ay)); cross = n.mul(near(ay, 0., .00085), n.ss(.0056, .0052, ax)); ser = n.mul(near(ay, .0076, .00075), near(ax, .0052, .0030)); H_ = n.mul(n.math('MINIMUM', n.add(n.add(bar, cross), ser), 1.), n.ss(-.0058, -.0061, z))
back = n.ss(-.0055, -.0060, z); c = n.mix(c, (.31, .30, .275), n.mul(back, .55)); c = n.mix(c, (.022, .018, .014), n.mul(H_, .95)); grv = n.mul(n.mul(near(rr, .0140, .00035), back), .7); c = n.mix(c, (.06, .05, .04), grv)
n.set(n.b.inputs['Base Color'], c); n.set(n.b.inputs['Roughness'], n.add(.42, n.mul(f, .3))); hgt = n.add(n.mul(f, .18), n.add(n.mul(H_, -1.6), n.mul(grv, -.6))); n.set(n.b.inputs['Normal'], n.n('Bump', i={'Strength': .75, 'Distance': .0006, 'Height': hgt}).outputs[0])
# rong mong bam quanh canh, chua mat so va chu H ra
clean = n.math('MAXIMUM', dial, n.mul(back, n.ss(.0150, .0135, rr))); al = n.mul(n.mul(n.ss(.50, .64, n.noise(75, co, 6, .68, 11)), n.sub(1., clean)), .8); c2 = n.mix(c, n.mix((.145, .150, .070), (.34, .19, .18), n.ss(.52, .6, n.noise(60, co, 3, .6, 13))), al); n.set(n.b.inputs['Base Color'], c2); put(steel, m)
mk = mat('vach'); nk = K(mk); nk.set(nk.b.inputs['Base Color'], nk.mix((.56, .53, .38), (.33, .28, .17), nk.noise(300, nk.co(), 5, .6, 3))); nk.b.inputs['Roughness'].default_value = .6; put(marks, mk)
mr = mat('caosu'); nr = K(mr); cr_ = nr.rest(); x, y, z = nr.xyz(cr_); f = nr.noise(150, cr_, 6, .65, 2); cc = nr.mix((.050, .055, .055), (.125, .125, .105), nr.ss(.4, .68, f)); ridge = nr.ss(.2, .8, nr.math('SINE', nr.mul(y, 1500.))); hol = nr.mul(nr.mul(nr.ss(.0012, .0009, nr.math('ABSOLUTE', x)), nr.ss(.045, .046, y)), nr.ss(.55, .62, nr.math('SINE', nr.mul(y, 900.)))); cc = nr.mix(cc, (.008, .008, .008), hol)
grow(mr, cc, cr_, .05, 5, .62, .78, nr.add(nr.mul(ridge, nr.mul(nr.ss(.0045, .0052, nr.math('ABSOLUTE', x)), .9)), nr.mul(hol, -2.)), .40); put(rub, mr)
b1 = put(barnacles(rub, 34, .0016, 4), mat_barnacle(1, .035)); b2 = put(barnacles(steel, 22, .0014, 6, lambda p, q: (abs(q.z) < .6) * (math.hypot(p.x, p.y) > .019)), mat_barnacle(2, .035))
G = [steel, marks, rub, b1, b2]; dz = .0128; [deform(o, lambda p: p + V((0, -.012, dz))) for o in G + [low]]
L = build('watch', G, low, 1024, ext=.0011, lods=(.35, .12), ao_in=.15, angle=45); export(L, 'watch.glb', 75); [setattr(o, 'hide_render', True) for o in L[1:]]
C.scene.render.resolution_x = 960
pics('watch', [((.045, -.10, .085), (0, -.005, .008), 50), ((.0, -.03, .11), (0, -.006, .01), 50), ((-.085, .03, .04), (0, .0, .008), 50), ((.075, .045, .06), (0, .02, .008), 45)])
L[0].rotation_euler = (math.pi, 0, .25); L[0].location = (0, 0, .03); shot(PRE + 'watch_lung.png', (.012, -.06, .095), (0, -.002, .012), 55); report('watch.glb')
