"""Que du tom tu che: tre manh, day du quan tay cam, moc thep gi, moi ca buoc day cuoc. Chay: python3 que.py
Giu cua file cu: node lure_rod va lure_rod_lod1 (moi node MOT primitive, code doc thang mesh.material), goc o cho nam, que chi ve -Z, ngon z=-0,7047, can z=+0,088. Don vi tinh: mm."""
from kit import *
bpy.ops.wm.read_factory_settings(use_empty=True)
S=1024; AT=Atlas(S); AT.m=np.zeros((S,S)); TAU=2*np.pi; rng=np.random.default_rng; BZ=88.; POLE=700.; WR=(20.,176.); LA=(660.,697.); FIX=(318.,331.)
NO=[10.,137.,259.,392.,508.,622.]; KX=[.3,-.5,.55,-.35,.5,-.4]; KY=[.0,.35,-.4,.5,-.3,.35]
def ctr(s):
    """truc tre: gay nhe o moi mau, hoi cong"""
    s=np.asarray(s,float); x=.6*np.sin(s*.0045+.3);y=-1.6*np.sin(np.pi*np.clip((s-88)/612,-.2,1))
    for n,a,b in zip(NO[1:],KX[1:],KY[1:]): d=np.maximum(s-n,0); w=np.maximum(POLE-n,1); x=x+np.radians(a)*(d-d*d/w)*.9; y=y+np.radians(b)*(d-d*d/w)*.9
    return np.stack([x,y,BZ-s],-1)
def bump(s,c,w): return np.exp(-((s-c)/w)**2)
def rpole(s):
    r=6.0-1.75*s/POLE
    for k,n in enumerate(NO): r=r+.75*bump(s,n,2.2)+.30*bump(s,n+4.,2.)-.22*bump(s,n+1.9,.9)+.22*bump(s,n-5,7)
    return r
def rad(s):
    s=np.asarray(s,float); r=rpole(s); w=ss(WR[0]-.3,WR[0]+.8,s)*ss(WR[1]+.3,WR[1]-.8,s); r=r+w*(1.15+.18*np.sin(s*.09)-.25*bump(s,92,38)); w=ss(LA[0]-.2,LA[0]+.9,s)*ss(LA[1]+.2,LA[1]-.9,s); r=r+w*(1.1+.25*np.sin(s*.3)); w=ss(FIX[0]-.2,FIX[0]+.6,s)*ss(FIX[1]+.2,FIX[1]-.6,s); return r+w*.75
def N3(s,a,fs,fa,o=4,sd=1): sd=int(sd); return fbm(np.stack([s*fs,np.cos(a)*fa+40,np.sin(a)*fa+40],-1),o,sd)
def put(x,y,c,H,ao,r,me,mu,mv,k=1.):
    h,w=H.shape; n=hnormal(H,mu,mv,k); AT.put(dict(col=c,n=n,ao=np.clip(ao,.35,1),r=np.clip(r,.04,1),a=np.ones((h,w))),x,y); AT.m[y:y+h,x:x+w]=me; return (x,y,w,h)
def grid(w,h,s0,s1): s=s0+(np.arange(w)+.5)/w*(s1-s0); a=(1-(np.arange(h)+.5)/h)*TAU; return np.meshgrid(s,a)
RUST=lambda s,a,sd,fs=.35,fa=1.6:(N3(s,a,fs,fa,4,sd),N3(s,a,fs*4,fa*3.2,3,sd+3))
def rust(s,a,sd,fs=.35,fa=1.6):
    m,f=RUST(s,a,sd,fs,fa); c=mix(A([.060,.033,.022]),A([.215,.085,.034]),ss(.36,.66,.6*m+.4*f)); c=mix(c,A([.38,.17,.060]),ss(.60,.76,f)*.6); met=ss(.44,.32,m)*.75; c=mix(c,A([.25,.225,.205]),met*.75); return c,.14*(f-.5)+.10*(m-.5),.86-.34*met,met
