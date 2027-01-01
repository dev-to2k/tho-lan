"""wreck.glb: tau luoi keo vo thep dam ~20 m, thung suon phai boi lot. python3 wreck.py [nhap]"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *
reset(); rnd=np.random.default_rng(11); L=20.; P=[]; V=Vector
def nz(p,f,s=0): return noise.fractal(V(p)*f+V((s*7.7,s,0)),.8,2.1,4)
def reg(o): P.append(o); return o
def ssn(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def y(t): return L/2-L*t
def pt(t,u):
    b=2.75*(1-max(0,(t-.58)/.42)**2.3)*(1-.22*max(0,(.3-t)/.3)**2); k=-2.3+2.0*max(0,(t-.86)/.14)**2.2+.5*max(0,(.14-t)/.14)**1.5; s=1.35+1.35*ssn(.62,1,t)+.35*ssn(.3,0,t); p=3.1-1.7*ssn(.5,1,t); w=u**.95
    x=b*(1-(1-w)**p)**(1/1.7); return V((max(x,.03),y(t)-1.5*ssn(.80,1,t)*w,k+(s-k)*w))
ZD=.42                                                   # cao do boong
def uz(t,z):
    a,b=0,1
    for _ in range(18): m=(a+b)/2; (a,b)=(m,b) if pt(t,m).z<z else (a,m)
    return a
def solid(o,th,off=0): mod(o,'SOLIDIFY',thickness=th,offset=off); return o
def sheet_(name,grid,keep,th):
    """tam thep luoi, khoet bo o mat theo keep(tam), gan day"""
    n,m=len(grid),len(grid[0]); v=[p for r_ in grid for p in r_]; f=[]
    for i in range(n-1):
        for j in range(m-1):
            q=(i*m+j,i*m+j+1,(i+1)*m+j+1,(i+1)*m+j); c=sum((V(v[k]) for k in q),V())/4
            if keep(c,i,j): f.append(q)
    o=obj(name,[tuple(p) for p in v],f); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[x for x in bm.verts if not x.link_faces],context='VERTS'); bm.to_mesh(o.data); bm.free(); return reg(solid(o,th))
def breach(c):
    """>0 la thung; lo lon man phai (x>0) du nguoi chui, vai lo muc"""
    d=1-math.hypot((c.y-.4)/2.3,(c.z+.55)/1.35)+.55*nz(c,.9,1) if c.x>0 else -1
    e=1-math.hypot((c.y+6.6)/1.0,(c.z-.3)/.7)+.5*nz(c,1.3,2) if c.x<0 else -1
    return max(d,e,(nz(c,.75,3)-.62)*1.5)
# vo tau
NT,NU=54,17
for sd in(1,-1):
    G=[]
    for i in range(NT):
        row=[]
        for j in range(NU):
            p=pt(i/(NT-1),j/(NU-1)); p.x*=sd; b=breach(p); nn=V((sd,0,.1))
            if b>-.35: k=min(1,(b+.35)/.4); p=p+nn*k*.30*nz(p,1.1,5)+V((0,nz(p,1.7,8)*.16*k,nz(p,1.7,6)*.16*k))-nn*k*.12
            p=p+nn*(.05*nz(p,.45,9)-.022*abs(math.sin(i*math.pi/2)))      # mon giua cac suon
            row.append(p)
        G.append(row[::1 if sd>0 else -1])
    sheet_('hull',G,lambda c,i,j:breach(c)<.0,.045)
def strip(pts,w,h,up=V((0,0,1))):
    """thep hinh quet theo duong"""
    pts=[V(p) for p in pts]; v=[]
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized(); x=d.cross(up); x=x.normalized() if x.length>.01 else V((1,0,0)); u=x.cross(d)
        v+=[tuple(p+x*a*w/2+u*b*h/2) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))]
    f=[(i*4+j,i*4+(j+1)%4,i*4+4+(j+1)%4,i*4+4+j) for i in range(len(pts)-1) for j in range(4)]+[(3,2,1,0),tuple(len(v)-4+k for k in range(4))]; return reg(obj('bar',v,f))
def pipe(pts,r,seg=7):
    pts=[V(p) for p in pts]; v=[]
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized(); x=d.cross(V((0,0,1)) if abs(d.z)<.95 else V((1,0,0))).normalized(); u=x.cross(d); v+=[tuple(p+(x*math.cos(a)+u*math.sin(a))*(r[i] if hasattr(r,'__len__') else r)) for a in np.linspace(0,2*np.pi,seg,False)]
    f=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(len(pts)-1) for j in range(seg)]+[tuple(range(seg))[::-1],tuple(range(len(v)-seg,len(v)))]; o=reg(obj('pipe',v,f)); smooth(o); return o
# khung suon + da doc + xa ngang boong
for i in range(1,26):
    t=i/27
    for sd in(1,-1):
        q=[pt(t,u) for u in np.linspace(.04,.97,8)]; q=[V(((p.x-.10)*sd,p.y,p.z)) for p in q]; hole=[breach(p+V((.1*sd,0,0)))>.22 for p in q]; run=[]
        for p,h in zip(q+[None],hole+[True]):
            if h:
                if len(run)>1: strip(run,.05,.16,V((0,1,0)))
                run=[]
            else: run.append(p)
    if i%2==0 and not .36<t<.58: w=pt(t,uz(t,ZD)).x-.1; strip([(-w,y(t),ZD-.12),(0,y(t),ZD-.16),(w,y(t),ZD-.12)],.07,.16)
strip([(0,pt(t,0).y,pt(t,0).z-.05) for t in np.linspace(0,1,20)],.16,.30); stem=[pt(1,u) for u in np.linspace(0,1,8)]; strip([(0,p.y-.03,p.z) for p in stem],.10,.16,V((0,1,0)))
for sd in(1,-1): strip([((pt(t,1).x+.03)*sd,pt(t,1).y,pt(t,1).z+.02) for t in np.linspace(0,1,26)],.16,.07)
# boong: mieng ham ca, lo muc
hatch=lambda c: abs(c.x)<.95 and -1.9<c.y<2.3
def deck():
    G=[]
    for i in range(34):
        t=.012+i/33*.95; w=pt(t,uz(t,ZD)).x-.03; G.append([V((w*(j/9*2-1),y(t)+(-1.5*ssn(.80,1,t)*uz(t,ZD)),ZD+.10*(1-(j/9*2-1)**2)-.10*max(0,nz((j*.5,y(t),0),.5,4)))) for j in range(10)])
    sheet_('deck',G,lambda c,i,j:not hatch(c) and nz(c,.55,12)<.50,.04)
deck()
for a,b in(((-1,-2),(1,-2)),((1,-2),(1,2.4)),((1,2.4),(-1,2.4)),((-1,2.4),(-1,-2))): strip([(*a,ZD+.28),(*b,ZD+.28)],.05,.55)
# vach ngan co cua
for t in(.335,.66,.86):
    G=[[V((pt(t,uz(t,z)).x*.985*x,y(t),z)) for x in np.linspace(-1,1,11)] for z in np.linspace(pt(t,0).z+.05,ZD-.05,9)]; sheet_('bulk',G,lambda c,i,j:not(-.55<c.x<.75 and -1.9<c.z<.15) and nz(c,.8,15)<.55,.035)
# cabin lai: tuong luoi co o cua so
def wall(a,b,z0,z1,nx,nzz,hole,lean=0):
    a,b=V(a),V(b); G=[[a.lerp(b,i/nx)+V((0,lean*k/nzz,z0+(z1-z0)*k/nzz)) for k in range(nzz+1)] for i in range(nx+1)]
    for r_ in G:
        for p in r_: p+=V((nz(p,.6,20),nz(p,.6,21),0))*.07
    sheet_('wall',G,hole,.045)
y0,y1=7.9,4.1; W=1.75; z0,z1=ZD+.03,ZD+2.35; win=lambda s,e:(lambda c,i,j:not(i%3==1 and j in(4,5)) and nz(c,.7,22)<.55)
wall((W,y0,0),(W,y1,0),z0,z1,12,8,lambda c,i,j:not(i%3==1 and j in(4,5)) and not(i in(9,10) and j<6) and nz(c,.7,22)<.5); wall((-W,y1,0),(-W,y0,0),z0,z1,12,8,win(0,0))
wall((-W,y1,0),(W,y1,0),z0,z1,10,8,lambda c,i,j:not(i%2==1 and j in(4,5,6)),-.25); wall((W,y0,0),(-W,y0,0),z0,z1,8,8,lambda c,i,j:not(i in(3,4) and j<6))
G=[[V((x,yy,z1+.08*(1-(x/W)**2)+.03-.75*max(0,1-math.hypot(x-1.1,yy-6.9)/1.6)**1.3)) for x in np.linspace(-W-.25,W+.25,11)] for yy in np.linspace(y0+.2,y1-.55,12)]; sheet_('roof',G,lambda c,i,j:nz(c,.8,25)<.42 and math.hypot(c.x-1.2,c.y-7.0)>.62,.05)
# cot, cot buom gay, gian luoi, ong khoi, toi, neo, chan vit, banh lai
pipe([(0,5.9,z1-.1),(0,5.95,z1+.9),(.05,6.0,z1+1.25)],[.34,.33,.35],12)
pipe([(0,2.9,ZD),(0,2.9,ZD+1.3),(.06,2.88,ZD+1.75)],[.13,.13,.12]); pipe([(.25,2.7,ZD+1.55),(1.6,1.2,ZD+1.75),(3.4,-.9,ZD+1.35),(4.9,-2.6,ZD+.2)],[.12,.11,.09,.07])
for sd in(1,-1): pipe([(1.9*sd,9.2,ZD),(1.75*sd,9.5,ZD+2.0),(1.5*sd,9.6,ZD+2.8)],.10)
pipe([(-1.6,9.58,ZD+2.75),(0,9.62,ZD+2.72),(1.6,9.58,ZD+2.75)],.10); pipe([(-.7,9.6,ZD+2.7),(-.72,9.6,ZD+2.1)],.05)
pipe([(-.85,-3.2,ZD+.5),(.85,-3.2,ZD+.5)],.10,8)
for x in(-.75,-.1,.1,.75): pipe([(x-.03,-3.2,ZD+.5),(x+.03,-3.2,ZD+.5)],.42,12)
pipe([(-.7,-3.2,ZD+.5),(-.42,-3.2,ZD+.5),(-.14,-3.2,ZD+.5)],[.26,.30,.27],10)
for x in(-.9,.9): strip([(x,-3.55,ZD+.1),(x,-3.2,ZD+.55),(x,-2.85,ZD+.1)],.08,.10)
for t in np.linspace(.64,.94,8):
    for sd in(1,-1):
        p=pt(t,1); q=V(((p.x-.02)*sd,p.y,p.z)); k=V((nz(q,1,30)*.35,nz(q,1,31)*.3,.75-.25*abs(nz(q,1,32)))); pipe([q,q+k*.6,q+k],.025,5)
for sd in(1,-1): pipe([V(((pt(t,1).x-.02)*sd,pt(t,1).y,pt(t,1).z+.68+.16*nz((t*9,sd,0),1,33))) for t in np.linspace(.64,.86 if sd>0 else .94,9)],.025,5)
c=V((0,y(0)+.75,-1.55))
for k in range(4):
    a=k*math.pi/2+.3; r_=V((math.cos(a),0,math.sin(a))); s=V((-math.sin(a),0,math.cos(a))); v=[]
    for q,wd in((.1,.08),(.35,.22),(.62,.26),(.82,.12)): d=s*.8+V((0,1,0))*.6; v+=[c+r_*q-d*wd,c+r_*q+d*wd]
    reg(solid(obj('blade',[tuple(x) for x in v],[(0,1,3,2),(2,3,5,4),(4,5,7,6)]),.035))
pipe([(0,y(0)-.6,-1.5),(0,y(0)+.9,-1.56)],[.13,.16],8); strip([(0,y(0)+1.25,-2.3),(0,y(0)+1.25,.2)],.07,.85,V((0,1,0)))
p=pt(.90,.75); pipe([(p.x+.10,p.y,p.z),(p.x+.02,p.y-.1,p.z-1.0)],.06); pipe([(p.x+.02,p.y-.62,p.z-.75),(p.x+.05,p.y-.1,p.z-1.08),(p.x+.12,p.y+.42,p.z-.75)],[.05,.08,.05])
# nhu rust (rusticles) ru duoi mep
for k in range(70):
    t=rnd.uniform(.05,.95); sd=rnd.choice([-1,1]); p=pt(t,rnd.choice([1.,uz(t,ZD)])); q=V(((p.x+.05)*sd,p.y,p.z-.05)); ln=rnd.uniform(.12,.45)
    if breach(q)<-.1: pipe([q,q+V((0,0,-ln*.5)),q+V((.02,0,-ln))],[.035,.028,.006],4)
body=join(P,'wreck'); P=[]
ROLL=Euler((math.radians(-4),math.radians(19),0)).to_matrix(); a=coords(body)@np.array(ROLL).T; a[:,2]+=1.95; setco(body,a)
# mang vo roi quanh cho thung + cum da/san ho bam len mat tren
def plate(c,w,h,rot):
    G=[[V((w*(i/4-.5),h*(j/3-.5),.12*math.sin(i*.9+c[0])+.06*nz((i,j,c[1]),1,40))) for j in range(4)] for i in range(5)]; o=sheet_('plate',G,lambda c_,i,j:not(i==0 and j==2),.04); o.rotation_euler=rot; o.location=c; apply(o)
plate((3.9,1.2,.12),1.7,1.2,(.15,.25,.4)); plate((4.9,-.8,.05),1.1,.9,(-.1,.2,1.9)); plate((-4.3,4.5,.10),1.3,1.,(.2,-.2,.9)); pipe([(4.2,3.8,.05),(5.6,2.7,.12)],.07)
plates=join(P,'plates'); P=[]; pre=[scan('rock_moss_set_01',s) for s in('rock04','rock05','rock03')]+[scan('moon_rock_02')]
for o in pre: decimate(o,90); a=coords(o); setco(o,(a-(a.min(0)+a.max(0))/2)/np.ptp(a,axis=0).max())
from mathutils.bvhtree import BVHTree
bv=BVHTree.FromObject(body,C.evaluated_depsgraph_get()); n=0
while n<70:
    q=V((rnd.uniform(-3.6,4.2),rnd.uniform(-11,10),9)); hit=bv.ray_cast(q,V((0,0,-1)))
    if hit[0] is None or hit[1].z<.25: continue
    o=dup(pre[rnd.integers(4)],'grow'); s=min(rnd.lognormal(-1.25,.45),.8); o.scale=(s,s*rnd.uniform(.7,1.2),s*rnd.uniform(.35,.65)); o.rotation_euler=(0,0,rnd.uniform(0,6)); o.location=hit[0]+V((0,0,.02)); apply(o); P.append(o); n+=1
for o in pre: D.objects.remove(o)
for o in P: o.data.materials.clear()
grow=join(P,'grow'); main=join([grow,plates,body],'wreck'); main.data.materials.clear()
while main.data.uv_layers: main.data.uv_layers.remove(main.data.uv_layers[0])
a=coords(main); print('tris',tris(main),a.min(0),a.max(0),flush=True); mod(main,'TRIANGULATE')
m=mat('hi'); n=N(m); co=n.n('TexCoord').outputs['Object']; im=lambda t,k,cs='sRGB':image(glob.glob(f'{REF}*/{t}/1k/{t}_{k}_1k.jpg')[0],cs)
u=n.n('Mapping',i={0:co,'Scale':(.42,.42,.42)}).outputs[0]; u2=n.n('Mapping',i={0:co,'Scale':(.7,.7,.7)}).outputs[0]
rA=n.n('HueSaturation',i={'Saturation':.75,'Value':.95,'Color':n.tex(im('rusty_metal_04','diff'),u,True)}).outputs[0]; rB=n.n('HueSaturation',i={'Saturation':.9,'Value':.55,'Color':n.tex(im('rust_coarse_01','diff'),u2,True)}).outputs[0]
base=n.mix(rA,rB,n.ss(.42,.58,n.noise(.55,co,5,.6,1))); stk=n.noise(1,n.n('Mapping',i={0:co,'Scale':(4,4,.5)}).outputs[0],5,.6,2); base=n.mix(base,(.035,.018,.012),n.math('MULTIPLY',n.ss(.5,.72,stk),.75))
base=n.mix(base,(.11,.10,.07),.30); hd=n.n('RGBToBW',i={0:n.tex(im('rust_coarse_01','disp','Non-Color'),u2,True)}).outputs[0]
reef_shader(m,base,co,None,1.6,21,.95,bumpin=n.math('MULTIPLY',hd,1.6)); geo=n.n('NewGeometry'); up=n.n('SeparateXYZ',i={0:geo.outputs['Normal']}).outputs[2]; c0=n.b.inputs['Base Color'].links[0].from_socket
silt=n.math('MULTIPLY',n.ss(.72,.95,n.math('ADD',up,n.math('MULTIPLY',n.math('SUBTRACT',n.noise(2.2,co,5,.6,3),.5),.5))),.62); n.set(n.b.inputs['Base Color'],n.mix(c0,(.27,.24,.18),silt)); main.data.materials.append(m)
if 'nhap' not in sys.argv:
    hi=dup(main,'hi'); main.data.materials.clear(); unwrap(main,66,.0012); mp=bake([hi],main,2048,'wreck',.008,20,rough=False); finish(main,mp,'wreck',ao_in=.45,q=80); D.objects.remove(hi)
    hi=dup(main,'wreck_lod1'); decimate(hi,6000); export([main,hi],'wreck.glb',80); hi.hide_render=True
stage(env=(.06,.22,.30),estr=1.1,sun=2.6,rot=(.5,.35,.4),samples=24); l=D.objects.new('torch',D.lights.new('torch','SPOT')); l.data.energy=900; l.data.spot_size=1.0; l.data.shadow_soft_size=.05; C.scene.collection.objects.link(l)
def sh(k,a,b,ln): l.location=V(a)+V((.3,0,-.2)); l.rotation_euler=(V(b)-V(a)).to_track_quat('-Z','Y').to_euler(); shot(PRE+f'wreck_{k}.png',a,b,ln); return PRE+f'wreck_{k}.png'
F=[sh('a',(13,-13,5),(0,-.5,1.2),30),sh('b',(7.5,-1.6,1.5),(1.,.6,1.2),24),sh('c',(1.3,1.4,1.3),(-.5,-5,1.0),20),sh('d',(-7.5,11,5.2),(0,4,2.4),28)]; sheet(F,PRE+'wreck_all.png')
if 'nhap' not in sys.argv: report('wreck.glb')
