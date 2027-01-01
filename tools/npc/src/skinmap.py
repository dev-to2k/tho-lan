"""Hand-placed wrinkles / pores / tan, painted in a cylindrical map: u=angle deg [-110,110], v=z dm [5.0,7.5]. All procedural."""
import numpy as np,sys
from scipy.ndimage import gaussian_filter as G, map_coordinates
W,H=3600,3348;A0,A1,Z0,Z1=-110,110,4.4,7.5;R=.85
PX=W/((A1-A0)*np.pi/180*R)  # px per dm
rng=np.random.default_rng(65)
def noise(s,seed,an=(1,1)):
    r=np.random.default_rng(seed);k=max(1,int(s/4))
    n=r.standard_normal((H//k+8,W//k+8));n=G(n,(s/k*an[0],s/k*an[1]));n/=n.std()
    yy=np.linspace(0,n.shape[0]-1,H);xx=np.linspace(0,n.shape[1]-1,W)
    from scipy.ndimage import zoom
    z=zoom(n,(H/n.shape[0],W/n.shape[1]),order=1);o=np.zeros((H,W));o[:z.shape[0],:z.shape[1]]=z[:H,:W];return o
def xy(a,z):return (np.asarray(a)-A0)/(A1-A0)*W,(Z1-np.asarray(z))/(Z1-Z0)*H
def spline(pts,n):
    p=np.array(pts,float);t=np.linspace(0,len(p)-1,n);q=np.vstack([2*p[0]-p[1],p,2*p[-1]-p[-2]])
    i=np.minimum(t.astype(int),len(p)-2);f=(t-i)[:,None];a,b,c,d=q[i],q[i+1],q[i+2],q[i+3]
    return .5*(2*b+(c-a)*f+(2*a-5*b+4*c-d)*f**2+(3*b-a-3*c+d)*f**3)
Hm=np.zeros((H,W));Crease=np.zeros((H,W))
def stroke(pts,w,d,tap=(.3,.3),wob=.01,ridge=.3,seed=None):
    """w: half-width dm, d: depth dm"""
    global Hm,Crease
    r=np.random.default_rng(seed if seed is not None else rng.integers(1e9))
    n=160;p=spline(pts,n);x,y=xy(p[:,0],p[:,1])
    j=G(r.standard_normal(n),9);j/=j.std()+1e-9;j2=G(r.standard_normal(n),3);j2/=j2.std()+1e-9
    y=y+(j*.8+j2*.2)*wob*PX;x=x+G(r.standard_normal(n),9)*wob*PX*2
    t=np.linspace(0,1,n);e=np.clip(t/max(tap[0],1e-3),0,1)*np.clip((1-t)/max(tap[1],1e-3),0,1);e=e**.7*(1+.25*j[::-1])
    s=w*PX;m=int(s*5)+4;x0,x1=int(max(x.min()-m,0)),int(min(x.max()+m,W));y0,y1=int(max(y.min()-m,0)),int(min(y.max()+m,H))
    if x1<=x0 or y1<=y0:return
    gx,gy=np.meshgrid(np.arange(x0,x1,2),np.arange(y0,y1,2));from scipy.spatial import cKDTree
    P=np.c_[np.interp(np.linspace(0,n-1,1500),range(n),x),np.interp(np.linspace(0,n-1,1500),range(n),y)];E=np.interp(np.linspace(0,n-1,1500),range(n),e).clip(0)
    dist,i=cKDTree(P).query(np.c_[gx.ravel(),gy.ravel()],distance_upper_bound=m);ok=dist<m;dd=np.full(len(dist),9e9);ee=np.zeros(len(dist));dd[ok]=dist[ok];ee[ok]=E[i[ok]]
    q=dd/s;pr=(-np.exp(-q**2/1.1)-.5*np.exp(-q*3)+ridge*np.exp(-(q-2.2)**2/1.6))*ee*(q<5);cr=np.exp(-q**2/.8)*ee
    from scipy.ndimage import zoom
    for M,v in((0,pr*d),(1,cr*min(1,d/.012))):
        v=zoom(v.reshape(gx.shape),2,order=1);T=Hm if M==0 else Crease;hh=min(v.shape[0],y1-y0);ww=min(v.shape[1],x1-x0);T[y0:y0+hh,x0:x0+ww]+=v[:hh,:ww]
def sym(pts,*a,**k):
    for s in(-1,1):
        p=[(s*x+rng.normal()*.5,z+rng.normal()*.006) for x,z in pts];b=list(a);b[1]*=rng.uniform(.75,1.15);stroke(p,*b,**k)
def build(age=1.0,tan=(.305,.163,.100),spots=60,beard_tint=.35,lip_tint=(.8,.5,.52),red=1.,micro_k=1.5,rough0=.58,lines=1.,seed=65,soft=1.,scalp=None,moles=(),freckles=0):
    """scalp=(tint,[angles],[hairline z]): darkens the skin under dark hair"""
    """age: crease depth (1 = 65 y, .35 = 40 y, .05 = 18 y); lines: amount of fine lines; tan: linear RGB"""
    global rng,Hm,Crease
    age*=soft;micro_k*=soft
    rng=np.random.default_rng(seed);Hm=np.zeros((H,W));Crease=np.zeros((H,W));nl=lambda k:int(round(k*lines))
    # forehead
    for z,w,d in((6.94,.008,.0045),(7.005,.0095,.0075),(7.08,.009,.0065),(7.165,.008,.005),(7.24,.007,.003)):
        c=rng.uniform(-4,4);l=rng.uniform(21,28);zz=lambda x:z-.05*((x-c)/l)**4+.014*np.sin((x-c)*.13+z*40)
        cut=sorted([c-l,c-l*rng.uniform(.25,.5),c+l*rng.uniform(.15,.45),c+l])   # broken into overlapping pieces
        for i in range(3):
            x0,x1=cut[i]-rng.uniform(0,3),cut[i+1]+rng.uniform(0,3);dz=rng.normal()*.009
            stroke([(x,zz(x)+dz) for x in np.linspace(x0,x1,5)],w*rng.uniform(.75,1.1),d*rng.uniform(.6,1.15)*age,(.35,.35),.009,ridge=.2)
    for k in range(nl(34)):
        c=rng.uniform(-24,24);z=rng.uniform(6.88,7.28);l=rng.uniform(2.5,8);stroke([(c-l,z-.008),(c,z+.006),(c+l,z-.008)],.0042,.0026*age,(.5,.5),.007,ridge=.15)
    for k in range(nl(10)):
        c=rng.uniform(-20,20);z=rng.uniform(6.9,7.25);l=rng.uniform(4,10);stroke([(c-l,z-.01),(c,z+.008),(c+l,z-.01)],.007,.006*age,(.5,.5),.008)
    # glabella
    stroke([(-3.6,6.93),(-3.2,6.83),(-4,6.74)],.013,.02*age,(.4,.3),.006);stroke([(3.2,6.9),(3.5,6.82),(3.9,6.75)],.012,.014*age,(.4,.3),.006)
    stroke([(-5,6.66),(0,6.69),(5,6.655)],.011,.011*age,(.3,.3),.005);stroke([(-4,6.63),(0,6.65),(4,6.63)],.008,.007*age)
    # crow's feet
    for dz,a1,z1,d in((.02,38,6.8,.013),(.01,42,6.735,.017),(0,43,6.66,.018),(-.015,41,6.585,.016),(-.03,37,6.515,.011)):
        sym([(25,6.655+dz),(31,(6.655+dz+z1)/2+.004),(a1,z1)],.0095,d*age,(.25,.55),.007)
    for k in range(nl(9)):
        a=rng.uniform(27,38);z=rng.uniform(6.52,6.78);s=(z-6.65)*.8;sym([(a,z),(a+5,z+s*.5),(a+9,z+s)],.005,.006*age,(.4,.5),.005)
    # lids / bags
    for z0,d in((6.56,.011),(6.525,.010),(6.49,.008),(6.45,.007)):sym([(9.5,z0+.02),(14,z0-.03),(20,z0-.03),(27,z0+.03)],.0075,d*age,(.3,.4),.006)
    for z0 in(6.73,6.755):sym([(9,z0-.03),(16,z0),(25,z0-.03)],.006,.006*age,(.4,.4),.004)
    for k in range(nl(10)):
        a=rng.uniform(11,24);z=rng.uniform(6.47,6.56);sym([(a,z),(a+2,z-.03),(a+3.5,z-.065)],.0045,.0035*age,(.4,.5),.003)
    # nasolabial, cheek, marionette
    sym([(8.5,6.3),(12.5,6.22),(16,6.09),(17.8,5.96),(17,5.86)],.020,.015*age,(.3,.35),.006)
    sym([(18,6.2),(21.5,6.07),(22.5,5.93),(21,5.8)],.019,.006*age,(.4,.4),.009);sym([(24,6.3),(28.5,6.14),(29.5,5.96),(27,5.8)],.019,.005*age,(.45,.45),.012)
    sym([(12,5.9),(14,5.82),(14.5,5.72)],.015,.010*age,(.2,.5),.006)
    for k in range(nl(14)):
        a=rng.uniform(24,46);z=rng.uniform(5.95,6.45);l=rng.uniform(.06,.16);sym([(a,z+l),(a+2.5,z),(a+2,z-l)],.010,.0026*age,(.5,.5),.01)
    for k in range(nl(6)):
        a=rng.uniform(48,62);z=rng.uniform(6.0,6.6);sym([(a,z+.1),(a+1,z),(a+.5,z-.1)],.011,.0026*age,(.5,.5),.01)
    # lips
    for k in range(13):
        a=-11+22*k/12+rng.normal()*.9;stroke([(a*1.05,6.05+rng.normal()*.02),(a,5.985)],.0045,.0032*rng.uniform(.3,1.3)*age,(.6,.2),.003)
        stroke([(a,5.955),(a,5.925)],.004,.0025*min(1,.4+age),(.3,.3),.002);stroke([(a,5.9),(a*1.03,5.85)],.004,.0028*min(1,.4+age),(.2,.5),.002)
    stroke([(-7,5.79),(0,5.775),(7,5.79)],.016,.013*age,(.4,.4),.006)
    # neck
    for z,d in((5.46,.014),(5.33,.02),(5.2,.018),(5.1,.014)):
        c=rng.uniform(-6,6);stroke([(c-50,z+.07),(c-20,z),(c+15,z-.01),(c+50,z+.06)],.014,d*age*.6,(.25,.25),.015)
    for k in range(nl(16)):
        a=rng.uniform(-70,70);z=rng.uniform(5.1,5.5);stroke([(a-5,z+rng.normal()*.03),(a,z),(a+5,z+rng.normal()*.03)],.007,.006*age,(.5,.5),.01)
    a,z=np.meshgrid(np.linspace(A0,A1,W),np.linspace(Z1,Z0,H));B=lambda a0,z0,sa,sz:np.exp(-((a-a0)/sa)**2-((z-z0)/sz)**2);S2=lambda a0,z0,sa,sz:B(a0,z0,sa,sz)+B(-a0,z0,sa,sz)
    Hw=np.asarray(Hm)
    pores=-np.maximum(noise(3.2,3)-.9,0);fine=noise(2.0,4)*.5;crepe=-np.abs(noise(7,5,(.45,1.5)))*.7-np.abs(noise(7,6,(1.5,.45)))*.45
    porem=.5+S2(13,6.35,12,.2)+B(0,6.3,10,.25)
    micro=.0022*pores*porem+.0009*fine+.0016*crepe*(.5+S2(28,6.5,16,.25)+(z<5.55)*.8)+.0035*noise(26,7)*.6
    height=Hw+micro*micro_k
    c=np.array(tan)[None,None]*np.ones((H,W,1))  # linear tan
    def mul(m,t):
        nonlocal c;m=np.clip(m,0,1)[...,None];c=c*(1-m+m*np.array(t))
    mul(B(0,7.1,45,.28)*.55,(.78,.7,.66));mul((S2(20,6.36,11,.13)*.6+B(0,6.24,7,.14)*.65)*red,(1.06,.72,.62))
    mul(S2(16,6.62,9,.11)*(.3+.4*min(age,1)),(.66,.56,.58));mul(S2(80,6.45,16,.4)*.6,(1.05,.72,.62))
    lip=np.clip(1-((a/11.5)**2+((z-5.905-.004*np.cos(a/3))/np.where(z>5.905,.086,.080))**2),0,1)**.5;mul(lip*.95,lip_tint)
    beard=np.clip(B(0,5.8,30,.25)*1.1+B(0,6.05,13,.07)+S2(42,5.9,18,.2)*.7,0,1)*(1-lip);mul(beard*beard_tint,(.72,.78,.9))
    mul((z<5.55)*.5*np.clip((5.55-z)/.2,0,1),(.72,.66,.66))
    if scalp:mul(np.clip((z-np.interp(abs(a),scalp[1],scalp[2])+.02*noise(9,21))/.10,0,1)*.9,scalp[0])
    mot=noise(60,11)*.5+noise(20,12)*.35+noise(8,13)*.25;c*=(1+.1*min(soft,1)**2*mot[...,None]*np.array([.7,1,1.1]))
    for k in range(spots):
        aa=rng.choice([-1,1])*abs(rng.normal(34,16));zz=rng.uniform(6.05,7.3);s=rng.gamma(2,.007)+.004;aw=s/(R*np.pi/180)
        mul(B(aa,zz,aw*rng.uniform(.8,1.4),s)*rng.uniform(.25,.6),(.42,.33,.3))
    for k in range(freckles):   # tàn nhang li ti ở má, sống mũi, trán
        aa=rng.normal(0,22);zz=rng.normal(6.42,.16) if k%4 else rng.uniform(6.9,7.2);s=rng.uniform(.005,.011)
        mul(B(aa,zz,s/(R*np.pi/180),s)*rng.uniform(.2,.6),(.50,.36,.30))
    for a0,z0,s0 in moles:mul(B(a0,z0,s0/(R*np.pi/180),s0)*.85,(.22,.14,.12))
    mul(np.clip(Crease,0,1)*.36,(.55,.4,.38));mul(np.clip(-pores*porem,0,2)*.12,(.5,.4,.4))
    rough=np.clip(rough0+.05*mot-.1*B(0,6.35,8,.3)-.08*B(0,7.05,28,.2)-.16*lip+.05*beard,.3,.8)
    return height.astype('f4'),np.clip(c,0,1).astype('f4'),rough.astype('f4'),lip
def sample(M,ang,z):
    x,y=xy(ang,z);return map_coordinates(M,[np.clip(y,0,H-1),np.clip(x,0,W-1)],order=1)
if __name__=='__main__':
    h,c,r,l=build();np.savez('out/skin.npz',h=h,c=c,r=r)
    from PIL import Image
    gy,gx=np.gradient(G(h,1));Image.fromarray(np.hstack([np.clip(128+(gy*PX-gx*PX*.5)*160,0,255)[...,None].repeat(3,2)[::3,::3],(c[::3,::3]**.4545*255)]).astype('u1')).save('out/skin.png')
