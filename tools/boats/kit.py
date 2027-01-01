"""Bo do nghe dong thuyen: hinh khoi, vat lieu go/son/thep/kinh bang node, bien + troi, nuong anh, xuat GLB.
Blender: Z len, mui huong -Y (GLB: Y len, mui +Z). Don vi met, mat nuoc z=0."""
import bpy,bmesh,math,os,fcntl,contextlib,numpy as np
from mathutils import Vector,Matrix,Euler
C=bpy.context; D=bpy.data
ROOT=os.path.dirname(os.path.abspath(__file__)); OUT=ROOT+'/out/'; BK=ROOT+'/bake/'
os.makedirs(OUT,exist_ok=True); os.makedirs(BK,exist_ok=True)
@contextlib.contextmanager
def may():
    '''xep hang dung CPU: may chi 4 nhan, moi luc mot nguoi render hoac nuong'''
    yield
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear()
def lin(h): h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in(0,2,4)]; return tuple(x/12.92 if x<=.04045 else((x+.055)/1.055)**2.4 for x in c)
def sst(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def sel(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    C.view_layer.objects.active=o[-1]
# ------------------------------------------------ vat lieu
MATS={}
class N:
    def __init__(s,m): s.t=m.node_tree; s.b=next(x for x in s.t.nodes if x.type=='BSDF_PRINCIPLED')
    def n(s,ty,i={},**k):
        x=s.t.nodes.new('ShaderNode'+ty)
        for a,b in k.items(): setattr(x,a,b)
        for a,b in i.items(): s.set(x.inputs[a],b)
        return x
    def set(s,sock,v):
        if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,sock)
        else: sock.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 and sock.type=='RGBA' else v
    def m(s,op,a,b=0.,cl=False): return s.n('Math',{0:a,1:b},operation=op,use_clamp=cl).outputs[0]
    def add(s,a,b): return s.m('ADD',a,b)
    def sub(s,a,b): return s.m('SUBTRACT',a,b)
    def mul(s,a,b): return s.m('MULTIPLY',a,b)
    def mix(s,a,b,f,mode='MIX'): return s.n('Mix',{0:f,6:a,7:b},data_type='RGBA',blend_type=mode).outputs[2]
    def ss(s,a,b,x): return s.n('MapRange',{0:x,1:a,2:b},interpolation_type='SMOOTHSTEP').outputs[0]
    def co(s): return s.n('TexCoord').outputs['Object']
    def uv(s): return s.n('UVMap',uv_map='G').outputs[0]
    def mp(s,v,sc): return s.n('Mapping',{0:v,'Scale':sc}).outputs[0]
    def noise(s,sc,v,d=5,r=.6,w=0.,dist=0.): return s.n('TexNoise',{'Vector':v,'Scale':sc,'Detail':d,'Roughness':r,'W':float(w),'Distortion':dist},noise_dimensions='4D').outputs[0]
    def sep(s,v): return s.n('SeparateXYZ',{0:v}).outputs
    def grey(s,v): return s.n('CombineColor',{0:v,1:v,2:v}).outputs[0]
    def ao(s,d): return s.n('AmbientOcclusion',{'Distance':d},samples=8).outputs['AO']
    def edge(s,r):
        bv=s.n('Bevel',{'Radius':r},samples=6).outputs[0]; g=s.n('NewGeometry').outputs['Normal']; return s.sub(1,s.n('VectorMath',{0:bv,1:g},operation='DOT_PRODUCT').outputs['Value'])
    def bump(s,h,d,nr=None,st=1.): return s.n('Bump',{'Strength':st,'Distance':d,'Height':h,**({'Normal':nr} if nr else {})}).outputs[0]
    def fin(s,c,r,mt=0.,nr=None):
        s.set(s.b.inputs['Base Color'],c); s.set(s.b.inputs['Roughness'],r); s.set(s.b.inputs['Metallic'],mt)
        if nr: s.set(s.b.inputs['Normal'],nr)
def new(name):
    m=D.materials.new(name); m.use_nodes=True; MATS[name]=m; return m,N(m)
def stripes(n,x,st):
    """st=[(tu,mau)...] tang dan theo x"""
    c=st[0][1]
    for a,col in st[1:]: c=n.mix(c,col,n.m('GREATER_THAN',x,a))
    return c
def wood(name,col=None,wear=.5,plank=.16,strip=None,wet=False,bare=((.20,.13,.07),(.34,.26,.17)),bow=None,rough=.5,gap=1.,coat=0.,plug=False):
    """go bien. col=mau son (None: go tran). strip: dai son theo toa do V cua UV 'H'. wet: hau ria ngan nuoc z=0"""
    m,n=new(name); G=n.uv(); co=n.co(); gs=n.sep(G); z=n.sep(co)[2]
    pid=n.m('FLOOR',n.m('DIVIDE',gs[1],plank)); 
    shift=n.n('CombineXYZ',{0:n.mul(pid,3.71),1:n.mul(pid,1.3)}).outputs[0]; GV=n.n('VectorMath',{0:G,1:shift},operation='ADD').outputs[0]
    grain=n.noise(1,n.mp(GV,(1.6,46,1)),6,.62,1,.6); fineg=n.noise(1,n.mp(GV,(5,190,1)),3,.6,2); big=n.noise(1.3,co,4,.6,2); md=n.noise(8,co,6,.68,3); fi=n.noise(70,co,3,.6,4)
    tone=n.n('TexWhiteNoise',{1:pid},noise_dimensions='1D').outputs[0]
    fr=n.m('ABSOLUTE',n.sub(n.m('FRACT',n.m('DIVIDE',gs[1],plank)),.5)); seam=n.mul(n.ss(.5-.012/plank*gap,.5-.004/plank*gap,fr),1.)
    # moi noi dau van, lech nhau
    bx=n.m('FRACT',n.m('DIVIDE',n.add(gs[0],n.mul(tone,2.9)),2.9)); butt=n.ss(.9975,.9990,bx); seam=n.m('MAXIMUM',seam,butt)
    # dinh: hai cham canh dau van
    b0=n.mix(bare[0],bare[1],n.ss(.3,.72,grain)); b0=n.mix(b0,(.36,.35,.32),n.mul(n.ss(.35,.8,big),.55)); b0=n.mix(b0,n.grey(n.add(.62,n.mul(tone,.7))),1.,'MULTIPLY'); b0=n.mix(b0,(.045,.03,.02),n.mul(n.ss(.60,.78,fineg),.7))
    ed=n.edge(.018)
    if col is not None or strip:
        pc=stripes(n,n.sep(n.n('UVMap',uv_map='H').outputs[0])[1],strip) if strip else col
        pc=n.mix(pc,n.grey(n.add(.86,n.mul(tone,.26))),1.,'MULTIPLY'); pc=n.mix(pc,(.50,.52,.48),n.mul(n.ss(.35,.8,big),.20))
        h=n.add(n.add(n.mul(md,.55),n.mul(grain,.42)),n.add(n.mul(big,.20),n.add(n.mul(n.ss(.0,.35,ed),.30),n.mul(seam,.10)))); th=.86-wear*.34; d=n.sub(h,th)
        peel=n.ss(0,.012,d); rim=n.mul(n.ss(-.045,-.005,d),n.sub(1,peel)); c=n.mix(pc,n.mix(pc,(.72,.68,.58),.55),n.mul(rim,.8)); c=n.mix(c,b0,peel)
    else: peel=1.; c=b0; c=n.mix(c,(.50,.42,.31),n.mul(n.ss(.05,.4,ed),.45))
    ru=n.mul(n.ss(.50,.80,n.noise(1,n.mp(co,(9,9,.8)),5,.65,5)),.42); c=n.mix(c,(.06,.042,.028),n.mul(ru,.7))
    ao=n.ao(.18); dirt=n.ss(.75,.30,n.add(ao,n.mul(n.sub(md,.5),.5))); c=n.mix(c,(.055,.042,.028),n.mul(dirt,.55)); c=n.mix(c,(.016,.011,.008),n.mul(seam,.88))
    bar=0.
    if wet:
        j=n.add(z,n.mul(n.sub(md,.5),.14)); un=n.ss(.03,-.02,j); sl=n.noise(1,n.mp(co,(5,1.1,5)),6,.72,8); af=n.mix((.36,.085,.05),(.17,.065,.04),n.ss(.4,.7,big)); af=n.mix(af,n.grey(n.add(.62,n.mul(tone,.75))),1.,'MULTIPLY'); af=n.mix(af,b0,n.ss(.60,.66,n.add(n.mul(grain,.5),n.mul(md,.5))))
        af=n.mix(af,(.075,.10,.028),n.mul(n.ss(.47,.62,sl),.9)); af=n.mix(af,(.40,.42,.27),n.mul(n.ss(.62,.74,n.noise(2.6,co,6,.75,18)),.7)); af=n.mix(af,(.012,.010,.008),n.mul(seam,.95)); c=n.mix(c,af,un)
        sc=n.mul(n.ss(.20,.05,j),n.ss(-.14,-.02,j)); c=n.mix(c,(.035,.045,.012),n.mul(sc,.90)); wetb=n.mul(n.ss(.27,.16,j),n.ss(-.02,.02,j)); c=n.mix(c,n.grey(.42),n.mul(wetb,.85),'MULTIPLY')
        st=n.noise(1,n.mp(co,(16,16,1.2)),4,.7,12); salt=n.mul(n.mul(n.ss(.62,.27,j),n.ss(.22,.29,j)),n.ss(.40,.66,st)); c=n.mix(c,(.70,.69,.63),n.mul(salt,.40)); line=n.mul(n.ss(.245,.262,j),n.ss(.300,.272,j)); c=n.mix(c,(.66,.65,.58),n.mul(line,.45))
        nu=n.mul(n.sub(n.m('FRACT',n.m('DIVIDE',gs[0],.34)),.5),.34); nv=n.mul(n.sub(n.m('FRACT',n.m('DIVIDE',gs[1],plank)),.20),plank); dn=n.m('SQRT',n.add(n.mul(nu,nu),n.mul(nv,nv))); run=n.mul(n.mul(n.ss(.011,.003,n.m('ABSOLUTE',nu)),n.ss(.004,-.002,nv)),n.ss(.45,.6,n.noise(6,co,3,.6,15))); ab=n.sub(1,un); c=n.mix(c,(.24,.095,.035),n.mul(n.mul(run,.55),ab)); c=n.mix(c,(.10,.042,.02),n.mul(n.mul(n.ss(.0095,.0065,dn),.9),ab))
        vo=n.n('TexVoronoi',{'Vector':co,'Scale':44.}).outputs[0]; bar=n.mul(n.ss(.42,.16,vo),n.mul(n.ss(.47,.55,n.noise(2.4,co,4,.65,9)),n.ss(.04,-.04,j))); c=n.mix(c,(.62,.58,.48),n.mul(bar,.95))
    c=n.mix(c,n.grey(n.add(.84,n.mul(fi,.32))),1.,'MULTIPLY')
    r=n.add(rough-.12 if col is not None or strip else rough+.15,n.add(n.mul(peel,.25 if col is not None or strip else .0),n.add(n.mul(md,.2),n.mul(dirt,.2))))
    if wet: r=n.sub(n.add(r,n.mul(salt,.25)),n.mul(n.m('MAXIMUM',wetb,sc),.34))
    h=n.add(n.add(n.mul(peel,-.18),n.add(n.mul(grain,.30),n.mul(fineg,.10))),n.add(n.mul(seam,-1.1),n.mul(bar,1.6)))
    nr=n.n('Bevel',{'Radius':.006},samples=4).outputs[0]; n.fin(c,n.m('MINIMUM',r,.95),0.,n.bump(h,.006,nr)); n.set(n.b.inputs['Coat Weight'],coat); return m
def steel(name,col,wear=.3,rough=.38,strip=None,wet=False,weld=0.,af=(.20,.035,.025),streak=1.,plate=2.4,dent=.006):
    """thep son: ri o canh, vet ri chay, han tam, loi lom"""
    m,n=new(name); co=n.co(); z=n.sep(co)[2]; big=n.noise(.55,co,4,.6,2); md=n.noise(5,co,7,.7,3); fi=n.noise(40,co,4,.6,4); ed=n.edge(.025)
    pc=stripes(n,n.sep(n.n('UVMap',uv_map='H').outputs[0])[1],strip) if strip else col; pc=n.mix(pc,(.55,.55,.52),n.mul(n.ss(.35,.8,big),.16))
    d=n.sub(n.add(n.add(n.mul(md,.72),n.mul(fi,.16)),n.add(n.mul(big,.16),n.mul(n.ss(.0,.3,ed),.26))),.80-wear*.33); peel=n.ss(0,.02,d); halo=n.mul(n.ss(-.09,0,d),n.sub(1,peel)); ru=n.mix((.16,.05,.018),(.33,.13,.04),n.noise(14,co,6,.7,6))
    c=n.mix(pc,(.42,.20,.08),n.mul(halo,.55)); c=n.mix(c,ru,peel)
    st=n.mul(n.ss(.60,.86,n.noise(1,n.mp(co,(2.6,2.6,.16)),6,.66,5)),.75*streak*min(1,wear*2)); c=n.mix(c,(.25,.11,.045),st)
    ao=n.ao(.35); dirt=n.ss(.8,.3,n.add(ao,n.mul(n.sub(md,.5),.5))); c=n.mix(c,(.10,.08,.06),n.mul(dirt,.45))
    nr=n.n('Bevel',{'Radius':.012},samples=4).outputs[0]; h=n.add(n.mul(peel,-.25),n.mul(fi,.06)); H=n.mul(n.noise(1.1,co,2,.4,7),1.)
    if weld:
        g=n.sep(n.uv()); w=0.
        for a,per in((0,plate*1.7),(1,plate*.62)): w=n.m('MAXIMUM',w,n.ss(.5-.02/per,.5-.006/per,n.m('ABSOLUTE',n.sub(n.m('FRACT',n.m('DIVIDE',g[a],per)),.5))))
        h=n.add(h,n.mul(w,weld)); c=n.mix(c,(.30,.17,.09),n.mul(w,.18*min(1,wear*2)))
    if wet:
        j=n.add(z,n.mul(n.sub(md,.5),.16)); un=n.ss(.03,-.01,j); a_=n.mix(af,(.10,.11,.045),n.mul(n.ss(.5,.72,n.noise(1.6,co,6,.7,8)),.6)); c=n.mix(c,a_,un); sc=n.mul(n.ss(.22,.04,j),n.ss(-.2,-.02,j)); c=n.mix(c,(.05,.06,.022),n.mul(sc,.6*min(1,wear*2.5)))
    n.fin(c,n.m('MINIMUM',n.add(rough,n.add(n.mul(peel,.4),n.add(n.mul(md,.14),n.mul(dirt,.2)))),.95),0.,n.bump(H,dent*3,n.bump(h,.006,nr))); return m
def metal(name,col=(.55,.56,.57),rough=.28,rust=0.,scr=.12):
    m,n=new(name); co=n.co(); md=n.noise(9,co,6,.7,3); fi=n.noise(1,n.mp(co,(160,160,12)),3,.6,4); c=n.mix(col,tuple(x*.62 for x in col),n.ss(.35,.8,md)); mt=1.; r=n.add(rough,n.add(n.mul(n.sub(md,.5),.3),n.mul(fi,scr)))
    if rust: p=n.ss(1-rust,1.06-rust,n.add(n.mul(md,.8),n.mul(n.ss(.9,.4,n.ao(.06)),.3))); c=n.mix(c,(.20,.07,.025),p); mt=n.sub(1,p); r=n.add(r,n.mul(p,.4))
    n.fin(c,n.m('MINIMUM',r,.95),mt,n.n('Bevel',{'Radius':.004},samples=4).outputs[0]); return m
def plain(name,col,rough=.5,var=.25,sc=6,bump=.0,bs=40,dirt=.5,dc=(.07,.055,.04),metal_=0.,emit=0.,coat=0.,ec=None,bev=.006):
    """nhua, cao su, vai, son bong...: loang mau + ban khe"""
    m,n=new(name); co=n.co(); md=n.noise(sc,co,6,.65,3); c=n.mix(col,n.grey(n.add(1-var,n.mul(md,2*var))),1.,'MULTIPLY')
    if dirt: c=n.mix(c,dc,n.mul(n.ss(.85,.35,n.add(n.ao(.12),n.mul(n.sub(md,.5),.5))),dirt))
    nr=n.n('Bevel',{'Radius':bev},samples=4).outputs[0]
    if bump: nr=n.bump(n.noise(bs,co,5,.6,7),bump,nr)
    n.fin(c,n.add(rough-.08,n.mul(md,.18)),metal_,nr); n.set(n.b.inputs['Coat Weight'],coat)
    if emit: n.set(n.b.inputs['Emission Color'],ec or col); n.set(n.b.inputs['Emission Strength'],emit)
    return m
def tyre(name):
    '''cao su: bui muoi, vet co sang o mat ngoai, ganh'''
    m,n=new(name); co=n.co(); md=n.noise(7,co,6,.7,3); fi=n.noise(50,co,3,.6,4); g=n.sep(n.uv()); nx=n.m('ABSOLUTE',n.sep(n.n('NewGeometry').outputs['Normal'])[0]); gr=n.m('ABSOLUTE',n.sub(n.m('FRACT',n.mul(g[0],16)),.5)); groove=n.mul(n.ss(.40,.46,gr),n.ss(.85,.4,nx)); ring=n.ss(.03,.0,n.m('ABSOLUTE',n.sub(n.m('FRACT',n.mul(g[1],6)),.5)))
    c=n.mix((.022,.021,.020),(.045,.043,.040),n.ss(.35,.7,md)); sc=n.mul(n.ss(.80,.97,nx),n.ss(.45,.58,n.noise(1,n.mp(co,(1,5,38)),4,.7,7))); c=n.mix(c,(.20,.19,.175),n.mul(sc,.45)); z=n.sep(co)[2]; salt=n.mul(n.ss(.50,.68,n.noise(4,co,6,.7,9)),n.ss(.12,.3,z)); c=n.mix(c,(.34,.33,.31),n.mul(salt,.35)); gw=n.ss(.14,.0,z); c=n.mix(c,(.05,.065,.02),n.mul(gw,.7))
    n.fin(c,n.sub(n.add(.72,n.mul(salt,.15)),n.mul(gw,.35)),0.,n.bump(n.add(n.add(n.mul(groove,-1.),n.mul(ring,.5)),n.mul(fi,.15)),.006)); return m
def rope(name,col=(.36,.28,.16),tw=34,dark=.35,wet=False):
    m,n=new(name); g=n.sep(n.uv()); x=n.m('SINE',n.add(n.mul(g[0],tw*6.28),n.mul(g[1],6.28*3))); h=n.add(n.mul(x,.5),.5); md=n.noise(14,n.co(),5,.6,3)
    c=n.mix(tuple(a*dark for a in col),col,n.add(n.mul(h,.7),n.mul(md,.4))); z=n.sep(n.co())[2]; w=n.ss(.25,-.05,n.add(z,n.mul(md,.15))); c=n.mix(c,n.mix((.05,.055,.025),(.13,.14,.06),n.noise(3,n.co(),5,.7,5)),n.mul(w,.85)) if wet else c; n.fin(c,n.sub(.85,n.mul(w,.45)) if wet else .85,0.,n.bump(h,.003)); return m
def weave(name,a,b,sz=.035,rough=.7,fade=.3):
    """phen tre dan: nan cheo nhau"""
    m,n=new(name); g=n.sep(n.uv()); u=n.m('DIVIDE',g[0],sz); v=n.m('DIVIDE',g[1],sz); ck=n.m('MODULO',n.add(n.m('FLOOR',u),n.m('FLOOR',v)),2.); ck=n.m('ABSOLUTE',ck)
    pu=n.m('ABSOLUTE',n.sub(n.m('FRACT',u),.5)); pv=n.m('ABSOLUTE',n.sub(n.m('FRACT',v),.5)); h=n.n('Mix',{0:ck,2:n.sub(1,n.mul(n.mul(pu,pu),3.2)),3:n.sub(1,n.mul(n.mul(pv,pv),3.2))}).outputs[0]
    pid=n.n('CombineXYZ',{0:n.m('FLOOR',u),1:n.m('FLOOR',v)}).outputs[0]; wn=n.n('TexWhiteNoise',{0:pid}).outputs[0]; md=n.noise(3,n.co(),6,.7,2); c=n.mix(a,b,n.add(n.mul(wn,.55),n.mul(md,.45))); pan=n.n('TexWhiteNoise',{1:n.m('FLOOR',n.m('DIVIDE',g[1],.62))},noise_dimensions='1D').outputs[0]; c=n.mix(c,n.grey(n.add(.72,n.mul(pan,.5))),1.,'MULTIPLY'); c=n.mix(c,(.34,.33,.30),n.mul(n.ss(.4,.75,md),fade)); c=n.mix(c,(.03,.02,.012),n.ss(.62,.30,h))
    fb=n.noise(1,n.mp(n.uv(),(90,90,1)),3,.6,5); n.fin(n.mix(c,n.grey(n.add(.8,n.mul(fb,.4))),1.,'MULTIPLY'),rough,0.,n.bump(h,.006)); return m
# ------------------------------------------------ hinh khoi
PARTS=[]; STRIP={}      # ten vat -> (m,n,wrap,u[m],v[n+1]) de trai thang thanh dai UV
def mesh(V,F,mt,ang=35,uv=None,H=None,fix=False,name='p',keep=True):
    me=D.meshes.new(name); me.from_pydata([tuple(map(float,p)) for p in V],[],[tuple(map(int,f)) for f in F]); me.validate(clean_customdata=False); o=D.objects.new(name,me); C.scene.collection.objects.link(o)
    if fix: bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    for nm,src in(('G',uv),('H',H)):
        l=me.uv_layers.new(name=nm)
        if src is not None: src=np.asarray(src,'f4'); vi=np.empty(len(me.loops),'i4'); me.loops.foreach_get('vertex_index',vi); l.data.foreach_set('uv',src[vi].ravel())
    if uv is None: boxuv(o)
    me.materials.append(mt); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(ang))
    if keep: PARTS.append(o)
    return o