def cord(s,a,R,p,sd):
    """soi day du quan sat: tra ve cao do, mau, mon. co = vi tri ngang soi"""
    wob=.22*np.sin(s*.31+sd)+.16*np.sin(s*.83)+.10*np.sin(a*2+s*.2); ph=s/p+a/TAU+wob; co=ph%1; turn=np.floor(ph); rn=(np.sin(turn*12.9898+sd)*43758.5)%1; q=np.sqrt(np.clip(1-(2*co-1)**2,0,1)); tw=.5+.5*np.sin(a*R/1.15*TAU/1.7+co*4.2+turn*2.1); gap=1-q
    H=p*.46*q+.10*tw*q+.16*(rn-.5)*q; f=N3(s,a,1.7,9,3,sd+2); return H+.07*(f-.5),q,tw,rn,f
def pole_strip(x,y,w,h,s0,s1):
    s,a=grid(w,h,s0,s1); R=rpole(s); mu,mv=(s1-s0)/w,TAU*R.mean()/h; H=np.zeros_like(s); fib=N3(s,a,.02,11,4,5)-.5; fine=N3(s,a,.05,26,3,6)-.5; big=N3(s,a,.010,1.3,4,11); mid=N3(s,a,.045,2.4,4,12); nd=sum(bump(s,n+1,5.5) for n in NO)
    H+=.22*fib+.16*fine; c=mix(A([.40,.262,.108]),A([.205,.122,.048]),ss(.34,.66,.55*mid+.45*(fib+.5))); c=mix(c,A([.30,.27,.205]),ss(.50,.68,big)*.6)   # tre phoi nang bac mau
    c=mix(c,A([.27,.26,.11]),ss(.57,.72,N3(s,a,.014,1.1,3,21))*.35); c=c*(1+.55*fine+.35*fib)[...,None]
    for k,n in enumerate(NO):   # mau tre: gan moc, vet cat mat canh
        d=s-n-.7*np.sin(a*3+k)-.35*np.sin(a*7); c=mix(c,A([.11,.065,.032]),bump(d,1.9,1.5)*.95); c=mix(c,A([.47,.34,.17]),bump(d,-.6,1.5)*.5); c=mix(c,A([.43,.39,.29]),bump(d,6.5,4)*.35); H+=.16*bump(d,.2,.7)-.30*bump(d,1.9,.6)+.12*bump(d,4.2,.6); b=k*2.6+1.9; da=(a-b+np.pi)%TAU-np.pi; e=np.hypot((s-n-4.6)/3.1,da*5.5/2.4); H+=.62*ss(1,.45,e)-.35*ss(.55,.2,e); c=mix(c,A([.20,.125,.06]),ss(1.15,.8,e)*.6); c=mix(c,A([.43,.33,.20]),ss(.62,.4,e)*.8); c=mix(c,A([.07,.04,.02]),ss(.22,.08,e)*.8)
    ck=np.zeros_like(s); r=rng(3)   # nut doc theo tho
    for _ in range(15): s2,a2,L=r.uniform(190,690),r.uniform(0,TAU),r.uniform(14,60); da=(a-a2-.06*np.sin(s*.13+a2)+np.pi)%TAU-np.pi; ck=np.maximum(ck,np.exp(-(da*R/.16)**2)*ss(1,.55,np.abs(s-s2)/L))
    H-=.42*ck; c=mix(c,A([.06,.036,.018]),ck*.85); sc=np.zeros_like(s)   # vet xuoc trang
    for _ in range(46): s2,a2,L,k=r.uniform(180,700),r.uniform(0,TAU),r.uniform(2,11),r.uniform(-.25,.25); da=(a-a2-k*(s-s2)/5+np.pi)%TAU-np.pi; sc=np.maximum(sc,np.exp(-(da*R/.13)**2)*ss(1,.6,np.abs(s-s2)/L)*r.uniform(.4,1))
    H-=.09*sc; c=mix(c,A([.58,.45,.27]),sc*.7); mold=ss(.60,.70,N3(s,a,.35,5,3,31))*ss(.45,.6,mid); c=mix(c,A([.055,.045,.032]),mold*.65); foot=ss(.62,.8,N3(s,a,.07,2,3,41))*ss(420,690,s); c=mix(c,A([.46,.48,.44]),foot*.5)
    pol=np.maximum(ss(255,182,s),ss(30,10,s))*(.55+.9*mid); pol=np.clip(pol,0,1); c=mix(c,c*A([.72,.58,.46]),pol*.8); ro=.66+.20*fib+.10*mold-.14*ss(.5,.35,big); ro=ro*(1-pol)+(.27+.18*mid)*pol; H=H*(1-.45*pol); ao=1-.42*nd*.5-.5*ck; me=np.zeros_like(s)
    for z0,z1 in (WR,LA,FIX):
        for z,d in ((z0,-1),(z1,1)): q=ss(5,0,(s-z)*d)*((s-z)*d>-.1); ao=ao*(1-.5*q); c=c*(1-.38*q)[...,None]
    # day du xanh bac mau, cho long ban tay om thi bet, tham mo hoi va bong
    m=(s>WR[0])&(s<WR[1]); h_,q,tw,rn,f=cord(s,a,7,1.75,1.); d=N3(s,a,.02,1.4,4,51); pal=np.clip(bump(s,95,48)*1.15*(.55+.8*d),0,1); cc=mix(A([.045,.115,.110]),A([.13,.225,.195]),ss(.2,.8,.5*f+.3*tw+.3*rn)); cc=mix(cc,A([.30,.325,.265]),ss(.52,.74,N3(s,a,.03,1.6,4,52))*.7); cc=mix(cc,A([.072,.062,.043]),pal*.80); cc=cc*(.32+.68*q**.6)[...,None]*(.86+.2*tw)[...,None]; cc=mix(cc,A([.46,.36,.20]),ss(.60,.72,N3(s,a,.25,4,3,55))*(1-q)*.5); hh=np.where(h_>.62,.62+(h_-.62)*(1-.65*pal),h_); fr=ss(.66,.76,N3(s,a,2.2,14,2,57))*(1-pal); cc=mix(cc,A([.42,.45,.38]),fr*.45); mm=m[...,None]; c=np.where(mm,cc,c); H=np.where(m,hh,H); ro=np.where(m,.84-.10*tw-(.50*pal),ro); ao=np.where(m,.45+.55*q,ao)
    # day kem gi: cho buoc vet nut va cho buoc moc
    for (z0,z1),p,sd in ((LA,1.45,7.),(FIX,1.45,3.)):
        m=(s>z0)&(s<z1); h_,q,tw,rn,f=cord(s,a,5.5,p,sd); rc,rh,rr,rm=rust(s,a,60+int(sd),.5,2.2); h_=p*.48*q+rh*.6+.25*(rn-.5)*q; rc=mix(rc,A([.22,.20,.18]),(rn>.62)*.35*q); mm=m[...,None]; c=np.where(mm,rc*(.22+.78*q)[...,None],c); H=np.where(m,h_,H); ro=np.where(m,rr,ro); me=np.where(m,rm*q,me); ao=np.where(m,.4+.6*q,ao)
    for z0,z1 in (LA,FIX):   # nuoc gi chay ra tre
        for z,d,L in ((z0,-1,26),(z1,1,9)): t=(s-z)*d; st=ss(L,0,t)*(t>0)*ss(.38,.62,N3(s,a,.02,3.5,3,71)); c=mix(c,A([.30,.115,.035]),st*.62)
    return put(x,y,np.clip(c,0,1),H,ao,ro,me,mu,mv,.95)
