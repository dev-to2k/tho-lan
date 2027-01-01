"""Nuong mau + normal + ORM truc tiep tu truong SDF day sang UV ban nhe, roi ghi GLB 3 muc LOD."""
import numpy as np, sys, subprocess, json, os, time
from numba import njit, prange
from scipy import ndimage as ndi
from PIL import Image
from nz import *; import bakelib as bl
from rocks import LO,DIR; A='/home/user/tho-lan/public/assets/textures/'
T0=time.time()
def tic(s): print(f'{time.time()-T0:6.1f}s',s,flush=True)
@njit(fastmath=True,cache=True)
def tri(G,x,y,z):
    nx,ny,nz=G.shape; x=min(max(x,0.),nx-1.001);y=min(max(y,0.),ny-1.001);z=min(max(z,0.),nz-1.001)
    i=int(x);j=int(y);k=int(z);x-=i;y-=j;z-=k
    a=G[i,j,k]*(1-z)+G[i,j,k+1]*z;b=G[i,j+1,k]*(1-z)+G[i,j+1,k+1]*z;c=G[i+1,j,k]*(1-z)+G[i+1,j,k+1]*z;d=G[i+1,j+1,k]*(1-z)+G[i+1,j+1,k+1]*z
    return (a*(1-y)+b*y)*(1-x)+(c*(1-y)+d*y)*x
@njit(fastmath=True,cache=True)
def grad(G,x,y,z):
    """dao ham B-spline bac 3: muot, khong lo bac thang voxel"""
    nx,ny,nz=G.shape; x=min(max(x,1.),nx-2.01);y=min(max(y,1.),ny-2.01);z=min(max(z,1.),nz-2.01)
    i=int(x);j=int(y);k=int(z);gx=gy=gz=0.
    f=np.array([x-i,y-j,z-k]); w=np.empty((3,4));d=np.empty((3,4))
    for q in range(3):
        t=f[q];w[q,0]=(1-t)**3/6;w[q,1]=(3*t**3-6*t*t+4)/6;w[q,2]=(-3*t**3+3*t*t+3*t+1)/6;w[q,3]=t**3/6
        d[q,0]=-(1-t)**2/2;d[q,1]=(3*t*t-4*t)/2;d[q,2]=(-3*t*t+2*t+1)/2;d[q,3]=t*t/2
    for a in range(4):
        for b in range(4):
            for c in range(4):
                g=G[i+a-1,j+b-1,k+c-1]; gx+=d[0,a]*w[1,b]*w[2,c]*g;gy+=w[0,a]*d[1,b]*w[2,c]*g;gz+=w[0,a]*w[1,b]*d[2,c]*g
    return gx,gy,gz
@njit(parallel=True,fastmath=True,cache=True)
def project(G,P,N,lo,h,R):
    """tim be mat day gan nhat doc phap tuyen ban nhe"""
    O=P.copy();M=np.zeros_like(P);miss=np.zeros(len(P),np.uint8)
    for i in prange(len(P)):
        p=(P[i]-lo)/h;n=N[i]/h;best=9.;n_=24
        pv=0.;pt=0.
        for q in range(-n_,n_+1):
            t=q*R/n_; v=tri(G,p[0]+n[0]*t,p[1]+n[1]*t,p[2]+n[2]*t)
            if q>-n_ and pv<0 and v>=0:
                a=pt+(t-pt)*(-pv)/(v-pv+1e-12)
                if abs(a)<abs(best): best=a
            pv=v;pt=t
        if best>8: miss[i]=1;best=0.
        p=p+n*best
        for _ in range(2): # chinh tinh
            v=tri(G,p[0],p[1],p[2]); g=grad(G,p[0],p[1],p[2]); l=g[0]**2+g[1]**2+g[2]**2+1e-9; s=v/l
            s=min(max(s,-.5/np.sqrt(l)),.5/np.sqrt(l)); p[0]-=g[0]*s;p[1]-=g[1]*s;p[2]-=g[2]*s
        g=grad(G,p[0],p[1],p[2]); l=np.sqrt(g[0]**2+g[1]**2+g[2]**2)+1e-9
        O[i]=p*h+lo; M[i,0]=g[0]/l;M[i,1]=g[1]/l;M[i,2]=g[2]/l
    return O,M,miss
