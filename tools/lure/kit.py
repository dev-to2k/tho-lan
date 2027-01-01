"""Bo do nghe: hinh khoi bang truong khoang cach (SDF) -> luoi nhe (Blender decimate + Smart UV) -> nuong thang tu SDF trong khong gian UV.
Don vi lam viec: cm, Y len. Xuat ra met."""
import os; os.environ.setdefault('OMP_NUM_THREADS','2')
import numpy as np, bpy, bmesh
from scipy import ndimage as ndi
from bakelib import *
OUT=os.environ.get('SANHO_OUT',os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','out'))
A=np.asarray
def nz(v): return v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
def smin(a,b,k): h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k/4
def smax(a,b,k): return -smin(-a,-b,k)
def ell(p,c,r):
    q=p-A(c,float); r=A(r,float); k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/r**2,axis=-1)+1e-9; return k0*(k0-1)/k1
def cap(p,a,b,ra,rb):
    a=A(a,float);ab=A(b,float)-a; t=np.clip(((p-a)@ab)/(ab@ab),0,1); return np.linalg.norm(p-a-t[...,None]*ab,axis=-1)-(ra+(rb-ra)*t),t
def chain(p,pts,rad,k=.2):
    """chuoi nang noi nhau; tra ve d va t 0..1 doc truc"""
    pts=A(pts,float); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]; L/=L[-1]; d=None
    for i in range(len(pts)-1):
        e,t=cap(p,pts[i],pts[i+1],rad[i],rad[i+1]); tt=L[i]+(L[i+1]-L[i])*t
        if d is None: d,T,best=e,tt,e
        else: T=np.where(e<best,tt,T); best=np.minimum(best,e); d=smin(d,e,k)
    return d,T
def grad(f,p,e=.02):
    k=A([[1,-1,-1],[-1,-1,1],[-1,1,-1],[1,1,1]],float); return nz(sum(f(p+e*q)[...,None]*q for q in k))
def chunk(f,p,n=400000):
    s=p.shape[:-1]; q=p.reshape(-1,3); return np.concatenate([f(q[i:i+n]) for i in range(0,len(q),n)]).reshape(s)
def mc(f,lo,hi,h):
    from skimage.measure import marching_cubes
    ax=[np.arange(l,u+h,h) for l,u in zip(lo,hi)]; G=np.stack(np.meshgrid(*ax,indexing='ij'),-1); V,F,_,_=marching_cubes(chunk(f,G),0,spacing=(h,)*3)
    V=V+A(lo); n=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); g=grad(f,V[F].mean(1)); 
    if (n*g).sum()<0: F=F[:,::-1]
    return V,F
# ---- Blender
def obj(V,F,name='o'):
    m=bpy.data.meshes.new(name); m.from_pydata(V.tolist(),[],F.tolist()); m.update(); o=bpy.data.objects.new(name,m); bpy.context.scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; return o
def decimate(o,tris,imp=None):
    n=sum(len(p.vertices)-2 for p in o.data.polygons)
    if n<=tris: return
    m=o.modifiers.new('d','DECIMATE'); m.ratio=tris/n; m.use_collapse_triangulate=True
    if imp is not None:
        g=o.vertex_groups.get('w') or o.vertex_groups.new(name='w'); w=imp(A([v.co[:] for v in o.data.vertices])); [g.add([i],float(x),'REPLACE') for i,x in enumerate(w)]; m.vertex_group='w'; m.vertex_group_factor=1.; m.invert_vertex_group=False
    o.data.update(); bpy.ops.object.modifier_apply(modifier='d')
def islands_keep(V,F,minf=60):
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    e=np.r_[F[:,:2],F[:,1:]]; _,l=connected_components(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(len(V),)*2)); c=np.bincount(l[F[:,0]]); return F[c[l[F[:,0]]]>=minf]
def unwrap(o,ang=66,margin=.008):
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=np.radians(ang),island_margin=margin,area_weight=.3)
    bpy.ops.uv.pack_islands(margin=margin,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
def extract(o):
    me=o.data; me.calc_loop_triangles(); V=A([v.co[:] for v in me.vertices]); T=A([t.loops[:] for t in me.loop_triangles]); lv=A([l.vertex_index for l in me.loops]); uv=A([d.uv[:] for d in me.uv_layers[0].data])
    k=np.c_[lv,np.round(uv*1e5).astype(int)]; u,i,inv=np.unique(k,axis=0,return_index=True,return_inverse=True); F=inv.ravel()[T]; weld=lv[i]; P=V[weld]; UV=uv[i]
    n=np.zeros_like(V); fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); [np.add.at(n,weld[F[:,j]],fn) for j in range(3)]; return P,nz(n)[weld],UV,F
