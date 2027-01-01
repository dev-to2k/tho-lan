"""Khoi hang: SDF trong luoi voxel -> luoi day. Truc: x ngang, y len, z ra truoc. Goc = giua cua hang, mat cat y=0."""
import numpy as np, sys, time
from numba import njit, prange
from nz import *
from rocks import *
rng=np.random.default_rng(SEED); CAVX=OX if ROCK=='hang2' else 0.
PL=[]; BB=[]
for k,b in enumerate(B):
    c=np.array(b[:3]);r=np.array(b[3:6]);a,tx,tz=b[6:]
    Ry=np.array([[np.cos(a),0,np.sin(a)],[0,1,0],[-np.sin(a),0,np.cos(a)]])
    Rz=np.array([[np.cos(tx),-np.sin(tx),0],[np.sin(tx),np.cos(tx),0],[0,0,1]]);Rx=np.array([[1,0,0],[0,np.cos(tz),-np.sin(tz)],[0,np.sin(tz),np.cos(tz)]])
    R=Rz@Rx@Ry; BB.append(np.r_[c,r,R.T.ravel()])
    n=[]; 
    while len(n)<13:
        v=rng.normal(size=3);v/=np.linalg.norm(v)
        if all(v@w<.80 for w in n): n.append(v)
    PL.append(np.c_[np.array(n),rng.uniform(.70,.92,13)])
BB=np.array(BB);PL=np.array(PL)
@njit(fastmath=True,cache=True)
def blocks(x,y,z,BB,PL):
    out=9.
    for k in range(len(BB)):
        b=BB[k];dx=x-b[0];dy=y-b[1];dz=z-b[2]
        m=min(b[3],b[4],b[5])
        if dx*dx+dy*dy+dz*dz>(max(b[3],b[4],b[5])*1.25+.3)**2: continue
        u=(b[6]*dx+b[7]*dy+b[8]*dz)/b[3];v=(b[9]*dx+b[10]*dy+b[11]*dz)/b[4];w=(b[12]*dx+b[13]*dy+b[14]*dz)/b[5]
        # sieu elip: mat phang hon elip
        q=(u**4+v**4+w**4)**.25
        d=q-1.
        for p in range(PL.shape[1]):
            n=PL[k,p]; d=smax(d,(n[0]*u+n[1]*v+n[2]*w)-n[3],.10)
        # do lai ve met (gan dung)
        g=np.sqrt((u/b[3])**2+(v/b[4])**2+(w/b[5])**2)/(np.sqrt(u*u+v*v+w*w)+1e-6)
        d=d/max(g,1/ (max(b[3],b[4],b[5])))
        out=smin(out,d,.05)
    return out
@njit(fastmath=True,cache=True)
def cavity(x,y,z):
    """long hang: am = rong. Cua rong 1,0 cao 0,5, sau 0,9, hep dan, hoi vet ve trai."""
    t=min(max(-z/.92,-.4),1.)
    n=fbm(x*3.2,z*2.2,7.7,2,400); n2=fbm(x*1.5+3,z*1.6,1.7,2,410)
    cx=-.02-.06*t+.10*n2; hw=.435*(1-.22*max(t,0)**2)+.08*max(-t,0.)+.07*fbm(y*5,z*3,np.sign(x)*3.3,2,420)
    top=.465-.07*max(t,0)+.085*n+.05*(x+.1)+.16*max(-t,0)
    u=(x-cx)/hw; v=(y+.12)/(top+.12)
    r=(abs(u)**3.6+abs(v)**4.2)**(1/3.9)
    d=(r-1)*min(hw,top)*.9
    d=smax(d,-z-.90,.18)
    return d
