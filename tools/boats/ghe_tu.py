"""Ghe ong Tu: ghe go 7,6 m, mui tre vom tron, may duoi tom, mat ghe o mui. python3 ghe_tu.py [thu|glb]"""
from kit import *; import sys
MODE=sys.argv[1] if len(sys.argv)>1 else 'thu'
reset(); R=np.random.default_rng(7); L=7.6
TEAL=lin('#2b8a8c'); RED=lin('#b8402c'); CREAM=lin('#e6d8b4'); BLUE=lin('#1f5f9c')
hull=wood('hull',strip=[(0,TEAL),(.775,CREAM),(.865,RED)],wear=.62,plank=.155,wet=True,gap=1.15)
inn=wood('inn',lin('#4f8f84'),wear=.95,plank=.155); deck=wood('deck',plank=.17); bare=wood('bare',plank=.5,bare=((.16,.10,.055),(.30,.22,.14))); redw=wood('redw',RED,wear=.55,plank=.5); keel=wood('keel',RED,wear=.6,plank=.5,wet=True); cream=wood('cream',CREAM,wear=.5,plank=.5)
bam=wood('bam',plank=.5,bare=((.30,.20,.08),(.46,.34,.16)),rough=.35); tre=weave('tre',(.40,.28,.13),(.24,.15,.065),.030,fade=.45); tre2=weave('tre2',(.34,.22,.095),(.17,.10,.04),.030,fade=.1)
day=rope('day'); dayx=rope('dayx',(.07,.22,.24),30); iron=steel('iron',(.06,.065,.07),.75,rough=.45); eng=steel('eng',lin('#a8392a'),.6,rough=.35); alu=metal('alu',rust=.25); rub=tyre('rub'); neo=rope('neo',wet=True); rong=plain('rong',(.11,.15,.035),.45,.5,12); ha=plain('ha',(.36,.34,.29),.9,.35,30,bump=.01); tarp=plain('tarp',lin('#2f6fae'),.55,.35,4,bump=.006,bs=9,dirt=.5)
bk=plain('bk',(.016,.014,.014),.4); wh=plain('wh',lin('#efe6cf'),.45,.15); nred=plain('nred',lin('#b93a2a'),.38,.15); nblue=plain('nblue',lin('#2a62a5'),.38,.15); orange=plain('orange',lin('#d9651f'),.5); glass=plain('glass',(.55,.62,.55),.08,.1,dirt=.3); leaf=weave('leaf',(.56,.45,.25),(.42,.32,.16),.02,fade=.05); gnet=weave('gnet',(.035,.20,.15),(.02,.11,.09),.022,.75,.15)
# ---- than
def Y(t): return L/2-L*t
def prof(t):
    f=max(0,(t-.42)/.58); a=max(0,(.42-t)/.42); b=.98*(1-f**2.5)*(1-.32*a**2); s=.50+.98*max(0,(t-.34)/.66)**2.5+.34*max(0,(.34-t)/.34)**2; k=-.40+.92*max(0,(t-.70)/.30)**2.3+.16*a**2; p=2.9-1.5*sst(.42,1,t); return max(b,.035),k,s,p
def pt(t,u,off=0.):
    b,k,s,p=prof(t); w=u**.94; x=b*(1-(1-w)**p)**(1/1.65)*(.93+.07*w+.05*w*w); return Vector((max(x-off,0),Y(t)-.72*max(0,(t-.78)/.22)**1.6*w,k+(s-k)*w**1.12+off*.9*(1-w)))
NU,NT=13,37; T=[i/(NT-1) for i in range(NT)]; 
def skin(off,mt,inside,tm=NT,NU=NU):
    for sd in(1,-1):
        P=[];G=[];H=[]
        for t in T[:tm]:
            d=0;q=None
            for j in range(NU):
                u=j/(NU-1); p=pt(t,u,off); d+=(p-q).length if q else 0; q=p; P.append((sd*p.x,p.y,p.z)); G.append((L*t+(0 if sd>0 else 1.31),u*8*.155)); H.append((t,u))
        F=[]
        for i in range(tm-1):
            for j in range(NU-1): a=i*NU+j; q=(a,a+1,a+NU+1,a+NU); F.append(q if (sd<0)!=inside else q[::-1])
        if inside: F=[f for f in F if max(P[i][2] for i in f)>.12]
        o=mesh(P,F,mt,uv=G,H=H,ang=60); s_=sum(p.normal.x*p.area for p in o.data.polygons)*sd; (o.data.flip_normals() if (s_<0)!=inside else None); A=np.array(P).reshape(tm,NU,3); STRIP[o.name]=(tm,NU,np.r_[0,np.cumsum(np.linalg.norm(np.diff(A,axis=0),axis=2).mean(1))],np.r_[0,np.cumsum(np.linalg.norm(np.diff(A,axis=1),axis=2).mean(0)),9])