def sdf_ao(f,p,n,dirs=14,dist=2.5,seed=1,floor=None):
    """bong ke: ban tia ngan trong SDF"""
    r=np.random.default_rng(seed).normal(size=(dirs,3)); r=nz(r); a=0
    for d in r:
        w=nz(d+n*1.02); o=1.
        for s in (.12,.3,.65,1.3,2.5):
            s=s*dist/2.5; q=p+w*s; e=f(q)
            if floor is not None: e=np.minimum(e,q[...,1]-floor)
            o=np.minimum(o,np.clip(.5+1.6*e/s,0,1))
        a=a+o
    return a/dirs
def bake(f,detail,shade,P,N,UV,F,w,h,aodist=2.5,floor=-.3,ncl=1):
    fid,bar=raster(UV,F,w,h); m=fid>=0; gu,gv=frames(P,UV,F); q=interp(P,F,fid,bar)[m].astype(float); nl=nz(interp(N,F,fid,bar)[m]).astype(float)
    for i in range(10): q-=nl*(f(q)*.8)[:,None]
    n=grad(f,q,.03); h0=detail(q,n); t=nz(np.cross(n,A([.31,.2,.93]))); b=np.cross(n,t); e=.012
    n2=nz(n-((detail(q+t*e,n)-h0)/e)[:,None]*t-((detail(q+b*e,n)-h0)/e)[:,None]*b)
    yy,xx=np.nonzero(m); sub=(yy%3==0)&(xx%3==0); G=np.zeros(m.shape); sm=np.zeros(m.shape,bool); sm[yy[sub],xx[sub]]=True; G[sm]=sdf_ao(f,q[sub],n[sub],dist=aodist,floor=floor); ao=ndi.gaussian_filter(fill(G,sm),1.2)[m]; c,ro,ao=shade(q,n,h0,ao)
    Z=lambda a,d: (lambda o:(o.__setitem__(m,a),fill(o,m))[1])(np.full(m.shape+((d,) if d else ()),0.))
    Nl=np.zeros(m.shape+(3,));Nh=Nl.copy();Nl[m]=nl;Nh[m]=n2; tn=height_normal(np.zeros(m.shape),fid,gu,gv,Nl,Nh,w,h)
    return dict(col=Z(c,3),n=tn,ao=Z(ao,0),r=Z(ro,0),a=np.ones(m.shape),cov=m.mean())
def piece(name,*a,**k):
    # nho dem theo noi dung ma: chi nuong lai mon vua sua
    import inspect,hashlib,pickle
    fr=inspect.currentframe().f_back; key=hashlib.md5((inspect.getsource(fr.f_code)+inspect.getsource(fr.f_back.f_code)[:60000]+repr(sorted((x,repr(y)) for x,y in fr.f_locals.items() if isinstance(y,(int,float,str,list,tuple)) and '<' not in repr(y)))+inspect.getsource(bake)+inspect.getsource(piece_)).encode()).hexdigest()[:12]; fn=f'{OUT}/../cache/{name}_{key}.pkl'
    if os.path.exists(fn): return pickle.load(open(fn,'rb'))
    r=piece_(name,*a,**k); os.makedirs(os.path.dirname(fn),exist_ok=True); pickle.dump(r,open(fn,'wb')); return r
def given(name,lods,f,detail,shade,w,h,**k):
    return piece(name,f,detail,shade,None,None,lods,0,w,h,**k)
