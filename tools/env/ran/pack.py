"""Ghi GLB. Moi vat: anh lon cho LOD0, anh nho rieng (UV rieng, nuong lai tu ban day) cho LOD1 + LOD2."""
import numpy as np,sys,os
from PIL import Image
import bakelib as bl
def material(g,name,ims,q=(88,90,87)):
    tx=[g.tex(bl.webp(i,k)) for i,k in zip(ims,q)]
    g.j.setdefault('materials',[]).append(dict(name=name,pbrMetallicRoughness=dict(baseColorTexture=dict(index=tx[0]),metallicRoughnessTexture=dict(index=tx[2]),metallicFactor=1.,roughnessFactor=1.),normalTexture=dict(index=tx[1]),occlusionTexture=dict(index=tx[2]))); return len(g.j['materials'])-1
def node(g,n,P,N,U,T,f,mat):
    u,i=np.unique(f,return_inverse=True); p=g.prim(P[u],N[u],U[u],i.reshape(-1,3),mat)
    if T is not None: p['attributes']['TANGENT']=g.acc(T[u].astype('f'),'VEC4',34962)
    g.j['meshes'].append(dict(name=n,primitives=[p]));g.j['nodes'].append(dict(name=n,mesh=len(g.j['meshes'])-1));g.j['scenes'][0]['nodes'].append(len(g.j['nodes'])-1);print(n,len(f),'tam giac',len(u),'dinh',P[u].min(0).round(2),P[u].max(0).round(2))
K=('mau','normal','orm')
def mesh(f): d=np.load(f); return [d[k] for k in('P','N','uv','T','F')]+[int(d['n0']) if 'n0' in d else 0]
def save(g,o): g.save(o+'.tmp'); os.replace(o+'.tmp',o); print(o,os.path.getsize(o)/1e6,'MB')
def hang():
    import tuft as tf
    g=bl.GLB('tho-da/hang')
    for s,ls in(('',(0,)),('x',(1,2))):
        P,N,U,T,F,n0=mesh(f'../hang{s}_mesh.npz'); m=material(g,'hang'+('_xa' if s else ''),[Image.open(f'../hang{s}_{k}.png') for k in K])
        for k,f in zip(ls,(F[:n0],F[n0:])): node(g,f'hang_LOD{k}',P,N,U,T,f,m)
    V,NN,U,FF=tf.cards('../hang_mesh.npz',600); g.j['materials'].append(dict(name='tao',alphaMode='MASK',alphaCutoff=.45,pbrMetallicRoughness=dict(baseColorTexture=dict(index=g.tex(bl.webp(tf.texture(),86))),metallicFactor=0.,roughnessFactor=.9)))
    for k,m in enumerate((600,200)): node(g,f'hang_tao_LOD{k}',V,NN,U,None,FF[:m*4],2)
    save(g,'../hang.glb')
def vun():
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    P,N,U,T,F,_=mesh('../vun_mesh.npz'); w=np.load('../vun_mesh.npz')['w']; g=bl.GLB('tho-da/vun'); m=material(g,'vun',[Image.open(f'../vun_{k}.png') for k in K])
    G=w[F];_,l=connected_components(coo_matrix((np.ones(len(F)*2),(np.r_[G[:,0],G[:,1]],np.r_[G[:,1],G[:,2]]))),False);c=l[G[:,0]];n=np.bincount(c);A=np.bincount(c,np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1)); L=[F]
    for t in(750,260):   # LOD xa: bo manh nho, giu nguyen manh lon -> khong xe UV
        k=[];s=0
        for q in np.argsort(-A):
            if n[q] and s+n[q]<=t: k.append(q);s+=n[q]
        L.append(F[np.isin(c,k)])
    for k,f in enumerate(L): node(g,f'vun_LOD{k}',P,N,U,T,f,m)
    save(g,'../vun.glb')
def tang():
    g=bl.GLB('tho-da/tang'); base=dict(mau=(160,150,130),normal=(128,128,255),orm=(255,225,0)); R=[(q,r) for q,r in enumerate('abcd') if os.path.exists(f'../tang_{r}/tangx_mesh.npz')]
    for s,W in(('',1024),('x',512)):
        I=[Image.new('RGB',(2*W,2*W),base[k]) for k in K]
        for q,r in R:
            for i,k in zip(I,K): i.paste(Image.open(f'../tang_{r}/tang{s}_{k}.png').convert('RGB'),(q%2*W,q//2*W))
        m=material(g,'ran'+('_xa' if s else ''),I)
        for q,r in R:
            P,N,U,T,F,n0=mesh(f'../tang_{r}/tang{s}_mesh.npz'); P=P-[10.*(q+1),0,0]; U=np.c_[q%2*.5+U[:,0]*.5,(1-q//2)*.5+U[:,1]*.5]
            for k,f in zip((1,2) if s else (0,),(F[:n0],F[n0:])): node(g,f'tang_{r}_LOD{k}',P,N,U,T,f,m)
    save(g,'../tang-ran.glb')
if __name__=='__main__': globals()[sys.argv[1]]()
