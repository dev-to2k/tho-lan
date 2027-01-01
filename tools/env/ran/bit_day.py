"""Bit day ho cua luoi da trong GLB (giu nguyen anh, UV va luoi cu; chi noi them dinh va tam giac). python3 bit_day.py vao.glb ra.glb [node ...]
Mieng gan tron: day vom nhe. Mieng lom (hang, vach): cat tai phang. UV lay o mot manh vuong nam gon trong vung co ve."""
import sys,json,struct,numpy as np
from scipy.ndimage import distance_transform_edt as edt
from PIL import Image,ImageDraw
DT={5126:'f4',5123:'u2',5125:'u4',5122:'i2',5121:'u1',5120:'i1'}; NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def rd(j,b,i):
    a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t=np.dtype(DT[a['componentType']]); n=NC[a['type']]; o=v.get('byteOffset',0)+a.get('byteOffset',0); s=v.get('byteStride',0) or t.itemsize*n
    return np.stack([np.frombuffer(b,t,n,o+k*s) for k in range(a['count'])]) if s!=t.itemsize*n else np.frombuffer(b,t,n*a['count'],o).reshape(-1,n)
def loops(P,F):
    _,g=np.unique(np.round(P/(np.ptp(P,axis=0).max()*1e-4)),axis=0,return_inverse=True); g=g.ravel(); rep=np.zeros(g.max()+1,int); rep[g]=np.arange(len(P)); T=g[F]
    T=T[(T[:,0]!=T[:,1])&(T[:,1]!=T[:,2])&(T[:,0]!=T[:,2])]; E=set()
    for a,b in np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]).tolist(): E.add((a,b))
    nx={}
    for a,b in E:
        if (b,a) not in E: nx.setdefault(b,[]).append(a)   # chieu nguoc lai: chieu cua nap
    out=[]
    while any(nx.values()):
        s=next(k for k,v in nx.items() if v); L=[s]; c=nx[s].pop()
        while c!=s and nx.get(c): L.append(c); c=nx[c].pop()
        st=[]   # tach cac vong con khi di qua mot dinh hai lan
        for q in L:
            if q in st: i=st.index(q); sub=st[i:]; st=st[:i+1]; len(sub)>2 and out.append(rep[sub])
            else: st.append(q)
        if len(st)>2: out.append(rep[st])
    return out
area=lambda Q:.5*np.sum(Q[:,0]*np.roll(Q[:,1],-1)-np.roll(Q[:,0],-1)*Q[:,1])
def ears(Q):
    I=list(range(len(Q))); s=np.sign(area(Q)) or 1; T=[]; cr=lambda a,b,c:((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))*s
    while len(I)>3:
        best=None
        for k in range(len(I)):
            a,b,c=I[k-1],I[k],I[(k+1)%len(I)]
            if cr(Q[a],Q[b],Q[c])<=1e-12: continue
            R=Q[[i for i in I if i not in(a,b,c)]]; e=lambda p,q:((q[0]-p[0])*(R[:,1]-p[1])-(q[1]-p[1])*(R[:,0]-p[0]))*s
            if len(R) and ((e(Q[a],Q[b])>-1e-12)&(e(Q[b],Q[c])>-1e-12)&(e(Q[c],Q[a])>-1e-12)).any(): continue
            l=np.sum((Q[a]-Q[c])**2)
            if best is None or l<best[0]: best=(l,k,(a,b,c))
        if best is None: k=min(range(len(I)),key=lambda k:abs(cr(Q[I[k-1]],Q[I[k]],Q[I[(k+1)%len(I)]]))); best=(0,k,(I[k-1],I[k],I[(k+1)%len(I)]))
        T.append(best[2]); I.pop(best[1])
    return np.array(T+[tuple(I)])