def piece_(name,f,detail,shade,lo,hi,res,tris,w,h,lod1=.3,imp=None,**k):
    if lo is None:
        t=bake(f,detail,shade,*res[0][:4],w,h,**k); print(name,[len(x[3]) for x in res],'phu',round(t['cov'],2),flush=True); return res,t
    V,T=mc(f,lo,hi,res); T=islands_keep(V,T); o=obj(V,T,name); decimate(o,tris,imp); unwrap(o); P,N,UV,F=extract(o); t=bake(f,detail,shade,P,N,UV,F,w,h,**k); print(name,len(F),'phu',round(t['cov'],2),flush=True)
    decimate(o,int(len(F)*lod1),imp); P1,_,U1,F1=extract(o)
    from scipy.spatial import cKDTree; N1=N[cKDTree(P).query(P1)[1]]
    wt=np.ones((len(P),3)); return [(P,N,UV,F,wt),(P1,N1,U1,F1,np.ones((len(P1),3)))],t
# ---- luoi dung tay
class Mesh:
    def __init__(s): s.a=[[] for _ in range(5)]; s.n=0
    def add(s,P,N,UV,F,C=(1,1,1)):
        P=A(P,float); F=A(F,int); N=vn(P,F) if N is None else N
        for l,x in zip(s.a,(P,N,A(UV,float),F+s.n,np.broadcast_to(A(C,float),(len(P),3)))): l.append(x)
        s.n+=len(P)
    def get(s): return tuple(np.concatenate(x) for x in s.a)
def vn(P,F):
    _,w=np.unique(np.round(P*1e4).astype(int),axis=0,return_inverse=True); return vnormals(P,F,w.ravel())
def gridf(m,n): a=(np.arange(m-1)[:,None]*n+np.arange(n-1)).ravel(); return np.r_[np.c_[a,a+1,a+n+1],np.c_[a,a+n+1,a+n]]
def rot(d,x,ang): d=nz(A(d,float)); x=A(x,float); return x*np.cos(ang)+np.cross(d,x)*np.sin(ang)+d*(x@d)*(1-np.cos(ang))
def vertex_ao(P,N,F,rays=48,dist=4,floor=-.2,bias=.03,back=False):
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    V=P.tolist();T=F.tolist();b=len(V);R=60;V+=[[-R,floor,-R],[R,floor,-R],[R,floor,R],[-R,floor,R]];T+=[[b,b+2,b+1],[b,b+3,b+2]]; t=BVHTree.FromPolygons(V,T); d=nz(np.random.default_rng(1).normal(size=(rays,3))); ao=np.zeros(len(P))
    for i,(p,n) in enumerate(zip(P,N)):
        o=Vector(p+n*bias); s=0
        for q in nz(d+n*1.02): h=t.ray_cast(o,Vector(q),dist); s+=1 if h[0] is None else h[3]/dist
        ao[i]=s/rays
    return ao
def hnormal(H,mu,mv,k=1):
    """H cm, mu/mv: cm moi texel; hang 0 o tren"""
    gx=np.gradient(H,axis=1)/mu; gy=-np.gradient(H,axis=0)/mv; return nz(np.stack([-gx*k,-gy*k,np.ones_like(H)],-1))
def strokes(S,w,h):
    """S: (ax,ay,bx,by,ra,rb,tag) px -> do sau H(px, mai vom), alpha, tag, ti le vi tri ngang"""
    H=np.zeros((h,w)); al=H.copy(); tag=np.zeros((h,w)); K=np.full((h,w),-1e3); rad=np.ones((h,w))
    for ax,ay,bx,by,ra,rb,tg in S:
        m=max(ra,rb)+3; x0,x1=int(max(0,min(ax,bx)-m)),int(min(w,max(ax,bx)+m+1)); y0,y1=int(max(0,min(ay,by)-m)),int(min(h,max(ay,by)+m+1))
        if x1<=x0 or y1<=y0: continue
        Y,X=np.mgrid[y0:y1,x0:x1]+.5; dx,dy=bx-ax,by-ay; t=np.clip(((X-ax)*dx+(Y-ay)*dy)/(dx*dx+dy*dy+1e-9),0,1); r=ra+(rb-ra)*t; s=r-np.hypot(X-ax-t*dx,Y-ay-t*dy); sl=(slice(y0,y1),slice(x0,x1))
        u=s>K[sl]; K[sl]=np.where(u,s,K[sl]); tag[sl]=np.where(u,tg,tag[sl]); rad[sl]=np.where(u,r,rad[sl]); al[sl]=np.maximum(al[sl],np.clip(.5+s,0,1))
    k=np.clip(K/rad,0,1); return rad*np.sqrt(np.clip(1-(1-k)**2,0,1)),al,tag,k
