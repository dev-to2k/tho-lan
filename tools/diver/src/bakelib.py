"""Shared helpers: 3D noise, UV-space rasteriser/baker, minimal GLB writer."""
import numpy as np, json, struct, io
from PIL import Image
from scipy import ndimage as ndi

def _h(ix,iy,iz,s):
    n=(ix.astype(np.int64)*374761393+iy.astype(np.int64)*668265263+iz.astype(np.int64)*2147483647+s*1274126177)&0xffffffff
    n=((n^(n>>13))*1274126177)&0xffffffff; n=((n^(n>>16))*2246822519)&0xffffffff
    return ((n^(n>>13))&0xffffff)/0xffffff
def noise(p,s=0):
    i=np.floor(p); f=p-i; i=i.astype(np.int64); u=f*f*f*(f*(f*6-15)+10); r=0
    for a in(0,1):
        for b in(0,1):
            for c in(0,1):
                w=(u[...,0] if a else 1-u[...,0])*(u[...,1] if b else 1-u[...,1])*(u[...,2] if c else 1-u[...,2])
                r=r+w*_h(i[...,0]+a,i[...,1]+b,i[...,2]+c,s)
    return r
def fbm(p,o=4,s=0,g=.5):
    r=0;a=1;t=0
    for k in range(o): r=r+a*noise(p*2**k+k*17.3,s+k); t+=a; a*=g
    return r/t
def worley(p,s=0):
    i=np.floor(p); f1=np.full(p.shape[:-1],9.);f2=f1.copy(); idv=np.zeros(p.shape[:-1])
    for a in(-1,0,1):
        for b in(-1,0,1):
            for c in(-1,0,1):
                j=i+np.array([a,b,c]); ji=j.astype(np.int64)
                q=np.stack([_h(ji[...,0],ji[...,1],ji[...,2],s+k) for k in(1,2,3)],-1)+j
                d=np.linalg.norm(q-p,axis=-1); idn=_h(ji[...,0],ji[...,1],ji[...,2],s+7)
                m=d<f1; f2=np.where(m,f1,np.minimum(f2,d)); f1=np.where(m,d,f1); idv=np.where(m,idn,idv)
    return f1,f2,idv
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def lin(h): c=np.array([int(h[i:i+2],16)/255 for i in(0,2,4)]); return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def mix(a,b,t):
    t=np.asarray(t)
    if np.ndim(a)>t.ndim or np.ndim(b)>t.ndim or (t.ndim and np.ndim(a)==1 and np.ndim(b)==1): t=t[...,None]
    return a*(1-t)+b*t

def raster(uv,F,W,H):
    """uv: (V,2) v-up. returns face index image (-1 empty) and barycentrics, row 0 = top (v=1)."""
    fid=np.full((H,W),-1,np.int32); bar=np.zeros((H,W,3),np.float32)
    px=np.stack([uv[:,0]*W-.5,(1-uv[:,1])*H-.5],-1)
    for k,(a,b,c) in enumerate(F):
        A,B,C=px[a],px[b],px[c]; lo=np.floor(np.minimum(np.minimum(A,B),C)).astype(int); hi=np.ceil(np.maximum(np.maximum(A,B),C)).astype(int)
        x0,y0=max(lo[0],0),max(lo[1],0); x1,y1=min(hi[0],W-1),min(hi[1],H-1)
        if x1<x0 or y1<y0: continue
        X,Y=np.meshgrid(np.arange(x0,x1+1),np.arange(y0,y1+1)); d=(B[0]-A[0])*(C[1]-A[1])-(C[0]-A[0])*(B[1]-A[1])
        if abs(d)<1e-12: continue
        v=((X-A[0])*(C[1]-A[1])-(C[0]-A[0])*(Y-A[1]))/d; w=((B[0]-A[0])*(Y-A[1])-(X-A[0])*(B[1]-A[1]))/d; u=1-v-w
        m=(u>=-1e-6)&(v>=-1e-6)&(w>=-1e-6); fid[Y[m],X[m]]=k; bar[Y[m],X[m]]=np.stack([u[m],v[m],w[m]],-1)
    return fid,bar
def interp(A,F,fid,bar):
    f=np.maximum(fid,0); return np.einsum('hwk,hwkc->hwc',bar,A[F[f]].astype(np.float32))
def frames(P,uv,F):
    """per-face gradients of u and v (cotangent frame, same as three.js perturbNormal2Arb)"""
    e1=P[F[:,1]]-P[F[:,0]]; e2=P[F[:,2]]-P[F[:,0]]; d1=uv[F[:,1]]-uv[F[:,0]]; d2=uv[F[:,2]]-uv[F[:,0]]
    n=np.cross(e1,e2); a2=(n**2).sum(-1,keepdims=True)+1e-20
    g1=np.cross(e2,n)/a2; g2=np.cross(n,e1)/a2
    return g1*d1[:,:1]+g2*d2[:,:1], g1*d1[:,1:]+g2*d2[:,1:]
