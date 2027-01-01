"""Sinh vat bam vach da vinh fjord: hai quy long vu, san ho mem, sao bien, cau gai -> public/assets/fjord/life.glb
Chay:  python life.py tex | geo | shot [ten...] | check | all      (python co bpy; tu ve het, khong tai gi)
Toa do lam viec: Y huong ra khoi mat da, met. Ghi glb bang tay de giu COLOR_0 (RGB=1, A = trong so dung dua) va normal tu dat."""
import sys,os,io,json,struct,math,numpy as np
from PIL import Image
HERE=os.path.dirname(os.path.abspath(__file__)); OUT=os.path.join(HERE,'../../public/assets/fjord/life.glb'); PRE=HERE+'/previews/'; TMP='/home/user/bake/life/'
os.makedirs(TMP,exist_ok=True); os.makedirs(PRE,exist_ok=True); os.makedirs(os.path.dirname(OUT),exist_ok=True)
S=1024; TAU=2*math.pi
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)

# ============ VE TEXTURE ============
def fbm(w,h,f,seed,oct=5):
    """nhieu lap lai duoc theo chieu ngang"""
    r=np.random.default_rng(seed); o=np.zeros((h,w)); a=1; t=0
    for k in range(oct):
        fx=max(1,int(f*2**k)); fy=max(1,int(f*2**k*h/w)); g=r.random((fy+2,fx)); x=np.arange(w)/w*fx; y=np.arange(h)/h*fy
        xi=x.astype(int); yi=y.astype(int); u=x-xi; v=(y-yi)[:,None]; u=u*u*(3-2*u); v=v*v*(3-2*v); A=g[yi]; B=g[yi+1]; X=(xi+1)%fx
        o+=a*((A[:,xi]*(1-u)+A[:,X]*u)*(1-v)+(B[:,xi]*(1-u)+B[:,X]*u)*v); t+=a; a*=.55
    return o/t