@njit(parallel=True,fastmath=True,cache=True)
def sample(G,P,lo,h):
    o=np.empty(len(P),np.float32)
    for i in prange(len(P)): o[i]=tri(G,(P[i,0]-lo[0])/h,(P[i,1]-lo[1])/h,(P[i,2]-lo[2])/h)
    return o
@njit(parallel=True,fastmath=True,cache=True)
def aov(G,P,N,lo,h,D,L):
    """AO bang tia ban cau trong luoi SDF; tia xuong cat duoc tinh la sang 55%"""
    o=np.empty(len(P),np.float32);nd=len(D)
    for i in prange(len(P)):
        n=N[i];s=0.;w=0.
        for a in range(nd):
            d=D[a]; c=d[0]*n[0]+d[1]*n[1]+d[2]*n[2]
            if c<.05: continue
            w+=c; t=h*1.6; x,y,z=P[i,0]+n[0]*h*.8,P[i,1]+n[1]*h*.8,P[i,2]+n[2]*h*.8; v=1.
            while t<L:
                yy=y+d[1]*t
                if yy<0 and P[i,1]>0: v=.55;break
                g=tri(G,(x+d[0]*t-lo[0])/h,(yy-lo[1])/h,(z+d[2]*t-lo[2])/h)
                if g<0: v=(t/L)**1.3*.8;break
                t+=max(h*1.2,min(g*.8,.06)); 
            s+=c*v
        o[i]=s/w
    return o
@njit(parallel=True,fastmath=True,cache=True)
def height(P,N,MS,TH,tile,lod):
    """chieu cao chi tiet nho (met) + dao ham 3D"""
    O=np.empty((len(P),4),np.float32); e=.0009
    for i in prange(len(P)):
        v0=0.;gx=gy=gz=0.
        for a in range(4):
            x=P[i,0]+(e if a==1 else 0);y=P[i,1]+(e if a==2 else 0);z=P[i,2]+(e if a==3 else 0)
            v=hgt(x,y,z,N[i],MS[i],TH,tile)
            if a==0:v0=v
            elif a==1:gx=(v-v0)/e
            elif a==2:gy=(v-v0)/e
            else:gz=(v-v0)/e
        O[i,0]=v0;O[i,1]=gx;O[i,2]=gy;O[i,3]=gz
    return O
@njit(fastmath=True,cache=True)
def tx(T,u,v):
    n=T.shape[0];u=(u-np.floor(u))*n;v=(v-np.floor(v))*n;i=int(u);j=int(v);u-=i;v-=j;i%=n;j%=n;I=(i+1)%n;J=(j+1)%n
    return (T[j,i]*(1-u)+T[j,I]*u)*(1-v)+(T[J,i]*(1-u)+T[J,I]*u)*v
@njit(fastmath=True,cache=True)
def triw(n):
    a=abs(n[0])**4;b=abs(n[1])**4;c=abs(n[2])**4;s=a+b+c+1e-9;return a/s,b/s,c/s
