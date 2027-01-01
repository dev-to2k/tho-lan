"""view.py p.pkl out.png mode"""
import sys,pickle,math; sys.path[:0]=[__file__.rsplit('/',1)[0],'/home/user/tho-lan/tools/diver/src']
import numpy as np, render as R, skeleton as s, bpy
from scipy.spatial.transform import Rotation as Ro
from PIL import Image as I
pk,out,mode=sys.argv[1:4]; parts=pickle.load(open(pk,'rb')); d=out.rsplit('/',1)[0]
def skin(P,N,J,W,pose):
    G=[None]*len(s.NAMES)
    for i,n in enumerate(s.NAMES):
        M=np.eye(4); M[:3,:3]=Ro.from_rotvec(pose.get(n,(0,0,0))).as_matrix(); p=s.PARENT[i]
        M[:3,3]=s.JOINTS[i]-(s.JOINTS[p] if p>=0 else 0); G[i]=M if p<0 else G[p]@M
    G=np.array(G); R3=G[J][:,:,:3,:3]; q=P[:,None]-s.JOINTS[J]
    x=np.einsum('nk,nkij,nkj->ni',W,R3,q)+np.einsum('nk,nki->ni',W,G[J][:,:,:3,3])
    n=np.einsum('nk,nkij,nj->ni',W,R3,N); return x,n/np.linalg.norm(n,axis=1,keepdims=True)
L=s.JOINTS
def aim(n,c,to):
    i,j=s.NAMES.index(n),s.NAMES.index(c); a=L[j]-L[i]; a=a/np.linalg.norm(a); to=np.array(to,float); to/=np.linalg.norm(to)
    v=np.cross(a,to); return v/np.linalg.norm(v)*math.acos(np.clip(a@to,-1,1))
def pose():
    p={}
    for k,sg in (('l',1),('r',-1)):
        rs=Ro.from_rotvec([0,0,.35*sg]); ru=Ro.from_rotvec(aim('upperarm_'+k,'forearm_'+k,rs.inv().apply([.12*sg,1,.15])))
        p['shoulder_'+k]=rs.as_rotvec(); p['upperarm_'+k]=ru.as_rotvec(); p['forearm_'+k]=aim('forearm_'+k,'hand_'+k,(rs*ru).inv().apply([0,1,.25]))
    p['thigh_l']=(-.7,0,0);p['thigh_r']=(.7,0,0);p['shin_l']=p['shin_r']=(1.05,0,0);return p
def pose2():
    p={}
    for k,sg in (('l',1),('r',-1)):
        ru=Ro.from_rotvec(aim('upperarm_'+k,'forearm_'+k,(.3*sg,-.5,.8))); p['upperarm_'+k]=ru.as_rotvec()
        p['forearm_'+k]=aim('forearm_'+k,'hand_'+k,ru.inv().apply([-.6*sg,.75,.3])); p['fingers_'+k]=(.6,0,0)
    p['thigh_l']=(-1.5,0,0);p['thigh_r']=(-.3,0,0);p['shin_l']=(1.57,0,0);p['shin_r']=(.3,0,0);return p
R.scene(1700,820,10); ms=[]
for q in parts:
    f=[]
    for k in('color','normal','orm'): n=f'{d}/_{q["name"]}_{k}.png'; q[k].save(n); f.append(n)
    ms.append(R.mat_tex(*f))
def put(po,ang,x):
    for q,m in zip(parts,ms):
        P,N=skin(q['P'],q['N'],q['J'],q['W'],po); M=Ro.from_rotvec([0,ang,0]).as_matrix(); R.mesh(q['name'],P@M.T+[x,0,0],q['F'],N@M.T,q['UV'],m)
pi=math.pi; s0=bpy.context.scene
def res(w,h): s0.render.resolution_x=w; s0.render.resolution_y=h
def strip(shots,w,h):
    res(w,h); ims=[]
    for a in shots: R.cam(*a); R.render(out); ims.append(I.open(out).convert('RGB'))
    z=I.new('RGB',(w*len(ims),h)); [z.paste(m,(i*w,0)) for i,m in enumerate(ims)]; z.save(out)
if mode=='rest':
    for i,a in enumerate((pi,pi*.75,pi/2,0)): put({},a,(i-1.5)*1.15)
    res(1900,800); R.cam((0,-.06,0),(0,0,1),4.5); R.render(out)
elif mode in('pose','pose2'):
    for i,a in enumerate((pi,pi*.72,pi/2,.5)): put(pose() if mode=='pose' else pose2(),a,(i-1.5)*1.0)
    res(1700,900); R.cam((0,.15 if mode=='pose' else 0,0),(0,0,1),4.0); R.render(out)
elif mode=='back': put({},pi-.25,0); res(1100,1000); R.cam((0,.25,0),(0,.1,1),1.2); R.render(out)
elif mode=='face':
    A=(pi,pi*.7,.6,0)
    for i,a in enumerate(A): put({},a,(i-1.5)*1.3)
    strip([(((i-1.5)*1.3,.69,0),(0,.05,1),.42) for i in range(4)],480,540)
elif mode=='detail':
    put({},0,0)
    strip([((.5,.13,.24),(.6,.5,.3),.32),((.18,-.6,0),(.4,.0,-1),.75),((.2,-.89,.1),(.6,.9,.8),.36),((0,-.12,0),(-.5,.1,-1),.62)],480,560)
