"""kelp.glb: tao be khong lo, tao be thap, co bien. Atlas ve bang numpy. python3 kelp.py
COLOR_0: R = do lac (0 goc, 1 ngon), G = pha ngau nhien cua tung la, B = vi tri doc la (0 cuong, 1 ngon la)"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *; from textures import noise as fn,blur,ss,img,mix,col,normal
from scipy import ndimage as nd
S=1024; r=np.random.default_rng(5)
def atlas():
    c=np.zeros((S,S,3),np.float32); al=np.zeros((S,S),np.float32); H=np.zeros((S,S),np.float32); ro=np.full((S,S),.42,np.float32)
    N1,N2,N3=fn(S,2,14,1),fn(S,10,60,2),fn(S,60,400,3); Y,X=np.mgrid[0:S,0:S]/S; v=1-Y                  # v=0 goc la, hang duoi
    def blade(x0,w,seed,kind):
        u=((X*S-x0)/w*2-1); q=np.roll(N1,seed*97,0); q2=np.roll(N2,seed*151,0); q3=np.roll(N3,seed*53,1); m=(X*S>=x0)&(X*S<x0+w)
        if kind=='macro':                                     # la dai nhan nheo, mep rang cua, ngon rach
            W=.86*ss(-.01,.10,v)**.8*(1-.72*ss(.5,1.0,v)**1.6); saw=np.abs(((v*46+q*.25)%1)-.5)*.055; W=W-saw+.035*q; hole=ss(2.9,3.0,q2+.9*v+.3*q)
            ph=(v*26+np.abs(u)*3.2+q*.9+q2*.22)*2*np.pi; rug=np.abs(np.sin(ph/2+.5*np.sin(ph*.5+u*3)))**.7*ss(0,.25,np.abs(u)); h=rug*9+q2*1.6+q3*.35; d=rug
            base=col(.47,.37,.11); dark=col(.30,.235,.065); lite=col(.66,.53,.19)
        elif kind=='strap':                                   # tao thap: song giua day, hai canh gon
            W=.84*ss(-.01,.10,v)*(1-.35*ss(.5,.95,v))*np.sqrt(np.clip((1.0-v)/.07,0,1))+.05*q+.03*q2; hole=ss(3.0,3.1,q2+.8*v); ph=(v*17+q*.8+np.sign(u)*.25)*2*np.pi; rug=(.5+.5*np.sin(ph))*ss(.25,.9,np.abs(u)); mid=np.exp(-(u/.13)**2); h=rug*10+mid*7+q3*.4+q2; d=rug*.7+mid*.2
            base=col(.43,.32,.10); dark=col(.27,.20,.06); lite=col(.60,.45,.16)
        else:                                                 # co bien dai: gan song song, dom phu sinh
            W=.90*(1-.55*ss(.85,1.,v)**2)+.03*q2; hole=ss(2.6,2.7,q2+.6*v); vein=.5+.5*np.cos(u*np.pi*7); h=vein*1.6+q3*.3; d=vein*.45
            base=col(.27,.38,.12); dark=col(.18,.28,.08); lite=col(.44,.51,.20)
        a=np.clip((W-np.abs(u))*w/2/1.5+.5,0,1)*(1-hole); cc=mix(np.broadcast_to(dark,(S,S,3)),np.broadcast_to(lite,(S,S,3)),np.clip(d*.85+.08*q3+.1*q2,0,1)); cc=mix(cc,np.broadcast_to(base,(S,S,3)),np.full((S,S),.35))
        edge=ss(.10,0,W-np.abs(u)); cc=mix(cc,cc*col(.62,.55,.5),edge*.7); cc=cc*(1+.16*q+.05*q3)[...,None]; cc=mix(cc,cc*col(1.15,.85,.55),ss(.55,1,v)*.55)
        bry=ss(1.55,1.95,q2+.5*q+.25*q3)*ss(.15,.5,v)*(.75 if kind!='grass' else .9); cc=mix(cc,np.broadcast_to(col(.62,.58,.47),(S,S,3))*(1+.12*q3[...,None]),bry*.75); h=h+bry*1.5        # mang dong vat hinh reu
        for A,B in((c,cc),): A[m]=B[m]
        al[m]=a[m]; H[m]=h[m]; ro[m]=np.clip(.40+.06*q3+.35*bry,.2,1)[m]
    blade(0,190,1,'macro'); blade(194,190,2,'macro'); blade(388,190,3,'macro'); blade(582,200,4,'strap'); 
    for k in range(4): blade(786+k*34,32,5+k,'grass')
    m=X*S>=924; u=(X*S-924)/100; f=np.sin((u*9+N1*.5)*2*np.pi)*.5+.5; cc=mix(np.broadcast_to(col(.27,.20,.06),(S,S,3)),np.broadcast_to(col(.43,.33,.12),(S,S,3)),np.clip(f*.5+.15*N2+.1*N3+.2,0,1)); c[m]=cc[m]; al[m]=1; H[m]=(f*1.2+N3*.4+N2)[m]
    idx=nd.distance_transform_edt(al<.55,return_distances=False,return_indices=True); c=c[idx[0],idx[1]]; nn=normal(blur(H,.8),.42); nn[al<.5]=(0,0,1)     # loang mau ra ngoai vien
    P={k:TMP+f'kelp_{k}.png' for k in('color','normal','orm')}; from PIL import Image
    Image.fromarray((np.dstack([np.clip(c,0,1),al])*255+.5).astype('uint8')).save(P['color']); img(nn*.5+.5).save(P['normal']); img(np.dstack([np.clip(.75+.03*H,.55,1),ro,np.zeros_like(ro)])).resize((512,512)).save(P['orm']); return P
class M:
    def __init__(s): s.v=[];s.f=[];s.uv=[];s.c=[]
    def add(s,v,f,uv,c): b=len(s.v); s.v+=v; s.f+=[tuple(i+b for i in q) for q in f]; s.uv+=uv; s.c+=c
    def done(s,name):
        o=obj(name,[tuple(x) for x in s.v],s.f); U=o.data.uv_layers.new(name='UVMap').data
        for l in o.data.loops: U[l.index].uv=s.uv[l.vertex_index]
        a=o.data.color_attributes.new('Color','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.array([(min(1,x[0]),x[1],x[2],1) for x in s.c],np.float32).ravel()); o.data.color_attributes.active_color=a; smooth(o); return o
def frame(d,up=Vector((0,0,1))): d=d.normalized(); x=d.cross(up); x=x.normalized() if x.length>.05 else Vector((1,0,0)); return d,x,x.cross(d)
def leaf(m,p,d,ln,w,cell,rows,cols,droop,sway,cup=.18,roll=0,wave=.06,stiff=0):
    """mot phien la cong, mat uon long mang; sway=(goc,ngon)"""
    x0,cw=cell; d=d.normalized(); ph=r.random(); pos=Vector(p); v=[];uv=[];c=[]; yaw=r.uniform(-.25,.25)
    for i in range(rows+1):
        t=i/rows; D,X,Z=frame(d); X=(X*math.cos(roll)+Z*math.sin(roll)); Z=X.cross(D); ww=w
        for j in range(cols+1): s=j/cols*2-1; v.append(pos+X*s*ww/2+Z*((s*s-.4)*cup*ww+wave*w*math.sin(t*9+ph*6+s*1.6)*(.3+t))); uv.append(((x0+(j/cols)*cw)/S,.004+t*.992)); c.append((sway[0]+(sway[1]-sway[0])*t,ph,t))
        d=(d+Vector((0,0,-droop/rows))+X*yaw/rows).normalized(); pos=pos+d*ln/rows
    f=[(i*(cols+1)+j,i*(cols+1)+j+1,(i+1)*(cols+1)+j+1,(i+1)*(cols+1)+j) for i in range(rows) for j in range(cols)]; m.add(v,f,uv,c)
def rope(m,pts,rad,sw,sides=3,vs=.6):
    v=[];uv=[];c=[];s=0
    for i,p in enumerate(pts):
        D,X,Z=frame(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)],Vector((0,1,0))); s+=(p-pts[i-1]).length if i else 0
        for j in range(sides+1): a=j/sides*2*math.pi; v.append(p+(X*math.cos(a)+Z*math.sin(a))*rad[i]); uv.append(((928+j/sides*90)/S,(s*vs)%40)); c.append((sw[i],.5,0))
    k=sides+1; m.add(v,[(i*k+j,i*k+j+1,(i+1)*k+j+1,(i+1)*k+j) for i in range(len(pts)-1) for j in range(sides)],uv,c)
def holdfast(m,R,n,h):
    for i in range(n): a=i/n*2*math.pi+r.uniform(-.2,.2); q=R*r.uniform(.6,1); rope(m,[Vector((0,0,h)),Vector((math.cos(a)*q*.55,math.sin(a)*q*.55,h*.55)),Vector((math.cos(a+.3)*q,math.sin(a+.3)*q,-.06))],[.022,.014,.008],[0,0,0])
MAC=[(3,184),(197,184),(391,184)]
def tall():
    m=M(); holdfast(m,.26,9,.20); H=10.; n=0
    for s,(top,a0) in enumerate(((1.,0),(.90,2.2),(.72,4.3))):
        h=H*top; path=[]
        for i in range(19): t=i/18; z=.15+t*(h-.15); w=a0+t*3.4; rr=.05+.20*min(1,t*3); path.append(Vector((math.cos(w)*rr+.22*math.sin(t*4+s*2)*t,math.sin(w)*rr+.18*math.cos(t*3.3+s)*t,z)))
        rope(m,path,[.017-.008*i/18 for i in range(19)],[p.z/H*.85 for p in path]); z=.9; k=0
        while z<h-.05:
            i=min(17,int((z-.15)/(h-.15)*18)); f=(z-.15)/(h-.15)*18-i; p=path[i].lerp(path[i+1],f); a=k*2.4+s+r.uniform(-.5,.5); d=Vector((math.cos(a),math.sin(a),r.uniform(.35,.8))).normalized(); t=z/h; sw=z/H*.85
            D,X,Z=frame(d); bl=r.uniform(.07,.10); br=.021*r.uniform(.8,1.2)                     # phao khi hinh qua le
            q0,q1,q2=p,p+d*(bl*.62+.03),p+d*(bl+.05); vv=[q0]+[q1+(X*math.cos(b)+Z*math.sin(b))*br for b in(0,1.57,3.14,4.71)]+[q2]; m.add(vv,[(0,1+(j+1)%4,1+j) for j in range(4)]+[(5,1+j,1+(j+1)%4) for j in range(4)],[(960/S,.2+.02*j) for j in range(6)],[(sw,.5,0)]*6)
            ln=r.uniform(.72,1.05)*(1-.35*max(0,(t-.85)/.15))*(.75+.25*min(1,t*3)); leaf(m,q2-d*.012,d,ln,ln*r.uniform(.23,.31),MAC[r.integers(3)],3,2,r.uniform(.8,1.7),(sw,min(1,sw+.15)),roll=r.uniform(-.5,.5))
            z+=.30-.14*t+r.uniform(-.03,.03); k+=1; n+=1
        leaf(m,path[-1],Vector((1,.3*s,.4)),.9,.2,MAC[s],4,2,.9,(top*.85,min(1,top*.85+.15)))
    print('so la',n); return m.done('kelp_tall')
def short():
    m=M(); holdfast(m,.13,9,.10); p=[Vector((.05*math.sin(t*2.5),.03*t,.08+t*.62)) for t in np.linspace(0,1,7)]; rope(m,p,[.020,.017,.016,.016,.017,.019,.012],[x.z/2*.6 for x in p],5,1.4)
    for i in range(20):
        a=i*2.4+r.uniform(-.25,.25); k=i/19; e=.35+1.6*k; b=p[-2].lerp(p[-1],k); ln=r.uniform(.85,1.35)*(1-.3*abs(k-.5)); leaf(m,b,Vector((math.cos(a),math.sin(a),e)),ln,r.uniform(.095,.14),(586,192),7,2,r.uniform(1.6,3.0)*(1.1-.35*k),(.25,1.),roll=r.uniform(-.3,.3),wave=.10)
    return m.done('kelp_short')
def grass():
    m=M()
    for i in range(34): a=r.uniform(0,6.28); q=.13*math.sqrt(r.random()); k=r.integers(4); leaf(m,Vector((math.cos(a)*q,math.sin(a)*q,-.02)),Vector((math.cos(a)*.22+r.uniform(-.12,.12),math.sin(a)*.22+r.uniform(-.12,.12),1)),r.uniform(.30,.60),r.uniform(.011,.016),(787+int(k)*34,30),5,1,r.uniform(.15,.75),(0,1),cup=0,roll=r.uniform(-.6,.6),wave=.15)
    return m.done('seagrass')
reset(); PP=atlas(); O=[tall(),short(),grass()]
for o in O: pbr(o,'kelp',PP,alpha=True,double=True)
export(O,'kelp.glb',84,colors=True)
# xem thu: them anh sang xuyen la
n=N(D.materials['kelp']); n.b.inputs['Transmission Weight'].default_value=0; tr=n.n('BsdfTranslucent'); ci=next(x for x in n.t.nodes if x.type=='TEX_IMAGE' and x.image.size[0]==1024 and 'color' in x.image.filepath); n.set(tr.inputs[0],ci.outputs[0]); tp=n.n('BsdfTransparent'); mx=n.n('MixShader',i={0:.45}); out=next(x for x in n.t.nodes if x.type=='OUTPUT_MATERIAL'); n.t.links.new(n.b.outputs[0],mx.inputs[1]); n.t.links.new(tr.outputs[0],mx.inputs[2]); m2=n.n('MixShader',i={0:n.math('GREATER_THAN',ci.outputs[1],.5)}); n.t.links.new(tp.outputs[0],m2.inputs[1]); n.t.links.new(mx.outputs[0],m2.inputs[2]); n.t.links.new(m2.outputs[0],out.inputs[0]); n.set(n.b.inputs['Alpha'],1.)
def inst(o,x,y,a,s=1.): q=o.copy(); q.location=(x,y,0); q.rotation_euler=(0,0,a); q.scale=(s,)*3; C.scene.collection.objects.link(q)
stage(env=(.10,.36,.46),estr=.9,sun=5,rot=(.5,.2,.3)); T,K,G=O; T.location=(0,0,0); K.location=(30,0,0); G.location=(40,0,0)
for i in range(9): inst(T,r.uniform(-6,6),r.uniform(2,9),r.uniform(0,6),r.uniform(.7,1.05))
for i in range(6): inst(K,30+r.uniform(-2,2),r.uniform(.5,3),r.uniform(0,6),r.uniform(.6,1))
for i in range(60): inst(G,40+r.uniform(-1.2,1.2),r.uniform(-.3,2),r.uniform(0,6),r.uniform(.7,1.1))
shot(PRE+'kelp_a.png',(0,-7,1.6),(0,0,5),22); shot(PRE+'kelp_b.png',(1.1,-1.6,5.2),(0,0,5.9),32); shot(PRE+'kelp_c.png',(30,-2.9,1.2),(30,0,.75),34); shot(PRE+'kelp_d.png',(40,-1.5,.45),(40,.2,.2),32); sheet([PRE+f'kelp_{k}.png' for k in 'abcd'],PRE+'kelp_all.png'); report('kelp.glb')
import json,struct; b=open(OUT+'kelp.glb','rb').read(); j=json.loads(b[20:20+struct.unpack('<I',b[12:16])[0]]); print(j['materials'],[list(p['attributes']) for q in j['meshes'] for p in q['primitives']])