@njit(fastmath=True,cache=True)
def hgt(x,y,z,n,m,TH,tile):
    a,b,c=triw(n); r=0.
    if a>.02:r+=a*tx(TH,z/tile,y/tile)
    if b>.02:r+=b*tx(TH,x/tile+.37,z/tile)
    if c>.02:r+=c*tx(TH,x/tile,y/tile+.61)
    sp,cr,dm,al=m[0],m[1],m[2],m[3]; rock=(1-sp)*(1-dm)
    o=rock*(1-.45*cr)*.010*r
    f1,f2,idv=wor(x*85,y*85,z*85,500); o-=rock*(1-al)*.0030*ss(.5,.12,f1)*ss(.45,.6,idv)
    o+=rock*.0016*fbm(x*150,y*150,z*150,2,510)
    # tao long: soi ngan chum nho
    if al>.02:
        q=.006*fbm(x*9,y*9,z*9,1,518); o+=al*rock*(.0030*abs(fbm((x+q)*210,(y)*120,(z+q)*210,2,520))+.0035*fbm(x*48,y*48,z*48,2,530))
    if cr>.02: o+=cr*(1-sp)*(.0010*fbm(x*190,y*190,z*190,2,540)+.0012*fbm(x*60,y*60,z*60,2,545))
    if dm>.02:
        f1,f2,idv=wor(x*210,y*210,z*210,550); o+=dm*(.0016*ss(.15,.6,f1)+.0010*fbm(x*40,y*40,z*40,2,555))
    if sp>.02:
        f1,f2,idv=wor(x*120,y*120,z*120,560); o+=sp*(-.0016*ss(.42,.1,f1)+.0008*fbm(x*260,y*260,z*260,1,565))
    return o
@njit(parallel=True,fastmath=True,cache=True)
def tcol(T,P,N,tile):
    o=np.empty((len(P),3),np.float32)
    for i in prange(len(P)):
        a,b,c=triw(N[i]);x,y,z=P[i]/tile
        for k in range(3): o[i,k]=a*tx(T[:,:,k],z,y)+b*tx(T[:,:,k],x+.37,z)+c*tx(T[:,:,k],x,y+.61)
    return o
@njit(parallel=True,fastmath=True,cache=True)
def nf(P,f,o,s):
    r=np.empty(len(P),np.float32)
    for i in prange(len(P)): r[i]=fbm(P[i,0]*f,P[i,1]*f,P[i,2]*f,o,s)
    return r
