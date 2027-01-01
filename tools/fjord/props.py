"""props.glb: mo neo + xich, ong thep, ong gay, den day lan, day thung, phao (vinh fjord).
Tu dung 100% bang cong thuc; chi tiet hat lay tu texture CC0 san co trong public/assets/textures.
  python props.py            dung + nuong + xuat glb + kiem tra
  python props.py preview    chi render anh xem thu tu glb da xuat
Cach lam: moi chi tiet la mot mat quet S(u,v). Cung mot cong thuc cho luoi LOD0, LOD1 va tung texel,
nen normal/mau tinh truc tiep tren texel (khong can mo hinh cao), LOD dung chung UV. Chi AO la nuong bang Cycles.
Blender Z len; glTF (x,y,z) = Blender (x,z,-y)."""
import bpy,sys,os,io,copy,math,json,struct,numpy as np
from PIL import Image
ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'
OUT=ROOT+'public/assets/fjord/props.glb'; PRE=ROOT+'tools/fjord/previews/'; TEX=ROOT+'public/assets/textures/'; TMP='/home/user/bake/props/'
os.makedirs(TMP,exist_ok=True); os.makedirs(PRE,exist_ok=True)
C=bpy.context; D=bpy.data; A=np.array; pi=math.pi; F=np.float32
Q=(84,82,74)                                                          # chat luong webp: mau, normal, orm

# ---------------------------------------------------------------- nhieu
def hsh(x,y,z,s=0):
    u=np.uint32; h=x.astype(u)*u(374761393)+y.astype(u)*u(668265263)+z.astype(u)*u(2147483647)+u(s*974711+13)
    h=(h^(h>>u(13)))*u(1274126177); h^=h>>u(16); h=h*u(2246822519); return ((h^(h>>u(13)))&u(0xffffff)).astype(F)/F(0xffffff)
def vn(p,s=0):
    i=np.floor(p); f=(p-i).astype(F); i=i.astype(np.int64); f=f*f*f*(f*(f*6-15)+10); x,y,z=i[...,0],i[...,1],i[...,2]; r=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1): r=r+hsh(x+a,y+b,z+c,s)*(f[...,0] if a else 1-f[...,0])*(f[...,1] if b else 1-f[...,1])*(f[...,2] if c else 1-f[...,2])
    return r
ROT=A([[.36,.48,-.8],[-.8,.6,0],[.48,.64,.6]],F)
def fbm(p,f,o=4,s=0,g=.5):
    """~[-1,1], tam 0"""
    p=(p.astype(F)*F(f))@ROT; r=0;a=1;t=0
    for k in range(o): r=r+a*(vn(p,s+k)*2-1); t+=a; a*=g; p=(p*F(2.03))@ROT
    return r/t*1.7
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def cells(p,f,s=0):
    """khoang cach toi tam o gan nhat (don vi o) + so ngau nhien cua o"""
    p=p.astype(F)*F(f); i=np.floor(p).astype(np.int64); best=np.full(p.shape[:-1],9,F); rid=np.zeros(p.shape[:-1],F)
    for a in(-1,0,1):
        for b in(-1,0,1):
            for c in(-1,0,1):
                x,y,z=i[...,0]+a,i[...,1]+b,i[...,2]+c; q=np.stack([x+.15+.7*hsh(x,y,z,s+1),y+.15+.7*hsh(x,y,z,s+2),z+.15+.7*hsh(x,y,z,s+3)],-1).astype(F)-p
                d=np.sqrt((q*q).sum(-1)); k=d<best; best=np.where(k,d,best); rid=np.where(k,hsh(x,y,z,s+4),rid)
    return best,rid
IMG={}
def tri(name,p,n,sc):
    """do sang cua texture CC0, chieu 3 mat, chia trung binh -> ~1"""
    if name not in IMG: a=np.asarray(Image.open(TEX+name+'_color.webp').convert('L').resize((1024,1024)),F)/255; IMG[name]=a/a.mean()
    a=IMG[name]; q=(p*sc*1024).astype(np.int64)%1024; w=np.abs(n)**4+1e-5; w=w/w.sum(-1,keepdims=True)
    return a[q[...,1],q[...,2]]*w[...,0]+a[q[...,0],q[...,2]]*w[...,1]+a[q[...,0],q[...,1]]*w[...,2]

