import bpy,bmesh,math,os,glob,numpy as np
from mathutils import Vector,Matrix,noise,Euler
REF='/root/w/ref/env/'; OUT='/root/w/tho-lan/public/assets/env/'; PRE='/root/w/tho-lan/tools/env/previews/'; TMP='/root/w/ref/env/bake/'; os.makedirs(TMP,exist_ok=True)
C=bpy.context; D=bpy.data
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); S=C.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=4; S.render.threads_mode='FIXED'; S.render.threads=4
def sel(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    C.view_layer.objects.active=o[-1]
def obj(name,v,f): m=D.meshes.new(name); m.from_pydata(v,[],f); m.update(); o=D.objects.new(name,m); C.scene.collection.objects.link(o); return o
def dup(o,name=None): n=o.copy(); n.data=o.data.copy(); n.name=name or o.name+'_c'; C.scene.collection.objects.link(n); return n
def apply(o): sel(o); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
def mod(o,t,**k):
    m=o.modifiers.new('m',t)
    for a,b in k.items(): setattr(m,a,b)
    sel(o); bpy.ops.object.modifier_apply(modifier='m')
def tris(o): return sum(len(p.vertices)-2 for p in o.data.polygons)
def decimate(o,n):
    t=tris(o)
    if t>n: mod(o,'DECIMATE',ratio=n/t)
    sel(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
def join(os_,name): sel(*os_); bpy.ops.object.join(); o=C.object; o.name=name; return o
def coords(o): a=np.empty(len(o.data.vertices)*3,np.float32); o.data.vertices.foreach_get('co',a); return a.reshape(-1,3)
def setco(o,a): o.data.vertices.foreach_set('co',a.astype(np.float32).ravel()); o.data.update()
def ground(o,dz=0):
    """goc toa do o giua day"""
    apply(o); a=coords(o); lo,hi=a.min(0),a.max(0); a-=[(lo[0]+hi[0])/2,(lo[1]+hi[1])/2,lo[2]+dz]; setco(o,a)
def smooth(o): o.data.shade_smooth()
def scan(name,sub=None):
    f=glob.glob(f'{REF}polyhaven-models-*/{name}/1k/*.gltf')[0]; b=set(D.objects); bpy.ops.import_scene.gltf(filepath=f); n=[o for o in D.objects if o not in b]
    k=[o for o in n if o.type=='MESH' and (sub in o.name if sub else not any(x in o.name for x in('LOD1','LOD2','LOD3')))]
    o=k[0]; o.parent=None; apply(o)
    for x in n:
        if x is not o: D.objects.remove(x)
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=max(o.dimensions)*1e-5); bm.to_mesh(o.data); bm.free()     # han cac dinh bi tach theo mep UV
    if 'custom_normal' in o.data.attributes: o.data.attributes.remove(o.data.attributes['custom_normal'])
    smooth(o); ground(o); o.name=name; return o
def image(path,cs='sRGB'): i=D.images.load(path,check_existing=True); i.colorspace_settings.name=cs; return i
def mat(name): m=D.materials.new(name); m.use_nodes=True; return m
class N:
    """tien ich noi node ngan gon"""
    def __init__(s,m): s.t=m.node_tree; s.b=s.t.nodes.get('Principled BSDF')
    def n(s,t,**k):
        x=s.t.nodes.new('ShaderNode'+t); ins=k.pop('i',{})
        for a,b in k.items(): setattr(x,a,b)
        for a,b in ins.items(): s.set(x.inputs[a],b)
        return x
    def set(s,sock,v):
        if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,sock)
        else: sock.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 and sock.type=='RGBA' else v
    def math(s,op,a,b=0): return s.n('Math',operation=op,i={0:a,1:b}).outputs[0]
    def mix(s,a,b,f,mode='MIX'): return s.n('Mix',data_type='RGBA',blend_type=mode,i={0:f,6:a,7:b}).outputs[2]
    def ss(s,a,b,x): return s.n('MapRange',interpolation_type='SMOOTHSTEP',i={0:x,1:a,2:b}).outputs[0]
    def noise(s,scale,co,detail=5,rough=.55,seed=0): return s.n('TexNoise',noise_dimensions='4D',i={'Vector':co,'Scale':scale,'Detail':detail,'Roughness':rough,'W':float(seed)}).outputs[0]
    def tex(s,im,co=None,box=False):
        x=s.n('TexImage',image=im)
        if box: x.projection='BOX'; x.projection_blend=.25
        if co is not None: s.t.links.new(co,x.inputs[0])
        return x.outputs[0]