S=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
c_=lambda *a:np.array(a,np.float32)
def mixc(a,b,t): return a+(b-a)*t[:,None]
def main(W,out,src=DIR+'/low.npz'):
    d=np.load(src);P,F,uv,w=d['P'],d['F'],d['uv'],d['w']; G=np.load(DIR+'/G.npy');h=float(np.load(DIR+'/hi.npz')['h'])
    if os.environ.get('TIDE'): pass
    N=bl.vnormals(P,F,w); SS=W if W<=2048 else W
    fid,bar=bl.raster(uv,F,W,W); mask=fid>=0; tic('raster')
    gu,gv=bl.frames(P,uv,F)
    # tiep tuyen tung dinh (tach theo manh UV), ghi vao GLB de three.js dung dung khung nay
    ar=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1)[:,None]
    un=lambda a:a/(np.linalg.norm(a,axis=-1,keepdims=True)+1e-12)
    T=np.zeros_like(P);Bt=np.zeros_like(P)
    for k in range(3): np.add.at(T,F[:,k],un(gu)*ar);np.add.at(Bt,F[:,k],un(gv)*ar)
    T=un(T-N*(T*N).sum(1,keepdims=True)); sg=np.where((np.cross(N,T)*Bt).sum(1)>=0,1.,-1.)
    f=fid[mask];b=bar[mask];I=lambda A:np.einsum('nk,nkc->nc',b,A[F[f]])
    Pl=I(P).astype('f8');Nl=un(I(N)).astype('f8')
    Ph,Nh,miss=project(G,Pl,Nl,LO,h,.11); tic(f'chieu, truot {miss.mean():.4f}')
    lo_=~(np.isfinite(Ph).all(1)&np.isfinite(Nh).all(1)); print('diem hong',lo_.sum()); Nl[~np.isfinite(Nl).all(1)]=(0,1,0);Ph[lo_]=np.nan_to_num(Pl[lo_]);Nh[lo_]=Nl[lo_]
    far=((Nh*Nl).sum(1)<-.1)|(np.linalg.norm(Nh,axis=1)<.5); Nh[far]=Nl[far]
    M=np.load(DIR+'/M.npy').astype(np.float32); sp,cr,dm=[sample(M[k],Ph,LO,h) for k in range(3)]
    # do loi/lom nhieu co
    cv=[sample(ndi.gaussian_filter(G,s/h,truncate=3)-G,Ph,LO,h)/s for s in(.008,.022,.06)]; tic('do loi')
    D=np.random.default_rng(1).normal(size=(56,3));D=un(D); 
    q=(np.arange(56)+.5)/56;ph=np.pi*(1+5**.5)*np.arange(56);D=np.stack([np.cos(ph)*np.sqrt(1-(1-2*q)**2),1-2*q,np.sin(ph)*np.sqrt(1-(1-2*q)**2)],1)
    ao=aov(G,Ph,Nh,LO,h,D,.45); aoS=aov(G,Ph,Nh,LO,h,D,.07); tic('AO')
    up=Nh[:,1]; n1=nf(Ph,3.1,4,600);n2=nf(Ph,11,4,610);n3=nf(Ph,45,3,620);n4=nf(Ph,1.6,3,630)
    al=S(-.55,.15,up+.55*n1+.35*n2+.4*(ao-.55))*(1-sp)*(1-.55*cr)*S(-.02,.12,Ph[:,1])*S(.25,.5,ao)
    al*=(1-.75*S(.10,.30,cv[1]+.25*n3))   # dinh loi bi song mai, tro da
    MS=np.stack([sp,cr,dm,al],1).astype('f4')
    TH=np.asarray(Image.open(A+'reefrock_orh.webp').convert('RGB'))[...,2].astype('f4')/255; TH=ndi.gaussian_filter(TH,1.0,mode='wrap')
    H=height(Ph,Nh,MS,TH,.62,0); g=H[:,1:]; g-=Nh*(g*Nh).sum(1,keepdims=True); gl=np.linalg.norm(g,axis=1,keepdims=True); g/=np.maximum(1,gl/1.1); n=un(Nh-g); tic('chi tiet')
    # ----- mau (linear)
    col=np.asarray(Image.open(A+'reefrock_color.webp').convert('RGB')).astype('f4')/255; col=np.where(col<=.04045,col/12.92,((col+.055)/1.055)**2.4)
    t=tcol(col,Ph,Nh,.62); lum=t.mean(1); det=np.clip(lum/lum.mean(),.35,2.2)[:,None]**.75
    hue=t/(lum[:,None]+1e-4)
    base=mixc(c_(.37,.335,.265),c_(.48,.455,.39),S(-.1,.4,n2+n1*.5)); base=mixc(base,c_(.33,.31,.22),S(.0,.5,n4)); C=base*(.55+.45*hue)*det
    alg=mixc(c_(.36,.235,.085),c_(.27,.205,.08),S(-.3,.3,n2)); alg=mixc(alg,c_(.47,.36,.18),S(.05,.5,n3+.3*n1)); n5=nf(Ph,130,2,640); alg=alg*(1+.55*np.clip(n5,-.6,.6)+.35*np.clip(n3,-.6,.6))[:,None]; C=mixc(C,alg*det**.9,al*.86)
    pk=mixc(c_(.52,.25,.27),c_(.42,.20,.27),S(-.25,.3,n1+.5*n2)); pk=mixc(pk,c_(.64,.46,.43),S(.15,.5,n3+.4*n2)); C=mixc(C,pk*det**.5,cr*.74*(1-sp))
    dc=mixc(c_(.42,.31,.15),c_(.44,.29,.24),S(-.1,.2,n4)); f1=H[:,0]; dc=dc*(1+.25*n2[:,None]); C=mixc(C,dc,np.clip(dm*1.3,0,1)*(1-.5*al))
    so=mixc(c_(.60,.225,.05),c_(.42,.10,.05),S(-.05,.25,n1)); so=mixc(so,c_(.58,.38,.14),S(.05,.35,n4)); so=so*(.8+.35*S(-.3,.3,n2))[:,None]; C=mixc(C,so*det**.45,S(.15,.5,sp))
    # canh loi sang, khe toi
    e=np.clip(cv[0]*1.3+cv[1]*1.0+cv[2]*.4,-.6,.6); C=C*(1+.75*np.clip(e,0,1)[:,None]); C=C*(1-.75*np.clip(-e,0,.55)[:,None])
    hd=(H[:,0]-.0045)/.004; C=C*(1+.10*np.clip(hd,-1.5,1.5)[:,None]); C=C*(1-.22*(1-aoS)[:,None])
    # cat dong: cho bang, trung, sat day
    sd=S(.72,.93,up+.12*n2)*S(.10,-.12,cv[1]+.1*n3)*.55; sd=np.maximum(sd,S(.07,.0,Ph[:,1]+.035*n2)*.7)*(1-.8*sp); C=mixc(C,c_(.50,.43,.31)*(1+.2*n3[:,None]),sd)
    from rocks import ROCK
    if ROCK[:4]!='hang': C=mixc(C.mean(1)[:,None]*c_(1.06,1.,.90),C,np.full(len(C),.62,'f4'))*1.18   # sang va trung tinh: game se nhuom
    C=np.clip(C*.80,.03,.70)
    R=.90-.05*al+.04*n3-.10*dm-.16*sp*S(.2,.6,sp)-.07*cr+.04*(1-aoS); R=np.clip(R,.6,.97)
    AO=np.clip(ao**.85*(.55+.45*aoS)*1.22,.16,1); tic('mau')
    for q_,v_ in dict(ao=ao,aoS=aoS,up=up,n1=n1,H=H,cv0=cv[0],sp=sp,t=t,det=det,al=al).items():
        b_=~np.isfinite(v_); 
        if b_.any(): i_=np.argwhere(b_)[0][0]; print('NaN',q_,b_.sum(),Ph[i_],Nh[i_],Nl[i_],Pl[i_])
    print('albedo tb',C.mean(0),'AO tb',AO.mean(),'phan vi AO',np.percentile(AO,[2,20,50,80]))
    # khung tiep tuyen
    Ti=I(T);Bi=I(np.cross(N,T)*sg[:,None]);Mx=np.stack([Ti,Bi,Nl],-1)+1e-5*np.eye(3);hong=np.abs(np.linalg.det(Mx))<1e-3;Mx[hong]=np.eye(3);n[hong]=(0,0,1); tn=np.linalg.solve(Mx,n[...,None])[...,0]; tn[:,2]=np.maximum(tn[:,2],.12);tn=un(tn)
    def im(a,c=3):
        o=np.full((W,W,a.shape[-1]),np.nan,'f4');o[mask]=a;return bl.fill(o,np.isfinite(o).all(-1))
    nim=im(tn); cim=bl.srgb(im(C)); ao_i=ndi.gaussian_filter(im(AO[:,None])[...,0],.7); orm=np.stack([ao_i,im(R[:,None])[...,0],np.zeros((W,W))],-1)
    ims=[bl.img(cim),bl.img(nim*.5+.5),bl.img(orm)]
    for i,k in zip(ims,('mau','normal','orm')): i.save(f'{DIR}/{out}_{k}.png')
    np.savez(f'{DIR}/{out}_mesh.npz',P=P,N=N,uv=uv,F=F,T=np.c_[T,sg],w=w,n0=d['n0']); tic('xong '+out)
if __name__=='__main__': main(int(sys.argv[1]),sys.argv[2],DIR+'/'+sys.argv[3]+'.npz')