skin(0,hull,False); skin(.05,inn,True,NT,9)
for off,mt in((0,hull),(.05,inn)):                  # van lai
    a=[pt(0,j/12,off) for j in range(13)]; y=Y(0)-off; V=[(p.x,y,p.z) for p in a]+[(-p.x,y,p.z) for p in a]; F=[(j,j+1,14+j,13+j) for j in range(12)]; o=mesh(V,F if off else [f[::-1] for f in F],mt,uv=[(v[0]+4,v[2]*1.1+2) for v in V],H=[(0,j/12) for j in range(13)]*2)
def wat(t,z):                                       # be rong trong long o cao z
    lo,hi=0,1
    for _ in range(18): m=(lo+hi)/2; lo,hi=(m,hi) if pt(t,m,.05).z<z else (lo,m)
    return pt(t,hi,.05).x
top=[pt(t,1) for t in T]
for sd in(1,-1):                                    # be ghe: nep day det + song nep
    q=[Vector((sd*(p.x-.012),p.y,p.z+.018)) for p in top]; P=[]
    for i,p in enumerate(q):
        d=(q[min(i+1,NT-1)]-q[max(i-1,0)]).normalized(); n=Vector((0,0,1)).cross(d).normalized(); P.append([p+n*a+Vector((0,0,b)) for a,b in((-.06,-.022),(.06,-.022),(.06,.014),(.045,.024),(-.045,.024),(-.06,.014))])
    grid(np.array([[tuple(v) for v in r] for r in P]),bare,wrap=True,cap=True,ang=50,fix=True,uv=[(i*.21,j*.045) for i in range(NT) for j in range(6)])
    for u,r,m in((.865,.020,cream),(.60,.016,cream)): tube([Vector((sd*(pt(t,u).x+.008),pt(t,u).y,pt(t,u).z)) for t in T],r,m,6)
st=[Vector((0,p.y-.03,p.z)) for p in(pt(1,u) for u in np.linspace(0,1,9))]; st+=[st[-1]+Vector((0,-.10,.16)),st[-1]+Vector((0,-.15,.34))]; kl=[Vector((0,Y(t),pt(t,0).z-.03)) for t in T[1:-1]]
tube(kl+st,[.042]*len(kl)+[.052]*9+[.056,.045],keel,8)
# mat ghe: hanh nhan, khoet theo mat cong cua mui
def eye(sd):
    t0,u0=.845,.665; c=pt(t0,u0); dx=(pt(t0+.01,u0)-pt(t0-.01,u0)).normalized(); du=(pt(t0,u0+.02)-pt(t0,u0-.02)).normalized(); n=dx.cross(du); n=n if n.x>0 else -n
    def put(f,mt,o,rings=4,seg=26,dome=0.):
        V=[];F=[]
        for r in range(rings+1):
            for j in range(seg):
                a=j/seg*2*math.pi; x,y=f(a); k=r/rings; p=c+dx*x*k+du*y*k; best=pt(t0+x*k/L,u0+y*k/ (prof(t0)[2]-prof(t0)[1])*.95); q=p+n*((best-p).dot(n)+o+dome*(1-k*k)); V.append((q.x*sd,q.y,q.z))
        for r in range(rings):
            for j in range(seg): a=r*seg+j; b=r*seg+(j+1)%seg; f_=(a,b,b+seg,a+seg); F.append(f_)
        o=mesh(V,F,mt,ang=80); me=o.data; s=sum(p.normal.x*p.area for p in me.polygons)
        if s*sd<0: me.flip_normals()
    def alm(w,h,x0=0,y0=0): return lambda a:(x0+w*math.cos(a),y0+h*math.copysign(abs(math.sin(a))**1.25,math.sin(a))+.10*w*(math.cos(a)))
    circ=lambda r,x0,y0=0:(lambda a:(x0+r*math.cos(a),y0+r*math.sin(a)))
    put(alm(.30,.135),redw,.010); put(alm(.262,.108),wh,.017); put(circ(.088,.035),bk,.023,dome=.010); put(circ(.024,.062,.034),wh,.036)