def bake(high,low,size,name,ext=.03,ao=16,rough=True):
    """chuyen mau, normal, AO, do nham tu mo hinh nang sang nhe -> tra ve material cho game"""
    S=C.scene; S.render.bake.use_selected_to_active=True; S.render.bake.cage_extrusion=ext; S.render.bake.max_ray_distance=ext*2.5; S.render.bake.margin=8
    low.data.materials.clear(); m=mat(name); low.data.materials.append(m); T=m.node_tree; out={}
    for k,cs,sz in(('color','sRGB',size),('normal','Non-Color',size),('ao','Non-Color',size//2),('rough','Non-Color',size//2)):
        im=D.images.new(f'{name}_{k}',sz,sz); im.colorspace_settings.name=cs; t=T.nodes.new('ShaderNodeTexImage'); t.image=im; T.nodes.active=t; sel(*high,low)
        S.cycles.samples=ao if k=='ao' else 2
        if k=='rough' and not rough: L=out['color'].mean(2)[::2,::2]; out[k]=np.repeat(np.clip(.94-.25*L,.6,1)[...,None],3,2); T.nodes.remove(t); continue
        if k=='color': S.render.bake.use_pass_direct=S.render.bake.use_pass_indirect=False; S.render.bake.use_pass_color=True; bpy.ops.object.bake(type='DIFFUSE')
        elif k=='normal': bpy.ops.object.bake(type='NORMAL')
        elif k=='ao': bpy.ops.object.bake(type='AO')
        else: bpy.ops.object.bake(type='ROUGHNESS')
        a=np.empty(sz*sz*4,np.float32); im.pixels.foreach_get(a); out[k]=a.reshape(sz,sz,4)[::-1,:,:3].copy(); T.nodes.remove(t); D.images.remove(im)
    return out
def finish(low,maps,name,tint=None,ao_in=.35,metal=None,q=82):
    """ghi webp, gan material chuan glTF"""
    from PIL import Image
    c=maps['color']; s=maps['ao'].shape[0]; ao=maps['ao'][...,0]
    c=np.where(c<=.0031308,c*12.92,1.055*np.maximum(c,1e-5)**(1/2.4)-.055) if c.max()<0 else c      # da la sRGB khi doc tu anh 8 bit
    big=np.asarray(Image.fromarray((ao*255).astype('uint8')).resize(c.shape[:2]),np.float32)/255; c=c*(1-ao_in+ao_in*big[...,None])
    orm=np.stack([ao,maps['rough'][...,0],np.zeros_like(ao) if metal is None else metal],-1); P={}
    for k,a,qq in(('color',c,q),('normal',maps['normal'],max(q,84)),('orm',orm,q-6)):
        P[k]=f'{TMP}{name}_{k}.png'; Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).save(P[k])
    return pbr(low,name,P)
def gltf_group():
    g=D.node_groups.get('glTF Material Output')
    if not g: g=D.node_groups.new('glTF Material Output','ShaderNodeTree'); g.interface.new_socket('Occlusion',socket_type='NodeSocketFloat'); g.nodes.new('NodeGroupInput')
    return g
def pbr(o,name,P,alpha=False,double=False,nstr=1.):
    m=D.materials.get(name) or mat(name); n=N(m)
    for x in list(n.t.nodes):
        if x.type not in('BSDF_PRINCIPLED','OUTPUT_MATERIAL'): n.t.nodes.remove(x)
    ci=n.n('TexImage',image=image(P['color'])); n.set(n.b.inputs['Base Color'],ci.outputs[0])
    if alpha: n.set(n.b.inputs['Alpha'],n.math('GREATER_THAN',ci.outputs[1],.5))
    if 'orm' in P:
        s=n.n('SeparateColor',i={0:n.tex(image(P['orm'],'Non-Color'))}); n.set(n.b.inputs['Roughness'],s.outputs[1]); n.set(n.b.inputs['Metallic'],s.outputs[2]); g=n.t.nodes.new('ShaderNodeGroup'); g.node_tree=gltf_group(); n.set(g.inputs[0],s.outputs[0])
    if 'normal' in P: n.set(n.b.inputs['Normal'],n.n('NormalMap',i={'Strength':nstr,'Color':n.tex(image(P['normal'],'Non-Color'))}).outputs[0])
    m.use_backface_culling=not double; o.data.materials.clear(); o.data.materials.append(m); return m
def unwrap(o,angle=66,margin=.004):
    sel(o)
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(angle),island_margin=margin,area_weight=.2); bpy.ops.object.mode_set(mode='OBJECT')
def export(objs,file,q=82,colors=False):
    for o in objs:
        for c in list(o.users_collection): pass
    sel(*objs); bpy.ops.export_scene.gltf(filepath=OUT+file,use_selection=True,export_format='GLB',export_image_format='WEBP',export_image_quality=q,export_apply=False,export_yup=True,export_animations=False,export_vertex_color='ACTIVE' if colors else 'NONE',export_all_vertex_colors=False,export_tangents=False)
    print('EXPORT',file,round(os.path.getsize(OUT+file)/1e6,2),'MB',flush=True)
