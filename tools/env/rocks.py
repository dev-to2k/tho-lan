"""rocks.glb: da ngam + 2 hang tom. python3 rocks.py"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *
ONLY=sys.argv[1:]; reset(); done=[]
def scanned_mat(o,seed,gain=1.,sat=.35,size=1.):
    """giu anh quet, bo mau dat lien (ha bao hoa, doi sang xam nau am), roi phu sinh vat"""
    old=o.data.materials[0]; im={k:next(i for i in (n.image for n in old.node_tree.nodes if n.type=='TEX_IMAGE') if k in i.name or k in i.filepath) for k in('diff','nor')}
    a=np.empty(im['diff'].size[0]*im['diff'].size[1]*4,np.float32); im['diff'].pixels.foreach_get(a); a=a[a>0] if 0 else a.reshape(-1,4)[:,:3]; L=a.mean(1); mean=float((L[L>.03]**2.2).mean())
    m=mat('h'); n=N(m); c=n.n('HueSaturation',i={'Saturation':sat,'Value':.23/mean*gain,'Color':n.tex(im['diff'])}).outputs[0]; c=n.mix(c,(.98,.93,.84),1.,'MULTIPLY')
    nm=n.n('NormalMap',i={'Color':n.tex(im['nor'],None)}); im['nor'].colorspace_settings.name='Non-Color'; co=n.n('TexCoord').outputs['Object']
    reef_shader(m,c,co,nm.outputs[0],size,seed); o.data.materials.clear(); o.data.materials.append(m)
def box_mat(o,seed,size=1.,tex='coral_fort_wall_02',per=1.3):
    m=mat('h'); n=N(m); co=n.n('TexCoord').outputs['Object']; u=n.n('Mapping',i={0:co,'Scale':(1/per,)*3,'Location':(.37*seed,.1,.2)}).outputs[0]; g=lambda k:glob.glob(f'{REF}*/{tex}/1k/{tex}_{k}_1k.jpg')[0]
    c=n.n('HueSaturation',i={'Saturation':.6,'Value':.62,'Color':n.tex(image(g('diff')),u,True)}).outputs[0]; h=n.tex(image(g('disp'),'Non-Color'),u,True)
    reef_shader(m,c,co,None,size,seed,bumpin=n.math('MULTIPLY',n.n('RGBToBW',i={0:h}).outputs[0],2.2)); o.data.materials.clear(); o.data.materials.append(m)
def make(high,name,n,seed,size,ext=.03,hot=None):
    low=dup(high,name); decimate(low,n); smooth(low); unwrap(low)
    if hot:                                                       # mat trong hang: tang mat do diem anh
        sel(low); uv=low.data.uv_layers[0].data; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        H=[hot(p.center) for p in low.data.polygons]
        for p,h in zip(low.data.polygons,H): p.select=h
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.002); bpy.ops.mesh.select_all(action='INVERT'); bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.002); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        uv=low.data.uv_layers[0].data
        for p,h in zip(low.data.polygons,H):
            if h:
                for l in p.loop_indices: uv[l].uv*=1.9
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.002,rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    mp=bake([high],low,size,name,ext,rough=False); finish(low,mp,name); D.objects.remove(high)
    l1=dup(low,name+'_lod1'); decimate(l1,int(n*.2)); done.append((low,l1)); print(name,tris(low),[round(x,2) for x in low.dimensions],flush=True)
def piece(name,dims,rot,loc,sub=None,n=14000):
    o=scan(name,sub); decimate(o,n); o.rotation_euler=rot; apply(o); a=coords(o); lo,hi=a.min(0),a.max(0); a=(a-(lo+hi)/2)/(hi-lo)*np.array(dims)+np.array(loc); setco(o,a); return o
def fuse(ps,vox,cut=None,zmin=-.3):
    o=join(ps,'fused'); mod(o,'REMESH',mode='VOXEL',voxel_size=vox)
    if cut: mod(o,'BOOLEAN',operation='DIFFERENCE',object=cut,solver='MANIFOLD'); D.objects.remove(cut); mod(o,'REMESH',mode='VOXEL',voxel_size=vox)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,zmin),plane_no=(0,0,1),clear_inner=True)
    # bo manh roi
    seen=set(); parts=[]
    for v in bm.verts:
        if v in seen: continue
        st=[v]; seen.add(v); pt=[]
        while st:
            x=st.pop(); pt.append(x)
            for e in x.link_edges:
                y=e.other_vert(x)
                if y not in seen: seen.add(y); st.append(y)
        parts.append(pt)
    parts.sort(key=len); bmesh.ops.delete(bm,geom=[v for p in parts[:-1] for v in p],context='VERTS'); bm.to_mesh(o.data); bm.free(); smooth(o); return o
def rough(o,amp,f,seed):
    a=coords(o); nn=np.empty(len(a)*3,np.float32); o.data.vertices.foreach_get('normal',nn); nn=nn.reshape(-1,3)
    d=[noise.fractal(Vector(p)*f+Vector((seed*3.1,0,0)),.8,2.1,5) for p in a]; setco(o,a+nn*np.array(d)[:,None]*amp)
def cavity(w,h,dep,seed):
    """khoi khoet hang: chi no ra ngoai nen long hang luon trong"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96,ring_count=64,radius=1); o=C.object; a=coords(o); u=np.abs(a)+1e-6; s=(u**4).sum(1)**-.25; a=a*s[:,None]
    y=a[:,1]; flare=1+.22*np.clip(-y,0,1)**2                                  # cua hang loe nhe
    p=np.c_[a[:,0]*w/2*flare*1.05,(y+1)/2*(dep+.9)-.85,a[:,2]*(h+.02)*flare]
    for i,q in enumerate(p):
        v=noise.fractal(Vector(q)*3.1+Vector((seed*5.,1,2)),.9,2,4); k=1+max(0,v)*.30; p[i]=(q[0]*k,q[1]+max(0,v)*.05*(q[1]>.5),q[2]*k)
    setco(o,p); return o
