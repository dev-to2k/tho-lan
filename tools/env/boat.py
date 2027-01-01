"""boat.glb: ghe go danh ca Viet Nam ~7 m, mui huong +Z (Blender -Y), mat nuoc y=0. python3 boat.py"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *
reset(); rnd=np.random.default_rng(4); L=7.2; P=[]
# --- mau son (tuyen tinh)
BLUE=(.035,.215,.42); RED=(.42,.034,.022); WHITE=(.60,.58,.51); WOOD=(.25,.16,.085); GREY=(.20,.17,.13); GREEN=(.045,.19,.13); BLACK=(.018,.018,.017); ALU=(.33,.33,.32); YEL=(.52,.33,.03); ROPE=(.33,.25,.14)
def put(name,v,f,g,paint,wear):
    """g: uv theo goc mat (m), van go doc U; paint+wear ghi vao vertex colour"""
    o=obj(name,[tuple(x) for x in v],f); uv=o.data.uv_layers.new(name='G').data; i=0
    for p in o.data.polygons:
        for l in p.loop_indices: uv[l].uv=g(p,o.data.loops[l].vertex_index,o); i+=1
    tag(o,paint,wear); P.append(o); return o
def tag(o,paint,wear):
    a=o.data.color_attributes.new('paint','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.tile((*paint,wear),(len(o.data.vertices),1)).astype(np.float32).ravel())
def boxg(p,vi,o):
    c=o.data.vertices[vi].co; n=p.normal; ax=int(np.argmax(o.dimensions)); oth=[k for k in range(3) if k!=ax and k!=int(np.argmax([abs(q) for q in n]))]; return (c[ax],(c[oth[0]] if oth else 0)*.9+3.3*o['s'])
def box(a,b,w,h,paint=WOOD,wear=.5,up=(0,0,1),bev=.008):
    """thanh go tu a den b, rong w, cao h"""
    a,b=Vector(a),Vector(b); d=(b-a); ln=d.length; d.normalize(); x=d.cross(Vector(up)).normalized(); u=x.cross(d); v=[]
    for e in(a,b):
        for sx,su in((-1,-1),(1,-1),(1,1),(-1,1)): v.append(e+x*sx*w/2+u*su*h/2)
    o=obj('box',v,[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]); sel(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    if bev: mod(o,'BEVEL',width=bev,segments=1)
    o['s']=float(rnd.random()); uv=o.data.uv_layers.new(name='G').data; ax=int(np.argmax([abs(q) for q in d])); 
    for p in o.data.polygons:
        k=int(np.argmax([abs(q) for q in p.normal])); oth=[i for i in range(3) if i not in(ax,k)] or [(ax+1)%3]
        for l in p.loop_indices: c=o.data.vertices[o.data.loops[l].vertex_index].co; uv[l].uv=(c[ax]+7*o['s'],c[oth[0]]+3.3*o['s'])
    tag(o,paint,wear); P.append(o); return o
def tube(pts,r,seg=6,paint=ROPE,wear=.3,closed=False):
    pts=[Vector(p) for p in pts]; v=[];f=[]; n=len(pts); u=Vector((0,0,1)); s=0; ss=[]
    for i,p in enumerate(pts):
        d=(pts[(i+1)%n if closed else min(i+1,n-1)]-pts[i-1 if closed or i else 0]).normalized(); x=d.cross(u if abs(d.dot(u))<.95 else Vector((1,0,0))).normalized(); y=x.cross(d)
        if i: s+=(p-pts[i-1]).length
        ss.append(s); rr=r[i] if hasattr(r,'__len__') else r
        v+=[p+(x*math.cos(a)+y*math.sin(a))*rr for a in np.linspace(0,2*np.pi,seg,False)]
    for i in range(n if closed else n-1):
        for j in range(seg): a=i*seg+j; b=i*seg+(j+1)%seg; c=((i+1)%n)*seg; f.append((a,b,c+(j+1)%seg,c+j))
    if not closed: f+=[tuple(range(seg))[::-1],tuple(range((n-1)*seg,n*seg))]
    o=put('tube',v,f,lambda p,vi,o:(ss[vi//seg],(vi%seg)/seg*.2),paint,wear); smooth(o); return o
# --- than ghe: t=0 lai, t=1 mui
def ymid(t): return L/2-L*t                                            # Blender y: mui o -Y
def prof(t):
    b=1.02*(1-max(0,(t-.45)/.55)**2.5)*(1-.24*max(0,(.45-t)/.45)**2); k=-.46+.62*max(0,(t-.72)/.28)**2.6+.10*max(0,(.25-t)/.25)**2; s=.50+.78*max(0,(t-.35)/.65)**2.3+.22*max(0,(.35-t)/.35)**2; p=2.7-1.35*ssn(.45,1,t); return max(b,.025),k,s,p
def ssn(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
NU,NT=15,41; T=[i/(NT-1) for i in range(NT)]
def pt(t,u,off=0):
    b,k,s,p=prof(t); w=u**.92; x=b*(1-(1-w)**p)**(1/1.6)*(1+.06*w); rake=.62*max(0,(t-.80)/.20)**1.5*w; return Vector((max(x-off,0),ymid(t)-rake*.9,k+(s-k)*w**1.15+off*.8*(1-w)))
def skin(off,flip,paint_f,wear,tmax=NT):
    for sd in(1,-1):
        v=[];g=[]
        for t in T[:tmax]:
            d=0;q=None
            for j in range(NU):
                p=pt(t,j/(NU-1),off); d+=(p-q).length if q else 0; q=p; v.append((p.x*sd,p.y,p.z)); g.append((ymid(t),j/(NU-1)*8*.16+(3 if sd<0 else 0)))
        f=[]
        for i in range(tmax-1):
            for j in range(NU-1): a=i*NU+j; q=(a,a+1,a+NU+1,a+NU); f.append(q if (sd<0)!=flip else q[::-1])
        o=put('hull',v,f,lambda p,vi,o:g[vi],BLUE,wear); smooth(o)
        col=np.array([(*paint_f(i//NU/(NU and NT-1),(i%NU)/(NU-1)),wear) for i in range(len(v))],np.float32); o.data.color_attributes['paint'].data.foreach_set('color',col.ravel())
def outer(t,u): return WHITE if .80<u<.89 else (RED if u>=.89 else BLUE)
skin(0,False,outer,.42); skin(.045,True,lambda t,u:GREEN,.62)
# van lai (transom)
for off,fl in((0,1),(.05,0)):
    a=[pt(0,j/(NU-1),off) for j in range(NU)]; v=[(p.x,p.y-off,p.z) for p in a]+[(-p.x,p.y-off,p.z) for p in a]; f=[(j,j+1,NU+j+1,NU+j)[::1 if fl else -1] for j in range(NU-1)]; put('transom',v,f,lambda p,vi,o:(o.data.vertices[vi].co.x,o.data.vertices[vi].co.z),BLUE if fl else GREEN,.5)
# be ghe, song mui, song day
for sd in(1,-1):
    for (dx,dz,r,pa) in((.02,.015,.042,WOOD),(.045,-.13,.026,RED)):
        q=[pt(t,1) for t in T]; tube([(sd*(p.x+dx),p.y,p.z+dz) for p in q],r,6,pa,.6)
st=[pt(1,u) for u in np.linspace(0,1,9)]; st=[Vector((0,p.y-.04,p.z)) for p in st]; st.append(st[-1]+Vector((0,-.12,.22))); tube([(0,pt(t,0).y,pt(t,0).z-.03) for t in T[2:]]+st,[.045]*(NT-2)+[.05]*9+[.055],7,RED,.55)
# mat ghe (con mat ve o mui) - dac trung ghe Viet
for sd in(1,-1):
    for r,pa,o_ in((.15,WHITE,.010),(.085,BLACK,.016),(.03,WHITE,.021)):
        c=pt(.865,.66); dx=(pt(.88,.66)-pt(.85,.66)).normalized(); du=(pt(.865,.70)-pt(.865,.62)).normalized(); n=dx.cross(du); n=n if n.x>0 else -n
        ring=[c+n*o_+dx*math.cos(a)*r*1.45+du*math.sin(a)*r*.8 for a in np.linspace(0,2*np.pi,18,False)]; ring=[Vector((p.x*sd,p.y,p.z)) for p in ring]; oo=put('eye',ring,[tuple(range(18))],lambda p,vi,o:(o.data.vertices[vi].co.y,o.data.vertices[vi].co.z),pa,.3)
        if oo.data.polygons[0].normal.x*sd<0: oo.data.flip_normals()
# suon, san, ghe ngang
for t in np.linspace(.07,.86,12):
    for sd in(1,-1): q=[pt(t,u,.07) for u in np.linspace(.12,.98,6)]; tube([(sd*p.x,p.y,p.z) for p in q],.026,4,GREEN,.7)
zf=.17
g=[]; f=[]                                                            # san kin sat vo: khong lo nuoc ben trong
for i in range(20):
    t=.012+i/19*.86; lo,hi=0,1
    for _ in range(16): m_=(lo+hi)/2; (lo,hi)=(m_,hi) if pt(t,m_,.03).z<zf-.02 else (lo,m_)
    w=pt(t,hi,.0).x-.01; g+=[(-w,ymid(t),zf-.02),(0,ymid(t),zf-.02),(w,ymid(t),zf-.02)]
    if i: a=i*3; f+=[(a-3,a,a+1,a-2),(a-2,a+1,a+2,a-1)]
put('sole',g,f,lambda p,vi,o:(o.data.vertices[vi].co.y,o.data.vertices[vi].co.x+9),GREY,.8)
for i in range(7):
    x=(i-3)*.19
    t0,t1=.05,.80
    while pt(t1,.5,.08).x<abs(x)+.12 and t1>.3: t1-=.02
    box((x,ymid(t0),zf+rnd.uniform(-.006,.006)),(x,ymid(t1),zf+rnd.uniform(-.006,.006)),.176,.028,GREY,.85)
for t in(.30,.52,.72):
    w=pt(t,.80,.03).x; z=pt(t,.80).z-.03; box((-w,ymid(t),z),(w,ymid(t),z),.25,.035,WOOD,.75)
# san mui
for i in range(6):
    t=.80+i*.027; w=pt(t,.90,.03).x; z=pt(t,.90).z; box((-w,ymid(t)-.0,z),(w,ymid(t),z),.185,.03,RED if i==0 else GREY,.7,bev=.006)
# mai che phia lai
for t in(.05,.38):
    for sd in(1,-1): p=pt(t,.97,.05); box((sd*p.x,p.y,p.z-.25),(sd*p.x*.93,p.y,1.62),.055,.055,WHITE if t<.1 else WOOD,.6,up=(0,1,0))
v=[];nx=13;ny=12
for lay in(0,-.018):
    for j in range(ny):
        for i in range(nx): x=(i/(nx-1)*2-1); y=ymid(.0)+.18-(ymid(0)-ymid(.43)+.25)*j/(ny-1); v.append((x*1.03,y,1.64+.20*(1-x*x)+.012*((i+j)%2)+lay-.03*math.sin(j*1.15)**2))
f=[]
for lay in(0,1):
    for j in range(ny-1):
        for i in range(nx-1): a=lay*nx*ny+j*nx+i; q=(a,a+nx,a+nx+1,a+1); f.append(q if lay==0 else q[::-1])
b=[j*nx for j in range(ny)]; ed=[(a,a+nx) for a in b[:-1]]+[(a+nx-1+nx,a+nx-1) for a in b[:-1]]+[(i+1,i) for i in range(nx-1)]+[((ny-1)*nx+i,(ny-1)*nx+i+1) for i in range(nx-1)]
f+=[(a,a+nx*ny,c+nx*ny,c) for a,c in ed]; ro=put('roof',v,f,lambda p,vi,o:(o.data.vertices[vi].co.y,o.data.vertices[vi].co.x+5),(.05,.16,.27),.38); smooth(ro)
for t in(.05,.38): y=ymid(t); tube([(x*.95,y,1.60+.20*(1-x*x)) for x in np.linspace(-1,1,9)],.022,5,WOOD,.6)
for sd in(1,-1): tube([(sd*.94,ymid(.05),1.62),(sd*.94,ymid(.38),1.62)],.022,5,WOOD,.6)
# may, hop may, banh lai, chan vit
box((0,ymid(.22),.36),(0,ymid(.36),.36),.52,.42,BLUE,.55,bev=.02); box((0,ymid(.215),.585),(0,ymid(.365),.585),.58,.03,WOOD,.6); tube([(.17,ymid(.33),.55),(.17,ymid(.33),.80),(.17,ymid(.31),.90)],.028,7,BLACK,.3)
tube([(0,ymid(.18),-.36),(0,ymid(0)+.20,-.42)],.022,6,ALU,.2)
for k in range(3):
    a=k*2*np.pi/3; c=Vector((0,ymid(0)+.17,-.42)); r=Vector((math.cos(a),0,math.sin(a))); s=Vector((-math.sin(a),0,math.cos(a))); ax=Vector((0,1,0)); v=[]
    for q,wid in((.02,.03),(.08,.075),(.14,.08),(.18,.03)): pi=.5-.9*q/.18*.4; d=s*math.cos(pi)+ax*math.sin(pi); v+=[c+r*q-d*wid,c+r*q+d*wid]
    f=[(0,1,3,2),(2,3,5,4),(4,5,7,6)]; v2=v+[x+ax*.006 for x in v]; put('prop',v2,[q[::-1] for q in f]+[tuple(i+8 for i in q) for q in f],lambda p,vi,o:(o.data.vertices[vi].co.x,o.data.vertices[vi].co.z),YEL,.5)
box((0,ymid(0)+.34,-.58),(0,ymid(0)+.34,.80),.04,.30,RED,.55,up=(0,1,0)); box((0,ymid(0)+.42,.80),(0,ymid(.10),1.0),.05,.045,WOOD,.6)
for z in(-.1,.45): box((0,ymid(0)-.02,z),(0,ymid(0)+.22,z),.05,.03,BLACK,.3)
# day dai, ong ho hoi lan (day vang), thung, coc buoc
def coil(c,r,n,rr,pa,w=.3,turn=14):
    tube([(c[0]+(r+.02*math.sin(i*2.3))*math.cos(i/turn*2*np.pi),c[1]+(r+.02*math.cos(i*1.7))*math.sin(i/turn*2*np.pi),c[2]+rr*1.7*(i/turn)+.012*math.sin(i*.9)) for i in range(n*turn)],rr,5,pa,w)
coil((-.38,ymid(.60),zf+.03),.26,4,.016,YEL); coil((.40,ymid(.645),zf+.03),.20,3,.02,ROPE); coil((0,ymid(.845),pt(.845,.9).z+.03),.17,2,.018,ROPE,turn=12)
for (x,t,pa) in((.42,.44,(.28,.05,.03)),(-.45,.43,(.05,.13,.26))):
    y=ymid(t); w,d,h=.24,.17,.26; 
    for (a,b_) in(((x-w,y-d),(x+w,y-d)),((x-w,y+d),(x+w,y+d)),((x-w,y-d),(x-w,y+d)),((x+w,y-d),(x+w,y+d))): box((*a,zf+h/2),(*b_,zf+h/2),.018,h,pa,.35,bev=0)
    box((x-w,y,zf+.02),(x+w,y,zf+.02),.33,.02,pa,.35,bev=0)
for sd in(1,-1): p=pt(.79,1); tube([(sd*(p.x-.03),p.y,p.z-.15),(sd*(p.x-.03),p.y,p.z+.16)],.032,7,WOOD,.6)
tube([(-.085,pt(.97,1).y,pt(.95,1).z+.06),(.085,pt(.97,1).y,pt(.95,1).z+.06)],.028,7,ALU,.2)
# lop xe lam dem va, phao cuu sinh: ban quet that
S2=[]
def prop(name,tr,loc,rot,sc=1.):
    o=scan(name); decimate(o,tr); a=coords(o); setco(o,a-(a.min(0)+a.max(0))/2); o.scale=(sc,)*3; o.rotation_euler=rot; o.location=loc; apply(o); o.data.uv_layers[0].name='G'; S2.append(o)
for sd,ts in((1,(.22,.62)),(-1,(.16,.42,.66))):
    for t in ts:
        p=pt(t,.70); q=pt(t,.86); tl=math.atan2(q.x-p.x,q.z-p.z); yaw=math.atan2(pt(t+.02,.7).x-pt(t-.02,.7).x,.04*L); prop('old_tyre',360,(sd*(p.x+.11),p.y,p.z-.0),(0,sd*tl*.8,sd*yaw+math.pi/2),.95)
        e=pt(t,1); tube([(sd*(e.x+.07),e.y+.02,e.z+.02),(sd*(p.x+.13),p.y+.01,p.z+.24)],.011,4,ROPE,.4)
p=pt(.38,1); prop('lifebuoy',900,(-.97,ymid(.22),1.30),(0,0,math.pi/2),.85)
def shade(m):
    n=N(m); at=n.n('VertexColor',layer_name='paint'); paint,wear=at.outputs[0],at.outputs[1]; G=n.n('UVMap',uv_map='G').outputs[0]; co=n.n('TexCoord').outputs['Object']; z=n.n('SeparateXYZ',i={0:co}).outputs[2]; gs=n.n('SeparateXYZ',i={0:G})
    img=lambda t,k,cs='sRGB':image(glob.glob(f'{REF}*/{t}/1k/{t}_{k}_1k.jpg')[0],cs)
    gm=n.n('Mapping',i={0:G,'Scale':(.5,.9,1),'Rotation':(0,0,math.pi/2)}).outputs[0]; wood=n.tex(img('brown_planks_03','diff'),gm); wd=n.n('RGBToBW',i={0:wood}).outputs[0]
    grain=n.noise(1,n.n('Mapping',i={0:G,'Scale':(2.5,70,1)}).outputs[0],5,.6,1); big=n.noise(1.6,co,5,.6,2); md=n.noise(9,co,6,.65,3); fi=n.noise(60,co,4,.6,4)
    fr=n.math('ABSOLUTE',n.math('SUBTRACT',n.math('FRACT',n.math('DIVIDE',gs.outputs[1],.16)),.5)); seam=n.ss(.455,.49,fr)                                         # khe van 16 cm
    bare=n.mix(n.mix((.20,.13,.07),(.34,.27,.19),big),n.mix((.07,.045,.025),(.40,.33,.25),grain),.55); chips=n.math('ADD',n.math('ADD',n.math('MULTIPLY',md,.50),n.math('MULTIPLY',grain,.35)),n.math('MULTIPLY',big,.30)); th=n.math('SUBTRACT',.83,n.math('MULTIPLY',wear,.42)); peel=n.ss(0,.035,n.math('SUBTRACT',chips,th))
    fade=n.mix(paint,(.42,.43,.40),n.math('MULTIPLY',n.ss(.35,.75,big),.22)); pc=n.mix(fade,(.0,.0,.0),n.math('MULTIPLY',n.ss(.45,.75,n.noise(1,n.n('Mapping',i={0:co,'Scale':(7,7,.9)}).outputs[0],5,.6,5)),.42))      # vet ban chay doc
    c=n.mix(pc,bare,peel); c=n.mix(c,(.02,.014,.010),n.math('MULTIPLY',seam,.85))
    rs=n.math('MULTIPLY',n.ss(.66,.74,n.noise(1,n.n('Mapping',i={0:co,'Scale':(5,5,.7)}).outputs[0],4,.6,6)),.55); c=n.mix(c,(.23,.085,.025),rs)
    j=n.math('ADD',z,n.math('MULTIPLY',n.math('SUBTRACT',md,.5),.16)); ax=n.n('SeparateXYZ',i={0:n.n('NewGeometry').outputs['Normal']}).outputs
    under=n.ss(.02,-.03,j); af=n.mix(n.mix((.27,.040,.024),(.12,.05,.03),n.ss(.45,.75,big)),(.13,.15,.05),n.math('MULTIPLY',n.ss(.52,.68,n.noise(5,co,6,.7,8)),.7)); c=n.mix(c,af,under)
    scum=n.math('MULTIPLY',n.ss(.13,.03,j),n.ss(-.12,-.02,j)); c=n.mix(c,(.045,.055,.018),n.math('MULTIPLY',scum,.85))
    v=n.n('TexVoronoi',i={'Vector':co,'Scale':55.,'Randomness':1.}).outputs[0]; bm=n.math('MULTIPLY',n.ss(.52,.60,n.noise(3.2,co,4,.6,9)),n.ss(-.02,-.10,j)); bar=n.math('MULTIPLY',n.ss(.42,.20,v),bm); c=n.mix(c,(.42,.39,.32),n.math('MULTIPLY',bar,.85))
    c=n.mix(c,n.n('Mix',data_type='RGBA',blend_type='MULTIPLY',i={0:1.,6:c,7:n.mix((.72,.72,.72),(1.2,1.2,1.2),fi)}).outputs[2],1.)
    n.set(n.b.inputs['Base Color'],c); n.set(n.b.inputs['Roughness'],n.math('ADD',.48,n.math('ADD',n.math('MULTIPLY',peel,.34),n.math('MULTIPLY',md,.18)))); n.set(n.b.inputs['Metallic'],0.)
    h=n.math('ADD',n.math('ADD',n.math('MULTIPLY',peel,-.35),n.math('MULTIPLY',grain,.35)),n.math('ADD',n.math('MULTIPLY',seam,-1.1),n.math('MULTIPLY',bar,1.6))); n.set(n.b.inputs['Normal'],n.n('Bump',i={'Strength':.7,'Distance':.007,'Height':h}).outputs[0])
m=mat('paint'); shade(m)
for o in P: o.data.materials.append(m)
main=join(P+S2,'boat'); P=[]
# thang lan (node rieng, goc tai mep be ghe)
xl=pt(.50,1).x+.10; yl=ymid(.50); zt=pt(.50,1).z
for s in(-.19,.19): tube([(xl-.22,yl+s,zt-.12),(xl-.20,yl+s,zt+.10),(xl-.10,yl+s,zt+.16),(xl,yl+s,zt+.08),(xl+.02,yl+s,.1),(xl+.10,yl+s,-1.35)],.019,8,ALU,.1)
for i in range(6): z=.28-i*.30; x=xl+.02+.08*max(0,(.1-z)/1.45); box((x,yl-.19,z),(x,yl+.19,z),.065,.028,ALU,.1,bev=.005)
for o in P: o.data.materials.append(m)
lad=join(P,'ladder'); P=[]
# day neo tu mui xuong 10 m + xich 2 m cuoi
p0=Vector((.09,pt(.97,1).y,pt(.95,1).z+.10)); rp=[(p0.x,p0.y-.9*(k/22)**1.5-.05,p0.z-(p0.z+8)*k/22) for k in range(23)]; rope=tube(rp,.016,5,ROPE,.3); e=Vector(rp[-1]); rope.data.materials.append(m); anc=[rope]; P=[]
for k in range(26):
    c=e+Vector((0,-.02*k,-.078*k-.03)); a=(k%2)*math.pi/2; ring=[c+Vector((math.cos(a)*.022*math.cos(q),math.sin(a)*.022*math.cos(q),.05*math.sin(q))) for q in np.linspace(0,2*np.pi,8,False)]; t=tube(ring,.0085,4,(.11,.055,.03),.1,True); t.data.materials.append(m)
anc+=P; an=join(anc,'anchor_line')
def go(o,name,size,ang=60):
    hi=dup(o,name+'_hi'); hi.data.uv_layers['G'].active=True; o.data.uv_layers.new(name='UVMap'); o.data.uv_layers['UVMap'].active=True; sel(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(ang),island_margin=.0015); bpy.ops.object.mode_set(mode='OBJECT')
    o.data.uv_layers['UVMap'].active_render=True; o.data.materials.clear(); mp=bake([hi],o,size,name,.006,32); finish(o,mp,name,ao_in=.45,q=80); o.data.uv_layers.remove(o.data.uv_layers['G']); D.objects.remove(hi)
    while o.data.color_attributes: o.data.color_attributes.remove(o.data.color_attributes[0])
go(main,'boat',2048); go(lad,'ladder',256); go(an,'anchor_line',512)
a=coords(lad); off=np.array([xl,yl,zt]); setco(lad,a-off); lad.location=off
OB=[main,lad,an]; export(OB,'boat.glb'); stage(floor=False,env=(.45,.62,.80),estr=.9,sun=4.,rot=(.75,.3,.9),samples=40)
bpy.ops.mesh.primitive_plane_add(size=60); w=C.object; mw=mat('water'); n=N(mw); n.set(n.b.inputs['Base Color'],(.01,.10,.12)); n.set(n.b.inputs['Roughness'],.05); n.set(n.b.inputs['Normal'],n.n('Bump',i={'Strength':.3,'Height':n.noise(1.5,n.n('TexCoord').outputs['Object'],4)}).outputs[0]); w.data.materials.append(mw)
shot(PRE+'boat_a.png',(5.2,-5.6,2.3),(0,-.2,.5),35); shot(PRE+'boat_b.png',(-2.6,3.9,1.9),(0,.3,.6),28); shot(PRE+'boat_e.png',(2.6,-1.5,.35),(.7,.0,.5),24)
w.hide_render=True; shot(PRE+'boat_c.png',(3.4,-3.4,-2.6),(0,0,-.2),26); shot(PRE+'boat_d.png',(0,-.3,-4.2),(0,0,0),24); sheet([PRE+f'boat_{k}.png' for k in 'abecd'],PRE+'boat_all.png'); report('boat.glb')