# ---- tam anh
STR=((0.,200.,0,232),(200.,452.,236,176),(452.,700.,416,176)); RS=[pole_strip(0,y,1024,h,a,b) for a,b,y,h in STR]
HL=168.; PT=8
def hook_tex():
    s,a=grid(1024,56,0,HL); c,H,ro,me=rust(s,a,80,.16,1.5); pit=ss(.60,.72,N3(s,a,.7,3.5,3,83)); H=H*1.3-.16*pit; c=mix(c,A([.05,.028,.02]),pit*.7); br=np.clip(ss(HL-21,HL-3,s+6*(N3(s,a,.2,2,3,84)-.5))+ss(.66,.74,N3(s,a,.05,1.4,3,85))*.5,0,1); c=mix(c,A([.52,.50,.47]),br*.9); ro=ro*(1-br)+.30*br; me=np.maximum(me,br*.95); H=H*(1-.7*br); return put(0,596,c,H,1-.3*pit,ro,me,HL/1024,8.2/56,.9)
def fish_tex():
    """u: 0 duoi -> 1 mom; v: 0/1 = bung, .5 = song lung"""
    w,h=600,300; t,v=np.meshgrid((np.arange(w)+.5)/w,1-(np.arange(h)+.5)/h); g=np.abs(v-.5)*2; x=t*58; yv=v*34; n=lambda f,o,sd:fbm(np.stack([x*f,yv*f,x*0+sd],-1),o,sd); m=n(.16,4,3); f=n(1.1,3,4)
    c=mix(A([.050,.105,.120]),A([.085,.19,.19]),m); c=mix(c,A([.40,.47,.47]),ss(.24,.46,g+.10*(m-.5))); c=mix(c,A([.66,.66,.61]),ss(.5,.85,g)); c=mix(c,A([.62,.52,.22]),bump(g,.37+.03*np.sin(t*6),.035)*.55*ss(.95,.75,t)); mo=ss(.52,.62,n(.42,3,8))*ss(.4,.2,g); c=mix(c,A([.028,.06,.075]),mo*.6)
    p=1.15; i=np.floor(x/p); yy=yv/p*1.1+.5*(i%2); u=(x/p)%1; w_=(yy%1)-.5; scl=np.hypot(u,w_*1.05); body=ss(.75,.70,t)*ss(.02,.07,t); rim=bump(scl,.80,.10)*body; H=.11*(1-ss(0,1,scl))*body+.05*(f-.5); c=c*(1-.24*rim)[...,None]; c=mix(c,A([.82,.84,.82]),bump(scl,.45,.22)*body*ss(.25,.5,g)*.30)
    ro=.34+.22*(f-.5)+.14*rim; me=.30*ss(.25,.5,g)*ss(1.,.8,g)
    op=.755+.055*np.cos((g-.45)*2.6); d=t-op; H+=.34*ss(-.004,.006,d)*ss(.20,.35,g)*ss(1.,.85,g)*ss(.11,.03,d); c=mix(c,A([.055,.03,.03]),bump(d,-.004,.006)*ss(.15,.3,g)*ss(1,.9,g)*.9); c=mix(c,A([.44,.10,.075]),bump(d,-.022,.022)*ss(.45,.7,g)*ss(1.05,.9,g)*.75*(.5+m)); hd=ss(.755,.80,t); c=mix(c,mix(A([.20,.25,.24]),A([.56,.55,.49]),ss(.2,.6,g)),hd*.55)
    for sg in (-1,1): e=np.hypot((t-.895)*58,(v-.5-sg*.185)*34*.80); H+=.40*ss(2.25,1.5,e)-.1*ss(1.1,.8,e); c=mix(c,A([.60,.56,.44]),ss(2.35,2.1,e)); c=mix(c,A([.10,.09,.08]),bump(e,2.25,.20)*.8); c=mix(c,A([.030,.032,.036]),ss(1.20,.95,e)); c=mix(c,A([.50,.54,.56]),ss(.9,.1,e)*.22); ro=np.where(e<2.2,.14,ro); me=np.where(e<2.2,0,me)
    mth=bump(g,.60-.9*(t-.93),.014)*ss(.925,.94,t); c=mix(c,A([.05,.03,.03]),mth*.9); H-=.25*mth
    tie=sum(bump(t,q,.012) for q in TIE); c=c*(1-.35*np.clip(tie,0,1))[...,None]; H-=.30*np.clip(tie,0,1); c=mix(c,A([.40,.14,.10]),ss(.70,.80,n(.30,3,12))*.35*body); return put(0,656,np.clip(c,0,1),H,1-.3*rim-.3*np.clip(tie,0,1),ro,me,58/w,34/h,.9)
