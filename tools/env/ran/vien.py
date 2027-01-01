"""Do doan vien thang dai nhat (lech day cung < 0.1% be ngang man) cua bong tung mon, % be ngang man hinh."""
import sys,numpy as np; sys.path.insert(0,'/home/user/wt-da/tools/blender'); import kiem
from PIL import Image,ImageDraw; from skimage.measure import find_contours
A='/home/user/wt-da/public/assets/env/'
def run(P,F,W,H,dist,yaw,ty,eye,ground):
    c,s=np.cos(yaw),np.sin(yaw); X=np.c_[P[:,0]*c+P[:,2]*s,P[:,1]-ground,-P[:,0]*s+P[:,2]*c]
    e=np.array([0,eye,dist]); f=np.array([0,ty-eye,-dist]);f=f/np.linalg.norm(f); r=np.array([1.,0,0]); u=np.cross(r,f); d=X-e; z=d@f; k=H/2/np.tan(np.radians(34)); p=np.c_[W/2+(d@r)/z*k,H/2-(d@u)/z*k]
    im=Image.new('L',(W,H)); g=ImageDraw.Draw(im); ok=(z[F]>.05).all(1)&(X[F][:,:,1].max(1)>0)
    for t in p[F[ok]]: g.polygon([tuple(q) for q in t],fill=255)
    best=0
    for c_ in find_contours(np.asarray(im)/255.,.5):
        n=len(c_)
        if n<100: continue
        inb=(c_[:,0]>2)&(c_[:,0]<H-3)&(c_[:,1]>2)&(c_[:,1]<W-3)
        for i in range(0,n,6):
            j=i+20
            while j<n:
                q=c_[i:j+1]; v=q[-1]-q[0]; L=np.hypot(*v)
                if not inb[i:j+1].all() or L<1 or np.abs(v[0]*(q-q[0])[:,1]-v[1]*(q-q[0])[:,0]).max()/L>W*.001: break
                best=max(best,L); j+=8
    return best/W*100
for fs,names,gr,sc in [(['rocks.glb'],['den_0','den_1'],0,1),(['rocks.glb'],['rock_0'],.2,1.5),(['rocks.glb'],['rock_3'],.25,1.5),(['rock/ran_boulder_lod0.glb','rock/ran_boulder_lod1.glb'],['boulder'],.17,2),(['rock/ran_cliff_lod0.glb','rock/ran_cliff_lod1.glb'],['cliff'],1.3,.62)]:
    M={}
    for f in fs:
        j,b=kiem.doc(A+f)
        for n in j['nodes']: p=j['meshes'][n['mesh']]['primitives'][0]; M[n['name']]=(kiem.mang(j,b,p['attributes']['POSITION']).astype(float)*sc,kiem.mang(j,b,p['indices']).reshape(-1,3).astype(int))
    for n in names:
        R=max(np.ptp(M[n][0],axis=0))/2; D=2.3 if n[:3]=='den' else max(R*2.1,2.3)
        print(n,*[f'{t}: '+' '.join('%.1f'%run(*M[k],W,H,d,y,.3*R,.45*R+.2,gr*sc) for y in(0,.6,2.2,3.6)) for t,k,W,H,d in(('may LOD0',n,1920,1080,D),('dt LOD0',n,1688,780,D),('dt LOD1',n+'_lod1',1688,780,max(D,3.5*R)))],sep=' | ')