_k=[0]
def boxuv(o,axis=None):
    """UV 'G' theo met, truc dai = U, lech ngau nhien de van go khac nhau"""
    me=o.data; n=len(me.vertices); co=np.empty(n*3,'f4'); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); _k[0]+=1; off=(_k[0]*1.618)%9
    if axis is None: d=co.max(0)-co.min(0); axis=int(d.argmax())
    L=me.uv_layers['G'].data; cs=(co-co.mean(0))
    for p in me.polygons:
        k=int(np.argmax(np.abs(p.normal))); oth=[i for i in range(3) if i not in(axis,k)] or [(axis+1)%3]
        for l in p.loop_indices: c=cs[me.loops[l].vertex_index]; L[l].uv=(c[axis]+off,c[oth[0]]+.08+1.6*(_k[0]%5))
def grid(P,mt,wrap=False,cap=False,flip=False,uv=None,**k):
    P=np.asarray(P,float); m,n=P.shape[:2]; F=[]; nn=n if wrap else n-1
    for i in range(m-1):
        for j in range(nn): b=(j+1)%n; q=(i*n+j,i*n+b,(i+1)*n+b,(i+1)*n+j); F.append(q[::-1] if flip else q)
    if cap: a=list(range(n)); b=[(m-1)*n+i for i in range(n)]; F+=[a if flip else a[::-1],b[::-1] if flip else b]
    if uv is None and not wrap:
        du=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[:,n//2],axis=0),axis=1))]; dv=np.c_[np.zeros(m),np.cumsum(np.linalg.norm(np.diff(P,axis=1),axis=2),1)]; uv=np.stack([np.repeat(du[:,None],n,1),dv],-1).reshape(-1,2)
    o=mesh(P.reshape(-1,3),F,mt,uv=uv,**k); Q=np.concatenate([P,P[:,:1]],1); du=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=2).mean(1))]; dv=np.r_[0,np.cumsum(np.linalg.norm(np.diff(Q,axis=1),axis=2).mean(0))]; STRIP[o.name]=(m,n,du,dv); return o