TIE=(.16,.50,.74)
def fin_tex():
    w,h=168,200; u,v=np.meshgrid((np.arange(w)+.5)/w,1-(np.arange(h)+.5)/h); a=np.arctan2(v-.5,u+.25); ray=.5+.5*np.cos(a*88); f=fbm(np.stack([u*9,v*9,u*0],-1),3,3); c=mix(A([.17,.19,.155]),A([.43,.43,.33]),ray*.6+.5*(f-.3)); c=mix(c,A([.085,.10,.095]),ss(.72,.98,u+.15*(f-.5))*.75); return put(608,656,c,.16*ray,.8+.2*ray,.42+.15*f,0*f,.09,.09,.9)
def end_tex():
    """mat cat ong tre: vong tho, ruot rong toi"""
    w=144; x,y=np.meshgrid((np.arange(w)+.5)/w*2-1,1-(np.arange(w)+.5)/w*2); r=np.hypot(x,y); a=np.arctan2(y,x); f=fbm(np.stack([x*14,y*14,x*0],-1),3,2); c=mix(A([.46,.36,.21]),A([.24,.155,.08]),ss(.4,.65,f)); c=mix(c,A([.16,.10,.05]),ss(.86,.98,r)*.7); ho=ss(.50,.40,r+.03*np.sin(a*5)); c=mix(c,A([.025,.016,.010]),ho); return put(784,656,c,-1.1*ho+.2*f,1-.5*ho,.8+0*f,0*f,.085,.085,.8)