@njit(fastmath=True,cache=True)
def field(x,y,z,BB,PL,CV,ox):
    # be cong khong gian
    wx=.055*fbm(x*2.3,y*2.3,z*2.3,3,10)+.016*fbm(x*9,y*9,z*9,2,20)
    wy=.045*fbm(x*2.3,y*2.3,z*2.3,3,30)+.014*fbm(x*9,y*9,z*9,2,40)
    wz=.055*fbm(x*2.3,y*2.3,z*2.3,3,50)+.016*fbm(x*9,y*9,z*9,2,60)
    X=x+wx;Y=y+wy;Z=z+wz
    d=blocks(X,Y,Z,BB,PL)
    c=cavity(x-ox+.7*wx,y+.7*wy,z+.7*wz)
    for q in range(len(CV)):   # ham ech khoet vao than
        u=(X-CV[q,0])/CV[q,3];v=(Y-CV[q,1])/CV[q,4];w=(Z-CV[q,2])/CV[q,5]
        d=smax(d,-(np.sqrt(u*u+v*v+w*w)-1)*min(CV[q,3],CV[q,4],CV[q,5]),.04)
    if len(CV)>0: d-=.11*ss(.24,-.16,y+.10*fbm(x*3,z*3,2.2,2,430))   # chan loe de chon cat
    far=min(abs(d),abs(c))>.28
    if far and not(d<0 and c<0): return smax(d,-c,.06)
    d=smax(d,-c,.045)
    # --- tho lop nam ngang: cac lop cung nho ra, lop mem bi an lom
    s=(Y+.10*X-.07*Z+.02*fbm(x*3,y*3,z*3,2,70))/.088
    L=np.floor(s);f=s-L;li=int(L)
    jut=h3(li,0,0,5)*(1-ss(.72,1.,f))+h3(li+1,0,0,5)*ss(.72,1.,f)
    ins=ss(.05,-.15,z)*ss(.62,.5,abs(x-ox))*ss(.62,.5,y)
    region=(1-.8*ins)*(.12+.88*ss(-.1,.35,fbm(x*1.7,y*1.7,z*1.7,2,80)))
    d+=region*((.5-jut)*.050+.022*np.exp(-((f-.86)/.085)**2))
    # --- khoi nut go: o voronoi lech nhau + khe nut
    d-=ins*.05*fbm(x*5,y*6,z*5,2,98)
    q1=.35*fbm(x*6,y*6,z*6,2,97); a,b,i=wor(X*3.1+q1,Y*4.2+q1,Z*3.1-q1,100)
    d+=(1-.75*ins)*((i-.5)*.036+.026*np.exp(-((b-a)/.05)**2)*ss(.0,.35,fbm(x*3,y*3,z*3,2,90)))
    # --- hoc xoi: ba co
    m=ss(-.25,.30,fbm(x*2.6,y*2.6,z*2.6,3,110))
    a,b,i=wor(X*7.5,Y*9.5,Z*7.5,120); d+=m*.056*ss(.55,.05,a)*ss(.25,.6,i)
    m2=ss(-.2,.25,fbm(x*5,y*5,z*5,3,130))
    a,b,i=wor(x*17+wx*30,y*20+wy*30,z*17+wz*30,140); d+=(.25+.75*m2)*.029*ss(.58,.08,a)*ss(.15,.5,i)
    # mo san ho: u nho len
    a,b,i=wor(x*11+wx*20,y*11+wy*20,z*11+wz*20,150); d-=(1-m)*.020*ss(.55,.15,a)*ss(.5,.8,i)
    a,b,i=wor(x*38,y*42,z*38,160); d+=(.3+.7*m2)*.0085*ss(.55,.1,a)*ss(.2,.5,i)
    r=fbm(x*16,y*18,z*16,4,170); d+=.016*(abs(r)*2-.5)
    d+=.006*fbm(x*55,y*55,z*55,2,180)
    return d
@njit(parallel=True,fastmath=True,cache=True)
def grid(nx,ny,nz,lo,h,BB,PL,CV,ox):
    G=np.empty((nx,ny,nz),np.float32)
    for i in prange(nx):
        for j in range(ny):
            for k in range(nz): G[i,j,k]=field(lo[0]+i*h,lo[1]+j*h,lo[2]+k*h,BB,PL,CV,ox)
    return G
def build(h):
    n=np.ceil((HI-LO)/h).astype(int)+1
    return grid(*n,LO,h,BB,PL,CV,CAVX)
def clean(G):
    from scipy import ndimage as ndi
    G[0]=G[-1]=G[:,-1]=G[:,:,0]=G[:,:,-1]=np.maximum(G[0].max(),.01)
    G[:,0]=.01   # day dong tam, se cat bo sau
    lab,n=ndi.label(G<0); c=np.bincount(lab.ravel());c[0]=0;keep=lab==c.argmax()
    G[(G<0)&~keep]=.003
    # lap bong bong kin trong da
    lab,n=ndi.label(G>=0); c=np.bincount(lab.ravel()); c[0]=0; out=lab==c.argmax(); G[(G>=0)&~out]=-.003
    return G
@njit(parallel=True,fastmath=True,cache=True)
def encrust(G,S,gx,gy,gz,lo,h,ox):
    """lop song phu: hai mien cam o tran/vach trong (mat 1), san ho vo hong tim o mep va suon khuat (mat 2)"""
    nx,ny,nz=G.shape; M=np.zeros((2,nx,ny,nz),np.float32); O=G.copy()
    for i in prange(1,nx-1):
        for j in range(1,ny-1):
            for k in range(1,nz-1):
                g=G[i,j,k]
                if g>.05 or g<-.03: continue
                x=lo[0]+i*h;y=lo[1]+j*h;z=lo[2]+k*h
                if y<-.02: continue
                l=np.sqrt(gx[i,j,k]**2+gy[i,j,k]**2+gz[i,j,k]**2)+1e-9; ny_=gy[i,j,k]/l; nz_=gz[i,j,k]/l
                inside=ss(.12,-.10,z)*ss(.62,.50,abs(x-ox))*ss(.68,.55,y)
                under=ss(.05,-.45,ny_)
                # hai mien
                a=fbm(x*5.5,y*5.5,z*5.5,3,300)+.5*fbm(x*1.9,y*1.9,z*1.9,2,310)
                w=ss(.02,.16,a+.24*under+.12*inside-.40)*max(under,.8*inside)*ss(.02,.12,y)
                f1,f2,idv=wor(x*26,y*26,z*26,320)
                t=w*(.006+.013*np.sqrt(max(1-f1*f1*1.3,0.)))
                # lo thoat nuoc tren dinh thuy
                if idv>.55: t-=w*.012*ss(.22,.10,f1)
                t=max(t,0.)
                # san ho vo: mang mong, mep gon
                b=fbm(x*4.2,y*4.2,z*4.2,3,330)+.35*fbm(x*14,y*14,z*14,2,340)
                side=ss(.75,.15,ny_)
                c=ss(-.02,.05,b+.14*side+.16*inside+.10*ss(-.25,.1,z)-.27)*(1-ss(.1,.5,w))
                e=b-np.floor(b*9)/9
                t2=c*(.0035+.004*ss(.06,.11,e)+.003*fbm(x*30,y*30,z*30,2,350))
                M[0,i,j,k]=w;M[1,i,j,k]=c
                O[i,j,k]=g-max(t,t2,0.)*ss(.05,.02,abs(g))
    return O,M
