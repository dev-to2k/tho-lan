"""Bo texture PBR lat kin + bau troi. Chay: python3 textures.py [sky sand rubble reef dark]"""
import glob, numpy as np
from PIL import Image
from scipy import ndimage as nd
E='/root/w/ref/env/'; OUT='/root/w/tho-lan/public/assets/textures/'

def load(name,kind,size=1024):
    im=Image.open(glob.glob(f'{E}*/{name}/1k/{name}_{kind}_1k.jpg')[0])
    im=im.convert('RGB') if kind in('diff','arm','nor_gl') else im
    a=np.asarray(im).astype(np.float32); a/= 65535 if a.max()>255 else 255
    if a.ndim==3 and kind in('disp','ao','rough'): a=a[...,0]
    if a.shape[0]!=size: a=nd.zoom(a,[size/a.shape[0]]*2+[1]*(a.ndim-2),order=1,mode='grid-wrap',grid_mode=True)
    return a
def noise(n,lo,hi,seed):
    """nhieu bang thong tuan hoan (FFT), chuan hoa N(0,1); lo,hi = so chu ky tren 1 o gach"""
    r=np.random.default_rng(seed); f=np.fft.fft2(r.standard_normal((n,n)))
    k=np.fft.fftfreq(n)*n; R=np.hypot(k[None],k[:,None])
    w=np.where((R>=lo)&(R<=hi),1/np.maximum(R,1)**1.2,0)
    a=np.real(np.fft.ifft2(f*w)); return ((a-a.mean())/a.std()).astype(np.float32)