def cord_tex():
    """soi day du roi (tren) va day kem xoan (duoi), chay doc theo u"""
    s,a=grid(1024,32,0,150); tw=.5+.5*np.sin(s*3.2+a); f=N3(s,a,1,3,3,91); c=mix(A([.045,.11,.105]),A([.16,.25,.21]),tw*.7+.5*(f-.3)); c=mix(c,A([.36,.39,.32]),ss(.62,.74,f)*.4); R1=put(0,960,c,.20*tw+.05*f,.6+.4*tw,.8+0*f,0*f,150/1024,5.5/32,.9); s,a=grid(1024,24,0,120); c,H,ro,me=rust(s,a,95,.3,1.); return R1,put(0,996,c,H,1+0*H,ro,me,120/1024,4.5/24,.8)
HK=hook_tex(); FI=fish_tex(); FN=fin_tex(); EN=end_tex(); CO,WI=cord_tex()
def line_tex():
    w,h=80,80; f=rng(1).random((h,w)); c=np.ones((h,w,3))*A([.46,.52,.50]); return put(936,656,c,0*f,1+0*f,.16+.1*f,0*f,1,1)
LI=line_tex()
# ---- hinh
def sweep(M,C,r,ns,uvf,cap0=None,cap1=None,ell=None,a0=0.,bulge=None):
    C=A(C,float); T=nz(np.gradient(C,axis=0)); P=[];U=[]; r=np.broadcast_to(r,(len(C),)); x=A([1.,0,0]); an=np.linspace(0,1,ns+1)
    if abs(T[0]@x)>.9: x=A([0,1.,0])
    y=None
    for i in range(len(C)):
        if y is None: x=nz(x-T[i]*(x@T[i]))
        else: x=nz(x-T[i]*(x@T[i]))
        y=np.cross(x,T[i]); q=an*TAU+a0; ex,ey=(1,1) if ell is None else ell[i]; P.append(C[i]+(r[i]+(0 if bulge is None else bulge(i,q)))[...,None]*(np.cos(q)[:,None]*x*ex+np.sin(q)[:,None]*y*ey) if bulge else C[i]+r[i]*(np.cos(q)[:,None]*x*ex+np.sin(q)[:,None]*y*ey)); U.append(np.c_[np.full(ns+1,uvf[i]),an])
    P=np.concatenate(P);U=np.concatenate(U); F=gridf(len(C),ns+1); fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); ce=np.repeat((C[:-1]+C[1:])/2,ns,0); ce=np.r_[ce,ce]; F=F if (fn*(P[F].mean(1)-ce)).sum()>0 else F[:,::-1]; return P,U,F
