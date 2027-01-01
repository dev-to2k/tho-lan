"""Dong goi da trong game: nguon (ban nuong cua bake.py) -> tools/blender/xuat.py -> gop thanh rocks.glb va ran_boulder_lod*.glb, ten node nhu cu.
python3 gamepack.py nguon|gop [mon...]"""
import numpy as np,sys,os,subprocess,json,io
from PIL import Image
import importlib
WT=os.environ.get('WT','/home/user/wt-da'); sys.path.insert(0,WT+'/tools/blender')
import bakelib as bl, pack, kiem
OUT='/home/user/da/game'; os.makedirs(OUT,exist_ok=True)
MON={'hang':('den_0','..'),'hang2':('den_1','../hang2'),'rock_0':('rock_0','../tang_rock_0'),'rock_3':('rock_3','../tang_rock_3'),'boulder':('boulder','../tang_boulder'),'vach':('cliff','../tang_vach')}
def nguon(r):
    import rocks
    os.environ['ROCK']=r; importlib.reload(rocks); ten,d=MON[r]
    P,N,U,T,F,n0=pack.mesh(d+'/tang_mesh.npz'); P=P-[rocks.OX,0,0]
    if r in rocks.G_:
        g=rocks.G_[r]; lo,hi=map(np.array,g['box']); a,b=P.min(0),P.max(0); s=(hi-lo)/(b-a)
        # y: mat cat cua ban dung (y=0) phai trung mat cat model cu
        s[1]=(hi[1]-g['sand'])/b[1]; P=(P-a)*s+lo; P[:,1]=P[:,1]-lo[1]+a[1]*s[1]+g['sand']; print(r,'ti le',s.round(3),'hop',P.min(0).round(2),P.max(0).round(2)); N=N/s; l=np.linalg.norm(N,axis=1,keepdims=True); N=np.where(l>1e-6,N/np.maximum(l,1e-6),[0,1.,0])
    G=bl.GLB(); m=pack.material(G,ten,[Image.open(f'{d}/tang_{k}.png') for k in pack.K],(97,97,97)); pack.node(G,ten+'_LOD0',P,N,U,None,F,m); G.save(f'{OUT}/{ten}-nguon.glb')
    big=r[:4]=='hang'; cmd=['python3',WT+'/tools/blender/xuat.py',f'{OUT}/{ten}-nguon.glb',f'{OUT}/{ten}.glb','--loai','hang' if big else 'da','--ten',ten,'--chon',ten+'_LOD0','--lod','7000,3000,900' if big else '4000,1200,400' if r=='vach' else '4000,1200,320','--anh','1024','--chat-luong','84','--kb','900' if big or r=='vach' else '330']
    p=subprocess.run(cmd,capture_output=True,text=True); print(p.stdout[-2500:],p.stderr[-800:])
AO=.45; NQ=49   # muc nen normal
REU=np.array([.66,.76,.58])   # vach to: sam va xanh reu cho gan tong voi hang
UON={'den_0':(.014,.34),'den_1':(.020,.30),'rock_0':(.014,.30),'rock_3':(.022,.30)}   # bien do, buoc song (m): be luon vien cho het doan thang
def uon(ten,P,N):
    if ten not in UON: return P,N
    A,L=UON[ten]; k=2*np.pi/L; f=lambda P:A*np.stack([np.sin(k*(P[:,1]*1.1+.31*P[:,2])+s)*.6+np.sin(k*(.83*P[:,2]-.57*P[:,0])*1.3+2.1*s)*.5+np.sin(k*(.7*P[:,0]+.4*P[:,1])*1.9+3.7*s)*.4 for s in(.7,2.9,5.1)],1)
    P=P.astype('f8'); e=1e-4; J=np.stack([(f(P+e*np.eye(3)[i])-f(P-e*np.eye(3)[i]))/(2*e) for i in range(3)],2)+np.eye(3)
    N=np.einsum('nji,nj->ni',np.linalg.inv(J),N); return (P+f(P)).astype('f4'),(N/np.linalg.norm(N,axis=1,keepdims=True)).astype('f4')