@njit(parallel=True,fastmath=True,cache=True)
def lump(X,Y,Z,R,s):
    o=np.empty(X.shape,np.float32)
    for i in prange(X.shape[0]):
        for j in range(X.shape[1]):
            for k in range(X.shape[2]):
                x,y,z=X[i,j,k]/R,Y[i,j,k]/R,Z[i,j,k]/R
                a,b,c=wor(x*1.5+s,y*1.5,z*1.5,int(s)+900); o[i,j,k]=.20*(1-a*1.4)+.22*fbm(x*1.3+s,y*1.3,z*1.3,2,910)
    return o
def opening(G,h,r):
    """got bo manh mong nhon hon 2r (da that khong co la dao), giu khoi day"""
    from scipy.ndimage import distance_transform_edt as edt
    e=edt(G<0).astype('f')*h>r; d=edt(~e).astype('f')*h-r
    return np.maximum(G,d-.0015)
def domes(G,S,g,h,MD):
    """cum san ho khoi (Porites) got ghe bam tren mat da"""
    r=np.random.default_rng(5)
    idx=np.argwhere((np.abs(G)<h*.6)); P=idx*h+LO; N=np.stack([a[tuple(idx.T)] for a in g],-1); N/=np.linalg.norm(N,axis=-1,keepdims=True)+1e-9
    ok=(N[:,1]>.15)&(P[:,1]>.08)&~((np.abs(P[:,0]-CAVX)<(.55 if ROCK[:4]=='hang' else 0))&(P[:,1]<.72)); P=P[ok];N=N[ok]
    wt=np.exp(-np.linalg.norm(P-C0,axis=1)/.6); wt/=wt.sum(); got=[]
    for q in r.choice(len(P),900,replace=False,p=wt):
        R=r.choice([.022,.032,.045,.062,.085],p=[.3,.3,.22,.12,.06])
        if all(np.linalg.norm(P[q]-c)>(R+R2)*.85 for c,R2 in got): got.append((P[q],R))
        else: continue
        c=P[q]-N[q]*R*.25; lo=np.maximum(((c-R*1.7-LO)/h).astype(int),0); hi=np.minimum(((c+R*1.7-LO)/h).astype(int)+1,G.shape)
        sl=tuple(slice(a,b) for a,b in zip(lo,hi)); X=np.stack(np.meshgrid(*[np.arange(a,b)*h+L for a,b,L in zip(lo,hi,LO)],indexing='ij'),-1)-c
        up=X@N[q]; d=(np.sqrt((X**2).sum(-1)+.9*up**2)-R*(1+lump(X[...,0],X[...,1],X[...,2],R,float(q%97))))*.85
        k=.012; H=np.clip(k-np.abs(d-G[sl]),0,None)/k; MD[sl]=np.maximum(MD[sl],np.clip((G[sl]-d)/.006+.5,0,1)*(.45+.55*r.random())); G[sl]=np.minimum(d,G[sl])-H*H*k*.25
        if len(got)>=NDOME: break
    print('cum san ho',len(got)); return G
if __name__=='__main__':
    from scipy import ndimage as ndi
    h=float(sys.argv[1]) if len(sys.argv)>1 else .01
    from skimage.measure import marching_cubes
    t=time.time();G=clean(build(h));print(G.shape,time.time()-t)
    G=opening(clean(G),h,.017)
    S=ndi.gaussian_filter(np.clip(G,-.06,.06),.022/h); g=[a.astype('f') for a in np.gradient(S)]
    MD=np.zeros_like(G); G=domes(G,S,g,h,MD); G,M=encrust(G,S,*g,LO,h,CAVX); G=clean(G); np.save(DIR+'/M.npy',np.stack([M[0],M[1],MD]).astype(np.float16)); print(time.time()-t)
    np.save(DIR+'/G.npy',G); P,F,_,_=marching_cubes(G,0.); P=P*h+LO
    np.savez(DIR+'/hi.npz',P=P.astype('f'),F=F.astype('i'),h=h); print(len(F),P.min(0),P.max(0),time.time()-t)