def tube(p,r,mt,seg=8,closed=False,ang=60,cap=True):
    p=[Vector(a) for a in p]; n=len(p); R=r if hasattr(r,'__len__') else [r]*n; V=[];G=[];s=0; a=None
    for i,q in enumerate(p):
        t=((p[(i+1)%n] if closed else p[min(i+1,n-1)])-(p[i-1] if closed or i else p[0])).normalized()
        if a is None: a=t.cross(Vector((.13,.21,.97)) if abs(t.z)<.9 else Vector((1,.1,0))).normalized()
        a=(a-t*a.dot(t)).normalized(); b=t.cross(a); s+=(q-p[i-1]).length if i else 0
        for j in range(seg): w=2*math.pi*j/seg; V.append(q+(a*math.cos(w)+b*math.sin(w))*R[i]); G.append((s,j/seg))
    F=[(i*seg+j,i*seg+(j+1)%seg,((i+1)%n)*seg+(j+1)%seg,((i+1)%n)*seg+j) for i in range(n if closed else n-1) for j in range(seg)]
    if cap and not closed: F+=[tuple(range(seg))[::-1],tuple(range((n-1)*seg,n*seg))]
    o=mesh(V,F,mt,ang=ang,uv=G); rr=max(R); STRIP[o.name]=(n,seg,np.array([G[i*seg][0] for i in range(n)]+([G[-1][0]+(p[0]-p[-1]).length] if closed else [])),np.arange(seg+1)*2*math.sin(math.pi/seg)*rr); return o