def fill(img,mask,it=None):
    idx=ndi.distance_transform_edt(~mask,return_distances=False,return_indices=True); return img[idx[0],idx[1]]
def height_normal(H,fid,gu,gv,Nlow,Nhigh,W,Hh):
    """tangent-space normal for detail normal = Nhigh - surface gradient of height H (metres)"""
    mask=fid>=0; Hf=fill(H,mask); dx=np.gradient(Hf,axis=1)*W; dy=-np.gradient(Hf,axis=0)*Hh
    er=ndi.binary_erosion(mask,iterations=1,border_value=1); dx=np.where(er,dx,0); dy=np.where(er,dy,0)
    f=np.maximum(fid,0); T=gu[f];B=gv[f]; g=dx[...,None]*T+dy[...,None]*B
    gl=np.linalg.norm(g,axis=-1,keepdims=True); g=g/np.maximum(1,gl/1.6)
    n=Nhigh-g; n/=np.linalg.norm(n,axis=-1,keepdims=True)+1e-9
    N=Nlow/(np.linalg.norm(Nlow,axis=-1,keepdims=True)+1e-9)
    T=T-N*(T*N).sum(-1,keepdims=True); B=B-N*(B*N).sum(-1,keepdims=True)
    s=np.maximum(np.linalg.norm(T,axis=-1),np.linalg.norm(B,axis=-1))[...,None]+1e-12; T=T/s;B=B/s
    M=np.stack([T,B,N],-1); M[~mask]=np.eye(3); M=M+1e-7*np.eye(3); t=np.linalg.solve(M,n[...,None])[...,0]; t[...,2]=np.maximum(t[...,2],.15)
    t/=np.linalg.norm(t,axis=-1,keepdims=True); t[~mask]=(0,0,1); return fill(t,mask)
def img(a): return Image.fromarray(np.clip(a*255+.5,0,255).astype(np.uint8))
def webp(im,q):
    b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=6,exact=im.mode=='RGBA'); return b.getvalue()

class GLB:
    def __init__(s,gen='hands-work'):
        s.b=bytearray(); s.j=dict(asset=dict(version='2.0',generator=gen),scene=0,scenes=[dict(nodes=[])],nodes=[],meshes=[],accessors=[],bufferViews=[],buffers=[{}])
    def bv(s,d,t=None):
        while len(s.b)%4: s.b.append(0)
        v=dict(buffer=0,byteOffset=len(s.b),byteLength=len(d)); s.b+=d
        if t: v['target']=t
        s.j['bufferViews'].append(v); return len(s.j['bufferViews'])-1
    def acc(s,a,ty,t=None,mm=False,norm=False):
        ct={'f':5126,'H':5123,'I':5125,'B':5121}[a.dtype.char if a.dtype.char!='L' else 'I']
        d=dict(bufferView=s.bv(a.tobytes(),t),componentType=ct,count=len(a),type=ty)
        if norm: d['normalized']=True
        if mm:
            d['min']=np.atleast_1d(a.min(0)).tolist(); d['max']=np.atleast_1d(a.max(0)).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors'])-1
    def tex(s,data):
        j=s.j
        for e in('extensionsUsed','extensionsRequired'):
            j.setdefault(e,[])
            if 'EXT_texture_webp' not in j[e]: j[e].append('EXT_texture_webp')
        j.setdefault('images',[]).append(dict(mimeType='image/webp',bufferView=s.bv(data))); j.setdefault('samplers',[dict(magFilter=9729,minFilter=9987,wrapS=10497,wrapT=33071)])
        j.setdefault('textures',[]).append(dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=len(j['images'])-1)))); return len(j['textures'])-1
    def prim(s,P,N,UV,F,mat,**ex):
        uv=np.stack([UV[:,0],1-UV[:,1]],-1); V=34962
        at=dict(POSITION=s.acc(P.astype('f'),'VEC3',V,True),NORMAL=s.acc(N.astype('f'),'VEC3',V),TEXCOORD_0=s.acc(uv.astype('f'),'VEC2',V))
        if 'J' in ex: at['JOINTS_0']=s.acc(ex['J'].astype(np.uint8),'VEC4',V); at['WEIGHTS_0']=s.acc(ex['Wt'].astype('f'),'VEC4',V)
        return dict(attributes=at,indices=s.acc(F.reshape(-1).astype(np.uint16),'SCALAR',34963),material=mat)
    def save(s,path):
        while len(s.b)%4: s.b.append(0)
        s.j['buffers'][0]['byteLength']=len(s.b); j=json.dumps(s.j,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
        open(path,'wb').write(struct.pack('<III',0x46546C67,2,28+len(j)+len(s.b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(s.b),0x004E4942)+bytes(s.b))
def vnormals(P,F,weld=None):
    n=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); N=np.zeros_like(P); w=np.arange(len(P)) if weld is None else weld
    for k in range(3): np.add.at(N,w[F[:,k]],n)
    N=N[w]; return N/(np.linalg.norm(N,axis=-1,keepdims=True)+1e-12)