eye(1); eye(-1)
# ---- trong long
zf=.17; ts=np.linspace(.012,.90,22); G_=[];F=[]
for i,t in enumerate(ts):
    w=wat(t,zf); G_+=[(-w-.03,Y(t),zf),(0,Y(t),zf),(w+.03,Y(t),zf)]
    if i: a=i*3; F+=[(a-3,a-2,a+1,a),(a-2,a-1,a+2,a+1)]
mesh(G_,[f[::-1] for f in F],inn)
for i in range(9):
    x=(i-4)*.185; t0,t1=.03,.84
    while wat(t1,zf)<abs(x)+.085 and t1>.3: t1-=.012
    while wat(t0,zf)<abs(x)+.085 and t0<.3: t0+=.012
    beam((x,Y(t0),zf+.018+R.uniform(-.004,.004)),(x,Y(t1)+R.uniform(0,.05),zf+.018+R.uniform(-.004,.004)),.172,.028,deck)
for t in np.linspace(.06,.90,13):
    for sd in(1,-1): tube([(sd*pt(t,u,.075).x,Y(t) if t<.78 else pt(t,u).y,pt(t,u,.075).z) for u in np.linspace(.22,.96,6)],.028,inn,5)
for t,w in((.52,.24),(.645,.24),(.76,.22)): z=prof(t)[2]-.13; x=wat(t,z); beam((-x,Y(t),z),(x,Y(t),z),w,.038,bare)
for i in range(7):                                  # san mui
    t=.825+i*.021; z=pt(t,.93).z; x=pt(t,.93,.05).x; beam((-x,pt(t,.93).y,z),(x,pt(t,.93).y,z),.155,.026,deck,bev=.004)
q=pt(0,1); beam((-q.x-.02,Y(0)-.025,q.z+.012),(q.x+.02,Y(0)-.025,q.z+.012),.14,.045,bare)
# ---- mui vom tre: 5 cong tre + phen dan + bat va
ta,tb=.17,.50; HT=1.72
def arch(t,a,o=0.):                                 # a 0..pi
    b=prof(t)[0]; z0=prof(t)[2]+.02; c=math.cos(a); s_=math.sin(a); sx=math.copysign(abs(c)**.72,c); return Vector((sx*(b-.02+o),Y(t),z0+(HT-z0+o+.05*math.sin((t-ta)/(tb-ta)*math.pi))*abs(s_)**.80))
na=17; nl=13
def vom(t0,t1,o,mt,a0=.0,a1=math.pi,nl=nl,na=na,rip=.012,fl=False):
    P=[[arch(t0+(t1-t0)*i/(nl-1),a0+(a1-a0)*j/(na-1),o+rip*math.sin(i*2.1+j*.7)+(.02 if i in(0,nl-1) else 0)) for j in range(na)] for i in range(nl)]; return grid(np.array([[tuple(v) for v in r] for r in P]),mt,flip=fl,ang=70)
def face_out(o):
    v=sum(p.normal.z*p.area for p in o.data.polygons)
    if v<0: o.data.flip_normals()
    return o
TR=[weave(f'tre{k}x',c1,c2,.030,fade=f) for k,(c1,c2,f) in enumerate((((.42,.30,.14),(.25,.16,.07),.35),((.33,.24,.12),(.20,.13,.06),.65),((.45,.34,.18),(.29,.20,.09),.25),((.36,.27,.15),(.22,.15,.08),.55)))]
for k in range(4):
    d=(tb-ta)/4; p=vom(ta+d*k-(.008 if k else 0),ta+d*(k+1)+.004,.014+.013*(k%2),TR[k],nl=6,rip=.016,a0=.015*k,a1=math.pi-.02*((k*2)%3)); face_out(p); sm=p.modifiers.new('s','SOLIDIFY'); sm.thickness=.012; sm.offset=-1; sel(p); bpy.ops.object.modifier_apply(modifier='s')
o=vom(ta+.004,tb-.004,-.012,tre2); face_out(o); o.data.flip_normals()
for t in np.linspace(ta,tb,5): tube([arch(t,a,-.03) for a in np.linspace(0,math.pi,17)],.019,bam,6)
for a in(.45,.95,math.pi/2,math.pi-.95,math.pi-.45): tube([arch(t,a,.045) for t in np.linspace(ta-.012,tb+.012,7)],.016,bam,6)
for t in(ta,tb):
    for dt,oo,r_ in((-.004,.030,.030),(.004,-.012,.026)): tube([arch(t+dt*(1 if t==ta else -1),a,oo) for a in np.linspace(0,math.pi,25)],r_,bam,7)
    for a in np.linspace(.12,math.pi-.12,13): p=arch(t,a,.01); q=arch(t,a+.01,.01); e=(arch(t,a,.1)-p).normalized(); tube([p+e*.062*math.cos(w)+Vector((0,.050*math.sin(w),0)) for w in np.linspace(0,2*math.pi,6,False)],.008,day,3,True)