def patch(U,F):
    im=Image.new('L',(512,512)); d=ImageDraw.Draw(im)
    for t in U[F]: d.polygon([(float(u*512),float(v*512)) for u,v in t],fill=255)
    D=edt(np.pad(np.asarray(im)>0,1))[1:-1,1:-1]; y,x=np.unravel_index(D.argmax(),D.shape); return np.array([x+.5,y+.5])/512, D.max()*.66/512
def cap(P,U,F):
    c,r=patch(U,F); VP=[];VN=[];VU=[];FF=[];n0=0; ext=np.ptp(P,axis=0).max()
    for L in loops(P,F):
        R=P[L].astype('f8'); Q=R[:,[0,2]]; m=Q.mean(0); rel=Q-m; ang=np.unwrap(np.arctan2(rel[:,1],rel[:,0])); star=(np.diff(ang)*np.sign(ang[-1]-ang[0])>-.02).mean()>.9 and abs(ang[-1]-ang[0])>5; size=np.abs(rel).max()
        if size>.12*ext and star and len(L)<260:
            rng=np.random.default_rng(len(L)); y0=R[:,1].mean(); n=len(R); st=2 if n>24 else 1; sub=R[::st]; s=len(sub); V=[R]
            for k,h in((.72,.10),(.38,.16)): q=sub.copy(); q[:,[0,2]]=m+(sub[:,[0,2]]-m)*k*(1+rng.uniform(-.06,.06,(s,1))); q[:,1]=(1-k)*y0+k*sub[:,1]-h*size*(1+rng.uniform(-.3,.3,s)); V.append(q)
            V.append(np.array([[m[0],y0-.18*size,m[1]]])); o=np.cumsum([0]+[len(v) for v in V]); T=[]
            for i in range(n):
                b=(i+1)%n; p=o[1]+i//st; q=o[1]+(b//st if b else 0); T.append((i,b,q)); p!=q and T.append((i,q,p))
            for i in range(s): a,b=o[1]+i,o[1]+(i+1)%s;p,q=o[2]+i,o[2]+(i+1)%s; T+=[(a,b,q),(a,q,p),(p,q,o[3])]
            V=np.concatenate(V); T=np.array(T)
        else: V=R; T=ears(Q)
        nn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]); N=np.zeros_like(V)
        for k in range(3): np.add.at(N,T[:,k],nn)
        N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-15; N[np.linalg.norm(N,axis=1)<.5]=[0,-1,0]
        VP.append(V);VN.append(N);VU.append(c+(V[:,[0,2]]-m)/size*r);FF.append(T+n0);n0+=len(V); print('   lo',len(L),'dinh, rong %.2f m'%(2*size),'vom' if len(V)>len(R) else 'phang',len(T),'tam giac, huong xuong %.2f'%(nn[:,1].sum()/(np.abs(nn[:,1]).sum()+1e-15)))
    return (np.concatenate(VP),np.concatenate(VN),np.concatenate(VU),np.concatenate(FF)) if VP else None
