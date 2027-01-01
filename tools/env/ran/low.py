"""Ban nhe + UV. Khong gian 'mat ca': gan cua hang duoc phong to -> nhieu tam giac va nhieu diem anh hon o cho nguoi choi nhin."""
import numpy as np, sys, subprocess, json, fast_simplification, xatlas
from scipy import ndimage as ndi
from skimage.measure import marching_cubes
from rocks import LO,DIR,OX,ROCK,CUT; C=np.array([OX,.35,.25]); R0=.75
def warp(P):
    if ROCK[:4]!='hang': return P-[OX,0,0]
    d=P-C;r=np.linalg.norm(d,axis=1,keepdims=True)+1e-9; return d/r*np.log1p(r/R0)*R0
def unwarp(Q):
    if ROCK[:4]!='hang': return Q+[OX,0,0]
    r=np.linalg.norm(Q,axis=1,keepdims=True)+1e-9; return C+Q/r*np.expm1(r/R0)*R0
def tidy(P,F):
    """bo mat suy bien, giu manh lon nhat"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    F=F[(F[:,0]!=F[:,1])&(F[:,1]!=F[:,2])&(F[:,0]!=F[:,2])]
    n,l=connected_components(coo_matrix((np.ones(len(F)*2),(np.r_[F[:,0],F[:,1]],np.r_[F[:,1],F[:,2]])),(len(P),len(P))),False)
    F=F[l[F[:,0]]==np.bincount(l[F[:,0]]).argmax()]; u,i=np.unique(F,return_inverse=True); return P[u],i.reshape(-1,3)
def smooth(P,F,it,k=.5):
    e=np.unique(np.sort(np.r_[F[:,:2],F[:,1:],F[:,[2,0]]],1),axis=0); 
    for _ in range(it):
        S=np.zeros_like(P);n=np.zeros(len(P)); 
        np.add.at(S,e[:,0],P[e[:,1]]);np.add.at(S,e[:,1],P[e[:,0]]);np.add.at(n,e[:,0],1);np.add.at(n,e[:,1],1); P=P+k*(S/n[:,None]-P)
    return P
def charts(P,F,SM,k):
    """trai UV tung manh, moi manh mot mat do: gan cua hang day, phia sau va duoi cat thua"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    S=smooth(P,F,SM) if SM else P
    co=xatlas.ChartOptions(); co.max_cost=3.5; co.normal_deviation_weight=1.0; co.roundness_weight=.02; co.straightness_weight=3; co.max_iterations=4
    at=xatlas.Atlas(); at.add_mesh(S.astype('f'),F.astype('u4')); at.generate(co,xatlas.PackOptions()); vm,I,uv=at[0]; I=I.astype('i'); uv=uv*[at.width,at.height]
    n,l=connected_components(coo_matrix((np.ones(len(I)*2),(np.r_[I[:,0],I[:,1]],np.r_[I[:,1],I[:,2]])),(len(vm),len(vm))),False); T=S[vm]
    a3=np.linalg.norm(np.cross(T[I[:,1]]-T[I[:,0]],T[I[:,2]]-T[I[:,0]]),axis=1); e1,e2=uv[I[:,1]]-uv[I[:,0]],uv[I[:,2]]-uv[I[:,0]]; a2=abs(e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0])
    c=l[I[:,0]]; A3=np.bincount(c,a3,n);A2=np.bincount(c,a2,n); ctr=np.stack([np.bincount(c,a3*T[I].mean(1)[:,q],n)/(A3+1e-12) for q in range(3)],1)
    if ROCK[:4]!='hang': den=np.where(ctr[:,1]<-.06,.62,1.)
    else: den=1/(1+(np.linalg.norm((ctr-[OX,.35,.3])*[.8,1,1],axis=1)/.75)**2.2); den=np.clip(den*np.where(ctr[:,2]<-1.1,.6,1),.44,.95); den=np.where(ctr[:,1]<-.08,.40,den)
    if len(F)<2000 and ROCK[:4]=='hang': den=np.where(ctr[:,1]<-.04,.5,1.)
    V=uv*(np.sqrt(A3/(A2+1e-12))*den*k)[l][:,None]; return np.c_[V+np.c_[l%20*9.,l//20*9.],np.zeros(len(V))],vm,I
if __name__=='__main__':
    SM=int(sys.argv[2]) if len(sys.argv)>2 else 1
    target=int(sys.argv[1]); target=10000 if ROCK in('hang','hang2') else target; h=float(np.load(DIR+'/hi.npz')['h'])
    G=ndi.gaussian_filter(np.load(DIR+'/G.npy'),.9 if ROCK[:4]=='hang' or len(ROCK)==1 else 2.4)
    P,F,_,_=marching_cubes(G,0.); P=P*h+LO
    F=F[(P[F][:,:,1]>CUT).all(1)]; P,F=tidy(P.astype('f8'),F); print('day',len(F))
    Q,F=fast_simplification.simplify(warp(P).astype('f'),F.astype('i'),target_count=target,agg=4)
    for g_ in range(40):
        if len(F)<=target*1.005: break
        Q,F=fast_simplification.simplify(Q,F,target_count=target-g_*4,agg=7+g_%4)
    P,F=tidy(unwarp(Q.astype('f8')),F); print('LOD0',len(F),len(P))
    def dec(P,F,t):
        Q,F=warp(P).astype('f'),F.astype('i')
        for g_ in range(40):
            if len(F)<=t*1.01: break
            Q,F=fast_simplification.simplify(Q,F,target_count=t-g_,agg=7+g_%4)
        return tidy(unwarp(Q.astype('f8')),F)
    def pack(parts,res,name):
        V=[];I=[];W=[];PP=[];a=b=0
        for k,(v,w,i,p) in enumerate(parts): v=v.copy();v[:,1]+=400*k;V.append(v);I.append(i+a);W.append(w+b);PP.append(p);a+=len(v);b+=len(p)
        V,I,vm,P=map(np.concatenate,(V,I,W,PP))
        at=xatlas.Atlas(); at.add_mesh(V.astype('f'),I.astype('u4')); co2=xatlas.ChartOptions(); co2.max_cost=1e9; po=xatlas.PackOptions(); po.padding=4 if res>600 else 3; po.resolution=res; po.bruteForce=True; at.generate(co2,po); v2,I,uv=at[0]; vm=vm[v2]
        print(name,'manh UV',at.chart_count,'trang',at.atlas_count,at.width,at.height,'lap',at.utilization)
        np.savez(f'{DIR}/{name}.npz',P=P[vm],F=I.astype('i'),uv=np.clip(uv,0,1),w=vm,n0=len(parts[0][2]))
    big=ROCK[:4]=='hang'; t1,t2=(3800,1000) if big else (1000,250)
    P1,F1=dec(P,F,t1)
    if big: P2,F2=dec(P1,F1,t2)
    else:   # LOD2: dung lai khoi tu truong SDF lam muot (bit ke nho) roi moi giam -> khong gay luoi
        k=int(round(.035/h)); D=ndi.gaussian_filter(np.clip(G,-.09,.09),.022/h)[::k,::k,::k]-.004
        D[:,0]=.02; P2,F2,_,_=marching_cubes(D,0.); P2=P2*h*k+LO; F2=F2[(P2[F2][:,:,1]>CUT).all(1)]; P2,F2=tidy(P2.astype('f8'),F2); Q=P2-[OX,0,0]; Q,F2=fast_simplification.simplify(Q.astype('f'),F2.astype('i'),target_count=t2,agg=3)
        P2,F2=dec(Q.astype('f8')+[OX,0,0],F2,t2)
    pack([charts(P,F,SM,1.)+(P,)],2048 if big else 1024,'low')
    pack([charts(P1,F1,0,1.)+(P1,),charts(P2,F2,0,.45)+(P2,)],1024 if big else 512,'lowx')