def spl(p,n=40,closed=False):
    p=np.asarray(p,float); m=len(p); q=np.r_[p[-1:],p,p[:2]] if closed else np.r_[2*p[:1]-p[1:2],p,2*p[-1:]-p[-2:-1]]; k=m if closed else m-1; t=np.linspace(0,k,n,endpoint=not closed); i=np.minimum(t.astype(int),k-1); f=(t-i)[:,None]; a,b,c,d=q[i],q[i+1],q[i+2],q[i+3]
    return .5*(2*b+(c-a)*f+(2*a-5*b+4*c-d)*f**2+(3*b-a-3*c+d)*f**3)
def lathe(prof,mt,loc=(0,0,0),rot=(0,0,0),seg=20,ang=40,sc=(1,1,1)):
    V=[];G=[];s=0
    for i,(r,z) in enumerate(prof):
        s+=math.hypot(r-prof[i-1][0],z-prof[i-1][1]) if i else 0
        for j in range(seg): w=2*math.pi*j/seg; V.append((r*math.cos(w),r*math.sin(w),z)); G.append((s,w*max(r,.02)))
    F=[(i*seg+j,i*seg+(j+1)%seg,(i+1)*seg+(j+1)%seg,(i+1)*seg+j) for i in range(len(prof)-1) for j in range(seg)]
    if prof[0][0]>1e-4: F.append(tuple(range(seg))[::-1])
    if prof[-1][0]>1e-4: F.append(tuple(range((len(prof)-1)*seg,len(prof)*seg)))
    o=mesh(V,F,mt,ang=ang,uv=G)
    if sum(p.center.dot(p.normal)*p.area for p in o.data.polygons)<0 or (prof[0][1]>prof[-1][1] and prof[0][0]<1e-4): o.data.flip_normals()
    return xf(o,loc,rot,sc)