def spread(x,al): return fill(x,al>.5)
# ---- tam anh chung + xuat
class Atlas:
    def __init__(s,S): s.S=S; s.c=np.full((S,S,3),.3); s.n=np.zeros((S,S,3)); s.n[...,2]=1; s.ao=np.ones((S,S)); s.r=np.full((S,S),.8); s.a=np.ones((S,S))
    def put(s,t,x,y):
        h,w=t['ao'].shape; sl=(slice(y,y+h),slice(x,x+w)); s.c[sl]=t['col']; s.n[sl]=t['n']; s.ao[sl]=t['ao']; s.r[sl]=t['r']; s.a[sl]=t['a']; return (x,y,w,h)
    def uv(s,UV,R,pad=0): x,y,w,h=R; u=A(UV); return np.c_[(x+pad+u[:,0]*(w-2*pad))/s.S,1-(y+pad+(1-u[:,1])*(h-2*pad))/s.S]
    def images(s,q=(84,86,80),orm=None):
        from PIL import Image
        c=Image.fromarray((np.concatenate([srgb(s.c),s.a[...,None]],-1)*255+.5).astype('u1')); b=io.BytesIO(); c.save(b,'WEBP',quality=q[0],method=6,exact=True,alpha_quality=92)
        o=img(np.stack([np.clip(s.ao,.35,1),s.r,s.ao*0],-1)); o=o.resize((orm,orm),Image.LANCZOS) if orm else o; n=img(s.n*.5+.5); return b.getvalue(),webp(n,q[1]),webp(o,q[2])
def export(path,atlas,items,mats,orm=None,q=(84,86,80)):
    """items: (ten, lod, [(luoi, mat), ...])"""
    g=GLB('studio tho-lan, vat-bam'); ti=[g.tex(b) for b in atlas.images(q,orm)]; g.j['samplers'][0].update(wrapS=33071,wrapT=33071); g.j['materials']=[]
    for n,mask,dbl in mats:
        m=dict(name=n,pbrMetallicRoughness=dict(baseColorTexture=dict(index=ti[0]),metallicRoughnessTexture=dict(index=ti[2]),metallicFactor=0,roughnessFactor=1),normalTexture=dict(index=ti[1]),occlusionTexture=dict(index=ti[2]))
        if mask: m.update(alphaMode='MASK',alphaCutoff=.5)
        if dbl: m['doubleSided']=True
        g.j['materials'].append(m)
    for nm,lod,prims in items:
        pr=[]
        for (P,N,UV,F,C),mat in prims:
            a=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1); F=F[a>1e-7]; u=np.unique(F); re=np.zeros(len(P),int); re[u]=np.arange(len(u)); P,N,UV,C,F=P[u],nz(N[u]),UV[u],C[u],re[F]
            d=g.prim(P*.01,N,UV,F,mat); d['attributes']['COLOR_0']=g.acc((np.clip(np.c_[C,np.ones(len(C))],0,1)*255+.5).astype(np.uint8),'VEC4',34962,norm=True); pr.append(d)
        g.j['meshes'].append(dict(name=f'{nm}_LOD{lod}',primitives=pr)); g.j['nodes'].append(dict(mesh=len(g.j['meshes'])-1,name=f'{nm}_LOD{lod}')); g.j['scenes'][0]['nodes'].append(len(g.j['nodes'])-1)
        Pa=np.concatenate([p[0][0] for p in prims]); print(f"{nm}_LOD{lod}: {sum(len(p[0][3]) for p in prims)} tam giac, {np.ptp(Pa,0).round(1).tolist()} cm, day y={Pa[:,1].min():.1f}",flush=True)
    os.makedirs(os.path.dirname(path),exist_ok=True); g.save(path); print(path,os.path.getsize(path)//1024,'KB')
    im=img(srgb(atlas.c*atlas.a[...,None])); im.resize((1024,1024)).save(path[:-4]+'_anh.jpg'); img(atlas.n*.5+.5).resize((1024,1024)).save(path[:-4]+'_normal.jpg')