P=vom(ta+.05,ta+.215,.045,tarp,.28,1.62,9,13,.014); face_out(P); sm=P.modifiers.new('s','SOLIDIFY'); sm.thickness=.008; sm.offset=-1; sel(P); bpy.ops.object.modifier_apply(modifier='s')
for t in(ta+.05,ta+.215): tube([arch(t,a,.060) for a in np.linspace(.05,math.pi-.05,22)],.008,day,5)
for t in np.linspace(ta+.02,tb-.02,6):
    for sd in(0,math.pi):
        p=arch(t,sd); tube([p+Vector((0,-.03,.10)),p+Vector(((.06 if sd==0 else -.06),0,.0)),p+Vector((0,.03,-.06)),p+Vector(((-.05 if sd==0 else .05),0,.03)),p+Vector((0,-.03,.10))],.007,day,4)
# ---- may duoi tom
c=Vector((.16,Y(0)+.05,.98)); tube([(c.x,c.y,.45),(c.x,c.y,.86)],.03,iron,8); cube((c.x,c.y-.02,.60),(.20,.09,.34),bare,bev=.01)
TI=-26
def rel(x,y,z): a=math.radians(TI); return c+Vector((x,y*math.cos(a)-z*math.sin(a),y*math.sin(a)+z*math.cos(a)))
def ebox(x,y,z,s,m,b=.02): return cube(rel(x,y,z),s,m,(TI,0,0),b)
beam(rel(0,-.42,-.09),rel(0,.30,-.09),.20,.035,iron); ebox(0,-.18,.06,(.24,.27,.24),iron,.03)
for k in range(5): ebox(0,-.18,.13+k*.028,(.27,.20,.010),alu,.0)
ebox(.0,-.19,.325,(.30,.34,.13),eng,.045); lathe([(.0,0),(.035,.0),(.035,.03),(.0,.035)],bk,rel(.05,-.22,.395),(TI,0,0),10)
lathe([(.0,-.03),(.13,-.03),(.145,0),(.145,.07),(.11,.09),(.03,.095),(0,.09)],eng,rel(.13,-.18,.07),(0,90,0),18); lathe([(0,0),(.06,0),(.06,.13),(0,.13)],alu,rel(-.20,-.25,.15),(0,0,0),12); tube([rel(-.12,-.1,.1),rel(-.2,-.06,.1),rel(-.21,.08,.12),rel(-.21,.24,.13)],[.02,.02,.045,.045],iron,8)
tube([rel(0,.0,0),rel(0,2.55,-.02)],.024,alu,8); tube([rel(0,.0,0),rel(0,.9,0)],.036,iron,8); beam(rel(0,.95,-.03),rel(0,2.45,-.05),.008,.06,iron); tube([rel(0,-.40,.0),rel(.02,-.85,.10),rel(.03,-1.30,.13)],.016,iron,7); tube([rel(.03,-1.18,.123),rel(.03,-1.36,.135)],.024,bk,8)
for k in range(2):
    P=[]
    for i in range(6):
        q=i/5; r_=.02+.115*q; w=.045*math.sin(math.pi*min(1,.25+q*.8)); tw=math.radians(62-38*q); a=k*math.pi+.3; e=Vector((math.cos(a),0,math.sin(a))); s_=Vector((-math.sin(a),0,math.cos(a))); P.append([tuple(rel(*(e*r_+(s_*math.cos(tw)+Vector((0,1,0))*math.sin(tw))*w*j+Vector((0,2.52,-.02))))) for j in(-1,0,1)])
    o=grid(np.array(P),alu,ang=70); sm=o.modifiers.new('s','SOLIDIFY'); sm.thickness=.008; sm.offset=0; sel(o); bpy.ops.object.modifier_apply(modifier='s')
# ---- do dac
def lop(c,rot):
    o=tube([(.235*math.cos(a),.235*math.sin(a),0) for a in np.linspace(0,2*math.pi,32,False)],.078,rub,10,True)
    for v in o.data.vertices:                           # mat ngoai bet nhu lop that, khong phong nhu phao
        d=math.hypot(v.co.x,v.co.y)
        if d>.292: k=(.292+(d-.292)*.25)/d; v.co.x*=k; v.co.y*=k
    return xf(o,c,rot)