def main(src,dst,want,gon=False):
    d=open(src,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; j=json.loads(d[20:20+n]); b=d[28+n:]; data=[b[v.get('byteOffset',0):][:v['byteLength']] for v in j['bufferViews']]; done=set(); them=0
    def put(i,X,ct=None):
        a=j['accessors'][i].copy(); idx=X.shape[1]==1; w=X.shape[1]*X.itemsize; raw=X if idx or w%4==0 else np.c_[X,np.zeros((len(X),(4-w%4)//X.itemsize),X.dtype)]
        data.append(raw.tobytes()); v=dict(buffer=0,target=34963 if idx else 34962); idx or v.update(byteStride=raw.shape[1]*raw.itemsize); j['bufferViews'].append(v); a.update(bufferView=len(data)-1,byteOffset=0,count=len(X)); ct and a.update(componentType=ct)
        if 'min' in a and X.shape[1]==3: a['min']=X.min(0).tolist();a['max']=X.max(0).tolist()
        else: a.pop('min',0);a.pop('max',0)
        j['accessors'].append(a); return len(j['accessors'])-1
    for nd in j['nodes']:
        if 'mesh' not in nd or nd['mesh'] in done or (want and nd['name'] not in want) or 'tao' in nd['name']: continue
        done.add(nd['mesh'])
        for p in j['meshes'][nd['mesh']]['primitives']:
            at=p['attributes']; A={k:rd(j,b,v) for k,v in at.items()}; F=rd(j,b,p['indices']).reshape(-1,3).astype(int); P=A['POSITION']; U=A['TEXCOORD_0']; un=U.dtype!=np.float32; nf=A['NORMAL'].dtype==np.float32; print(nd['name'],len(F))
            c=cap(P,U/65535. if un else U,F)
            if c is None: continue
            them+=len(c[3]); new={'POSITION':c[0],'TEXCOORD_0':np.round(c[2]*65535) if un else c[2],'NORMAL':c[1] if nf else np.round(c[1]*(32767 if A['NORMAL'].dtype==np.int16 else 127))}
            for k,v in list(at.items()): at[k]=put(v,np.concatenate([A[k],(new[k] if k in new else np.tile(A[k][:1],(len(c[0]),1))).astype(A[k].dtype)]))
            G=np.concatenate([F,c[3]+len(P)]).reshape(-1,1); s=G.max()<65535; p['indices']=put(p['indices'],G.astype('u2' if s else 'u4'),5123 if s else 5125)
    if gon:   # normal 16 bit, UV 16 bit: bot 8 byte moi dinh
        bb=b''; 
        for m in j['meshes']:
            for p in m['primitives']:
                for k,t,q in(('NORMAL','i2',32767),('TEXCOORD_0','u2',65535)):
                    i=p['attributes'][k]; a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]
                    if a['componentType']!=5126: continue
                    X=rd(dict(accessors=[dict(a,bufferView=0)],bufferViews=[dict(v,byteOffset=0)]),data[a['bufferView']],0)
                    if k=='TEXCOORD_0' and (X.min()<-1e-4 or X.max()>1.0001): continue
                    p['attributes'][k]=put(i,np.round(np.clip(X,-1 if k=='NORMAL' else 0,1)*q).astype(t),5122 if k=='NORMAL' else 5123); j['accessors'][-1]['normalized']=True
    ua=sorted({x for m in j['meshes'] for p in m['primitives'] for x in [p['indices'],*p['attributes'].values()]}); ma={a:i for i,a in enumerate(ua)}
    for m in j['meshes']:
        for p in m['primitives']: p['indices']=ma[p['indices']]; p['attributes']={k:ma[v] for k,v in p['attributes'].items()}
    j['accessors']=[j['accessors'][a] for a in ua]; uv=sorted({a['bufferView'] for a in j['accessors']}|{i['bufferView'] for i in j.get('images',[])}); mv={v:i for i,v in enumerate(uv)}; B=b'';BV=[]
    for v in uv: B+=b'\0'*(-len(B)%4); x=dict(j['bufferViews'][v]); x['byteOffset']=len(B); x['byteLength']=len(data[v]); B+=data[v]; BV.append(x)
    for a in j['accessors']: a['bufferView']=mv[a['bufferView']]
    for i in j.get('images',[]): i['bufferView']=mv[i['bufferView']]
    B+=b'\0'*(-len(B)%4); j['bufferViews']=BV; j['buffers']=[{'byteLength':len(B)}]; J=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode(); J+=b' '*(-len(J)%4)
    open(dst,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(J)+len(B))+struct.pack('<I4s',len(J),b'JSON')+J+struct.pack('<I4s',len(B),b'BIN\0')+B); print(dst,(28+len(J)+len(B))//1024,'KB, them',them,'tam giac')
if __name__=='__main__': main(sys.argv[1],sys.argv[2],[a for a in sys.argv[3:] if a!='--gon'],'--gon' in sys.argv)