def report(file):
    reset(); bpy.ops.import_scene.gltf(filepath=OUT+file)
    for o in sorted((o for o in D.objects),key=lambda o:o.name):
        if o.type!='MESH': print('  ',o.name,o.type,[round(x,2) for x in o.matrix_world.translation]); continue
        a=coords(o); a=(np.c_[a,np.ones(len(a))]@np.array(o.matrix_world).T)[:,:3]; lo,hi=a.min(0),a.max(0)
        print('  ',o.name,'tris',tris(o),'dim(x,y,z glTF)',[round(float(x),2) for x in (hi-lo)[[0,2,1]]],'minY',round(float(lo[2]),2),'mats',len(o.material_slots),[tuple(i.size) for m in o.data.materials for i in {n.image for n in m.node_tree.nodes if n.type=='TEX_IMAGE'}],flush=True)
def stage(floor=True,env=(.16,.42,.52),estr=.55,sun=3.2,rot=(.6,.15,.7),res=(640,440),samples=40,water=0):
    S=C.scene; S.render.resolution_x,S.render.resolution_y=res; S.cycles.samples=samples; S.cycles.use_denoising=True; S.view_settings.view_transform='AgX'; S.render.bake.use_selected_to_active=False
    w=D.worlds.new('w'); S.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(*env,1); b.inputs[1].default_value=estr
    l=D.objects.new('sun',D.lights.new('sun','SUN')); l.data.energy=sun; l.data.angle=.06; l.data.color=(1,.97,.88); l.rotation_euler=rot; S.collection.objects.link(l)
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=80); p=C.object; p.name='floor'; m=mat('floor'); n=N(m); T='/root/w/tho-lan/public/assets/textures/sand_'; u=n.n('Mapping',i={0:n.n('TexCoord').outputs['Object'],'Scale':(.5,.5,.5)}).outputs[0]
        n.set(n.b.inputs['Base Color'],n.tex(image(T+'color.webp'),u)); n.set(n.b.inputs['Roughness'],.9); n.set(n.b.inputs['Normal'],n.n('NormalMap',i={1:n.tex(image(T+'normal.webp','Non-Color'),u)}).outputs[0]); p.data.materials.append(m)