for sd,tt in((1,(.27,.60)),(-1,(.22,.44,.66))):
    for t in tt:
        p=pt(t,.66); e=pt(t,1); q=pt(t,.50); tl=math.degrees(math.atan2(e.x-q.x,e.z-q.z)); yw=math.degrees(math.atan2(pt(t+.03,.7).x-pt(t-.03,.7).x,.06*L)); lop((sd*(p.x+.085),p.y,p.z+.02),(0,sd*(90+tl*.0),sd*yw*1.)); 
        for dy in(-.03,.03): tube([(sd*(e.x-.07),e.y+dy,e.z+.045),(sd*(e.x+.05),e.y+dy,e.z+.045),(sd*(e.x+.075),e.y+dy,e.z-.02),(sd*(p.x+.10),p.y+dy*.5,p.z+.19)],.009,day,5)
coil((-.34,Y(.585),zf+.03),.21,5,.015,dayx); coil((.0,pt(.90,.93).y,pt(.89,.93).z+.02),.13,3,.014,day,14)
p=pt(.93,1); tube([(-.12,p.y,p.z+.10),(.12,p.y,p.z+.10)],.030,bare,8); 
for s_ in(-.055,.055): tube([(s_,p.y,p.z-.20),(s_,p.y,p.z+.20)],.030,bare,8)
tube([(.085*math.cos(a)*(1 if abs(math.cos(a))>.2 else .6),p.y+.045*math.sin(a),p.z+.05+.009*a/1.05) for a in np.linspace(0,18.8,40)],.010,day,5)
# hom tho nho o mui: mai do, bat nhang
q=pt(.845,.93); bz=q.z+.015; y0=q.y+.02; cube((0,y0,bz+.10),(.26,.20,.20),redw,bev=.006); cube((0,y0-.0,bz+.215),(.32,.26,.022),redw,bev=.006); cube((0,y0+.095,bz+.10),(.19,.02,.13),bk); lathe([(.028,0),(.045,.03),(.048,.055),(.040,.055),(.036,.03)],wh,(0,y0,bz+.226),seg=12)
for a,b in((-.01,.004),(.008,-.006),(.002,.012)): tube([(a,y0+b,bz+.25),(a*2.4,y0+b*2.2,bz+.40)],.0022,nred,4)
# den bao treo mui vom
c=arch(tb,math.pi/2)+Vector((.0,-.03,-.20)); tube([c+Vector((0,.03,.17)),c+Vector((0,0,.10))],.004,iron,4); lathe([(.055,-.13),(.06,-.10),(.045,-.08),(.030,-.075)],nblue,c,seg=12); lathe([(.030,-.075),(.046,-.04),(.046,-.01),(.028,.03)],glass,c,seg=12); lathe([(.03,.03),(.048,.035),(.03,.06),(.015,.08),(0,.085)],nblue,c,seg=12); tube([c+Vector((.055*math.cos(a),0,.0+.105*math.sin(a)-.01)) for a in np.linspace(-.9,math.pi+.9,13)],.005,nblue,5)
# non la, khan ran, ao phao, binh tra, thung xop, can nhua, thau, giỏ luoi, cheo, sao tre
lathe([(.0,.20),(.008,.198),(.12,.095),(.215,.0),(.207,.0),(.115,.085),(.0,.185)],leaf,(-.10,Y(.52),prof(.52)[2]-.108),(4,-5,0),24)
def jer(c,m,rz=0): cube(c+Vector((0,0,.15)),(.20,.28,.30),m,(0,0,rz),.035); xf(tube([(0,-.08,.31),(0,-.07,.36),(0,.06,.36),(0,.07,.31)],.014,m,6),c,(0,0,rz)); xf(lathe([(.03,.29),(.03,.34),(0,.34)],nred,seg=8),c+Vector((.05,.09,0)),(0,0,rz))
jer(Vector((.52,Y(.115),zf+.03)),nblue,12); jer(Vector((.50,Y(.165),zf+.03)),orange,-6)
c=Vector((-.45,Y(.30),zf+.03)); cube(c+Vector((0,0,.17)),(.42,.62,.34),wh,bev=.03); cube(c+Vector((0,0,.37)),(.45,.65,.07),nblue,(0,1.5,0),.02)
lathe([(.0,.0),(.19,.0),(.26,.13),(.275,.135),(.265,.145),(.18,.015),(0,.015)],nred,(.42,Y(.455),zf+.03),seg=22)
lathe([(.075,0),(.085,.02),(.085,.24),(.06,.28),(.045,.285),(.045,.33),(0,.335)],nred,(.10,Y(.335),zf+.03),seg=14); lathe([(.06,0),(.085,.04),(.08,.09),(.045,.115),(.012,.125),(.012,.14),(0,.14)],alu,(.28,Y(.37),zf+.03),seg=14); tube([(.35,Y(.37),zf+.08),(.40,Y(.37),zf+.11),(.42,Y(.37),zf+.15)],[.016,.012,.009],alu,6)
# ghe dau nhua
for dx in(-.1,.1):
    for dy in(-.1,.1): beam((.22+dx*1.1,Y(.415)+dy*1.1,zf+.03),(.22+dx*.8,Y(.415)+dy*.8,zf+.24),.035,.035,nblue,up=(0,1,0),bev=0)