# ---------------------------------------------------------------- mat quet
def unit(a): return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
def circ(n,ph=0): return ('c',n,ph)
def rrect(c=.3,mid=1): return ('p',A([(1,-1+c),(1,1-c),(1-c,1),(-1+c,1),(-1,1-c),(-1,-1+c),(-1+c,-1),(1-c,-1)],float),mid)
class Part:
    def __init__(s,kind,path,prof,sec,ref=(0,0,1),closed=False,d=(.15,.5),n1=None,dens=1.,flip=False,tile=None,amp=1.,ev=None,rows=None,size=None,M=None,tag=None):
        """path: ham s->diem; prof: [(s,sx,sy)]; d: buoc luoi LOD0/1; tile: ten UV dung chung"""
        s.kind,s.closed,s.dens,s.flip,s.tile,s.amp,s.tag=kind,closed,dens,flip,tile,amp,tag; s.ev=ev; s.rng=(0,1)
        pf=A(prof,float); seg=np.maximum(np.hypot(np.diff(pf[:,0]),np.abs(np.diff(pf[:,1:],axis=0)).max(1)),1e-5); cu=np.r_[0,np.cumsum(seg)]; s.L=cu[-1]; cu=cu/cu[-1]
        t=np.linspace(0,1,600); sv=np.interp(t,cu,pf[:,0]); s.sx,s.sy=np.interp(t,cu,pf[:,1]),np.interp(t,cu,pf[:,2])
        e=1e-3; fp=lambda q:A([path(float(x)) for x in q],float); s.C=fp(sv); T=unit(fp(sv+e)-fp(sv-e)); ref=(1,0,0) if abs(T[0]@unit(A(ref,float)))>.99 else ref; s.X=unit(np.cross(np.broadcast_to(A(ref,float),T.shape),T)); s.Y=unit(np.cross(T,s.X)); s.t=t; s.sec=sec
        if sec[0]=='c': s.W=2*pi*np.sqrt((s.sx**2+s.sy**2)/2).max()
        else: q=np.r_[sec[1],sec[1][:1]]; l=np.hypot(*(np.diff(q,axis=0)*A((s.sx.max(),s.sy.max()))).T); s.W=l.sum(); s.qv=np.r_[0,np.cumsum(l)]/l.sum(); s.q=q
        def rw(dd,mg):
            r=[0.]
            for a,b in zip(cu[:-1],cu[1:]):
                if (b-r[-1])*s.L<mg and b<1: continue
                k=max(1,math.ceil((b-r[-1])*s.L/dd-.01)); r+=list(np.linspace(r[-1],b,k+1)[1:])
            return r
        s.rows=rows or (rw(d[0],0),rw(d[1],min(d[1]*.12,.05)))
        if sec[0]=='c': s.cols=tuple(list(np.linspace(0,1,k+1)) for k in(sec[1],n1 or max(3,sec[1]//2)))
        else:
            lo=list(s.qv); f=[]
            for a,b in zip(lo[:-1],lo[1:]): f+=list(np.linspace(a,b,(sec[2]+1 if b-a>.06 else 1)+1)[:-1])
            s.cols=(f+[1.],lo[::2])
        if size: s.L,s.W=size
        if M is not None: R,tr=M; s.C=s.C@R.T+tr; s.X=s.X@R.T; s.Y=s.Y@R.T
    def sub(s,a,b):
        n=copy.copy(s); n.rng=(a,b); n.L=s.L*(b-a); n.rows=tuple([0.]+[(r-a)/(b-a) for r in q if a+.004<r<b-.004]+[1.] for q in s.rows); return n
    def P(s,u,v):
        u=s.rng[0]+u*(s.rng[1]-s.rng[0]); v=v%1.
        if s.ev: return s.ev(u,v).astype(F)
        g=lambda a:np.stack([np.interp(u,s.t,a[:,k]) for k in range(3)],-1)
        if s.sec[0]=='c': x,y=np.cos(2*pi*v+s.sec[2]),np.sin(2*pi*v+s.sec[2])
        else: x,y=np.interp(v,s.qv,s.q[:,0]),np.interp(v,s.qv,s.q[:,1])
        return (g(s.C)+g(s.X)*(np.interp(u,s.t,s.sx)*x)[...,None]+g(s.Y)*(np.interp(u,s.t,s.sy)*y)[...,None]).astype(F)
    def N(s,u,v,e=.004):
        a=s.P(np.minimum(u+e,1),v).astype(float)-s.P(np.maximum(u-e,0),v); b=s.P(u,v+e*2).astype(float)-s.P(u,v-e*2); n=unit(np.cross(a,b)); return (n if s.flip else -n).astype(F)
    def lo(s,P):
        """meo mo lon: di vao luoi that"""
        if s.kind not in('iron','conc','pipein') or s.amp==0: return np.zeros(P.shape[:-1],F)
        h=.009*fbm(P,3.1,2,1)+.0085*fbm(P,9,2,5)+.007*np.maximum(fbm(P,17,1,8)-.25,0)
        if s.tag=='pipe': h=h*np.clip((3.-np.abs(P[...,1]))*4,0,1)
        return (h*s.amp).astype(F)
    def mesh(s,l,rect,S):
        u,v=np.meshgrid(A(s.rows[l]),A(s.cols[l]),indexing='ij'); p=s.P(u,v); p=p+s.N(u,v)*(s.lo(p)*(1 if l==0 else .6))[...,None]
        nr,nc=u.shape; w=nc-1; rc=nr-1 if s.closed else nr; V=p[:rc,:w].reshape(-1,3); f=[];uv=[]; x0,y0,pw,ph=rect
        for i in range(nr-1):
            for j in range(w):
                k=[(i,j),(i+1,j),(i+1,j+1),(i,j+1)]; k=k if s.flip else k[::-1]; k=k[1:]+k[:1] if (i+j)%2 else k
                f.append([(a%rc)*w+b%w for a,b in k]); uv+=[((x0+u[a,b]*pw)/S,1-(y0+v[a,b]*ph)/S) for a,b in k]
        return V,f,uv

# ---------------------------------------------------------------- be mat (tinh tren texel)
def mix(a,b,t): return a+(b-a)*t[...,None]
def col(r,g,b): return A([r,g,b],F)/255
def detail(s,P,N):
    """tra ve do cao (m) va cac mat na"""
    k=s.kind; z=np.zeros(P.shape[:-1],F); m=dict(barn=z,hole=z,crust=z,worm=z,edge=z,pit=z)
    if k in('iron','pipein'):
        a=fbm(P,9,5,11,.55); q=a*2.6+.35*fbm(P,42,2,17); st=np.floor(q); fr=q-st; plate=(st+ss(.38,.62,fr))*.0042           # lop ri bong tung tam
        pit=ss(.25,.8,fbm(P,34,3,23)); fine=fbm(P,95,3,29); h=(plate-.0042*pit+.0016*fine)*(1.5 if s.tag=='link' else 1); m.update(a=a,pit=pit,fine=fine,edge=np.exp(-((fr-.5)/.16)**2))
    elif k=='conc': fine=fbm(P,60,4,29); a=fbm(P,7,4,11); pit=ss(.5,.9,fbm(P,45,2,23)); h=.0014*fine-.005*pit+.003*a; m.update(a=a,pit=pit,fine=fine)
    elif k=='paint': a=fbm(P,38,4,11); fine=fbm(P,240,3,29); q=ss(.18,.26,a+.25*fine); h=.0003*fine-.0006*q; m.update(a=a,fine=fine,chip=q)
    elif k=='wire': a=fbm(P,70,3,11); fine=fbm(P,300,3,29); h=.0005*fine+.0005*a; m.update(a=a,fine=fine)
    else: a=fbm(P,40,3,11); fine=fbm(P,260,2,29); h=.0016*a+.0011*fine; m.update(a=a,fine=fine)
    if k in('iron','conc'):
        cm=ss(.20,.34,fbm(P,5.2,4,41)+.25*fbm(P,30,2,44)); h=h*(1-.35*cm)+.0028*cm*(1+.6*fbm(P,55,2,45)); m['crust']=cm
        bm=fbm(P,2.6,3,51)+.35*fbm(P,11,2,53)+.25*np.clip(N[...,2],-.5,.6); B=z.copy(); H=z.copy()                              # ha: hai kich co, moc thanh dam
        for f,sd,th in((27,61,.70),(44,67,.50),(74,69,.36)):
            k2=bm>th
            if not k2.any(): continue
            d,r=cells(P[k2],f,sd); t=d/(.30+.24*r); on=r>.25; b=np.clip(1.25-t*1.05,0,.62)/.62*(t<1.18)*on; ho=ss(.42,.26,t)*on*(r>.4); B[k2]=np.maximum(B[k2],ss(.05,.35,b)); H[k2]=np.maximum(H[k2],ho); hh=z.copy(); hh[k2]=(b*.34-ho*.16)/f; h=h+hh*1.1
        m['barn'],m['hole']=B,H
        m['worm']=ss(.42,.62,fbm(P,3.7,2,73))*ss(.036,.012,np.abs(fbm(P,13,2,71))); h=h+.0025*m['worm']                          # ong giun voi trang
    return h.astype(F),m
def colour(s,P,Nf,m,h,ground):
    k=s.kind; up=Nf[...,2]; g1=tri('darkrock',P,Nf,.9); g2=tri('sand',P,Nf,1.1); a,fine,pit=m['a'],m['fine'],m['pit']; O=lambda c:np.broadcast_to(c,(*P.shape[:-1],3)).astype(F)
    if k in('iron','pipein'):
        b=fbm(P,2.3,4,81); c=mix(O(col(58,41,33)),col(88,58,41),ss(-.3,.5,a+.5*b)); c=mix(c,col(128,78,44),ss(.35,1.,fbm(P,6,4,83)+.35*fine)*.65); c=mix(c,col(30,24,23),np.maximum(ss(.1,.8,pit),ss(.2,.7,-b)*.6)); c=mix(c,col(132,90,60),m['edge']*.3)
        r=.80+.10*fine-.28*ss(.2,.7,-b)*(1-pit)
        if k=='pipein': c=c*.68
    elif k=='conc': c=mix(O(col(116,113,102)),col(84,84,74),ss(-.4,.5,a)); c=mix(c,col(45,44,39),pit); c=mix(c,col(120,82,52),ss(.45,.8,fbm(P,4,4,83))*.5); r=.9+.06*fine
    elif k=='paint': c=mix(O(col(186,142,34)),col(140,108,40),ss(-.3,.7,a)); c=mix(c,col(70,42,28),m['chip']); r=.42+.4*m['chip']+.12*fine
    elif k=='wire': c=mix(O(col(92,84,74)),col(112,68,40),ss(-.25,.35,a)); r=.55+.25*ss(-.25,.35,a)
    elif k=='finger': c=mix(O(col(170,138,104)),col(196,172,142),ss(-.4,.5,fine)); c=mix(c,col(150,98,62),ss(0,.9,a)*.5); r=.72+.1*fine
    elif k=='anem': c=mix(O(col(196,150,112)),col(222,200,172),ss(-.5,.5,fine)); r=.5+.1*fine
    else: c=mix(O(col(112,96,66)),col(150,132,94),ss(-.5,.5,fine)); r=.9+0*fine
    c=c*(.62+.38*np.clip(g1,0,2.2))[...,None]*(1+.13*fine)[...,None]
    if k in('iron','conc'):
        pk=mix(O(col(122,82,82)),col(150,112,104),ss(-.3,.5,fbm(P,24,3,91))); pk=mix(pk,col(122,112,78),ss(.05,.45,fbm(P,3.1,3,93))); pk=mix(pk,col(150,92,54),ss(.45,.6,fbm(P,4.3,3,95)))
        c=mix(c,pk*(.8+.25*fine)[...,None],m['crust']*.66); r=r*(1-m['crust'])+.62*m['crust']
        c=mix(c,col(166,156,136),np.clip(m['barn'],0,1)*.75); c=mix(c,col(52,44,40),m['hole']); c=mix(c,col(204,198,184),m['worm']*.7); r=r+(.7-r)*m['barn']
        tf=ss(.15,.6,fbm(P,7.5,5,97,.65)+.45*up-.1)*(1-.7*m['barn']); c=mix(c,col(84,76,50)*(.7+.5*np.clip(g2,0,2))[...,None],tf*.55); r=r+.1*tf
    si=ss(.12,.86,up+.30*fbm(P,8,4,101)+.12*fine-.13*np.clip(h/.006,-1,1.5))*(.62 if s.tag in('link','stud') else 1)*{'iron':.92,'conc':.95,'pipein':.95,'paint':.55,'wire':.35}.get(k,.12)*(1-.55*m['barn'])
    if ground: si=np.maximum(si,ss(.10,-.03,P[...,2]+.05*fbm(P,9,3,103))*.9)
    sl=mix(O(col(118,110,90)),col(96,92,78),ss(-.5,.5,fbm(P,15,3,105)))*(.55+.45*np.clip(g2,0,2))[...,None]; c=mix(c,sl,si); r=r*(1-si)+.97*si
    return np.clip(c,0,1),np.clip(r,.3,1),si

# ---------------------------------------------------------------- xep atlas + nuong
PAD=4
def pack(items,S):
    """items {key:(L,W)} -> rect px; tang dan mat do toi khi day"""
    o=sorted(items,key=lambda k:-items[k][1])
    def tryit(sc):
        shelves=[]; y=0; r={}
        for k in o:
            w,h=max(6,int(items[k][0]*sc)),max(6,int(items[k][1]*sc)); W,H=w+2*PAD,h+2*PAD
            if W>S: return None
            for sh in shelves:
                if sh[0]+W<=S: r[k]=(sh[0]+PAD,sh[1]+PAD,w,h); sh[0]+=W; break
            else:
                if y+H>S: return None
                r[k]=(PAD,y+PAD,w,h); shelves.append([W,y]); y+=H
        return r
    lo,hi=5,20000
    for _ in range(40):
        mid=(lo+hi)/2; lo,hi=(mid,hi) if tryit(mid) else (lo,mid)
    print('   mat do',round(lo),'px/m'); return tryit(lo)
def obj(name,V,f,uv,mt):
    m=D.meshes.new(name); m.from_pydata([tuple(map(float,x)) for x in V],[],f); l=m.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',A(uv,F).ravel()); m.materials.append(mt); m.update(); m.shade_smooth(); o=D.objects.new(name,m); C.scene.collection.objects.link(o); return o
def key(p): return p.tile or id(p)
def join(parts,l,R,S,name,mt):
    V=[];f=[];uv=[];n=0
    for p in parts: a,b,c=p.mesh(l,R[key(p)],S); V.append(a); f+=[[i+n for i in q] for q in b]; uv+=c; n+=len(a)
    return obj(name,np.concatenate(V),f,uv,mt)
def sel(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    C.view_layer.objects.active=o[-1]
def size(a,wh,f=2): return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).resize((wh,wh),f),F)/255
def texels(p,rect,ground):
    x0,y0,w,h=rect; jj,ii=np.mgrid[y0-PAD:y0+h+PAD,x0-PAD:x0+w+PAD]; uu=(ii+.5-x0)/w; u=np.clip(uu,0,1); v=(jj+.5-y0)/h; P=p.P(u,v); N=p.N(u,v); hl=p.lo(P); hd,m=detail(p,P,N)
    a,b=np.clip(uu+.5/w,0,1),np.clip(uu-.5/w,0,1); du=p.P(a,v)-p.P(b,v); dv=p.P(u,v+.5/h)-p.P(u,v-.5/h); ln=lambda q,m:np.maximum(np.linalg.norm(q,axis=-1),m*.35); lu,lv=ln(du,p.L*(p.rng[1]-p.rng[0] if 0 else 1)/w),ln(dv,p.W/h)
    gy,gx=np.gradient(hd); gx,gy=np.clip(gx/lu,-1.6,1.6),np.clip(gy/lv,-1.6,1.6); ly,lx=np.gradient(hl); Nf=unit(N-unit(du)*(gx*.7+lx/lu)[...,None]-unit(dv)*(gy*.7+ly/lv)[...,None])
    c,r,si=colour(p,P,Nf,m,hd,ground and not p.tile); f=1-.55*si; c=c*np.clip(1+.9*np.clip(hd/.006,-1,.2),.45,1)[...,None]
    return c,unit(np.stack([-gx*f,gy*f,np.ones_like(gx)],-1))*.5+.5,r
def bake_ao(parts,R,S2,S,mt,ground,dist,samples):
    """chi nuong phan co UV rieng; sinh vat bam (tile) van che bong"""
    a=join([p for p in parts if not p.tile],0,R,S,'ao',mt); til=[p for p in parts if p.tile]; ex=[join(til,0,R,S,'aot',mt)] if til else []
    if ground: bpy.ops.mesh.primitive_plane_add(size=30,location=(0,0,-.02)); ex.append(C.object)
    im=D.images.new('ao',S2,S2); im.colorspace_settings.name='Non-Color'; t=mt.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; mt.node_tree.nodes.active=t; sc=C.scene; sc.render.engine='CYCLES'; sc.cycles.samples=samples; sc.render.threads_mode='FIXED'; sc.render.threads=2; sc.render.bake.margin=4; sc.render.bake.use_selected_to_active=False
    if not sc.world: sc.world=D.worlds.new('w')
    sc.world.light_settings.distance=dist; sel(a); bpy.ops.object.bake(type='AO'); ao=np.empty(S2*S2*4,F); im.pixels.foreach_get(ao); mt.node_tree.nodes.remove(t)
    for o in ex+[a]: D.objects.remove(o)
    return ao.reshape(S2,S2,4)[::-1,:,0].copy()
def group(name,parts,S,ground=True,q=Q,samples=48,lod=True,keep1=lambda p:True,dist=.45):
    """parts -> texture + material + object lod0/lod1"""
    it={}; rep={}
    for p in parts: it.setdefault(key(p),(p.L*p.dens,p.W*p.dens)); rep.setdefault(key(p),p)
    R=pack(it,S); mt=D.materials.new(name); mt.use_nodes=True; c=np.full((S,S,3),.3,F); n=np.zeros((S,S,3),F); n[...]=(.5,.5,1); ro=np.full((S,S),.9,F)
    for k,p in rep.items(): x0,y0,w,h=R[k]; s_=np.s_[y0-PAD:y0+h+PAD,x0-PAD:x0+w+PAD]; c[s_],n[s_],ro[s_]=texels(p,R[k],ground)
    S2=S//2; ao=bake_ao(parts,R,S2,S,mt,ground,dist,samples)
    for k,p in rep.items():
        if not p.tile: continue
        x0,y0,w,h=[v//2 for v in R[k]]; ao[y0-2:y0+h+3,x0-2:x0+w+3]=np.clip(np.linspace(.45,1.3,w+5),0,.95)[None]      # goc toi, ngon sang
    ao=np.clip(ao,0,1)**.9; c=c*(.5+.5*size(ao,S))[...,None]; rs=size(ro,S2,4); save(mt,name,c,n,np.stack([ao,rs,0*rs],-1),q)
    o=[join(parts,0,R,S,name,mt)]
    if lod: o.append(join([p for p in parts if keep1(p)],1,R,S,name+'_lod1',mt))
    print(name,[sum(len(p.vertices)-2 for p in x.data.polygons) for x in o],flush=True); return o
def save(mt,name,c,n,orm,q):
    nt=mt.node_tree; b=nt.nodes['Principled BSDF']; g=D.node_groups.get('glTF Material Output'); X={}
    if not g: g=D.node_groups.new('glTF Material Output','ShaderNodeTree'); g.interface.new_socket('Occlusion',socket_type='NodeSocketFloat'); g.nodes.new('NodeGroupInput')
    for k,a,qq in(('color',c,q[0]),('normal',n,q[1]),('orm',orm,q[2])):
        f=f'{TMP}{name}_{k}.webp'; Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(f,quality=qq,method=6); i=D.images.load(f); i.colorspace_settings.name='sRGB' if k=='color' else 'Non-Color'; t=nt.nodes.new('ShaderNodeTexImage'); t.image=i; X[k]=t.outputs[0]
    L=nt.links.new; L(X['color'],b.inputs['Base Color']); s=nt.nodes.new('ShaderNodeSeparateColor'); L(X['orm'],s.inputs[0]); L(s.outputs[1],b.inputs['Roughness']); L(s.outputs[2],b.inputs['Metallic']); gg=nt.nodes.new('ShaderNodeGroup'); gg.node_tree=g; L(s.outputs[0],gg.inputs[0]); nm=nt.nodes.new('ShaderNodeNormalMap'); L(X['normal'],nm.inputs['Color']); L(nm.outputs[0],b.inputs['Normal']); mt.use_backface_culling=True

# ---------------------------------------------------------------- sinh vat bam (UV dung chung)
def frame(n,r): n=unit(A(n,float)); a=unit(np.cross(n,[.3,.9,.2] if abs(n[2])>.5 else [0,0,1])); b=np.cross(n,a); t=r.uniform(0,2*pi); return n,a*math.cos(t)+b*math.sin(t),-a*math.sin(t)+b*math.cos(t)
def bent(p0,dr,ln,bd): return lambda s:p0+dr*s*ln+bd*s*s
def fingers(p,n,r,sz=1.,k=5):
    """san ho mem 'ngon tay nguoi chet' (Alcyonium) - dac trung fjord Na Uy"""
    o=[]; n,a,b=frame(n,r)
    for i in range(k):
        t=i*2*pi/k+r.uniform(-.4,.4); q=0 if i==0 else r.uniform(.5,1.1); d=a*math.cos(t)+b*math.sin(t); ln=sz*r.uniform(.035,.10)*(1.15 if i==0 else .85); dr=unit(n+d*q*.75+A([0,0,.25])); bd=unit(d+r.normal(0,.5,3))*ln*.22; R=sz*r.uniform(.010,.016)
        o.append(Part('finger',bent(p+d*q*.021*sz-n*.012,dr,ln,bd),[(0,R*.85,R*.85),(.70,R*1.12,R*1.12),(.92,R*.8,R*.8),(1,R*.1,R*.1)],circ(5),ref=b+.01,d=(9,9),tile='finger',size=(.13,.10)))
    return o
def anemone(p,n,r,sz=1.):
    """hai quy (Metridium): than + vanh mieng loe"""
    n,a,b=frame(n,r)
    return [Part('anem',bent(p-n*.008,n,sz*.10,a*sz*.03),[(0,.036*sz,.036*sz),(.7,.024*sz,.024*sz),(.86,.050*sz,.046*sz),(1.02,.062*sz,.056*sz),(1.10,.040*sz,.044*sz),(1.02,.003,.003)],circ(8),ref=b,d=(9,9),tile='anem',size=(.16,.12))]
def tuft(p,n,r,sz=1.,k=8):
    """bui thuy tuc ngan: cac soi nhon 3 canh"""
    o=[]; n,a,b=frame(n,r)
    for i in range(k):
        d=unit(n*r.uniform(.6,1.2)+a*r.normal(0,.6)+b*r.normal(0,.6)); ln=sz*r.uniform(.018,.055)
        o.append(Part('tuft',bent(p+(a*r.normal()+b*r.normal())*.012*sz-d*.006,d,ln,r.normal(0,.3,3)*ln),[(0,.0042*sz,.0042*sz),(1,.0004,.0004)],circ(3),ref=b+.01,d=(9,9),tile='tuft',size=(.06,.03)))
    return o
def lump(p,n,r,sz=1.):
    """cum hau/bot bien det"""
    n,a,b=frame(n,r); w,l,h=sz*r.uniform(.05,.09),sz*r.uniform(.04,.07),sz*r.uniform(.02,.04)
    return [Part('iron',bent(p-n*.01,n,h,0*n),[(0,w,l),(.7,w*.75,l*.8),(1,w*.08,l*.08)],circ(7),ref=b,d=(9,9),tile='lump',size=(.11,.34))]
def seed(parts,N,r,zmin=.12,pick=lambda P,n:1.):
    """diem ngau nhien tren be mat, uu tien mat tren"""
    w=A([p.L*p.W for p in parts]); w/=w.sum(); o=[]
    while len(o)<N:
        p=parts[r.choice(len(parts),p=w)]; u,v=A([[r.uniform(.02,.98)]]),A([[r.random()]]); P=p.P(u,v); n=p.N(u,v); P=(P+n*p.lo(P)[...,None])[0,0]; n=n[0,0]
        if P[2]>zmin and r.random()<np.clip((n[2]*.6+.45)*1.2,.05,1)*pick(P,n): o.append((P.astype(float),n.astype(float)))
    return o
def growth(src,r,nf,na,nt,nl,zmin=.25,pick=lambda P,n:1.,blades=4):
    g=[]
    for P,n in seed(src,nf,r,zmin,pick): g+=fingers(P,n,r,r.uniform(.75,1.3),int(r.integers(5,9)))
    for P,n in seed(src,na,r,zmin,pick): g+=anemone(P,n,r,r.uniform(.6,1.05))
    for P,n in seed(src,nt,r,zmin): g+=tuft(P,n,r,r.uniform(.7,1.3),blades)
    for P,n in seed(src,nl,r,zmin): g+=lump(P,n,r,r.uniform(.6,1.2))
    return g

# ---------------------------------------------------------------- mo neo
def rot(ax,t):
    c,s=math.cos(t),math.sin(t); return {'x':A([[1,0,0],[0,c,-s],[0,s,c]]),'y':A([[c,0,s],[0,1,0],[-s,0,c]]),'z':A([[c,-s,0],[s,c,0],[0,0,1]])}[ax]
def links(r,start,N=18):
    """xich mat co chot ngang: thanh ~50 mm, mat 300x180, buoc 197"""
    ch=[]; p=start.copy(); Pp=[p.copy()]
    for i in range(400): s=i*.01; hd=-pi/2+.95*math.sin(s*1.55+.1)*min(1,s*2)+.35*math.sin(s*4.1); p=p+.01*A([math.cos(hd),math.sin(hd),0]); Pp.append(p.copy())
    pz=lambda s:Pp[int(np.clip(s/.01,0,400))]; th=np.linspace(0,2*pi,181); e=lambda q,k:np.sign(q)*np.abs(q)**k; ov=np.stack([.126*e(np.cos(th),.86),.066*e(np.sin(th),.80),0*th],1); ar=np.r_[0,np.cumsum(np.linalg.norm(np.diff(ov,axis=0),axis=1))]; T=ar[-1]; pth=lambda s:A([np.interp(s%T,ar,ov[:,k]) for k in range(3)])
    for i in range(N):
        s=i*.197; c=pz(s).copy(); tg=unit(pz(s+.1)-pz(max(0,s-.1))); roll=(pi/4 if i%2 else -pi/4)+r.normal(0,.16); c[2]=.072-.055*ss(-.2,.8,math.sin(i*.62+.6))+r.normal(0,.004)+(.05 if i==0 else 0)
        sd=unit(np.cross([0,0,1],tg)); X=unit(tg+A([0,0,.18 if i==0 else r.normal(0,.03)])); Y=sd*math.cos(roll)+np.cross(X,sd)*math.sin(roll); R=np.stack([X,Y,np.cross(X,Y)],1); wr=r.uniform(.0225,.026); M=(R,c)
        ch.append(Part('iron',pth,[(0,wr,wr*.92),(T*.25,wr*1.03,wr*1.03),(T*.5,wr,wr*.92),(T*.75,wr*1.03,wr*1.03),(T,wr,wr*.92)],circ(6),closed=True,d=(T/11.9,T/6),n1=3,M=M,amp=.45,tag='link'))
        ch.append(Part('iron',lambda s:A([0,s,0]),[(-.055,.030,.024),(-.02,.017,.016),(.02,.017,.016),(.055,.030,.024)],circ(4),d=(.2,.2),n1=3,M=M,amp=.3,tag='stud'))
    return ch
def anchor():
    """khung rieng: than neo theo +X (dinh cong x=0 -> dau vong), hai tay trong mat XZ, ngang neo theo Y"""
    r=np.random.default_rng(7); RR=1.25; R=rot('z',-pi/2)@rot('y',math.radians(8.5))@rot('x',math.radians(-16)); t0=A([0,1.5,.55]); M=(R,t0); big=[]
    big.append(Part('iron',lambda s:A([s,0,0]),[(-.06,.070,.10),(.25,.070,.112),(.9,.060,.096),(1.0,.060,.096),(1.02,.080,.116),(1.12,.080,.116),(1.14,.058,.092),(2.45,.048,.070),(2.56,.076,.098),(2.82,.076,.098),(2.90,.050,.078),(3.02,.045,.064),(3.05,.02,.03)],rrect(.17),d=(.13,.9),M=M))
    fa=lambda s:A([RR-RR*math.cos(s/RR)-.10*math.exp(-(s/RR/.16)**2),0,RR*math.sin(s/RR)]); am=math.radians(66)*RR
    big.append(Part('iron',fa,[(-1.0,.050,.062),(-.35,.070,.092),(0,.088,.135),(.35,.070,.092),(.85,.052,.066),(am-.1,.045,.048),(am,.036,.030),(am+.10,.012,.010)],rrect(.24),ref=(0,1,0),d=(.11,.42),M=M))
    def palm(s): q=RR-.085+.03*math.sin((s-.74)*5); return A([RR-q*math.cos(s/RR),0,q*math.sin(s/RR)])                              # luoi neo hinh xeng o mat trong tay neo
    big.append(Part('iron',palm,[(.74,.05,.008),(.76,.15,.018),(.84,.25,.022),(.95,.275,.022),(1.07,.235,.020),(1.20,.15,.018),(1.31,.065,.015),(1.37,.012,.008)],rrect(.25,2),ref=(0,1,0),d=(.10,.3),M=M))
    def st(s):                                                         # ngang neo sat, mot dau be vuong
        b=1.02
        if s<b: return A([2.69,s,0])
        t=min((s-b)/.16,pi/2); return A([2.69-.16*(1-math.cos(t))-max(0,s-b-.16*pi/2),b+.16*math.sin(t),0])
    ball=lambda c,q,a,b:[(c-q*math.cos(t),max(q*math.sin(t),.004),max(q*math.sin(t),.004)) for t in np.linspace(a,b,6)]
    big.append(Part('iron',st,ball(-1.32,.088,0,2.55)+[(-.9,.046,.046),(-.17,.056,.056),(-.165,.085,.085),(-.12,.085,.085),(-.115,.06,.06),(.14,.06,.06),(.9,.048,.048),(1.02,.046,.046),(1.27,.044,.044)]+ball(1.42,.082,.6,pi),circ(10),ref=(.02,.01,1),d=(.17,.6),n1=5,M=M))
    Rr=.17; cr=A([2.93+Rr*.86,0,-.02]); rt=rot('x',.35)@rot('y',.35); big.append(Part('iron',lambda s:cr+rt@A([Rr*math.cos(s/Rr),Rr*math.sin(s/Rr),0]),[(0,.034,.034),(2*pi*Rr,.034,.034)],circ(7),ref=rt@A([0,0,1.]),closed=True,d=(.068,.2),n1=3,M=M))
    ch=links(r,R@(cr+A([.20,0,0]))+t0); hi=lambda P,n:.15+.9*(P[2]>.55); gr=growth(big[:4],r,9,0,20,20,.12,hi,7)
    for P,n in seed(big[:2],14,r,.3,lambda P,n:float(np.linalg.norm(P-t0)<.33)): gr+=lump(P,n,r,r.uniform(.9,1.5))                    # cum hau bam o chan tay neo
    for P,n in seed([p for p in ch if p.tag=='link'],9,r,.07): gr+=tuft(P,n,r,.8,5)
    return big+ch+gr

# ---------------------------------------------------------------- ong thep (truc = Blender Y; +Z glTF = -Y)
AX=.25; RP=.30
def pax(s): return A([0,-s,AX])                                       # s = z glTF
def flange(z0):
    o=[Part('iron',pax,[(z0-.13,RP-.004,RP-.004),(z0-.065,RP+.030,RP+.030),(z0-.06,.415,.415),(z0-.004,.415,.415),(z0,.405,.405),(z0,RP-.022,RP-.022)],circ(28),d=(.4,.4),n1=12,amp=.35)]
    for k in range(12):
        t=(k+.5)*pi/6; c=A([.36*math.cos(t),0,AX+.36*math.sin(t)]); o.append(Part('iron',lambda s,c=c:c-A([0,s,0]),[(z0-.10,.004,.004),(z0-.098,.027,.027),(z0-.055,.027,.027)],circ(5),d=(1,1),tile='bolt',size=(.07,.16),amp=.2))
    return o
def collar(z0,L=1.1,R=.445):
    """vong de be tong 8 canh + 2 dai sat + tai bu long"""
    t=np.arange(16)*pi/8+pi/16
    o=[Part('conc',pax,[(z0-L/2,RP-.02,RP-.02),(z0-L/2+.01,R-.05,R-.05),(z0-L/2+.05,R,R)]+[(z0+L/2-.05,R,R),(z0+L/2-.01,R-.05,R-.05),(z0+L/2,RP-.02,RP-.02)],('p',np.stack([np.cos(t),np.sin(t)],1),0),d=(.4,.6),amp=1.1)]
    for zz in(z0-.145,z0+.295):
        o.append(Part('iron',pax,[(zz-.035,R-.02,R-.02),(zz-.033,R+.003,R+.003),(zz+.033,R+.003,R+.003),(zz+.035,R-.02,R-.02)],circ(16,pi/16),d=(1,1),n1=8,amp=.5,tag='band'))
        for sd in(1,-1): o.append(Part('iron',lambda s,sd=sd,zz=zz:A([sd*(R+.02),-zz,AX+s]),[(-.05,.01,.01),(-.048,.045,.03),(.048,.045,.03),(.05,.01,.01)],rrect(.25,0),ref=(0,1,0),d=(1,1),tile='lug',size=(.11,.15),amp=.2,tag='band'))
    return o
def pipe():
    r=np.random.default_rng(3); z=[-3,-2.97]+list(np.linspace(-2.6,2.6,11))+[2.97,3.]; sh=Part('iron',pax,[(a,RP,RP) for a in z],circ(18),d=(.55,1.55),n1=12,tag='pipe'); big=[sh.sub(0,.5),sh.sub(.5,1)]; q=RP-.022
    inn=Part('pipein',pax,[(-3,RP,RP),(-3.0,q,q),(-1.5,q,q),(1.5,q,q),(3,q,q)],circ(18),d=(3,3),n1=12,dens=.38,flip=True,amp=0)
    weld=Part('iron',pax,[(-1.918,RP-.003,RP-.003),(-1.9,RP+.010,RP+.010),(-1.882,RP-.003,RP-.003)],circ(18),d=(1,1),n1=6,amp=.3,tag='weld',dens=.8)
    return big+[inn]+flange(3.)+collar(0)+[weld]+growth(big,r,2,0,5,6)
def broken():
    """mep rach rang cua + 3 vet xe sau; vo ngoai va trong dung chung bien dang"""
    r=np.random.default_rng(11); n=44; th=np.sort((np.arange(n)+r.uniform(-.3,.3,n))/n); th-=th[0]; g=lambda c,w:np.exp(-((th-c)/w)**2); ze=2.-np.where(np.arange(n)%2,1,0)*r.uniform(.03,.24,n)-g(.17,.055)*1.05-g(.62,.07)*.45-g(.40,.03)*.35
    bend=.11*np.sin(th*2*pi*2+1)+.07*np.sin(th*2*pi*5+.3)+r.normal(0,.02,n); tt=np.r_[th-1,th,th+1]; E=lambda v,a:np.interp(v,tt,np.tile(a,3))
    def ev(off):
        def f(u,v):
            s=-2.+(E(v,ze)+2.)*u; k=np.clip((s-.95)/1.05,0,1)**1.8; q=RP+off+E(v,bend)*k-.05*np.exp(-((s-.9)/.5)**2)*np.clip(np.cos((v-.28)*2*pi),0,1); t=2*pi*v; return np.stack([np.cos(t)*q,-s,AX+np.sin(t)*q*(1-.06*k)],-1)
        return f
    fo,fi=ev(0),ev(-.02); co=list(th)+[th[0]+1]; co1=co[::4]; pf=[(-2,RP,RP),(2,RP,RP)]
    mk=lambda k,f,rows,**kw:Part(k,pax,pf,circ(6),ev=f,rows=(rows,rows),size=(3.7,1.89),**kw)
    sh=mk('iron',fo,[0,.01,.14,.28,.42,.55,.66,.76,.85,.93,1.]); inn=mk('pipein',fi,[0,.3,.55,.7,.82,.92,1.],flip=True,dens=.55)
    rim=lambda at:lambda u,v:fo(np.full_like(v,at),v)*(1-u[...,None])+fi(np.full_like(v,at),v)*u[...,None]
    rs=[Part('iron',pax,pf,circ(6),ev=rim(q),rows=([0,1],[0,1]),size=(.022,3. if q else 1.9),flip=not q,amp=0,dens=.6) for q in(0.,1.)]
    for x in[sh,inn]+rs: x.cols=(co,co1)
    big=[sh.sub(0,.28),sh.sub(.28,1)]
    plate=Part('iron',lambda s:A([.50+.05*math.sin(s*7),-1.55-s*.9,.035+.06*math.sin(s*5+.5)]),[(0,.09,.008),(.02,.16,.010),(.22,.19,.010),(.25,.11,.010),(.42,.14,.010),(.46,.04,.007)],rrect(.1,1),ref=(.25,.1,1),d=(.1,1),amp=.9)     # manh thep rach roi
    plug=Part('pipein',pax,[(-1.3,RP-.018,RP-.018),(-1.25,.15,.15),(-1.28,.004,.004)],circ(12),d=(1,1),dens=.4,amp=0)               # bun lap long ong: nhin vao luon toi
    return big+[inn,plug]+rs+collar(-.88,1.0)+[plate]+growth(big,r,4,0,6,6)

# ---------------------------------------------------------------- den + day
def lamp():
    o=[]; ax=lambda s:A([0,0,-s]); w4=circ(4,pi/4)
    o.append(Part('wire',lambda s:A([.017*math.cos(s/.017),0,-.012+.021*math.sin(s/.017)]),[(0,.0042,.0042),(2*pi*.017,.0042,.0042)],circ(5),ref=(0,1,0),closed=True,d=(.0107,1)))
    o.append(Part('paint',ax,[(.028,.002,.002),(.029,.012,.012),(.050,.012,.012),(.052,.019,.019),(.072,.019,.019),(.080,.026,.026),(.098,.046,.046),(.118,.052,.052),(.120,.059,.059),(.134,.059,.059),(.136,.045,.045),(.139,.030,.030)],circ(14),d=(.1,1)))
    o.append(Part('wire',ax,[(.296,.030,.030),(.298,.041,.041),(.312,.041,.041),(.320,.026,.026),(.322,.002,.002)],circ(10),d=(.1,1)))
    z=[.127,.145,.20,.255,.288,.306]; rr=[.056,.064,.067,.064,.052,.036]
    for k in range(6): t=k*pi/3+.26; d=A([math.cos(t),math.sin(t),0]); o.append(Part('wire',lambda s,d=d:d*np.interp(s,z,rr)-A([0,0,s]),[(a,.0031,.0031) for a in z],w4,ref=(-d[1],d[0],.01),d=(.1,1),tile='w1',size=(.19,.02)))
    for zz,q in((.172,.0668),(.245,.0655)): o.append(Part('wire',lambda s,zz=zz,q=q:A([q*math.cos(s/q),q*math.sin(s/q),-zz]),[(0,.0029,.0029),(2*pi*q,.0029,.0029)],w4,closed=True,d=(2*pi*q/18*1.001,1),tile='w2',size=(.42,.02)))
    L=group('lamp',o,512,ground=False,lod=False,q=(82,84,76),dist=.05)[0]; g=Part('paint',ax,[(.134,.036,.036),(.150,.041,.041),(.20,.0425,.0425),(.25,.041,.041),(.278,.034,.034),(.292,.020,.020),(.297,.002,.002)],circ(12),d=(.1,1)); return glass(g,L)
def glass(g,L):
    """bong kinh: vat lieu rieng lamp_glass, emissiveFactor = #ffc45a x anh xam (long den nong giua, tao bam hai dau)"""
    W=128; mt=D.materials.new('lamp_glass'); mt.use_nodes=True; V,f,uv=g.mesh(0,(0,0,W,W),W); gl=obj('glass',V,f,uv,mt); jj,ii=np.mgrid[0:W,0:W]; u=(ii+.5)/W; v=(jj+.5)/W; P=g.P(u,v)
    e=(.34+.66*np.exp(-((u-.42)/.20)**2))*(.92+.08*np.cos(v*2*pi*24)); al=ss(.1,.7,fbm(P,45,4,5)+.9*(np.abs(u-.5)*2)**3-.15); e=e*(1-.62*al)*(1-.25*ss(.3,.6,fbm(P,160,2,8))); f1=TMP+'glass_em.webp'; Image.fromarray((np.clip(e,0,1)[...,None]*np.ones(3)*255).astype('uint8')).save(f1,quality=84)
    nt=mt.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeTexImage'); t.image=D.images.load(f1); mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(*[((x/255+.055)/1.055)**2.4 for x in(255,196,90)],1); nt.links.new(t.outputs[0],mx.inputs[6]); nt.links.new(mx.outputs[2],b.inputs['Emission Color'])
    for k,x in(('Emission Strength',1.),('Base Color',(.42,.30,.12,1)),('Roughness',.28),('Metallic',0.)): b.inputs[k].default_value=x
    mt.use_backface_culling=True; sel(gl,L); bpy.ops.object.join(); return L
def buoy():
    """phao nhua luoi keo: giu day den dung thang, goc toa do o dinh day, hai tai xo day tren duoi"""
    ax=lambda s:A([0,0,s]); q=.112; t=np.linspace(-1.42,1.42,15); body=[(q+q*math.sin(x)*.94,q*math.cos(x),q*math.cos(x)) for x in t]
    seam=[(q-.007,q+.0005,q+.0005),(q-.004,q+.004,q+.004),(q+.004,q+.004,q+.004),(q+.007,q+.0005,q+.0005)]
    o=[Part('paint',ax,body,circ(20),d=(.05,1)),Part('paint',ax,seam,circ(20),d=(1,1))]
    for z in(.004,2*q-.004): o.append(Part('paint',lambda s,z=z:A([.022*math.cos(s/.022),0,z+.022*math.sin(s/.022)]),[(0,.008,.011),(2*pi*.022,.008,.011)],circ(6),ref=(0,1,0),closed=True,d=(.0138,1)))
    return group('buoy',o,256,ground=False,lod=False,q=(82,84,76),dist=.08)[0]
def rope():
    """3 tao, 10 vong xoan/m; texture va hinh lap theo Y"""
    W,H=128,1024; R=.015; r=np.random.default_rng(5); jj,ii=np.mgrid[0:H,0:W]; u=(ii+.5)/W; y=1-(jj+.5)/H; P=np.stack([np.cos(2*pi*u)*R,np.sin(2*pi*u)*R,y],-1); k=ss(.75,1,y); per=lambda f,o,s:fbm(P,f,o,s)*(1-k)+fbm(P-A([0,0,1]),f,o,s)*k
    s=(u*3+y*30)%1.; st=np.sqrt(np.clip(1-(2*s-1)**2,0,1)); ya=np.abs(np.sin(pi*(u*15-y*60))); fz=per(260,3,3); al=ss(-.3,.4,per(13,4,7)+.45*fz); h=st*.0042+.0007*ya*st+.0017*al*fz+.0006*al; gy,gx=np.gradient(np.pad(h,1,'wrap')); gx,gy=gx[1:-1,1:-1]/(2*pi*R/W),gy[1:-1,1:-1]*H; n=unit(np.stack([-gx,gy,np.ones_like(gx)],-1)); O=np.ones((H,W,3),F)
    c=mix(O*col(168,140,72),col(122,100,56),ss(-.5,.5,per(30,3,11)))*(.35+.65*ss(0,.7,st))[...,None]*(.86+.2*ya)[...,None]; c=mix(c,O*col(88,84,48)*(.8+.35*fz)[...,None],al*.85); mt=D.materials.new('rope'); mt.use_nodes=True; save(mt,'rope',c,n*.5+.5,np.stack([.35+.65*ss(0,.75,st),.72+.25*al,0*al],-1),(78,80,70))
    V=[];f=[];uv=[]; K=6; m=16; bump=r.uniform(-.0012,.0032,(m,K))*(r.random((m,K))>.35)                # got rong bam lam vien day xu xi; hang dau = hang cuoi
    for i in range(m+1):
        for j in range(K): t=2*pi*j/K; q=R*1.04+bump[i%m,j]; V.append((math.cos(t)*q+.0022*math.sin(4*pi*i/m),math.sin(t)*q+.0018*math.sin(6*pi*i/m),i/m))
    for i in range(m):
        for j in range(K): a,b=i*K+j,i*K+(j+1)%K; f.append([a,b,b+K,a+K]); uv+=[(j/K,i/m),((j+1)/K,i/m),((j+1)/K,(i+1)/m),(j/K,(i+1)/m)]
    return obj('rope',V,f,uv,mt)

# ---------------------------------------------------------------- xuat, kiem tra
def check():
    b=open(OUT,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); bn=b[28+n:]; print('FILE',round(len(b)/1e6,3),'MB | ext',J.get('extensionsUsed'))
    for nd in J['nodes']:
        M=J['meshes'][nd['mesh']]; tr=0; lo=A([9.]*3); hi=-lo; att=set()
        for p in M['primitives']: tr+=J['accessors'][p['indices']]['count']//3; a=J['accessors'][p['attributes']['POSITION']]; lo=np.minimum(lo,a['min']); hi=np.maximum(hi,a['max']); att|=set(p['attributes'])
        print(f"  {nd['name']:12} tris {tr:5} min {np.round(lo,2).tolist()} max {np.round(hi,2).tolist()} mat {[J['materials'][p['material']]['name'] for p in M['primitives']]} {sorted(att)}",{k:v for k,v in nd.items() if k not in('name','mesh')})
    for i in J['images']: v=J['bufferViews'][i['bufferView']]; d=bn[v.get('byteOffset',0):][:v['byteLength']]; print('  anh',i['name'],i['mimeType'],Image.open(io.BytesIO(d)).size,len(d)//1024,'KB')
    for m in J['materials']: print('  vat lieu',m['name'],{k:m[k] for k in m if k in('doubleSided','alphaMode','emissiveFactor','emissiveTexture')})
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs=group('anchor',anchor(),1024,keep1=lambda p:not(p.tile or p.tag=='stud'))+group('pipe',pipe(),1024,keep1=lambda p:not(p.tile or p.tag in('band','weld')))+group('pipe_broken',broken(),1024,lod=False)+[lamp(),rope(),buoy()]
    sel(*obs); bpy.ops.export_scene.gltf(filepath=OUT,use_selection=True,export_format='GLB',export_image_format='AUTO',export_apply=False,export_yup=True,export_animations=False,export_vertex_color='NONE',export_tangents=False); check()

# ---------------------------------------------------------------- xem thu: den lan gan may anh, nen xanh toi
def stage():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=OUT); S=C.scene; S.render.engine='CYCLES'; S.cycles.samples=24; S.cycles.use_denoising=True; S.render.threads_mode='FIXED'; S.render.threads=2; S.render.resolution_x,S.render.resolution_y=960,600; S.view_settings.view_transform='AgX'; S.cycles.max_bounces=3
    w=D.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.006,.034,.040,1)
    k=260; g=np.stack(np.meshgrid(np.linspace(-9,9,k),np.linspace(-9,9,k),indexing='ij'),-1).reshape(-1,2); P=np.c_[g,0*g[:,0]]; V=np.c_[g,.035*fbm(P,.9,3,3)+.012*fbm(P,4,3,5)]; f=[[i*k+j,(i+1)*k+j,(i+1)*k+j+1,i*k+j+1] for i in range(k-1) for j in range(k-1)]
    mt=D.materials.new('san'); mt.use_nodes=True; nt=mt.node_tree; L=nt.links.new; b=nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=1; t=nt.nodes.new('ShaderNodeTexImage'); t.image=D.images.load(TEX+'sand_color.webp'); mx=nt.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; mx.inputs[7].default_value=(.30,.34,.33,1); L(t.outputs[0],mx.inputs[6]); L(mx.outputs[2],b.inputs['Base Color'])
    t2=nt.nodes.new('ShaderNodeTexImage'); t2.image=D.images.load(TEX+'sand_normal.webp'); t2.image.colorspace_settings.name='Non-Color'; nm=nt.nodes.new('ShaderNodeNormalMap'); L(t2.outputs[0],nm.inputs[1]); L(nm.outputs[0],b.inputs['Normal']); return obj('san',V,f,[tuple(V[i][:2]*.6) for q in f for i in q],mt)
def shot(name,show,loc,tgt,lens=30,pw=260,lo=(.55,.1,.35),ground=True,place={}):
    """lo: vi tri den so voi may anh (phai, lui, len)"""
    from mathutils import Vector
    stage().hide_render=not ground; S=C.scene
    for o in list(D.objects):
        if o.name not in show and o.name!='san': o.hide_render=True
    for nm,ls in place.items():
        o=D.objects[nm]; o.hide_render=True
        for l in ls: q=o.copy(); q.location=l; S.collection.objects.link(q); q.hide_render=False
    aim=lambda a,b:(Vector(b)-Vector(a)).to_track_quat('-Z','Y').to_euler(); c=D.objects.new('cam',D.cameras.new('cam')); S.collection.objects.link(c); S.camera=c; c.data.lens=lens; c.data.clip_start=.01; c.location=loc; c.rotation_euler=aim(loc,tgt); p=Vector(loc)+c.rotation_euler.to_matrix()@Vector((lo[0],lo[2],lo[1]))
    l=D.objects.new('den',D.lights.new('den','SPOT')); d=l.data; d.energy=pw; d.spot_size=math.radians(62); d.spot_blend=.8; d.shadow_soft_size=.03; d.color=(1,.95,.86); l.location=p; l.rotation_euler=aim(p,tgt); S.collection.objects.link(l)
    S.render.image_settings.file_format='JPEG'; S.render.image_settings.quality=86; S.render.filepath=PRE+'props_'+name+'.jpg'; bpy.ops.render.render(write_still=True)
NEAR=(.3,.05,.2); ROW=[(0,0,0),(0,-6,0),(0,6,0)]
SH={'anchor':(['anchor'],(2.7,-1.0,1.25),(.0,.40,.62),24,700),'anchor_back':(['anchor'],(-2.1,.0,1.0),(0,.75,.5),25,420),'anchor_close':(['anchor'],(1.15,.25,1.1),(.0,1.0,.75),28,120,NEAR),'chain':(['anchor'],(1.75,-3.0,.75),(.55,-2.75,.02),28,110,NEAR),
 'pipe':(['pipe'],(2.2,1.5,1.15),(0,-.7,.25),24,650,(.55,.1,.35),True,{'pipe':ROW}),'flange':(['pipe'],(1.1,-3.9,.75),(.1,-2.9,.28),30,160,NEAR),'broken':(['pipe_broken'],(1.25,-3.3,.85),(.05,-1.35,.28),28,420,(.45,.05,.25)),'broken_in':(['pipe_broken'],(.35,-3.1,.5),(0,-1.4,.25),30,170,NEAR),
 'lamp':(['lamp'],(.55,-.62,-.05),(0,0,-.17),50,14,(.25,0,.15),False,{'rope':[(-.02,.02,-.6),(-.02,.02,.4)]}),'buoy':(['buoy'],(.5,-.5,.25),(0,0,.1),50,14,(.25,0,.15),False),'rope':(['rope'],(.16,-.20,.56),(0,0,.5),40,2.2,(.15,0,.1),False),'anchor_side':(['anchor'],(3.1,1.3,1.0),(0,.55,.55),24,650),'lod_anchor':(['anchor_lod1'],(2.7,-1.0,1.25),(.0,.40,.62),24,700),'lod_pipe':(['pipe_lod1'],(2.2,1.5,1.15),(0,-.7,.25),24,650)}
if __name__=='__main__':
    a=sys.argv[1:]
    if a[:1]==['preview']: [shot(n,*SH[n]) for n in a[1:] or SH]
    elif a[:1]==['check']: check()
    else: build()
