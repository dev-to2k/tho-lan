"""Nhieu 3D bang numba: nhanh, khong phu thuoc hat giong ngoai."""
import numpy as np, numba as nb
from numba import njit, prange
nb.set_num_threads(3)
K=dict(fastmath=True,cache=True,inline='never')
@njit(fastmath=True,cache=True)
def h3(i,j,k,s):
    n=(np.uint32(i&0xffffffff)*np.uint32(374761393))^(np.uint32(j&0xffffffff)*np.uint32(668265263))^(np.uint32(k&0xffffffff)*np.uint32(2246822519))^(np.uint32(s)*np.uint32(3266489917))
    n=np.uint32(n); n=np.uint32((n^(n>>np.uint32(15)))*np.uint32(2246822519)); n=np.uint32((n^(n>>np.uint32(13)))*np.uint32(3266489917)); n=np.uint32(n^(n>>np.uint32(16)))
    return float(n)/4294967296.0
@njit(fastmath=True,cache=True)
def vn(x,y,z,s):
    i=int(np.floor(x));j=int(np.floor(y));k=int(np.floor(z));x-=i;y-=j;z-=k
    u=x*x*x*(x*(x*6-15)+10);v=y*y*y*(y*(y*6-15)+10);w=z*z*z*(z*(z*6-15)+10)
    a=h3(i,j,k,s)*(1-u)+h3(i+1,j,k,s)*u; b=h3(i,j+1,k,s)*(1-u)+h3(i+1,j+1,k,s)*u
    c=h3(i,j,k+1,s)*(1-u)+h3(i+1,j,k+1,s)*u; d=h3(i,j+1,k+1,s)*(1-u)+h3(i+1,j+1,k+1,s)*u
    return ((a*(1-v)+b*v)*(1-w)+(c*(1-v)+d*v)*w)*2-1
@njit(fastmath=True,cache=True)
def fbm(x,y,z,o,s):
    r=0.;a=1.;t=0.
    for q in range(o):
        r+=a*vn(x,y,z,s+q);t+=a;a*=.5
        x,y,z=(.8*x+.6*z)*2.03+5.1,y*2.03+9.7,(-.6*x+.8*z)*2.03+1.3
        x,y=.8*x-.6*y,.6*x+.8*y
    return r/t
@njit(fastmath=True,cache=True)
def wor(x,y,z,s):
    i=int(np.floor(x));j=int(np.floor(y));k=int(np.floor(z));f1=9.;f2=9.;idv=0.
    for a in range(-1,2):
        for b in range(-1,2):
            for c in range(-1,2):
                I=i+a;J=j+b;L=k+c
                dx=I+h3(I,J,L,s+1)-x;dy=J+h3(I,J,L,s+2)-y;dz=L+h3(I,J,L,s+3)-z
                d=dx*dx+dy*dy+dz*dz
                if d<f1: f2=f1;f1=d;idv=h3(I,J,L,s+7)
                elif d<f2: f2=d
    return np.sqrt(f1),np.sqrt(f2),idv
@njit(fastmath=True,cache=True)
def ss(a,b,x):
    t=(x-a)/(b-a); t=0. if t<0 else (1. if t>1 else t); return t*t*(3-2*t)
@njit(fastmath=True,cache=True)
def smin(a,b,k):
    h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25
@njit(fastmath=True,cache=True)
def smax(a,b,k): return -smin(-a,-b,k)