def normal(h,strength):
    """hang 0 = tren nen kenh green = +dh/drow (OpenGL Y+)"""
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))/2; dy=(np.roll(h,-1,0)-np.roll(h,1,0))/2
    n=np.stack([-dx*strength,dy*strength,np.ones_like(h)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def dec(t): n=t*2-1; n[...,2]=np.maximum(n[...,2],.05); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def blendn(a,b): n=np.stack([a[...,0]+b[...,0],a[...,1]+b[...,1],a[...,2]*b[...,2]],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def blur(a,s): return nd.gaussian_filter(a,[s,s]+[0]*(a.ndim-2),mode='wrap')
def n01(a): lo,hi=np.percentile(a,[.5,99.5]); return np.clip((a-lo)/(hi-lo),0,1)
def flat(c,s=90,k=.8):
    """khu loang mau lon de gach lat khong lo lap"""
    m=blur(c,s); return np.clip(c-(m-c.mean((0,1)))*k,0,1)
def img(a): return Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8'))
def save(name,c,n,ao,ro,h,q=82):
    img(c).save(f'{OUT}{name}_color.webp',quality=q,method=6); img(n*.5+.5).save(f'{OUT}{name}_normal.webp',quality=max(q,84),method=6)
    img(np.stack([ao,ro,h],-1)).save(f'{OUT}{name}_orh.webp',quality=q-4,method=6); print(name,c.mean((0,1)).round(2))
def mix(a,b,m): return a*(1-m[...,None])+b*m[...,None]
def col(*c): return np.array(c,np.float32)

def frags(n,count,size,seed,twist=.5):
    """rac manh san ho gay (que cong, co u) len luoi n x n: do cao + mau"""
    r=np.random.default_rng(seed); H=np.zeros((n,n),np.float32); C=np.zeros((n,n,3),np.float32)
    pal=np.array([[.70,.65,.56],[.72,.67,.58],[.62,.57,.49],[.76,.72,.65],[.66,.52,.49],[.55,.52,.42],[.74,.60,.55]])
    for i in range(count):
        L=size*min(r.lognormal(0,.45),2.5); R=min(L*r.uniform(.13,.24),size*.3); P=int(L*.75+R*2)+2
        y,x=np.mgrid[-P:P+1,-P:P+1].astype(np.float32); a=r.uniform(0,2*np.pi); u=x*np.cos(a)+y*np.sin(a); v=-x*np.sin(a)+y*np.cos(a)
        v=v-r.uniform(-twist,twist)*u*u/L
        def cap(u,v,L,R):
            uu=np.clip(u,-L/2,L/2); RR=R*(1-.35*(uu/L+.5)); RR=RR*(1+.13*np.sin(uu/R*2.3+i)+.08*np.sin(uu/R*5.1+i*3)); return RR*RR-(v*v+(u-uu)**2)
        d=cap(u,v,L,R)
        if r.random()<.45:
            b=r.uniform(.5,1.1)*r.choice([-1,1]); bu=u*np.cos(b)+v*np.sin(b); bv=-u*np.sin(b)+v*np.cos(b); d=np.maximum(d,cap(bu-L*.25,bv,L*.5,R*.8))
        z=np.sqrt(np.maximum(d,0)); z=np.where(d>0,z+r.uniform(0,R*1.2)+u/L*R*r.uniform(-.6,.6),0)
        cy,cx=r.integers(0,n,2); g=np.ix_((np.arange(-P,P+1)+cy)%n,(np.arange(-P,P+1)+cx)%n)
        m=z>H[g]; c=pal[r.integers(len(pal))]*r.uniform(.78,1.12)
        H[g]=np.where(m,z,H[g]); C[g]=np.where(m[...,None],c,C[g])
    return H,C

def sand():
    n=2048; f=np.fft.fft2(np.random.default_rng(3).standard_normal((n,n))); k=np.fft.fftfreq(n)*n; KX,KY=np.meshgrid(k,k)
    w=np.exp(-((KY-17)**2/(2*2.1**2)+(KX-2)**2/(2*4.2**2))); z=np.fft.ifft2(f*w)          # song cat ~12 cm tren o 2 m
    ph=np.angle(z)+.22*noise(n,20,60,5); amp=.35+.65*ss(.1,1.0,np.abs(z)/np.abs(z).mean())
    rip=(1-np.abs(np.sin((ph+.45*np.sin(ph))/2)))**1.25*amp                                # dinh nhon, mang tron
    rip=blur(rip,5); g=load('sandy_gravel','diff',n); g=g/g.mean((0,1)); gn=dec(load('sandy_gravel','nor_gl',n)); sh=load('shell_floor_01','diff',n); sh=flat(sh,60,1)/sh.mean((0,1))
    gr=noise(n,350,1000,9)*.6+noise(n,120,400,10)*.5
    h=rip*26+noise(n,2,9,11)*5+gr*.55
    fh,fc=frags(n,900,15,21,.3); fm=(fh>0)&(fh>rip*9+3)                                     # vun vo so, san ho don o mang song
    h2=np.where(fm,h+fh*.7,h); N=blendn(normal(blur(h2,.65),.88),gn)
    c=col(.80,.735,.62)*(1+.045*gr[...,None])*g**.9; c=c*mix(np.ones_like(c),sh,.45*(1-rip))
    c=mix(c,c*col(.80,.79,.78),ss(.55,0,rip)*.75); c=c*(1+.035*noise(n,2,8,12)[...,None])
    sp=noise(n,500,1020,30)>2.9; c[sp]*=.62; c=np.where(fm[...,None],mix(c,fc*1.05*(1+.06*gr[...,None]),np.full((n,n),.8)),c)
    ao=np.clip(1-.55*n01(blur(h2,14)-h2)**1.3,0,1); save('sand',np.clip(c,0,1),N,ao,np.clip(.9+.04*gr-.1*fm,0,1),n01(h2),74)

def encrust(c,h,seed,amt=1.,n=1024):
    """tao san ho hong, tao o-liu, bot bien cam nho; bam theo chi tiet anh goc"""
    L=c.mean(2); D=np.clip(L/np.maximum(blur(L,14),.03),.45,1.6)[...,None]; d=noise(n,40,300,seed+9)
    turf=ss(-.5,.7,noise(n,3,14,seed)+.35*noise(n,20,90,seed+1)+.3*d)
    pink=ss(.5,1.5,noise(n,2,9,seed+2)+.45*noise(n,20,80,seed+3)+.12*d)*ss(.15,.5,h)
    mauve=ss(.9,1.7,noise(n,2,8,seed+4)+.4*noise(n,20,80,seed+5)+.1*d)
    orange=ss(1.9,2.3,noise(n,8,28,seed+6)+.35*noise(n,30,90,seed+7)+.1*d); pale=ss(1.5,1.8,noise(n,9,30,seed+8)+.4*noise(n,30,90,seed+10))
    v=(1+.10*d)[...,None]
    out=mix(c,col(.33,.30,.19)*D*v,turf*.78*amt); out=mix(out,col(.52,.39,.37)*D**.9*v,pink*.68*amt); out=mix(out,col(.37,.28,.31)*D*v,mauve*.6*amt)
    out=mix(out,col(.52,.34,.20)*D*v,orange*.55*amt); out=mix(out,col(.72,.69,.60)*D*v,pale*.55*amt)
    return np.clip(out,0,1),(blur(pink,1.5)*3+turf*d*1.1+blur(orange,1.5)*5+mauve*2)*amt
def rock(name,out,seed,amt,gain,k=.8,sat=1.,deep=1.):
    c=flat(load(name,'diff'),110,k)*gain; c=c.mean(2,keepdims=True)*(1-sat)+c*sat; h=n01(load(name,'disp')); N=dec(load(name,'nor_gl')); ao=load(name,'ao'); ro=load(name,'rough')
    c,b=encrust(np.clip(c,0,1),h,seed,amt); N=blendn(N,normal(b,.55*deep)); save(out,c,N,ao,np.clip(ro*.9+.05,.35,1),n01(h*100+b))
def rubble():
    n=1024; base=flat(load('coast_sand_03','diff'),40,1); base=base/base.mean((0,1))*col(.56,.51,.43); bh=n01(load('coast_sand_03','disp'))
    h1,c1=frags(n,1500,26,1); h2,c2=frags(n,650,46,2); g=noise(n,60,500,4)
    top=h2>h1*.9; H=np.where(top,h2,h1); C=np.where(top[...,None],c2,c1); m=H>2.5; d=noise(n,90,500,6); H=np.where(m,H+d*.35+3,bh*4)
    c=np.where(m[...,None],C*(1+.10*d[...,None]),base*.85); ao=np.clip(1-.11*np.maximum(blur(H,9)-H,0),.15,1)*np.clip(1-.09*np.maximum(blur(H,3)-H,0),.3,1)
    al=ss(.1,1.2,noise(n,3,12,8)+.4*g)*.55; c=mix(c,c*col(.62,.60,.40),al); pk=ss(.8,1.4,noise(n,4,16,15)+.3*g)*.6*m; c=mix(c,c.mean(2,keepdims=True)*col(1.05,.72,.74),pk)
    c=c*(.45+.55*ao[...,None]); save('rubble',np.clip(c,0,1),normal(blur(H,.8),.62),ao,np.clip(.82+.05*g,0,1),n01(H))
def sky():
    a=np.load('/tmp/kloofendal_48d_partly_cloudy_puresky.npy'); m=np.median(a[:512].mean(2)); b=a/m*.52   # npy: HDR 2k tu look.py
    L=b.mean(2,keepdims=True); b=L+(b-L)*1.35; b=np.maximum(b*col(.93,1.0,1.06),0); b=b*(1+b/9)/(1+b); b=np.clip(b*1.28,0,1)**(1/2.2)
    img(b).save(OUT+'sky.jpg',quality=88,subsampling=0)
if __name__=='__main__':
    import sys
    for s in sys.argv[1:] or ['sky','sand','rubble','reef','dark']:
        if s=='reef': rock('coral_fort_wall_02','reefrock',100,.95,.80)
        elif s=='dark': rock('dark_rock_02','darkrock',300,.42,1.75,sat=.6,deep=.6)
        else: globals()[s]()