def den(i,spec,seed):
    ps=[piece(*s) for s in spec]; o=fuse(ps,.016,cavity(.84,.5,.9,seed)); rough(o,.022,4.5,seed); box_mat(o,seed,1.)
    low_hot=lambda c: abs(c.x)<.62 and c.y<1.02 and -.05<c.z<.72 and c.y>-.25
    make(o,f'den_{i}',7800,seed,2048,.035,low_hot)
R=math.radians
JOBS={}
def job(f): JOBS[f.__name__]=f; return f
@job
def den_0(): den(0,[('rock_moss_set_02',(1.15,1.8,1.05),(0,0,.3),(-.93,.55,.20),'rock13'),('boulder_01',(1.05,1.75,1.05),(0,0,2.1),(.90,.60,.18)),('rock_moss_set_02',(2.0,1.0,1.35),(0,0,0),(0,1.36,.28),'rock11'),
    ('moon_rock_01',(2.35,1.65,.56),(R(-7),R(4),0),(.02,.58,.80)),('rock_moss_set_02',(.9,.7,.45),(0,0,.8),(.42,.82,1.10),'rock08'),('rock_moss_set_02',(.55,.5,.4),(0,0,1.9),(-.88,-.28,.02),'rock12'),('rock_moss_set_02',(.5,.5,.34),(0,0,.4),(.82,-.28,-.02),'rock09')],1)
@job
def den_1(): den(1,[('moon_rock_06',(1.25,1.8,1.35),(0,0,.5),(-.98,.6,.22)),('rock_moss_set_01',(1.15,1.7,.95),(0,0,.9),(.95,.58,.18),'rock04'),('rock_moss_set_02',(2.1,1.0,1.3),(0,0,3.3),(.05,1.34,.28),'rock13'),
    ('rock_09',(1.9,1.7,.62),(0,R(3),1.57),(.18,.56,.80)),('rock_moss_set_01',(1.0,.85,.5),(0,0,2.2),(-.55,.85,1.02),'rock06'),('rock_moss_set_02',(.5,.45,.34),(0,0,1.1),(.84,-.30,.0),'rock08')],2)