class Cv:
    """khung ve: dong dau qua cau nho co do cao, mau, phap tuyen"""
    def __init__(s,w,h,k=2,wrap=False):
        s.W,s.H,s.k,s.wrap=w*k,h*k,k,wrap; s.z=np.full((s.H,s.W),-1e9,np.float32); s.c=np.zeros((s.H,s.W,3),np.float32); s.n=np.zeros((s.H,s.W,3),np.float32); s.n[...,2]=1; s.a=np.zeros((s.H,s.W),np.float32)
    def dot(s,x,y,r,z,c,flat=1.):
        x*=s.k; y*=s.k; r=max(r*s.k,.6); R=int(r)+1; X=np.arange(int(x)-R,int(x)+R+2); Y=np.arange(int(y)-R,int(y)+R+2); Y=Y[(Y>=0)&(Y<s.H)]
        if not s.wrap: X=X[(X>=0)&(X<s.W)]
        if len(X)==0 or len(Y)==0: return
        dx=(X-x)/r; dy=(Y-y)[:,None]/r; d=dx*dx+dy*dy; q=np.sqrt(np.clip(1-d,0,1)); zz=z+q*r/s.k*flat; ix=np.ix_(Y,X%s.W); m=(d<1)&(zz>s.z[ix])
        if not m.any(): return
        t=s.z[ix]; t[m]=zz[m]; s.z[ix]=t; t=s.a[ix]; t[m]=1; s.a[ix]=t
        t=s.c[ix]; t[m]=c; s.c[ix]=t; t=s.n[ix]; t[m]=np.stack(np.broadcast_arrays(dx*flat,-dy*flat,np.maximum(q,.15)),-1)[m]; s.n[ix]=t
    def line(s,pts,r,z,c0,c1,flat=1.):
        """soi thon dan: pts Nx2, r (goc,ngon), z (goc,ngon)"""
        pts=np.asarray(pts,float); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]; n=max(3,int(L[-1]/max(.35*min(r),.3))); t=np.linspace(0,1,n); X=np.interp(t*L[-1],L,pts[:,0]); Y=np.interp(t*L[-1],L,pts[:,1]); c0,c1=np.array(c0),np.array(c1)
        for i in range(n): u=t[i]; s.dot(X[i],Y[i],r[0]+(r[1]-r[0])*u,z[0]+(z[1]-z[0])*u,c0+(c1-c0)*u,flat)
    def out(s):
        k=s.k; f=lambda a:a.reshape(s.H//k,k,s.W//k,k,-1).mean((1,3)); a=f(s.a); w=np.maximum(a,1e-4); return f(s.c*s.a[...,None])/w,f(s.n*s.a[...,None])/w,a[...,0],f(np.where(s.a>0,s.z,0)[...,None])[...,0]
def blur(a,r):
    """lam nhoe hop 3 lan, khong can scipy"""
    a=np.asarray(a,np.float64)
    for ax in(0,1):
        for _ in range(3):
            p=np.pad(a,[(r+1,r) if i==ax else(0,0) for i in range(a.ndim)],'edge'); c=np.cumsum(p,ax); n=a.shape[ax]; a=(np.take(c,np.arange(2*r+1,2*r+1+n),ax)-np.take(c,np.arange(n),ax))/(2*r+1)
    return a
def h2n(h,k,wrap=False):
    """do cao (don vi pixel) -> phap tuyen OpenGL"""
    gy=np.gradient(h,axis=0); gx=(np.roll(h,-1,1)-np.roll(h,1,1))/2 if wrap else np.gradient(h,axis=1); return unit(np.stack([-gx*k,gy*k,np.ones_like(h)],-1))
def bleed(c,a):
    """tran mau ra ngoai vien alpha de mip khong vien den"""
    im=c*a[...,None]; w=a.copy(); lv=[(im,w)]; g=lambda q:(q[::2,::2]+q[1::2,::2]+q[::2,1::2]+q[1::2,1::2])/4
    while im.shape[0]>1: im=g(im); w=g(w); lv.append((im,w))
    cur=lv[-1][0]/max(lv[-1][1].max(),1e-6)
    for im,w in lv[-2::-1]: up=np.repeat(np.repeat(cur,2,0),2,1); q=np.clip(w*4,0,1)[...,None]; cur=im/np.maximum(w,1e-5)[...,None]*q+up*(1-q)
    return cur
def put(D,x,y,c,n,ao,ro,a=None):
    h,w=ao.shape; q=(slice(y,y+h),slice(x,x+w)); D['c'][q]=c; D['n'][q]=n; D['o'][q]=np.stack([ao,np.broadcast_to(ro,ao.shape),0*ao],-1)
    if a is not None: D['a'][q]=a
atlas=lambda:dict(c=np.zeros((S,S,3)),n=np.zeros((S,S,3))+[0,0,1.],o=np.zeros((S,S,3))+[1,.7,0],a=np.zeros((S,S)))
def save(D,name,alpha):
    c,n,o=[bleed(D[k],D['a']) if alpha else D[k] for k in 'cno']; c=np.clip(c,0,1); n=unit(n)*.5+.5
    if alpha: c=np.dstack([c,np.clip(D['a'],0,1)])
    u=lambda a:Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')); u(c).save(TMP+name+'_color.png'); u(n).save(TMP+name+'_normal.png'); u(o).resize((512,512),Image.BOX).save(TMP+name+'_orm.png')

def tentacle(cv,r,x0,y0,L,ang,rad,z,c0,c1,curl=.5,taper=.45):
    """mot xuc tu ngan thon, hoi cong"""
    n=9; a=ang; p=[(x0,y0)]; k=r.normal(0,curl)/n; k2=r.normal(0,curl*.6)/n
    for i in range(n): a+=k+k2*(i/n)*3; p.append((p[-1][0]+math.sin(a)*L/n,p[-1][1]-math.cos(a)*L/n))
    cv.line(p,(rad,rad*taper),z,c0,c1)
def tex_plume():
    D=atlas(); r=np.random.default_rng(5)
    for v in range(8):      # 8 the xuc tu 256x320: bui day o goc, toe ra nhu long vu
        w,h=256,320; cv=Cv(w,h,3); long=v>=4; n=50; cl=r.uniform(.5,1.,7); cl[r.integers(7)]=1.
        for i in range(n):
            u=((i+.5)/n*7.13)%1; x=128+(u-.5)*(120 if long else 150)+r.normal(0,4); k=(x-128)/128; ang=k*.85+r.normal(0,.17); back=r.random(); L=(r.uniform(175,278) if not long else r.uniform(200,304))*(1-.30*k*k/.34)*cl[int(u*6.99)]*(1 if r.random()>.35 else r.uniform(.45,.8))
            b=.80+.20*back; tip=np.array([1.,.99,.965])*b; base=np.array([.92,.86,.77])*b*.91
            tentacle(cv,r,x,h-4+r.uniform(-4,8),L,ang,r.uniform(2.1,3.0),(back*40,back*40+20),base,tip,.7 if long else .5,.6)
        c,nn,a,z=cv.out(); yy=(np.arange(h)/h)[:,None]; ao=1-.22*ss(.6,1.,yy)*np.ones((1,w)); c=c*(.79-.010*(v%4))*(1-.10*ss(.6,1,yy))[...,None]
        put(D,v%4*256,v//4*320,c,nn,ao,.6,a)
    for v in range(4):      # polyp san ho mem: cuong ngan, dau 8 canh long
        w,h=256,192; cv=Cv(w,h,3)
        for i in range(9):
            x=30+(i*.618%1)*196; L=r.uniform(48,142); a=(x-128)/128*.3+r.normal(0,.12); z=(150-L)*.4+r.random()*8; X,Y=x+math.sin(a)*L,h-math.cos(a)*L; q=.84+.16*r.random(); cv.line([(x,h),(X,Y)],(4.5,5),(z-12,z+2),np.array([.82,.73,.60])*q,np.array([.95,.89,.79])*q)
            for j in range(8):
                t=(j+.5)/8*math.pi*1.25-math.pi*.625+a+r.normal(0,.08); l=r.uniform(24,34); e=(X+math.sin(t)*l,Y-math.cos(t)*l*.85); cv.line([(X,Y),((X+e[0])/2,(Y+e[1])/2-3),e],(3.1,1.9),(z+5,z+9),np.array([.95,.90,.80])*q,np.array([1,.985,.94])*q)
                for s in(.35,.5,.65,.8,.95):      # long nho hai ben canh
                    px,py=X+(e[0]-X)*s,Y+(e[1]-Y)*s-3*math.sin(s*math.pi)
                    for sg in(-1,1): cv.line([(px,py),(px+math.cos(t)*sg*7+math.sin(t)*4,py+math.sin(t)*sg*7-math.cos(t)*4)],(1.3,.9),(z+4,z+6),np.array([.97,.93,.85])*q,np.array([1,.98,.93])*q)
        c,nn,a,z=cv.out(); yy=(np.arange(h)/h)[:,None]; put(D,v*256,640,c*.82*(1-.30*ss(.5,1,yy))[...,None],nn,1-.5*ss(.4,1,yy)*np.ones((1,w)),.6,a)
    for v in range(4):      # 2 the gai cau gai (xanh o-liu), 2 the gai trang sao bien
        w,h=256,192; cv=Cv(w,h,3); star=v>1
        for i in range(30 if not star else 26):
            x=8+(i*.618%1)*240; a=r.normal(0,.22); L=r.uniform(80,172) if not star else r.uniform(40,120); z=r.random()*30; q=.7+.3*r.random(); c0,c1=((.10,.12,.055),(.52,.55,.34)) if not star else ((.42,.15,.07),(.95,.84,.70)); cv.line([(x,h),(x+math.sin(a)*L,h-math.cos(a)*L)],(5.5,1.9) if not star else (5.5,4.2),(z,z),np.array(c0)*q,np.array(c1)*q)
        c,nn,a,z=cv.out(); yy=(np.arange(h)/h)[:,None]; put(D,v*256,832,c,nn,1-.5*ss(.4,1,yy)*np.ones((1,w)),.55,a)
    D['a']=np.clip((D['a']-.18)*1.9,0,1); save(D,'plume',True)

STAR=.150      # ban kinh canh sao, met
def star_w(x):
    """nua be rong canh sao (x = 0..1 doc canh)"""
    return (.040*(1-ss(0,.35,x))+.0235)*(1-.50*x)*np.sqrt(np.clip(1-np.clip((x-.86)/.14,0,1)**2,0,1))
def star_h(x,y):
    w=np.maximum(star_w(x),1e-4); return (.0235*(1-.58*x)+.006*(1-ss(0,.25,x)))*np.sqrt(np.clip(1-(y/w)**2,0,1))**.9*(1-.5*ss(.85,1,x))
def tex_disc(D,r):
    """mat tan hai quy (cuc, r=s): giua tron, mieng, roi xuc tu day dan ra mep"""
    yy,xx=np.mgrid[0:512,0:512]; cv=Cv(512,512,2); dx,dy=(xx-255.5)/250,(yy-255.5)/250; rr=np.hypot(dx,dy); th=np.arctan2(dy,dx)
    for i in range(8200):
        s=math.sqrt(r.uniform(.10**2,1.02)); t=r.uniform(0,TAU); L=r.uniform(13,26)*ss(.02,.30,s)+3; q=.84+.16*r.random(); a=t+r.normal(0,.6); p=np.array([256+math.cos(t)*s*250,256+math.sin(t)*s*250]); d=np.array([math.cos(a),math.sin(a)]); m=p+d*L*.5+r.normal(0,2,2); z=r.random()*26; cv.line([p,m,p+d*L],(2.5,1.4),(z,z+10),np.array([.84,.79,.71])*q,np.array([1,.985,.945])*q)
    c,n,a,z=cv.out(); f=fbm(512,512,10,3); rad=.5+.5*np.cos(th*36); e=np.hypot(dx*.75,dy*1.5)*2.1; disc=np.array([.86,.80,.69])*(.84+.10*rad*ss(.05,.12,rr)+.16*(f-.5))[...,None]; mouth=ss(.075,.03,e); lip=np.exp(-((e-.085)/.022)**2)
    disc=disc*(1-.42*mouth[...,None])+np.array([.12,.06,.02])*lip[...,None]; A=a[...,None]; c=c*A+(1-A)*np.where((rr>.15)[...,None],np.array([.74,.69,.61]),disc); dn=h2n(blur(rad*3*ss(.05,.12,rr)+lip*8-mouth*8,1),.5); n=unit((n*A+dn*(1-A))*[.5,.5,1]); put(D,0,0,c*.80,n,np.clip(.78+.22*np.clip(z/26,0,1)*a+(1-a)*.2*(rr<.15),0,1),.6)
def tex_star(D,r):
    """sao bien, khong gian canh THANG, nhin tu tren"""
    yy,xx=np.mgrid[0:512,0:512]; K=512/.33; X=(xx-256)/K; Y=(yy-256)/K; rr=np.hypot(X,Y); ph=(np.arctan2(Y,X)+TAU/10)%(TAU/5)-TAU/10; ax=rr*np.cos(ph)/STAR; ay=rr*np.sin(ph); w=np.maximum(star_w(np.clip(ax,0,1)),1e-4); e=np.clip(abs(ay)/w,0,1.3)
    f=fbm(512,512,7,21); g=fbm(512,512,40,22,3); cv=Cv(512,512,3)
    def arm(i,x,y): t=i*TAU/5; return 256+K*(x*math.cos(t)-y*math.sin(t)),256+K*(x*math.sin(t)+y*math.cos(t))
    for i in range(5):
        for row in range(-4,5):
            x=.006
            while x<STAR*.985:
                y=row/4.3*float(star_w(np.array(x/STAR)))
                if abs(y)<x*math.tan(math.pi/5)+.001 and (row==0 or r.random()<.80):
                    px,py=arm(i,x+r.normal(0,.0007),y+r.normal(0,.0007)*(row!=0)); q=.78+.22*r.random(); cv.dot(px,py,r.uniform(1.7,2.5)*(1.15 if row==0 else 1)*(1-.3*x/STAR),1,np.array([.97,.88,.76])*q)
                x+=r.uniform(.0036,.0052)*(1-.25*x/STAR)
    for i in range(1500):
        x=r.uniform(.004,STAR*.97); y=r.uniform(-1,1)*float(star_w(np.array(x/STAR)))
        if abs(y)<x*.75: px,py=arm(r.integers(5),x,y); q=.75+.25*r.random(); cv.dot(px,py,r.uniform(.8,1.3),0,np.array([.95,.72,.52])*q)
    px,py=256+.011*K,256+.006*K
    for _ in range(14): cv.dot(px+r.normal(0,1.5),py+r.normal(0,1.5),1.4,2,(.98,.93,.80))      # tam loc nuoc
    c,n,a,z=cv.out(); net=abs(np.sin(ax*STAR*1150))*abs(np.sin(e*13)); mp=np.clip(.55*ss(.45,.95,ax)+.9*ss(.52,.70,f)+.35*ss(.25,.05,ax),0,1)[...,None]; base=np.array([.74,.245,.055])*(1-mp)+np.array([.36,.085,.17])*mp; base=base*(.66+.45*g+.20*net)[...,None]; base=base+(np.array([.86,.45,.20])-base)*(ss(.72,1.05,e)*.55)[...,None]
    A=a[...,None]; halo=np.clip(blur(a,2)*1.2,0,1); c=c*A+base*(1-.30*halo)[...,None]*(1-A); put(D,512,0,c,unit(n*A+h2n(net*1.1+g*3,.8)*(1-A)),np.clip(.72+.4*a-.3*halo,0,1),.48-.06*a)
def tex_dead(D,r):
    """ngon san ho mem: ngang = vong quanh, doc = goc (duoi) -> dau ngon (tren)"""
    yy,xx=np.mgrid[0:512,0:512]; cv=Cv(512,512,2,True); f=fbm(512,512,5,31); pts=np.zeros((0,2))
    for i in range(9000):
        p=np.array([r.uniform(0,512),r.uniform(0,455)]); d=abs(pts-p); d[:,0]=np.minimum(d[:,0],512-d[:,0])
        if (np.sum(d*d,1)>18**2).all(): pts=np.r_[pts,p[None]]
    for p in pts:
        q=.80+.20*r.random(); L=r.uniform(10,14) if r.random()<.9 else 4; t0=r.random()*TAU; z=r.random()*5; cv.dot(*p,3.6,z,np.array([.80,.70,.55])*q)
        for j in range(8):
            t=t0+j*TAU/8; e=p+np.array([math.cos(t),math.sin(t)])*L; cv.line([p,e],(1.9,1.1),(z+2,z+4),np.array([.93,.87,.76])*q,np.array([1,.985,.94])*q)
            for s in(.45,.7,.95):
                for sg in(-1,1): b=p+(e-p)*s; cv.line([b,b+np.array([math.cos(t+sg),math.sin(t+sg)])*3.6],(.75,.6),(z+1,z+2),np.array([.96,.92,.84])*q,np.array([1,.98,.93])*q)
    c,n,a,z=cv.out(); g=fbm(512,512,30,32,4); base=np.array([.84,.73,.59])*(.72+.45*g+.25*(f-.5))[...,None]; A=a[...,None]; halo=np.clip(blur(a,3),0,1); c=c*A+base*(1-.35*halo)[...,None]*(1-A); c*=(1-.12*ss(.72,1,yy/512))[...,None]; put(D,0,512,c*.82,unit(n*A+h2n(g*5,.8,True)*(1-A)),np.clip(.75+.25*a,0,1)*(1-.3*ss(.7,1,yy/512)),.62)
def tex_column(D):
    """than hai quy: tron, nep ngang mo, soc doc rat nhat, vanh co o tren"""
    h,w=256,512; y,x=np.mgrid[0:h,0:w]; v=y/h; f=fbm(w,h,5,42); g=fbm(w,h,60,43,3); wob=fbm(w,h,5,41)*34; fade=fbm(w,h,7,44); fold=np.sin((y+wob)*.33+2*np.sin(x/w*TAU*2))*ss(.4,.7,fade); st=np.cos(x/w*TAU*17+f*9)*ss(.45,.7,fbm(w,h,6,45)); pore=ss(.70,.80,fbm(w,h,70,46,2)); hgt=fold*(.25+.9*ss(.55,1,v))+st*.25+f*6+g*.7-pore*.5
    c=.76*np.array([.95,.895,.81])*(.86+.022*fold+.015*st+.30*(f-.5)+.07*(g-.5)-.05*pore)[...,None]*(1-.18*ss(.84,1,v))[...,None]*(1+.06*ss(.3,0,v))[...,None]; put(D,512,512,c,h2n(hgt,.5,True),np.clip(1-.5*ss(.86,1,v)-.35*ss(.08,0,v),0,1),.42+.12*g)
def tex_urchin(D,r):
    """vo cau gai (448x256, kinh-vi) + dai gai 64x256"""
    cv=Cv(448,256,2,True)
    for i in range(20):
        for j in range(24):
            for k in range(2): X=(i+.28+.44*k+.06*math.sin(j*2.1))*22.4; Y=8+j*10.4+k*5; cv.dot(X,Y,3.3 if k else 2.5,0,np.array([.46,.44,.27])*r.uniform(.75,1.1)); cv.dot(X,Y,1.3,3,(.72,.68,.48))
    for i in range(700): cv.dot(r.uniform(0,448),r.uniform(0,256),r.uniform(.8,1.4),-1,np.array([.34,.30,.19])*r.uniform(.6,1.1))
    c,n,a,z=cv.out(); g=fbm(448,256,20,51); A=a[...,None]; c=c*A+np.array([.15,.135,.075])*(.6+.8*g)[...,None]*(1-A); put(D,512,768,c,unit(n*A+h2n(g*3,.6)*(1-A)),.45+.5*a,.6)
    y,x=np.mgrid[0:256,0:64]; t=1-y/256; rib=np.cos(x/64*TAU*4); c=np.array([.085,.10,.045])*(1-t[...,None])+np.array([.40,.44,.25])*t[...,None]+np.array([.30,.27,.24])*(ss(.72,1,t)**2)[...,None]; put(D,960,768,c*(.85+.15*rib)[...,None],h2n(rib*2,.5,True),.4+.6*t,.5)
def tex_skin():
    D=atlas(); R=np.random.default_rng; tex_disc(D,R(9)); tex_star(D,R(10)); tex_dead(D,R(11)); tex_column(D); tex_urchin(D,R(12)); save(D,'skin',False)

# ============ LUOI ============
class Mesh:
    def __init__(s): s.p={k:dict(P=[],N=[],U=[],A=[],F=[],n=0) for k in('skin','plume')}
    def add(s,mat,P,N,U,A,F):
        q=s.p[mat]; P=np.asarray(P,float).reshape(-1,3); n=len(P); q['P'].append(P); q['N'].append(unit(np.asarray(N,float).reshape(-1,3))); q['U'].append(np.asarray(U,float).reshape(-1,2)); q['A'].append(np.broadcast_to(np.asarray(A,float).ravel(),(n,)).copy()); q['F'].append(np.asarray(F).reshape(-1,3)+q['n']); q['n']+=n
    def grid(s,mat,P,U,A,flip=False,N=None):
        """P: (i,j,3); cot dau = cot cuoi thi gop phap tuyen, hang chum ve mot diem cung gop"""
        a,b=P.shape[:2]; i,j=np.mgrid[0:a-1,0:b-1]; q=i*b+j; f=np.stack([q,q+1,q+b+1,q,q+b+1,q+b],-1).reshape(-1,3); f=f[:,::-1] if flip else f
        V=P.reshape(-1,3); g=V[f]; fn=np.cross(g[:,1]-g[:,0],g[:,2]-g[:,0]); ok=np.linalg.norm(fn,axis=1)>1e-12
        if N is None:
            N=np.zeros_like(V)
            for k in range(3): np.add.at(N,f[:,k],fn)
            N=N.reshape(a,b,3)
            if np.allclose(P[:,0],P[:,-1],atol=1e-7): t=N[:,0]+N[:,-1]; N[:,0]=t; N[:,-1]=t
            for e in(0,-1):
                if np.ptp(P[e],axis=0).max()<1e-5: N[e]=N[e].sum(0)
        s.add(mat,V,N,U,A,f[ok]); return unit(N)
    def merge(s,m,o):
        for k,q in m.p.items():
            if q['P']: s.add(k,np.concatenate(q['P'])+o,np.concatenate(q['N']),np.concatenate(q['U']),np.concatenate(q['A']),np.concatenate(q['F']))
def rect(x,y,w,h,pad=3): return lambda u,v:np.stack([(x+pad+np.asarray(u)*(w-2*pad))/S,(y+pad+np.asarray(v)*(h-2*pad))/S],-1)
R_DISC=rect(0,0,512,512,0); R_STAR=rect(512,0,512,512,0); R_DEAD=rect(0,512,512,512,2); R_COL=rect(512,512,512,256,2); R_URCH=rect(512,768,448,256,2); R_SPIN=rect(960,768,64,256,2)
card=lambda v:rect(v%4*256,v//4*320,256,320,2); pcard=lambda v:rect(v*256,640,256,192,2); scard=lambda v:rect(v*256,832,256,192,2)
def cards(m,uv,P,D,W,wid,L,bend,nrm,a0,a1,seg=2,sw=1.):
    """the moc tu P theo huong D, ngang W, uon theo bend; nrm = phap tuyen mem. Mat truoc quay ra ngoai"""
    # the dung: phap tuyen that (three.js lat mat sau van dung); the nam xuoi: phap tuyen mem
    fn=unit(np.cross(W,D+bend)); fl=np.sum(fn*nrm,-1)<0; W=np.where(fl[:,None],-W,W); fn=np.where(fl[:,None],-fn,fn); n=len(P); t=np.linspace(0,1,seg+1); cf=np.clip(np.sum(fn*unit(nrm),1),0,1)[:,None]; cf=ss(.30,.55,cf)*np.broadcast_to(sw,(n,))[:,None]; nx=unit(fn*(1.02-cf)+nrm*(cf*1.3+.15)+[0,.35,0]); wid,L,a0,a1=[np.broadcast_to(x,n) for x in(wid,L,a0,a1)]; q=np.arange(seg)[:,None]*2; f=np.concatenate([q+[0,1,3],q+[0,3,2]])
    for i in range(n):
        c=P[i]+D[i]*L[i]*t[:,None]+bend[i]*(t**2)[:,None]*L[i]; w=W[i]*wid[i]/2; V=np.stack([c-w,c+w],1); U=uv(i)(np.tile([0.,1.],(seg+1,1)),np.repeat(1-t[:,None],2,1)); NN=unit(nx[i]+D[i]*(t[:,None]*.35*cf[i]))
        m.add('plume',V,np.repeat(NN[:,None],2,1),U,np.repeat((a0[i]+(a1[i]-a0[i])*t)[:,None],2,1),f)
def sway(h): return .78*np.clip(h,0,1)**1.35

def crown_fn(r,R,Y0,lobes,deep,hang=0.):
    """mat tan chia thuy: P(s,theta), s=0 mieng, s=1 mep cup xuong"""
    th0=np.cumsum(r.uniform(.72,1.28,lobes)); th0=th0/th0[-1]*TAU; amp=r.uniform(.75,1.2,lobes); lift=r.uniform(-.6,1.,lobes); off=r.uniform(0,TAU); drop=r.permutation(np.linspace(.25,1.45,lobes))      # moi thuy ru mot khac
    def f(s,t):
        s,t=np.broadcast_arrays(np.asarray(s,float),np.asarray(t,float)); q=(t-off)%TAU; i=np.searchsorted(th0,q,'right')%lobes; lo=np.where(i==0,0,th0[i-1]); u=np.clip((q-lo)/(th0[i]-lo),0,1); L=np.sin(u*math.pi)**.55*amp[i]; bump=np.sin(u*math.pi)**2*lift[i]; g=ss(.28,.9,s); fi=s*math.radians(124)
        rad=R*(np.sin(np.minimum(fi,math.pi/2))**.9-.20*ss(math.pi/2,math.radians(124),fi))*(1-deep*.72*g+deep*g*L+.05*g*np.sin(t*13+4*s)); y=Y0+R*(.66*np.cos(fi)*(1+.25*g*L)+.30*g*bump*(deep>.3)-.05*np.exp(-(s/.16)**2)-.16*g*(1-L))-hang*ss(.45,1.,s)*(.12+np.sin(u*math.pi)**.7*drop[i]); rad=rad*(1-min(.16,hang/R*.2)*ss(.75,1.,s))
        return np.stack([np.cos(t)*rad,y,np.sin(t)*rad],-1)
    return f
def fnormal(f,s,t,e=.02):
    a=f(np.minimum(s+e,1.05),t)-f(np.maximum(s-e,.005),t); b=f(s,t+e*2)-f(s,t-e*2); return unit(np.cross(b,a))
def anemone(seed,H=.35,R=.136,col=.045,lean=(0,0),lobes=7,deep=.44,ncard=1340,seg=1,cs=16,cr=9,ds=(8,40),clen=.033,cwid=.030,hang=.062,bow=(.040,.02),tilt=(.26,.14)):
    """than tru cong + tan chia thuy ru xuong che mat duoi (hang, met) + the xuc tu. bow = do cong than, tilt = do nghieng tan"""
    r=np.random.default_rng(seed); m=Mesh(); top=H-R*.74; Ycol=top-R*.12; B=lambda y:np.stack([lean[0]*(np.maximum(y,0)/H)**1.7*H+bow[0]*np.sin(np.clip(y/H,0,1)*math.pi),0*y,lean[1]*(np.maximum(y,0)/H)**1.7*H+bow[1]*np.sin(np.clip(y/H,0,1)*math.pi)],-1); cx,sx,cz,sz=math.cos(tilt[0]),math.sin(tilt[0]),math.cos(tilt[1]),math.sin(tilt[1]); RT=np.array([[cz,sz,0],[-sz,cz,0],[0,0,1.]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]]); piv=np.array([0,top,0]); tl=lambda p:(p-piv)@RT.T+piv
    T,V=np.meshgrid(np.linspace(0,TAU,cs+1),np.linspace(0,1,cr)); pf=col*(1+.60*np.exp(-V/.07)+.18*np.exp(-((V-.25)/.25)**2)-.06*np.sin(V*9+seed)+.45*ss(.80,1.,V)); pf=pf*(1+.045*np.sin(T*3+V*5+seed)+.03*np.sin(T*5-V*11))*(1+.05*np.exp(-V/.05)*np.sin(T*5+seed)); y=V*Ycol; P=np.stack([np.cos(T)*pf,y,np.sin(T)*pf],-1)+B(y); m.grid('skin',P,R_COL(T/TAU,1-V),sway(y/H),flip=True)
    f0=crown_fn(r,R,top,lobes,deep,hang); f=lambda s,t:(lambda p:p+B(np.maximum(p[...,1],top-.25*R)))(tl(f0(s,t))); wt=lambda p:np.clip(.20+.66*np.clip(p[...,1]/H,0,1.1),.54,.88)
    sr,sc=ds; s=np.r_[.0,np.linspace(.16,1,sr-1)] if sr>5 else np.linspace(0,1,sr)**.85; t=np.linspace(0,TAU,sc+1); Sg,T=np.meshgrid(s,t,indexing='ij'); P=f(Sg,T); P[0]=P[0].mean(0); P[:,-1]=P[:,0]; m.grid('skin',P,R_DISC(.5+np.cos(T)*Sg*.48,.5+np.sin(T)*Sg*.48),wt(P),flip=False)
    k=2 if sr>5 else 1; rim=P[-1][::k]; tk=t[::k]; c=np.stack([np.cos(tk)*col*1.35,0*tk+Ycol-.002,np.sin(tk)*col*1.35],-1); c=c+B(c[:,1]); c[-1]=c[0]; Q=np.stack([rim,c]); U=np.stack([R_DISC(.5+np.cos(tk)*.47,.5+np.sin(tk)*.47),R_DISC(.5+np.cos(tk)*.34,.5+np.sin(tk)*.34)]); m.grid('skin',Q,U,wt(Q),flip=False)
    # xuc tu: thua o giua, day o mep. Nua tren cac the nga vao trong de mat truoc luon quay ra phia tho lan
    n=ncard; i=np.arange(n)+.5; s=.09+.935*(i/n)**.62; t=i*2.399963+r.normal(0,.1,n); s=np.clip(s+r.normal(0,.012,n),.085,1.03); P=f(s,t); N=fnormal(f,s,t); rad=unit(f(np.minimum(s+.03,1.06),t)-f(s-.03,t)); rnd=unit(r.normal(0,1,(n,3))); g=ss(.4,1,s)[:,None]
    ax=P-f(0,0); ax[:,1]=0; ax=unit(ax); soft=unit(np.where(s[:,None]<.56,ax*.65+N*.2+[0,.85,0],N*.55+ax*.35+[0,1.05,0])); up=(r.random(n)<np.where(s<.62,.30,.12) if sr>5 else s<0)[:,None]; D=unit(np.where(up,N-rad*.38+rnd*.42,np.where(s[:,None]<.56,N*(.62 if sr>5 else .95)-rad*.75,N*.34+rad*.85)+rnd*.28)); W=unit(np.where(up,np.cross(D,ax+rnd[:,::-1]*.5),np.cross(D,soft)+rnd[:,::-1]*.14)); W=unit(W-np.sum(W*D,1)[:,None]*D); L=clen*(R/.118)*r.uniform(.75,1.15,n)*(1.12-.30*ss(.5,1,s)); var=r.integers(0,8,n); bend=np.stack([0*L,-.10-.34*g[:,0],0*L],-1)+rnd*.12
    cards(m,lambda i:card(var[i]),P-N*.004,D,W,cwid*(R/.118)*r.uniform(.85,1.15,n),L,bend,soft,wt(P),np.clip(wt(P)+.14,0,1),seg,np.where(up[:,0],0.,1.)); return m
def blob(seed,H=.10,R=.055,ncard=46,cs=20,cr=9,seg=1,lean=(0,0)):
    """hai quy rut lai thanh cuc, dinh nhum, thoi lo it xuc tu"""
    r=np.random.default_rng(seed); m=Mesh(); T,V=np.meshgrid(np.linspace(0,TAU,cs+1),np.linspace(0,1,cr)); a=V*math.radians(166); rad=R*np.sin(np.clip(a+.55,0,math.pi))**.62; rad=np.where(V>=.999,R*.16,rad)*(1+.05*np.sin(T*4+seed)+.05*np.sin(T*9+V*4)*ss(.6,1,V)); y=H*np.sin(np.clip(V/.86,0,1)*math.pi/2)**.9-H*.16*ss(.86,1,V); rad=rad*(1+.28*np.exp(-V/.07))
    P=np.stack([np.cos(T)*rad+lean[0]*y,y,np.sin(T)*rad+lean[1]*y],-1); m.grid('skin',P,R_COL(T/TAU,.98-V*.9),sway(y/.35),flip=True)
    n=ncard; t=np.arange(n)*2.4; q=np.sqrt((np.arange(n)+.5)/n)*R*.30; O=np.stack([np.cos(t)*q+lean[0]*H,np.full(n,H*.86),np.sin(t)*q+lean[1]*H],-1); N=unit(np.stack([np.cos(t)*q/R*2.6,0*q+1,np.sin(t)*q/R*2.6],-1)); rnd=r.normal(0,.2,(n,3)); D=unit(N+rnd); W=unit(np.cross(D,rnd+[.01,0,0])); var=r.integers(0,8,n); cards(m,lambda i:card(var[i]),O,D,W,R*.62,R*r.uniform(.45,.75,n),rnd*.3,N,.62,.70,seg); return m
def group(lod):
    """7 con: to nho, nghieng, 2 con rut lai"""
    full=not lod; m=Mesh()
    #      x    z    cao  tan  than   nghieng      cong         nga tan     ru  thuy the hat
    rows=[(-.03,-.10,.375,.128,.032,(.10,-.04),(.050,.01),(-.16,-.15),.080,7,740,3),
          (.17,.04,.190,.138,.040,(.22,.20),(.0,.02),(.38,-.24),.055,8,690,5),
          (-.20,-.06,.265,.098,.027,(-.50,.06),(-.045,.02),(.05,.55),.050,6,520,11),
          (-.05,.16,.130,.106,.036,(-.10,.30),(0,0),(.46,.12),.032,7,520,17),
          (.23,-.17,.285,.078,.024,(.38,-.16),(.05,.0),(-.10,-.45),.035,5,300,23),
          (-.25,.15,.105,.050,.034,(-.20,.25),(0,0),(.30,.25),.014,5,140,41)]      # con cuoi rut nua chung: than map, tan be
    for x,z,H,R,c,l,bw,tl,hg,lb,n,sd in rows: m.merge(anemone(sd,H,R,c,l,lb,.42 if full else .24,n if full else max(16,n*10//95),1,12 if full else 4,7 if full else 3,(7,26) if full else (3,9),.034 if full else .050,.034 if full else .072,hg,bw,tl),np.array([x*.92,0,z]))
    m.merge(blob(31,.070,.046,30 if full else 5,16 if full else 6,8 if full else 4,1,(.2,.1)),np.array([.30,0,.10]))
    return m
def tube(m,path,rad,cs,uv,w,lump):
    """ong boc theo duong cong, dau tron"""
    n=len(path); t=unit(np.gradient(path,axis=0)); a=unit(np.cross(t,[1.,0,.2])); b=np.cross(a,t); T=np.linspace(0,TAU,cs+1); s=np.linspace(0,1,n)[:,None]; k=rad[:,None]*lump(s,T[None]); P=path[:,None]+(np.cos(T)[None,:,None]*a[:,None]+np.sin(T)[None,:,None]*b[:,None])*k[...,None]
    return P,m.grid('skin',P,uv(np.broadcast_to(T/TAU,(n,cs+1)),1-np.broadcast_to(s,(n,cs+1))),w(P),flip=True)
def deadman(lod):
    r=np.random.default_rng(4); m=Mesh(); H=.18; w=lambda P:np.clip(P[...,1]/H,0,1)**.8
    F=[(0,0,.178,.0235,.00,.02),(.040,-.012,.145,.0215,.35,-.10),(-.038,.010,.150,.0225,-.34,.10),(.010,.042,.118,.0215,.12,.55),(-.012,-.042,.126,.0205,-.10,-.50),(.058,.032,.088,.0200,.72,.42),(-.058,-.026,.082,.0200,-.78,-.34),(-.045,.046,.072,.0185,-.50,.60)]
    n,cs=(11,8) if not lod else (5,6)
    for i,(x,z,h,R,lx,lz) in enumerate(F if not lod else F[:6]):
        s=np.linspace(0,1,n)**(1 if not lod else .8); path=np.stack([x*(.55+.45*s)+lx*h*s**1.6*.55+.006*np.sin(s*5+i),h*s,z*(.55+.45*s)+lz*h*s**1.6*.55+.006*np.cos(s*4+i*2)],-1); rad=R*(1.0+.22*np.exp(-((s-.72)/.2)**2)-.05*np.sin(s*11+i))*np.sqrt(np.clip(1-np.clip((s-.80)/.20,0,1)**2,0,1)); rad[-1]=1e-7; rad*=1+.25*np.exp(-s/.10)
        sd=r.uniform(0,9); P,N=tube(m,path,rad,cs,R_DEAD,w,lambda s,T:1+.07*np.sin(T*2+sd+s*4)+.05*np.sin(T*3-s*9+sd))
        k=int(h*R/.0035*(135 if not lod else 14)); a=r.uniform(.24,.99,k)**.8*(n-1); b=(np.arange(k)*.618%1)*cs; i0=np.minimum(a.astype(int),n-2); j0=np.minimum(b.astype(int),cs-1); fa=(a-i0)[:,None]; fb=(b-j0)[:,None]; mix=lambda Q:(Q[i0,j0]*(1-fa)+Q[i0+1,j0]*fa)*(1-fb)+(Q[i0,j0+1]*(1-fa)+Q[i0+1,j0+1]*fa)*fb; O=mix(P); NN=unit(mix(N)); ok=O[:,1]>.062; O,NN=O[ok],NN[ok]; rn=r.normal(0,1,O.shape); D=unit(NN+rn*.35+[0,.1,0]); W=unit(np.cross(D,rn)); var=r.integers(0,4,len(O)); cards(m,lambda i:pcard(var[i]),O-NN*.002,D,W,.0165 if not lod else .036,.0105 if not lod else .015,rn*.1,NN,w(O),np.clip(w(O)+.05,0,1),1)
    TT,V=np.meshgrid(np.linspace(0,TAU,(18 if not lod else 9)+1),np.linspace(0,1,5 if not lod else 3)); rr=.074*np.cos(V*math.pi/2)**.7*(1+.12*np.sin(TT*3+1)+.07*np.sin(TT*5)); rr[-1]=0; P=np.stack([np.cos(TT)*rr*1.1,.030*np.sin(V*math.pi/2),np.sin(TT)*rr],-1); m.grid('skin',P,R_DEAD(TT/TAU,.99-.16*V),w(P),flip=True); return m
def seastar(lod):
    m=Mesh(); nx,ny=(13,8) if not lod else (6,4); curl=[.50,.22,-.30,.28,-.34]; und=[.5,1.7,3.1,4.4,5.5]; K=1/.33
    def place(i,x,y,z):
        q=x/STAR; a=i*TAU/5+curl[i]*np.clip(q,0,1.1)**2.2; return np.stack([x*np.cos(a)-y*np.sin(a),z+.0045*(1+np.sin(q*4.5+und[i]))*q,x*np.sin(a)+y*np.cos(a)],-1)
    for i in range(5):
        t=np.linspace(0,1,nx)**.92; t[-1]=.997; v=np.sin(np.linspace(-1,1,ny+1)*math.pi/2); X,V=np.meshgrid(t,v,indexing='ij'); W=star_w(X); x=X*STAR; lim=x*math.tan(math.pi/5); y=V*np.minimum(W,lim); z=star_h(X,y)-.004*(abs(V)>.999)*(W<=lim+1e-6)
        a0=i*TAU/5; U=R_STAR(.5+(x*math.cos(a0)-y*math.sin(a0))*K,.5+(x*math.sin(a0)+y*math.cos(a0))*K); P=place(i,x,y,z); e=1e-4; f=lambda X,y:place(i,X*STAR,y,star_h(X,np.clip(y,-star_w(X)*.985,star_w(X)*.985)))
        yy=np.clip(y,-W*.93,W*.93); N=np.cross(f(X,yy+e)-f(X,yy-e),f(np.clip(X+.004,0,.985),yy)-f(np.clip(X-.004,0,.98),yy)); N=np.where(N[...,1:2]<0,-N,N); N[0]=[0,1,0]; m.grid('skin',P,U,1.,flip=False,N=unit(N))
        if lod: continue
        for sg in(-1,1):      # dai gai trang o mep canh
            for q in np.linspace(.30,.93,10):
                w=float(star_w(np.array(q))); pt=lambda q,k,z:place(i,np.array([q*STAR]),np.array([sg*w*k]),np.array([z]))[0]; a=pt(q,.86,.0065*(1-.5*q)); D=unit(pt(q,1.3,.0045)-a); W2=unit(pt(q+.03,.86,.0065*(1-.5*q))-a); cards(m,lambda _:scard(2+int(q*50)%2),a[None],D[None],W2[None],.0125,.0075,np.zeros((1,3)),unit(D+[0,1.2,0])[None],1.,1.,1)
    return m
def urchin(lod):
    m=Mesh(); r=np.random.default_rng(2); R=.035; Hh=.0225; a,b=(9,20) if not lod else (5,8); T,V=np.meshgrid(np.linspace(0,TAU,b+1),np.linspace(0,1,a)); shp=lambda an,T:np.stack([np.sin(an)**.9*R*np.cos(T),Hh*.80+Hh*np.cos(an),np.sin(an)**.9*R*np.sin(T)],-1); nrm=lambda an,t:unit(np.stack([np.sin(an)*np.cos(t)/R,np.cos(an)/Hh,np.sin(an)*np.sin(t)/R],-1))
    m.grid('skin',shp((1-V)*math.radians(128),T),R_URCH(T/TAU,1-V),1.,flip=True)
    n=390 if not lod else 48; i=np.arange(n)+.5; c=1-(i/n)**1.12*1.52; an=np.arccos(c); t=i*2.399963; O=shp(an,t); N=nrm(an,t); rn=r.normal(0,1,(n,3)); D=unit(N+rn*(.20+.30*ss(.75,.95,c))[:,None]+[0,.12,0]); L=r.uniform(.0095,.0165,n); L=np.where((O+D*L[:,None])[:,1]<.0008,(.0008-O[:,1])/np.minimum(D[:,1],-1e-3),L); L=np.clip(L,.004,.0165); rd=.00075 if not lod else .0016; A=unit(np.cross(D,rn)); Bn=np.cross(D,A); ang=np.arange(3)*TAU/3
    for k in range(n):
        off=(np.cos(ang)[:,None]*A[k]+np.sin(ang)[:,None]*Bn[k])*rd; V4=np.r_[O[k]-N[k]*.001+off,[O[k]+D[k]*L[k]]]; NN=np.r_[unit(off)+N[k]*.5,[D[k]]]; m.add('skin',V4,NN,R_SPIN(np.array([0,.33,.66,.33]),np.array([1,1,1,1-r.uniform(.88,1)])),1.,[[0,1,3],[1,2,3],[2,0,3]])
    g=52 if not lod else 12; i=np.arange(g)+.5; an=np.arccos(1-i/g*1.45); t=i*2.4+1; O=shp(an,t); N=nrm(an,t); W=unit(np.cross(N,r.normal(0,1,(g,3)))); Lc=np.minimum(.0145,np.where(N[:,1]<0,(O[:,1]-.0005)/np.maximum(-N[:,1],.05),1)); cards(m,lambda i:scard(i%2),O-N*.001,N,W,.021 if not lod else .030,Lc,N*0,N,1.,1.,1); return m
def build():
    return dict(anemone=anemone(3),anemone_lod1=anemone(3,deep=.26,ncard=205,seg=1,cs=6,cr=4,ds=(5,16),clen=.042,cwid=.058),anemone_group=group(0),anemone_group_lod1=group(1),deadman=deadman(0),deadman_lod1=deadman(1),seastar=seastar(0),seastar_lod1=seastar(1),urchin=urchin(0),urchin_lod1=urchin(1))

# ============ GHI GLB ============
def write(nodes):
    B=bytearray(); J=dict(asset=dict(version='2.0',generator='tho-lan fjord/life.py'),scene=0,scenes=[dict(nodes=list(range(len(nodes))))],nodes=[],meshes=[],materials=[],textures=[],images=[],samplers=[dict(magFilter=9729,minFilter=9987,wrapS=33071,wrapT=33071)],accessors=[],bufferViews=[],extensionsUsed=['EXT_texture_webp','KHR_mesh_quantization'],extensionsRequired=['EXT_texture_webp','KHR_mesh_quantization'])
    def view(b,t=None,stride=None):
        while len(B)%4: B.append(0)
        J['bufferViews'].append(dict(buffer=0,byteOffset=len(B),byteLength=len(b),**({'target':t} if t else {}),**({'byteStride':stride} if stride else {}))); B.extend(b); return len(J['bufferViews'])-1
    def acc(a,ct,ty,t,norm=False,mm=False,stride=None):
        d=dict(bufferView=view(a.tobytes(),t,stride),componentType=ct,count=len(a),type=ty)
        if norm: d['normalized']=True
        if mm: d['min']=[float(x) for x in a.min(0)]; d['max']=[float(x) for x in a.max(0)]
        J['accessors'].append(d); return len(J['accessors'])-1
    for mi,k in enumerate(('skin','plume')):
        for part,q in(('color',84 if k=='skin' else 80),('normal',80 if k=='skin' else 72),('orm',76)):
            b=io.BytesIO(); Image.open(f'{TMP}{k}_{part}.png').save(b,'WEBP',quality=q,method=6,alpha_quality=90); J['images'].append(dict(mimeType='image/webp',bufferView=view(b.getvalue()),name=f'life_{k}_{part}')); J['textures'].append(dict(sampler=0,extensions=dict(EXT_texture_webp=dict(source=len(J['images'])-1))))
        t=mi*3; mt=dict(name='life_'+k,pbrMetallicRoughness=dict(baseColorTexture=dict(index=t),metallicRoughnessTexture=dict(index=t+2),metallicFactor=0.,roughnessFactor=1.),normalTexture=dict(index=t+1,scale=1. if k=='skin' else .4),occlusionTexture=dict(index=t+2))
        if k=='plume': mt.update(alphaMode='MASK',alphaCutoff=.4,doubleSided=True)
        J['materials'].append(mt)
    for i,(name,m) in enumerate(nodes.items()):
        soft=name.startswith(('anemone','deadman')); pr=[]
        for mi,k in enumerate(('skin','plume')):
            q=m.p[k]
            if not q['P']: continue
            P,N,U,A,F=[np.concatenate(q[x]) for x in 'PNUAF']
            if 'seastar' in name: P=P*.86      # sai canh ~0.25 m
            if 'seastar' not in name: P[:,1]=np.maximum(P[:,1],0)      # khong loi xuong duoi mat bam
            at=dict(POSITION=acc(P.astype('<f4'),5126,'VEC3',34962,mm=True),NORMAL=acc(np.c_[np.round(unit(N)*127),np.zeros(len(N))].astype('i1'),5120,'VEC3',34962,True,stride=4),TEXCOORD_0=acc((np.clip(U,0,1)*65535+.5).astype('<u2'),5123,'VEC2',34962,True))
            if soft: at['COLOR_0']=acc(np.c_[np.full((len(P),3),255),np.round(np.clip(A,0,1)*255)].astype('u1'),5121,'VEC4',34962,True)
            pr.append(dict(attributes=at,indices=acc(F.ravel().astype('<u2'),5123,'SCALAR',34963),material=mi))
        J['meshes'].append(dict(name=name,primitives=pr)); J['nodes'].append(dict(name=name,mesh=i))
    while len(B)%4: B.append(0)
    J['buffers']=[dict(byteLength=len(B))]; j=json.dumps(J,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    with open(OUT,'wb') as h: h.write(struct.pack('<4sII',b'glTF',2,28+len(j)+len(B))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(B),b'BIN\0')+B)
def check():
    b=open(OUT,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+n]); bn=b[28+n:]; A=J['accessors']; V=J['bufferViews']; print('file',round(len(b)/1e6,3),'MB')
    for i in J['images']: v=V[i['bufferView']]; im=Image.open(io.BytesIO(bn[v['byteOffset']:v['byteOffset']+v['byteLength']])); print('  ',i['name'],im.size,im.mode,v['byteLength']//1024,'KB')
    off=lambda a:V[A[a]['bufferView']]['byteOffset']
    for nd in J['nodes']:
        p=J['meshes'][nd['mesh']]['primitives']; t=[A[q['indices']]['count']//3 for q in p]; lo=np.min([A[q['attributes']['POSITION']]['min'] for q in p],0); hi=np.max([A[q['attributes']['POSITION']]['max'] for q in p],0); s=''
        for q in p:
            at=q['attributes']; c=A[at['POSITION']]['count']; P=np.frombuffer(bn,'<f4',c*3,off(at['POSITION'])).reshape(-1,3); Nn=np.frombuffer(bn,'i1',c*4,off(at['NORMAL'])).reshape(-1,4)[:,:3]/127.; F=np.frombuffer(bn,'<u2',A[q['indices']]['count'],off(q['indices'])).reshape(-1,3); g=P[F]; fn=np.cross(g[:,1]-g[:,0],g[:,2]-g[:,0]); s+=f" | {J['materials'][q['material']]['name']} mat-thuan {np.mean(np.sum(fn*Nn[F].mean(1),1)>0):.2f}"
            if 'COLOR_0' in at: c4=np.frombuffer(bn,np.uint8,c*4,off(at['COLOR_0'])).reshape(-1,4); s+=f" rgb_min {c4[:,:3].min()} a {c4[:,3].min()/255:.2f}..{c4[:,3].max()/255:.2f}"
        print(f"{nd['name']:20s} tris {sum(t):5d} {t} size {np.round(hi-lo,3)} minY {lo[1]:.4f} tam {np.round((lo+hi)[[0,2]]/2,3)}{s}")

# ============ RENDER THU (den pin gan may, nen xanh den) ============
def shot(name,cam,tgt,res=(640,560),tint=(1,1,1),lens=35,spp=20,copies=None,lit=1.):
    import bpy; from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True); C=bpy.context; D=bpy.data; sc=C.scene; bpy.ops.import_scene.gltf(filepath=OUT); z=lambda p:Vector((p[0],-p[2],p[1])); copies=copies or [(name,(0,0,0),0,1,tint)]; src={o.name:o for o in sc.objects if o.type=='MESH'}; cache={}
    def tinted(mt,t,soft):
        k=(mt.name,t,soft)
        if k in cache: return cache[k]
        m=mt.copy(); nt=m.node_tree; bs=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); im=next(n for n in nt.nodes if n.type=='TEX_IMAGE' and 'color' in n.image.name); x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; x.inputs[7].default_value=(*t,1); nt.links.new(im.outputs[0],x.inputs[6]); nt.links.new(x.outputs[2],bs.inputs['Base Color'])
        if 'plume' in mt.name:      # giong three.js: alpha texture * COLOR_0.a > 0.4
            g=nt.nodes.new('ShaderNodeMath'); g.operation='MULTIPLY'; g.inputs[1].default_value=1; nt.links.new(im.outputs[1],g.inputs[0])
            if soft: vc=nt.nodes.new('ShaderNodeVertexColor'); nt.links.new(vc.outputs[1],g.inputs[1])
            h=nt.nodes.new('ShaderNodeMath'); h.operation='GREATER_THAN'; h.inputs[1].default_value=.4; nt.links.new(g.outputs[0],h.inputs[0]); nt.links.new(h.outputs[0],bs.inputs['Alpha'])
        cache[k]=m; return m
    for n,p,ry,s,t in copies:
        o=src[n].copy(); o.data=src[n].data.copy(); sc.collection.objects.link(o); o.rotation_mode='XYZ'; o.location=z(p); o.rotation_euler=(0,0,ry); o.scale=(s,)*3
        for i in range(len(o.material_slots)): o.data.materials[i]=tinted(o.data.materials[i],tuple(t),n.startswith(('anem','dead')))
    for o in src.values(): D.objects.remove(o)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=90,y_subdivisions=90,size=5); g=C.object; co=np.empty(len(g.data.vertices)*3,np.float32); g.data.vertices.foreach_get('co',co); co=co.reshape(-1,3); q=np.hypot(co[:,0],co[:,1]); co[:,2]=(np.sin(co[:,0]*9+1)*np.cos(co[:,1]*7)*.03+np.sin(co[:,0]*21+co[:,1]*17)*.012)*ss(.7,1.3,q); g.data.vertices.foreach_set('co',co.ravel()); g.data.shade_smooth(); mt=D.materials.new('rock'); mt.use_nodes=True; nt=mt.node_tree; bs=nt.nodes['Principled BSDF']; nz=nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=18; nz.inputs['Detail'].default_value=9; cr=nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color=(.022,.022,.02,1); cr.color_ramp.elements[1].color=(.17,.10,.10,1); cr.color_ramp.elements[0].position=.35; cr.color_ramp.elements[1].position=.75; nt.links.new(nz.outputs[0],cr.inputs[0]); nt.links.new(cr.outputs[0],bs.inputs['Base Color']); bp=nt.nodes.new('ShaderNodeBump'); bp.inputs['Distance'].default_value=.02; nt.links.new(nz.outputs[0],bp.inputs['Height']); nt.links.new(bp.outputs[0],bs.inputs['Normal']); bs.inputs['Roughness'].default_value=.85; g.data.materials.append(mt)
    w=D.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value=(.010,.045,.055,1); bg.inputs[1].default_value=.9; c=D.objects.new('c',D.cameras.new('c')); sc.collection.objects.link(c); sc.camera=c; c.data.clip_start=.01; c.data.lens=lens; c.location=z(cam); d=z(tgt)-z(cam); c.rotation_euler=d.to_track_quat('-Z','Y').to_euler(); dist=d.length
    l=D.objects.new('t',D.lights.new('t','SPOT')); l.data.energy=80*dist**2*lit; l.data.spot_size=math.radians(62); l.data.spot_blend=.8; l.data.shadow_soft_size=.02; l.data.color=(1,.95,.86); sc.collection.objects.link(l); right=d.cross(Vector((0,0,1))).normalized(); l.location=c.location+right*dist*.30+Vector((0,0,dist*.16)); l.rotation_euler=(z(tgt)-l.location).to_track_quat('-Z','Y').to_euler()
    sc.render.engine='CYCLES'; sc.cycles.samples=spp; sc.cycles.use_denoising=True; sc.cycles.max_bounces=4; sc.cycles.transparent_max_bounces=14; sc.render.resolution_x,sc.render.resolution_y=res; sc.view_settings.view_transform='AgX'; sc.render.threads_mode='FIXED'; sc.render.threads=2; sc.render.filepath=TMP+'r.png'; bpy.ops.render.render(write_still=True); return Image.open(TMP+'r.png').convert('RGB')
W_=(1,1,1); CR=(1,.88,.70); OR=(1,.42,.13)
def sheets(which):
    def row(ims,out):
        I=Image.new('RGB',(sum(i.width for i in ims),ims[0].height)); x=0
        for i in ims: I.paste(i,(x,0)); x+=i.width
        I.save(PRE+f'life_{out}.jpg',quality=86)
    if 'anemone' in which: row([shot('anemone',(.12,.34,.72),(0,.21,0)),shot('anemone',(.1,.62,.34),(0,.27,0),tint=OR)],'anemone')
    if 'close' in which: row([shot('anemone',(.10,.36,.34),(.01,.27,0),res=(900,700))],'anemone_close')
    if 'group' in which: row([shot('anemone_group',(.25,.62,1.25),(0,.13,0),res=(900,640))],'anemone_group')
    if 'deadman' in which: row([shot('deadman',(.08,.20,.42),(0,.085,0)),shot('deadman',(.05,.20,.19),(0,.12,0))],'deadman')
    if 'seastar' in which: row([shot('seastar',(.0,.36,.24),(0,0,0)),shot('seastar',(.12,.10,.17),(.03,.0,.02))],'seastar')
    if 'urchin' in which: row([shot('urchin',(.05,.13,.16),(0,.018,0)),shot('urchin',(.0,.05,.13),(0,.018,0))],'urchin')
    if 'lod' in which: row([shot('',(.0,.42,1.5),(.0,.12,0),res=(1100,480),lens=32,copies=[('anemone',(-.72,0,0),0,1,W_),('anemone_lod1',(-.42,0,0),0,1,W_),('deadman',(-.14,0,.1),0,1,CR),('deadman_lod1',(.08,0,.1),0,1,CR),('anemone_group_lod1',(.62,0,0),0,1,W_),('seastar_lod1',(-.1,0,.42),0,1,W_),('urchin_lod1',(.16,0,.42),0,1,W_)])],'lod1')
    if 'scene' in which: row([shot('',(.25,.75,1.7),(.0,.12,0),res=(1100,720),lens=30,copies=[('anemone_group',(-.35,0,-.1),.4,1,W_),('anemone_group',(.45,0,-.45),2.2,1.05,OR),('anemone',(.22,0,.16),1,.8,CR),('anemone',(-.9,0,-.5),3,1,OR),('deadman',(.52,0,.28),1,1,CR),('deadman',(-.75,0,.28),2,.9,W_),('seastar',(.05,0,.5),.5,1,W_),('urchin',(-.28,0,.52),0,1,W_),('urchin',(.34,0,.62),1,.9,W_),('urchin',(-.5,0,.62),1,1.1,W_)])],'scene')
if __name__=='__main__':
    a=sys.argv[1:] or ['all']
    if a[0] in('tex','all'): tex_plume(); tex_skin()
    if a[0] in('geo','all','tex'): write(build()); check()
    if a[0]=='check': check()
    if a[0] in('shot','all'): sheets(a[1:] or ['anemone','close','group','deadman','seastar','urchin','lod','scene'])