def xf(o,loc=(0,0,0),rot=(0,0,0),sc=(1,1,1)): o.data.transform(Matrix.LocRotScale(Vector(loc),Euler([math.radians(a) for a in rot]),Vector(sc))); o.data.update(); return o
def cube(c,s,mt,rot=(0,0,0),bev=0.,ang=35):
    x,y,z=[v/2 for v in s]; V=[(i,j,l) for i in(-x,x) for j in(-y,y) for l in(-z,z)]; F=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    o=mesh(V,F,mt,ang=ang,fix=True)
    if bev: bevel(o,bev)
    return xf(o,c,rot)
def bevel(o,w,seg=1,lim=40):
    m=o.modifiers.new('b','BEVEL'); m.width=w; m.segments=seg; m.limit_method='ANGLE'; m.angle_limit=math.radians(lim); sel(o); bpy.ops.object.modifier_apply(modifier='b'); o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(35)); return o
def beam(a,b,w,h,mt,up=(0,0,1),bev=.006):
    """thanh tu a den b"""
    a,b=Vector(a),Vector(b); d=b-a; ln=d.length; d.normalize(); x=d.cross(Vector(up)).normalized(); u=x.cross(d); o=cube((0,0,0),(w,ln,h),mt,bev=bev); M=Matrix((x,d,u)).transposed().to_4x4(); M.translation=(a+b)/2; o.data.transform(M); return o