def smooth(C,n):
    from scipy.interpolate import CubicSpline
    C=A(C,float); t=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; return CubicSpline(t/t[-1],C)(np.linspace(0,1,n))
def uvr(U,R,pad=1.5): return AT.uv(U,R,pad)
def helix(s0,turns,pitch,off,n,a0): t=np.linspace(0,1,n); s=s0+t*turns*pitch; a=a0+t*turns*TAU; r=rad(s)+off; return ctr(s)+np.stack([np.cos(a)*r,np.sin(a)*r,0*a],-1)
def build(l):
    M=Mesh(); g=l==0; ns=12 if g else 6
    for (s0,s1,_,_),R in zip(STR,RS):
        if g:
            sv=[s0,s1]; [sv.extend([n-7,n-.2,n+1.9,n+4.2,n+9]) for n in NO]
            for z0,z1 in (WR,LA,FIX): sv+=[z0-.3,z0+.9,z1-.9,z1+.3]
            sv+=[74,108,200,230,295,350,420,455,540,575,645,678,700]
        else: sv=[s0,s1]+[n+.5 for n in NO[1:]]+[WR[0]-.3,WR[0]+.9,WR[1]-.9,WR[1]+.3,LA[0]-.3,LA[0]+.9]
        sv=np.unique(np.round([q for q in sv if s0<=q<=s1],2)); sv=sv[np.r_[True,np.diff(sv)>.5]]; P,U,F=sweep(M,ctr(sv),rad(sv),ns,(sv-s0)/(s1-s0),bulge=lambda i,q,sv=sv:(LA[0]<sv[i]<LA[1])*2.35*np.exp(-((q-np.pi/2)/.42)**2)); M.add(P,vn(P,F),uvr(U,R),F)
    for s,d in ((0.,1),(POLE,-1)):   # hai dau cat
        a=np.linspace(0,TAU,ns,endpoint=False); r=float(rad(s)); c=ctr(s); P=[c+A([0,0,d*.0])]+[c+A([np.cos(q)*r,np.sin(q)*r,0]) for q in a]; U=[(.5,.5)]+[(.5+.49*np.cos(q),.5+.49*np.sin(q)) for q in a]; F=[[0,i+1,(i+1)%ns+1] for i in range(ns)]; F=A(F) if d>0 else A(F)[:,::-1]; M.add(P,np.tile(A([0,0,float(d)]),(ns+1,1)),uvr(U,EN),F)
    # moc thep: nam tren lung tre, buoc kem, uon cong nguoc len
    e=ctr(POLE); top=lambda s: ctr(s)+A([0,rpole(s)+.95,0]); p0=[top(651.),top(672.),top(694.)]; y0=p0[2][1]; cz=-690.45; R=13.; x=p0[2][0]; th=np.radians(np.linspace(0,142,11 if g else 6)); arc=[A([x-.6*np.sin(q),y0+R-R*np.cos(q)-.0,cz-R*np.sin(q)]) for q in th]; C=A(p0+[A([x,y0-.3,-630.]),A([x+.2,y0+.15,-662.])]+arc) if g else A([p0[0],A([x,y0,-640.])]+arc); L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(C,axis=0),axis=1))]; r=1.25*np.clip((L[-1]-L)/11,0.03,1)**.8; r[0]=.9
    P,U,F=sweep(M,C,r,8 if g else 4,L/L[-1]*.997); M.add(P,vn(P,F),uvr(U,HK),F)
    # ca moi
    n=13 if g else 7; t=np.linspace(0,1,n)**.92; hh=np.interp(t,[0,.06,.2,.45,.7,.86,.95,1],[1.1,1.35,3.0,5.9,6.3,5.1,3.1,.7]); ww=np.interp(t,[0,.06,.2,.45,.7,.86,.95,1],[.6,.8,1.9,3.5,3.9,3.3,2.1,.5]); yb=y0-1.35-np.interp(t,[0,.2,.5,.74,1],[3.4,3.3,5.9,6.25,5.4]); Cf=np.c_[x+.9*np.sin(t*3.0+.3)-.3,yb,-621-52*t]
    k=13 if g else 7
    P=[];U=[]
    for i in range(n):
        for j in range(k): b=j/(k-1)*TAU-np.pi/2; P.append(Cf[i]+A([np.cos(b)*ww[i],np.sin(b)*hh[i],0])); U.append((t[i]*.996+.002,j/(k-1)))
    P=A(P);F=gridf(n,k); fn=np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]); ce=np.repeat(Cf[:-1],k-1,0);ce=np.r_[ce,ce]; F=F if (fn*(P[F].mean(1)-ce)).sum()>0 else F[:,::-1]; M.add(P,vn(P,F),uvr(U,FI),F)
    def fin(pts,uv,tri):
        P=A(pts,float); F=A(tri); nn=nz(np.cross(P[F[0][1]]-P[F[0][0]],P[F[0][2]]-P[F[0][0]])); w=uvr(uv,FN); M.add(P,np.tile(nn,(len(P),1)),w,F); M.add(P,np.tile(-nn,(len(P),1)),w,F[:,::-1])
    b=Cf[0]; fin([b+A([0,1.0,-1.5]),b+A([0,-1.0,-1.5]),b+A([.8,5.6,9.5]),b+A([.5,2.6,7.6]),b+A([.2,-.1,4.2]),b+A([1.0,-3.8,8.0]),b+A([1.4,-7.2,10.5])],[(0,.58),(0,.42),(1,.98),(.78,.72),(.45,.5),(.78,.28),(1,.02)],[[0,4,3],[0,3,2],[0,1,4],[1,5,4],[1,6,5]])
    if g:
        T=lambda q,up: A([np.interp(q,t,Cf[:,0]),np.interp(q,t,yb)+up*np.interp(q,t,hh)*.93,-621-52*q]); a,bb,c=T(.50,-1),T(.36,-1),T(.22,-1); fin([a,bb,c,bb+A([.3,-2.6,2.0]),c+A([.4,-1.4,1.5])],[(.1,.2),(.1,.5),(.1,.8),(.9,.45),(.8,.8)],[[0,3,1],[1,3,4],[1,4,2]])
        for sg in (-1,1): p=T(.72,0)+A([sg*3.5,-2.0,0]); fin([p,p+A([sg*.3,-1.8,.6]),p+A([sg*2.4,-2.2,8.8]),p+A([sg*1.9,.1,6.6])],[(0,.4),(0,.6),(1,.7),(.8,.3)],[[0,1,2],[0,2,3]])
    # cuoc buoc ca vao moc
    for k_,q in enumerate(TIE if g else ()):
        z=-621-52*q; cy=np.interp(q,t,yb); cx=np.interp(q,t,Cf[:,0]); H_=np.interp(q,t,hh); W_=np.interp(q,t,ww); hi=y0+1.55; lo=cy-H_*.97; 
        for e_ in range((2,1,2)[k_]): a=np.linspace(0,TAU,11); m=(hi+lo)/2; hh_=(hi-lo)/2; yy=m+hh_*np.sin(a); wd=np.where(yy>cy,np.interp(yy,[cy,cy+H_,hi],[W_*1.04,1.5,.6]),W_*1.04*np.sqrt(np.clip(1-((yy-cy)/H_)**2,0,1))); C=np.stack([np.interp(yy,[lo,hi],[cx,x])+np.cos(a)/np.maximum(np.abs(np.cos(a)),.25)*np.abs(np.cos(a))**.0*wd*np.minimum(1,np.abs(np.cos(a))*3),yy,z+e_*.9-.9+.5*np.sin(a+k_+e_)],-1); P,U,F=sweep(M,C,.20,3,np.linspace(.1,.9,11)); M.add(P,vn(P,F),uvr(U,LI,8),F)
        if k_==1: continue
        tail=smooth([A([x,hi,z]),A([x+2.,hi+1.2,z-2]),A([x+4.5,hi+2.6,z-1+k_]),A([x+6.5,hi+2.2+k_,z+2])],8); P,U,F=sweep(M,tail,.16,3,np.linspace(.1,.9,8)); M.add(P,vn(P,F),uvr(U,LI,8),F)
    if g:   # soi day du roi o dau vong quan, duoi kem xoan
        C=helix(WR[1]-4.2,1.6,2.3,.70,17,.4); e1=C[-1]; d=nz(C[-1]-C[-2]); out=nz((e1-ctr(WR[1]))*[1,1,0]); C=np.r_[C,smooth([e1,e1+d*3+out*.8+A([0,0,-1.5]),e1+d*6+out*2.6+A([0,-1.8,-6]),e1+d*6+out*2.2+A([0,-5.0,-12])],6)[1:]]; P,U,F=sweep(M,C,.88,5,np.linspace(0,.6,len(C))); M.add(P,vn(P,F),uvr(U,CO),F)
        C=helix(WR[0]+3,1.3,3.2,.62,13,2.2); P,U,F=sweep(M,C,.85,5,np.linspace(.62,1,len(C))); M.add(P,vn(P,F),uvr(U,CO),F)
        for z,a in ((671.,.35),(325.,2.5)):
            o=A([np.cos(a),np.sin(a),0]); b=ctr(z)+o*rad(z); ax=nz(o+A([0,0,.9])); s1=nz(np.cross(ax,[0,0,1.])); s2=np.cross(ax,s1)
            for sg in (0,np.pi): tt=np.linspace(0,1,9); C=b-ax*.6+ax*tt[:,None]*9.5+(s1*np.cos(tt*13+sg)[:,None]+s2*np.sin(tt*13+sg)[:,None])*(.62*(1-.3*tt))[:,None]; P,U,F=sweep(M,C,.56,4,np.linspace(.6,.95,9)); M.add(P,vn(P,F),uvr(U,WI),F)
    return M.get()