cube((.22,Y(.415),zf+.25),(.25,.25,.03),nblue,bev=.012)
n=20; P=[]                                          # dong luoi
for i in range(9):
    f=i/8*math.pi/2; P.append([(-.36+(.33*math.cos(f)**.7)*math.cos(a)*(1+.16*math.sin(3*a+1)+.08*math.sin(7*a+i)),Y(.705)+(.30*math.cos(f)**.7)*math.sin(a)*(1+.12*math.sin(2*a)),zf+.03+.26*math.sin(f)**.8*(1+.22*math.sin(a*2+i*.9))) for a in np.linspace(0,2*math.pi,n,False)])
o=grid(np.array(P),gnet,wrap=True,ang=80,fix=True,uv=[(.55*i/8,a*.1) for i in range(9) for a in range(n)])
for k in range(7): a=k*.95; lathe([(0,-.045),(.022,-.04),(.030,0),(.022,.04),(0,.045)],orange if k%3 else wh,(-.36+.27*math.cos(a),Y(.705)+.24*math.sin(a),zf+.15+.05*math.sin(k*2)),(70,40*k,0),8)
def paddle(a,b,m):
    a,b=Vector(a),Vector(b); d=(b-a).normalized(); tube([a,a+(b-a)*.66],[.017,.019],m,7); e=a+(b-a)*.62; w=Vector((d.y,-d.x,0)).normalized(); nr=d.cross(w); P=[]
    for i in range(7): k=i/6; q=e+(b-e)*k; h=.018+.065*sst(0,.45,k)*(1-.35*sst(.8,1,k)); P.append([tuple(q+w*h+nr*.003),tuple(q+nr*.010),tuple(q-w*h+nr*.003),tuple(q-w*h-nr*.003),tuple(q-nr*.010),tuple(q+w*h-nr*.003)])
    grid(np.array(P),m,wrap=True,cap=True,fix=True,ang=50)
z=prof(.6)[2]-.13+.045; paddle((.50,Y(.48),z),(.42,Y(.80),z+.09),bare); paddle((-.60,Y(.80),z+.10),(-.52,Y(.47),z+.01),bare)
tube(spl([(.66,Y(.50),z+.03),(.60,Y(.70),z+.07),(.38,Y(.92),z+.42)],9),[.021]*9,bam,6)
tube([(-.66,Y(.53),prof(.53)[2]+.05),(-.66,Y(.53),prof(.53)[2]-.35)],.0,day,4) if 0 else None
V=[];F=[]
for c_ in range(24):                                 # ha moc thanh cum, khong rai deu
    t0=R.uniform(.05,.80); u0=R.choice([.06,.14,.30,.46,.52])+R.uniform(-.03,.03); sd=R.choice((-1,1))
    for _ in range(R.integers(4,12)):
        t=t0+R.normal(0,.012); u=min(.60,max(.01,u0+R.normal(0,.03))); t=min(.9,max(.01,t)); p=pt(t,u)
        if p.z>.05: continue
        n_=(pt(t+.01,u)-pt(t-.01,u)).cross(pt(t,u+.02)-pt(t,max(0,u-.02))).normalized(); n_=n_ if n_.x>0 else -n_; x_=n_.orthogonal().normalized(); y_=n_.cross(x_); r_=R.uniform(.010,.024); h_=r_*R.uniform(.45,.8); b=len(V)
        for rr,hh in((1,-.1),(.5,1)):
            for j in range(7): w=j*math.pi*2/7; q=p+(x_*math.cos(w)+y_*math.sin(w))*r_*rr+n_*h_*hh; V.append((q.x*sd,q.y,q.z))
        q=p+n_*h_*.45; V.append((q.x*sd,q.y,q.z))
        for j in range(7): k=(j+1)%7; f_=[(b+j,b+k,b+7+k,b+7+j),(b+7+j,b+7+k,b+14)]; F+=f_ if sd>0 else [f[::-1] for f in f_]