def shot(path,loc,target,lens=35):
    S=C.scene; c=S.camera
    if not c: c=D.objects.new('cam',D.cameras.new('cam')); S.collection.objects.link(c); S.camera=c; c.data.clip_start=.01
    c.location=loc; c.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.data.lens=lens; S.render.filepath=path; bpy.ops.render.render(write_still=True)
def sheet(files,out,cols=2):
    from PIL import Image
    I=[Image.open(f).convert('RGB') for f in files]; w,h=I[0].size; H=Image.new('RGB',(w*cols,-(-len(I)//cols)*h))
    for i,x in enumerate(I): H.paste(x,(i%cols*w,i//cols*h))
    H.save(out)
def reef_shader(m,base,co,normal,scale=1.,seed=0,amount=1.,rough=.85,bumpin=None):
    """phu sinh vat bien len mot mau goc: tao nau o-liu mat tren, tao san ho hong, mang tim, dom bot bien, chan de ao cat"""
    n=N(m); geo=n.n('NewGeometry'); up=n.n('SeparateXYZ',i={0:geo.outputs['Normal']}).outputs[2]
    k=lambda f,d=5,s=0: n.noise(f/scale,co,d,.6,seed*7.3+s)
    fine=k(38,6,1); mid=k(9,6,2); lum=n.n('RGBToBW',i={0:base}).outputs[0]; dt=n.math('ADD',n.math('MULTIPLY',lum,1.3),n.math('MULTIPLY',fine,.9))   # giu chi tiet sang toi cua ban quet
    def tint(c): return n.mix((0,0,0),c,1,'MIX') if 0 else n.n('Mix',data_type='RGBA',blend_type='MULTIPLY',i={0:1.,6:c,7:n.n('CombineColor',i={0:dt,1:dt,2:dt}).outputs[0]}).outputs[2]
    j=lambda a,b:n.math('ADD',a,n.math('MULTIPLY',n.math('SUBTRACT',b,.5),1.))
    edge=j(k(1.7,4,3),fine); turf=n.math('MULTIPLY',n.ss(.38,.66,n.math('ADD',edge,n.math('MULTIPLY',up,.13))),.80*amount)
    pink=n.math('MULTIPLY',n.ss(.54,.70,j(k(2.3,4,4),mid)),.72*amount); mauve=n.math('MULTIPLY',n.ss(.60,.72,j(k(3.1,4,5),mid)),.65*amount)
    sponge=n.math('MULTIPLY',n.math('MULTIPLY',n.ss(.66,.74,j(k(3.6,3,6),mid)),n.ss(.35,-.25,up)),.8*amount); pale=n.math('MULTIPLY',n.ss(.70,.78,j(k(14,3,7),fine)),.55*amount)
    c=n.mix(base,tint((.155,.135,.062)),turf); c=n.mix(c,tint((.36,.20,.20)),pink); c=n.mix(c,tint((.17,.085,.115)),mauve); c=n.mix(c,tint((.40,.15,.045)),sponge); c=n.mix(c,tint((.55,.50,.40)),pale)
    n.set(n.b.inputs['Base Color'],c); n.set(n.b.inputs['Roughness'],rough); n.set(n.b.inputs['Metallic'],0.)
    h=n.math('ADD',n.math('ADD',n.math('MULTIPLY',fine,.5),n.math('MULTIPLY',k(110,4,8),.25)),n.math('ADD',n.math('MULTIPLY',pink,.35),n.math('MULTIPLY',sponge,.6)))
    if bumpin is not None: h=n.math('ADD',h,bumpin)
    n.set(n.b.inputs['Normal'],n.n('Bump',i={'Strength':.55,'Distance':.02*scale,'Height':h,**({'Normal':normal} if normal is not None else {})}).outputs[0])
