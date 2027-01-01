# Nướng normal sóng và caustics lặp kín theo thời gian, tính khúc xạ thật (Snell) cho 3 bước sóng.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
rng=np.random.default_rng(7)
OUT='/root/w/tho-lan/public/assets/water/'
def spectrum(N,L,kmin,kmax,slope,frames,T):
    k1=np.fft.fftfreq(N,1/N); kx,ky=np.meshgrid(k1,k1); m=np.hypot(kx,ky); m[0,0]=1
    K=2*np.pi*m/L
    ang=np.arctan2(ky,kx)
    amp=m**(-slope)*np.exp(-(kmin/m)**2)*(m<=kmax)*(0.35+0.65*np.cos(ang-0.6)**2); amp[0,0]=0
    h0=(rng.normal(size=(N,N))+1j*rng.normal(size=(N,N)))*amp
    w=np.sqrt(9.81*K*np.tanh(K*50)); w0=2*np.pi/T; w=np.round(w/w0)*w0
    H=[]
    for f in range(frames):
        t=f/frames*T
        H.append(np.real(np.fft.ifft2(h0*np.exp(1j*w*t))))
    return np.array(H)
# normal map sóng 512
h=spectrum(512,8,2,90,2.6,1,8)[0]; h/=h.std()
gx=np.roll(h,-1,1)-np.roll(h,1,1); gy=np.roll(h,-1,0)-np.roll(h,1,0)
s=0.30/np.sqrt((gx**2+gy**2).mean()); n=np.stack([-gx*s,gy*s,np.ones_like(h)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
Image.fromarray(((n*.5+.5)*255).astype('u1')).save(OUT+'waves_n.webp',quality=92)
# caustics
F,N,L,T=32,256,5.0,4.0
H=spectrum(N,L,1.6,14,2.3,F,T); H*=0.022/H.std()
S=4; M=N*S
def up(a):
    A=np.fft.fft2(a); B=np.zeros((M,M),complex); h_=N//2
    B[:h_,:h_]=A[:h_,:h_];B[:h_,-h_:]=A[:h_,-h_:];B[-h_:,:h_]=A[-h_:,:h_];B[-h_:,-h_:]=A[-h_:,-h_:]
    return np.real(np.fft.ifft2(B))*S*S
xs=(np.arange(M)+.5)/M*L; X,Y=np.meshgrid(xs,xs)
atlas=np.zeros((4*N,8*N,3),'f4')
for f in range(F):
    a=up(H[f]); d=L/M
    gx=(np.roll(a,-1,1)-np.roll(a,1,1))/(2*d); gy=(np.roll(a,-1,0)-np.roll(a,1,0))/(2*d)
    for c,(depth,ior) in enumerate([(2.6,1.325),(2.6,1.334),(2.6,1.345)]):
        q=(1-1/ior)*depth
        px=((X+gx*q)%L)/L*N; py=((Y+gy*q)%L)/L*N
        ix=np.floor(px).astype(int);iy=np.floor(py).astype(int);fx=px-ix;fy=py-iy
        I=np.zeros(N*N)
        for dx,dy,w in((0,0,(1-fx)*(1-fy)),(1,0,fx*(1-fy)),(0,1,(1-fx)*fy),(1,1,fx*fy)):
            I+=np.bincount((((iy+dy)%N)*N+(ix+dx)%N).ravel(),w.ravel(),N*N)
        I=I.reshape(N,N)/(S*S); I=gaussian_filter(I,.55,mode='wrap')
        r,cc=divmod(f,8); atlas[r*N:(r+1)*N,cc*N:(cc+1)*N,c]=I
print('mean',atlas.mean(),'max',atlas.max(),np.percentile(atlas,[5,50,95,99]))
e=np.clip(atlas/6,0,1)**.5   # mã hóa sqrt, dải 0..6
Image.fromarray((e*255).astype('u1')).save(OUT+'caustics.webp',quality=82)
Image.fromarray((e[:N*2,:N*3]*255).astype('u1')).save('/tmp/ca.png')