o=mesh(V,F,ha,ang=50)
for i in range(46):                                  # rong
    t=R.uniform(.03,.82); kl_=i%3==0; sd=R.choice((-1,1)); u=0. if kl_ else float(R.uniform(.34,.58)); p=pt(t,u); z=p.z-(.07 if kl_ else 0)
    if z>.03: continue
    ln=R.uniform(.10,.38); w=R.uniform(.006,.014); x=p.x*sd+(0 if kl_ else .01*sd); a=R.uniform(0,3); cu=R.uniform(.02,.045); tube([(x+.02*sd*k/7+cu*(k/7)*math.sin(a+k*.9),p.y+ln*.22*(k/7)**2+cu*(k/7)*math.cos(a*1.7+k*.8),z-ln*k/7) for k in range(8)],[w*.8,w*1.1,w*1.1,w,w*.9,w*.8,w*.6,w*.3],rong,3,cap=False)  # ru xuong, luon nhe
main=PARTS[:]; PARTS.clear()
# ---- thang day bac go (node rieng)
xl=pt(.56,1).x; yl=Y(.56); zt=pt(.56,1).z
for s_ in(-.17,.17):
    tube([(xl-.10,yl+s_,zt-.02),(xl-.07,yl+s_,zt+.055),(xl+.05,yl+s_,zt+.055),(xl+.085,yl+s_,zt-.03),(xl+.10,yl+s_,-.3),(xl+.12,yl+s_,-1.42)],.012,day,6)
for i in range(6): z=.22-i*.31; tube([(xl+.095+.01*max(0,-z),yl-.22,z),(xl+.095+.01*max(0,-z),yl+.22,z+.01*math.sin(i*3))],.021,bare,8)
lad=PARTS[:]; PARTS.clear()
# ---- day neo
p0=Vector((.09,pt(1,1).y-.02,pt(1,1).z+.03)); rp=[(p0.x+.10*math.sin(k*.5),p0.y-.02-.16*math.sin(min(1,k/6)*math.pi)-2.6*(k/24)**2.1,p0.z-(p0.z+8)*k/24) for k in range(25)]; tube(rp,.014,neo,5); e=Vector(rp[-1])
for k in range(22):
    q=e+Vector((0,-.02*k,-.078*k-.03)); a=(k%2)*math.pi/2; tube([q+Vector((math.cos(a)*.022*math.cos(w),math.sin(a)*.022*math.cos(w),.05*math.sin(w))) for w in np.linspace(0,2*math.pi,8,False)],.0085,iron,4,True)
anc=PARTS[:]; PARTS.clear()
W={'inn':.8,'tre2':.7,'tre':.9,'iron':.7,'rub':.7,'day':.8,'dayx':.8,'bam':.8,'bare':.85,'hull':1.5,'wh':.8,'nblue':.8,'nred':.8,'orange':.7}
MA=unwrap(main,'boat',weight=W) if MODE=='glb' else join(main,'boat'); LA=unwrap(lad,'ladder') if MODE=='glb' else join(lad,'ladder'); AN=unwrap(anc,'anchor_line') if MODE=='glb' else join(anc,'anchor_line'); print('tris',[tris(o) for o in(MA,LA,AN)],flush=True)
if MODE=='glb':
    if 'UV' in os.environ: MA.data.uv_layers['UVMap'].active=True; sel(MA); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.export_layout(filepath=OUT+'uv.png',export_all=True,mode='PNG',size=(1000,1000)) ; sys.exit()
    bake(MA,2048,'ghe_tu',aod=.9,q=84); bake(LA,256,'ghe_tu_thang',aod=.5); bake(AN,256,'ghe_tu_neo',aod=.3)
    off=Vector((xl,yl,zt)); LA.data.transform(Matrix.Translation(-off)); LA.location=off; export([MA,LA,AN],'ghe_tu.glb',76)