if __name__=='__main__':
    from PIL import Image
    g=GLB('que.py, tu dung'); ims=(srgb(AT.c),AT.n*.5+.5,np.stack([AT.ao,AT.r,AT.m],-1)); ti=[g.tex(webp(img(a) if k<2 else img(a).resize((512,512),Image.LANCZOS),q)) for k,(a,q) in enumerate(zip(ims,(80,76,72)))]; g.j['samplers'][0].update(wrapS=33071,wrapT=33071); print('anh KB',[v['byteLength']//1024 for v in g.j['bufferViews']])
    g.j['materials']=[dict(name='lure_rod',pbrMetallicRoughness=dict(baseColorTexture=dict(index=ti[0]),metallicRoughnessTexture=dict(index=ti[2]),metallicFactor=1,roughnessFactor=1),normalTexture=dict(index=ti[1]),occlusionTexture=dict(index=ti[2]))]
    for i,nm in enumerate(('lure_rod','lure_rod_lod1')):
        P,N,UV,F,C=build(i); ar=np.linalg.norm(np.cross(P[F[:,1]]-P[F[:,0]],P[F[:,2]]-P[F[:,0]]),axis=1); F=F[ar>1e-5]; u=np.unique(F); re=np.zeros(len(P),int); re[u]=np.arange(len(u)); P,N,UV,F=P[u]*.001,nz(N[u]),UV[u],re[F]
        g.j['meshes'].append(dict(name=nm,primitives=[g.prim(P,N,UV,F,0)])); g.j['nodes'].append(dict(name=nm,mesh=i)); g.j['scenes'][0]['nodes'].append(i); print(nm,len(F),'tam giac',len(P),'dinh',P.min(0).round(4),P.max(0).round(4))
    os.makedirs(OUT,exist_ok=True); g.save(OUT+'/lure_rod-blender.glb'); print(os.path.getsize(OUT+'/lure_rod-blender.glb')//1024,'KB'); [img(a).save(f'{OUT}/anh_{k}.png') for a,k in zip(ims,('mau','normal','orm'))]