def prism(pts,z0,z1,mt,bev=0.,seg=1,ang=35):
    n=len(pts); o=mesh([(x,y,z0) for x,y in pts]+[(x,y,z1) for x,y in pts],[tuple(range(n))[::-1],tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],mt,ang=ang,fix=True); return bevel(o,bev,seg,50) if bev else o
def coil(c,r,n,rr,mt,turn=16,seg=6,tilt=(0,0,0),pile=1.5):
    p=[((r+.10*r*math.sin(i*2.3))*math.cos(i/turn*6.283),(r+.10*r*math.cos(i*1.7))*math.sin(i/turn*6.283),rr+rr*pile*(i/turn)+.3*rr*math.sin(i*.9)) for i in range(n*turn)]; return xf(tube(p,rr,mt,seg),c,tilt)
def join(os_,name):
    sel(*os_); bpy.ops.object.join() if len(os_)>1 else None; o=C.object; o.name=o.data.name=name; return o
def tris(o): return sum(len(p.vertices)-2 for p in o.data.polygons)
def unwrap(objs,name,margin=.0012,weight={}):
    '''vat dang ong/luoi: trai thang thanh dai; con lai smart project; gop, can mat do, xep chat'''
    st=[o for o in objs if o.name in STRIP and len(o.data.vertices)==STRIP[o.name][0]*STRIP[o.name][1]]; ot=[o for o in objs if o not in st]
    for o in st:
        m,n,du,dv=STRIP[o.name]; me=o.data; l=me.uv_layers.new(name='UVMap').data; cl=len(du)>m
        for p in me.polygons:
            vi=[me.loops[k].vertex_index for k in p.loop_indices]; I=[v//n for v in vi]; J=[v%n for v in vi]
            if len(vi)>4 or (len(set(I))==1):
                a=p.normal.orthogonal().normalized(); b=p.normal.cross(a); off=-5-3*(I[0]>0)
                for k,v in zip(p.loop_indices,vi): c=me.vertices[v].co-p.center; l[k].uv=(off+c.dot(a),c.dot(b))
                continue
            wj=max(J)-min(J)>1; wi=max(I)-min(I)>1
            for k,i,j in zip(p.loop_indices,I,J): l[k].uv=(du[m if wi and i==0 and cl else i],dv[n if wj and j==0 else j])
    if ot:
        a=join(ot,name); u=a.data.uv_layers.new(name='UVMap'); u.active=True; sel(a); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62),island_margin=.0); bpy.ops.object.mode_set(mode='OBJECT'); st.append(a)
    o=join(st,name); me=o.data; me.uv_layers['UVMap'].active=True; sel(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT') if 0 else None; bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    l=me.uv_layers['UVMap'].data; W=[weight.get(s.material.name,1.) for s in o.material_slots]
    for p in me.polygons:
        w=W[p.material_index]
        if w!=1.:
            for k in p.loop_indices: l[k].uv=l[k].uv*w
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.pack_islands(rotate=True,rotate_method='AXIS_ALIGNED',scale=True,margin_method='FRACTION',margin=margin,shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT'); return o
# ------------------------------------------------ nuong + xuat
def bake(o,size,name,ao=14,aod=1.2,margin=.0015,aomin=.38,q=84):
    """nuong vat lieu node cua chinh o ve mot bo anh: color, normal, ORM"""
    from PIL import Image
    S=C.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.render.bake.use_selected_to_active=False; S.render.bake.margin=6; me=o.data
    sel(o); me.uv_layers['UVMap'].active=True
    mats=[s.material for s in o.material_slots]; im=D.images.new('t',size,size,float_buffer=True); im.colorspace_settings.name='Non-Color'; nodes=[]
    for m in mats:
        t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; m.node_tree.nodes.active=t; nodes.append((m,t))
    w=S.world or D.worlds.new('b'); S.world=w; w.light_settings.distance=aod; out={}
    def grab(): a=np.empty(size*size*4,'f4'); im.pixels.foreach_get(a); return a.reshape(size,size,4)[::-1,:,:3].copy()
    def run(ty,s,**k): 
        with may(): S.cycles.samples=s; bpy.ops.object.bake(type=ty,**k)
        return grab()
    swaps=[]
    for m in mats:      # metallic lam toi mau diffuse: tach ra roi nuong rieng
        n=N(m); s=n.b.inputs['Metallic']; src=s.links[0].from_socket if s.links else None; val=s.default_value; swaps.append((m,n,src,val))
    out['normal']=run('NORMAL',4); out['rough']=run('ROUGHNESS',3)[...,0]
    for m,n,src,val in swaps:
        if src: n.t.links.remove(n.b.inputs['Metallic'].links[0])
        n.b.inputs['Metallic'].default_value=0
    out['color']=run('DIFFUSE',6,pass_filter={'COLOR'})
    for m,n,src,val in swaps:
        e=n.t.nodes.new('ShaderNodeEmission'); n.set(e.inputs[0],src if src else (val,)*3); ol=next(x for x in n.t.nodes if x.type=='OUTPUT_MATERIAL'); n.t.links.new(e.outputs[0],ol.inputs[0])
    out['metal']=run('EMIT',2)[...,0]
    out['ao']=run('AO',ao)[...,0]
    for m,t in nodes: m.node_tree.nodes.remove(t)
    for m,n,src,val in swaps:
        ol=next(x for x in n.t.nodes if x.type=='OUTPUT_MATERIAL'); n.t.links.new(n.b.outputs[0],ol.inputs[0]); n.set(n.b.inputs['Metallic'],src if src else val)
    a=aomin+(1-aomin)*np.clip(out['ao'],0,1); c=np.clip(out['color'],0,1)*(.80+.20*a[...,None]); c=np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-6)**(1/2.4)-.055); P={}
    for k,x,sz in(('color',c,size),('normal',out['normal'],size),('orm',np.stack([a,np.clip(out['rough'],.05,1),out['metal']],-1),size//2)):
        P[k]=f'{BK}{name}_{k}.png'; I=Image.fromarray((np.clip(x,0,1)*255+.5).astype('uint8')); (I.resize((sz,sz),Image.LANCZOS) if sz!=size else I).save(P[k])
    D.images.remove(im)
    for l in('G','H'): me.uv_layers.remove(me.uv_layers[l])
    me.uv_layers['UVMap'].active_render=True; return pbr(o,name,P)
def img(p,cs='sRGB'): i=D.images.load(p,check_existing=True); i.colorspace_settings.name=cs; return i
def pbr(o,name,P):
    m=D.materials.new(name); m.use_nodes=True; n=N(m); g=D.node_groups.get('glTF Material Output')
    if not g: g=D.node_groups.new('glTF Material Output','ShaderNodeTree'); g.interface.new_socket('Occlusion',socket_type='NodeSocketFloat'); g.nodes.new('NodeGroupInput')
    n.set(n.b.inputs['Base Color'],n.n('TexImage',image=img(P['color'])).outputs[0]); s=n.n('SeparateColor',{0:n.n('TexImage',image=img(P['orm'],'Non-Color')).outputs[0]}); n.set(n.b.inputs['Roughness'],s.outputs[1]); n.set(n.b.inputs['Metallic'],s.outputs[2]); x=n.t.nodes.new('ShaderNodeGroup'); x.node_tree=g; n.set(x.inputs[0],s.outputs[0])
    n.set(n.b.inputs['Normal'],n.n('NormalMap',{'Color':n.n('TexImage',image=img(P['normal'],'Non-Color')).outputs[0]}).outputs[0]); m.use_backface_culling=True; o.data.materials.clear(); o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index',np.zeros(len(o.data.polygons),'i4')); return m
def export(objs,file,q=84):
    sel(*objs); bpy.ops.export_scene.gltf(filepath=OUT+file,use_selection=True,export_format='GLB',export_image_format='WEBP',export_image_quality=q,export_apply=False,export_yup=True,export_animations=False,export_vertex_color='NONE',export_tangents=False); print('EXPORT',file,round(os.path.getsize(OUT+file)/1e6,2),'MB',[(o.name,tris(o)) for o in objs],flush=True)
# ------------------------------------------------ troi, bien, may anh
def sky(elev=14,rot=-125,strength=.095,exposure=0.,turb=1.5):
    """rot: huong mat troi (do), 0 = tu -Y"""
    S=C.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; w=D.worlds.new('w'); S.world=w; w.use_nodes=True; t=w.node_tree; s=t.nodes.new('ShaderNodeTexSky'); s.sky_type='MULTIPLE_SCATTERING' if 'MULTIPLE_SCATTERING' in s.bl_rna.properties['sky_type'].enum_items else 'NISHITA'; s.sun_elevation=math.radians(elev); s.sun_rotation=math.radians(rot); s.sun_disc=True; s.sun_size=math.radians(1.2); s.sun_intensity=.7
    b=t.nodes['Background']; co=t.nodes.new('ShaderNodeTexCoord'); mp=t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(1,1,2.6); nz=t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=2.6; nz.inputs['Detail'].default_value=9; nz.inputs['Roughness'].default_value=.58; nz.inputs['Distortion'].default_value=.5
    r=t.nodes.new('ShaderNodeMapRange'); r.interpolation_type='SMOOTHSTEP'; r.inputs[1].default_value=.50; r.inputs[2].default_value=.74; r.inputs[4].default_value=.5; mx=t.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; hs=t.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value=.45; hs.inputs['Value'].default_value=1.9
    L=t.links.new; L(co.outputs['Generated'],mp.inputs[0]); L(mp.outputs[0],nz.inputs['Vector']); L(nz.outputs[0],r.inputs[0]); L(r.outputs[0],mx.inputs[0]); L(s.outputs[0],mx.inputs[6]); L(s.outputs[0],hs.inputs['Color']); L(hs.outputs[0],mx.inputs[7]); L(mx.outputs[2],b.inputs[0]); b.inputs[1].default_value=strength
    S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - Medium High Contrast'; S.view_settings.exposure=exposure; S.cycles.use_denoising=True; S.cycles.max_bounces=6; S.cycles.sample_clamp_indirect=4
def sea(size=70,res=12,scale=.5,chop=.9,wind=9,col=(.004,.045,.055),rep=4,seed=3,z=0.,wave_min=.0,small=.25):
    me=D.meshes.new('sea'); o=D.objects.new('sea',me); C.scene.collection.objects.link(o); m=o.modifiers.new('o','OCEAN'); m.geometry_mode='GENERATE'; m.repeat_x=m.repeat_y=rep; m.resolution=m.viewport_resolution=res; m.spatial_size=size; m.wave_scale=scale; m.choppiness=chop; m.wind_velocity=wind; m.random_seed=seed; m.time=2.3; m.wave_scale_min=wave_min
    o.location.z=z; mt=D.materials.new('sea'); mt.use_nodes=True; n=N(mt); c=n.co(); h=n.add(n.noise(3.2,c,4,.6,1),n.mul(n.noise(14,c,3,.6,2),.25)); n.fin(col,.04,0.,n.bump(h,small*.12)); n.b.inputs['IOR'].default_value=1.333; me.materials.append(mt); sel(o); bpy.ops.object.modifier_apply(modifier='o'); o.data.materials.clear(); o.data.materials.append(mt); o.data.shade_smooth(); bpy.ops.mesh.primitive_plane_add(size=16000,location=(0,0,z-.35)); C.object.data.materials.append(mt); return o
def sea_hole(s,f):
    """bo mat nuoc trong long thuyen: f(x,y)->True thi ha xuong"""
    a=np.empty(len(s.data.vertices)*3,'f4'); s.data.vertices.foreach_get('co',a); a=a.reshape(-1,3); k=np.array([f(x,y) for x,y in a[:,:2]]); a[k,2]-=3; s.data.vertices.foreach_set('co',a.ravel()); s.data.update()
def shot(path,loc,tgt,lens=35,res=(1280,720),spp=48,dof=None,f=4.):
    S=C.scene; c=S.camera
    if not c: c=D.objects.new('cam',D.cameras.new('cam')); S.collection.objects.link(c); S.camera=c
    c.data.clip_start=.02; c.data.clip_end=9000; c.location=loc; c.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.data.lens=lens; c.data.dof.use_dof=bool(dof)
    if dof: c.data.dof.focus_distance=dof; c.data.dof.aperture_fstop=f
    S.render.resolution_x,S.render.resolution_y=res; S.cycles.samples=spp; S.render.filepath=path; 
    with may(): bpy.ops.render.render(write_still=True)
    print('SHOT',path,flush=True)
def sun(rot,e=3,col=(1,.87,.70),ang=.03):
    l=D.objects.new('sun',D.lights.new('sun','SUN')); l.data.energy=e; l.data.color=col; l.data.angle=ang; l.rotation_euler=[math.radians(a) for a in rot]; C.scene.collection.objects.link(l); return l