def simple(i,src,sub,scale,n,seed,size=1024,rot=(0,0,0),gain=1.,sat=.35,sink=.0,pre=220000):
    o=scan(src,sub); decimate(o,pre); o.scale=(scale,)*3; o.rotation_euler=rot; ground(o,sink); scanned_mat(o,seed,gain,sat,max(.8,o.dimensions.x/2.2)); make(o,f'rock_{i}',n,seed,size,.02*max(o.dimensions)/2)
@job
def rock_0(): simple(0,'boulder_01',None,1.,3000,3,sat=.3)
@job
def rock_1(): simple(1,'coast_rocks_05',None,1.,6000,4,sink=.30,sat=.3)
@job
def rock_2(): simple(2,'namaqualand_boulder_02',None,1.15,4500,5,sink=.05)
@job
def rock_3(): simple(3,'rock_moss_set_01','rock04',.8,3000,6)
@job
def rock_4(): simple(4,'namaqualand_cliff_01',None,.85,6000,7,sink=.3)
@job
def rock_5(): simple(5,'rock_moss_set_02','rock11',.6,1800,8)
@job
def rock_6(): simple(6,'moon_rock_07',None,26,3500,9,sink=.05)
@job
def rock_7():
    ps=[piece('moon_rock_01',(3.6,1.9,.75),(0,R(-4),.15),(0,0,1.15)),piece('rock_moss_set_01',(1.15,1.5,1.35),(0,0,.4),(-1.25,.05,.35),'rock04'),piece('boulder_01',(1.0,1.4,1.25),(0,0,1.3),(1.35,-.05,.30)),piece('rock_moss_set_02',(1.1,.8,.5),(0,0,.4),(-.7,.1,1.55),'rock10')]
    o=fuse(ps,.022); rough(o,.03,3.5,5); ps=None; box_mat(o,10,1.2); make(o,'rock_7',5500,10,1024,.05)
if ONLY and ONLY[0]!='merge':
    for k in ONLY: JOBS[k](); bpy.ops.wm.save_as_mainfile(filepath=TMP+f'part_{k}.blend') if 0 else D.libraries.write(TMP+f'part_{k}.blend',{x for p in done for x in p if x.name.startswith(k)},fake_user=True)
else:
    for k in JOBS:
        f=TMP+f'part_{k}.blend'
        if os.path.exists(f):
            with D.libraries.load(f) as (a,b): b.objects=list(a.objects)
            for o in b.objects: C.scene.collection.objects.link(o)
            done.append((D.objects[k],D.objects[k+'_lod1']))
    SINK={'rock_0':.14,'rock_2':.06,'rock_3':.30,'rock_5':.16,'rock_6':.18}; SC={'rock_4':.65}                                    # vui day tron xuong cat; thu nho vach da
    for p in done:
        for o in p: a=coords(o)*SC.get(p[0].name,1); a[:,2]-=SINK.get(p[0].name,0); setco(o,a)
    for i in D.images: 
        if i.filepath: i.reload()
    export([x for p in done for x in p],'rocks.glb',72)
if not ONLY or 'nopre' in ONLY: sys.exit()
stage(res=(560,400),samples=28); F=[]
for i,(o,l) in enumerate(done):
    for q,l2 in done: q.hide_render=l2.hide_render=True
    o.hide_render=False; r=max(o.dimensions); t=(0,0,o.dimensions.z*.38)
    if o.name.startswith('den'):
        shot(PRE+o.name+'_a.png',(.5,-3.0,1.1),(0,.3,.45),38); F.append(PRE+o.name+'_a.png'); shot(PRE+o.name+'_b.png',(0,-.75,.28),(0,.6,.26),24); F.append(PRE+o.name+'_b.png')
    else: shot(PRE+o.name+'.png',(r*.75,-r*1.45,r*.62),t,40); F.append(PRE+o.name+'.png')
sheet(F,PRE+f'rocks_{ONLY[0]}.png',3)
if ONLY[0]=='merge': report('rocks.glb')