def gop(mons,out,loc=lambda l:True):
    """tam gan: moi mon mot bo anh (hang 1K, da 512). Tam xa: cac mon chung mot to, moi mon mot o 512 (nua to la ORM)."""
    g=bl.GLB('tools/env/ran'); n_=int(np.ceil(np.sqrt(len(mons)))); xa=[None]*3; rows=[]; mats=g.j.setdefault('materials',[])
    def vatlieu(ten,c,n,o):
        tx=[g.tex(bl.webp(c,66)),g.tex(bl.webp(n,NQ)),g.tex(bl.webp(o,80))]
        mats.append(dict(name=ten,pbrMetallicRoughness=dict(baseColorTexture=dict(index=tx[0]),metallicRoughnessTexture=dict(index=tx[2]),metallicFactor=0.,roughnessFactor=1.),normalTexture=dict(index=tx[1]),occlusionTexture=dict(index=tx[2]))); return len(mats)-1
    for q,r in enumerate(mons):
        ten=MON[r][0]; j,b=kiem.doc(f'{OUT}/{ten}.glb'); mat={}
        for n in j['nodes']:
            l=kiem.lod_cua(n['name']); p=j['meshes'][n['mesh']]['primitives'][0]; a=p['attributes']; P,N,U=[kiem.mang(j,b,a[k]) for k in('POSITION','NORMAL','TEXCOORD_0')]; F=kiem.mang(j,b,p['indices']).reshape(-1,3).astype(np.uint16)
            P,N=uon(ten,P,N)
            if not loc(l): continue
            if p['material'] not in mat:
                m=j['materials'][p['material']]; im=lambda t:Image.open(io.BytesIO(kiem.khuc(j,b,j['images'][j['textures'][t['index']]['extensions'][kiem.WEBP]['source']]['bufferView']))).convert('RGB')
                c,nn,o=im(m['pbrMetallicRoughness']['baseColorTexture']),im(m['normalTexture']),np.asarray(im(m['occlusionTexture'])).astype('f4'); o[...,0]=np.maximum(o[...,0],AO*255); o=Image.fromarray(o.astype('u1'))
                if r=='vach': x=np.asarray(c).astype('f4')/255; g_=x.mean(-1,keepdims=True); c=Image.fromarray((np.clip((x*.9+g_*.1)*REU,0,1)*255).astype('u1'))
                if l==0:
                    k=1024 if r in('hang','hang2','vach') else 512; mat[p['material']]=vatlieu(ten,*[x.resize((z,z),Image.LANCZOS) if x.size[0]!=z else x for x,z in((c,k),(nn,k),(o,k//2))])
                else:
                    for i,(x,z) in enumerate(((c,512),(nn,512),(o,256))):
                        if xa[i] is None: xa[i]=Image.new('RGB',(z*n_,z*n_))
                        xa[i].paste(x.resize((z,z),Image.LANCZOS) if x.size[0]!=z else x,(q%n_*z,q//n_*z))
                    mat[p['material']]='xa'
            V=np.c_[U[:,0],1-U[:,1]] ; rows.append((ten if l==0 else f'{ten}_lod{l}',P,N,V,F,mat[p['material']],q))
    mx=vatlieu('xa',*xa) if xa[0] else None
    for nm,P,N,V,F,m,q in rows:
        if m=='xa': m=mx; V=np.c_[(V[:,0]+q%n_)/n_, 1-((1-V[:,1])+q//n_)/n_]
        pr=g.prim(P,N,V,F,m); g.j['meshes'].append(dict(name=nm,primitives=[pr]));g.j['nodes'].append(dict(name=nm,mesh=len(g.j['meshes'])-1));g.j['scenes'][0]['nodes'].append(len(g.j['nodes'])-1); print(nm,len(F))
    pack.save(g,out); import bit_day; bit_day.main(out,out,[],True)
if __name__=='__main__':
    if sys.argv[1]=='nguon': [nguon(r) for r in sys.argv[2:]]
    else:
        gop(['hang','hang2','rock_0','rock_3'],WT+'/public/assets/env/rocks.glb')
        gop(['vach'],WT+'/public/assets/env/rock/ran_cliff_lod0.glb',lambda l:l==0); gop(['vach'],WT+'/public/assets/env/rock/ran_cliff_lod1.glb',lambda l:l>0)