if MODE=='dep':
    from mathutils import noise as NZ
    for k,(d,h,col) in enumerate(((520,46,(.16,.23,.22)),(900,95,(.27,.34,.36)),(1600,190,(.42,.48,.52)))):      # doi bien tron, nhieu lop mu
        P=[];n=150
        for i in range(n):
            a=math.radians(-30+150*i/(n-1)); q=NZ.fractal(Vector((a*3.1+k*7,k*3.3,0)),.9,2.1,5)*.5+.5; z=h*max(0,q*1.35-.28)*(.55+.45*math.sin(a*2.3+k*2)**2); P.append([(math.cos(a)*d,math.sin(a)*d,-1),(math.cos(a)*(d+h),math.sin(a)*(d+h),max(0.,z*.62)+NZ.noise(Vector((a*40,k,0)))*h*.02),(math.cos(a)*(d+h*2.2),math.sin(a)*(d+h*2.2),z+NZ.noise(Vector((a*55,k,2)))*h*.03)])
        m,nn=new(f'doi{k}'); nn.fin(nn.mix(col,tuple(c*.7 for c in col),nn.noise(.02*420/d*3,nn.co(),8,.7,k)),1.); nn.set(nn.b.inputs['Specular IOR Level'],0.); e=tuple(c*.16*(k+.3) for c in (.9,.75,.65)); nn.set(nn.b.inputs['Emission Color'],e); nn.set(nn.b.inputs['Emission Strength'],.25); grid(np.array(P),m,ang=80)
    PARTS.clear()
def in_boat(x,y): t=(L/2-y)/L; return .035<t<.93 and abs(x)<wat(min(1,max(0,t)),.0)-.16
s=sea(size=34,res=13,rep=6,seed=5,scale=.28); s.hide_render=False; sea_hole(s,in_boat)
bpy.ops.wm.save_as_mainfile(filepath=OUT+'ghe_tu.blend',compress=True) if MODE!='thu' else None
RO=float(os.environ.get('ROT','238')); sky(16,RO)
V={'n':((-1.75,-2.3,.30),(-.78,-1.75,.22),35),'m':((-1.5,-2.3,1.9),(-.4,-.2,1.45),35),'a':((-5.2,-8.6,2.0),(.1,-.35,.55),40),'b':((-2.3,3.6,2.5),(.05,-.6,.45),26),'c':((-2.6,-5.6,1.2),(-.2,-2.6,.75),40),'d':((3.2,5.6,1.5),(0,1.5,.6),35),'e':((-1.5,-2.6,2.3),(.05,.4,.3),22)}
if 'LAT' in os.environ:                            # soi mat lat: do = mat sau
    for m in D.materials:
        if m.name=='sea': continue
        m.use_nodes=True; n=N(m); e=n.t.nodes.new('ShaderNodeEmission'); n.set(e.inputs[0],n.mix((.25,.3,.35),(1,0,0),n.n('NewGeometry').outputs['Backfacing'])); ol=next(x for x in n.t.nodes if x.type=='OUTPUT_MATERIAL'); n.t.links.new(n.mix((0,0,0),n.mix((.25,.3,.35),(1,0,0),n.n('NewGeometry').outputs['Backfacing']),1.),e.inputs[0]); n.t.links.new(e.outputs[0],ol.inputs[0])
    s.hide_render=True
    for k in 'abcde': shot(OUT+f'lat_{k}.png',*V[k],(640,360),4)
    sys.exit()
if 'RT' in os.environ:
    for r in(0,90,180,270): D.worlds['w'].node_tree.nodes['Sky Texture'].sun_rotation=math.radians(r); shot(OUT+f'rot{r}.png',*V['a'],(480,270),8)
    sys.exit()
if MODE=='dep':
    k=os.environ.get('SPP','72'); z=float(os.environ.get('Z','1')); D.worlds['w'].node_tree.nodes['Sky Texture'].sun_elevation=math.radians(11)
    shot(OUT+'ghe-ong-tu-canh.png',(-6.4,-9.4,1.75),(1.0,-.2,1.05),36,(int(1600*z),int(900*z)),int(k)); shot(OUT+'ghe-ong-tu.png',(-5.6,-8.5,2.3),(.28,-.35,.66),41,(int(1200*z),int(900*z)),int(k)); sys.exit()
for k in((sys.argv[2] if len(sys.argv)>2 else 'ab').strip('-')): shot(OUT+f'ghe_{MODE}_{k}.png',*V[k],(1280,720) if MODE!='thu' else (800,450),40 if MODE!='thu' else 16)
if 'u' in (sys.argv[3] if len(sys.argv)>3 else ''):
    for o in D.objects:
        if o.type=='MESH' and o.data.materials and o.data.materials[0].name=='sea': o.hide_render=True
    w=D.worlds.new('u'); C.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.45,.62,.66,1); w.node_tree.nodes['Background'].inputs[1].default_value=.7; sun((150,0,-60),2.2)
    shot(OUT+f'ghe_{MODE}_u.png',(2.6,-3.4,-2.0),(0,-.3,-.1),30,(960,540),16); shot(OUT+f'ghe_{MODE}_v.png',(1.5,-1.6,-.75),(.45,-.9,-.15),30,(960,540),16)
