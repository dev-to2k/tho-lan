"""Nen nhe cho web: gop atlas, giam tam giac, luong tu hoa normal/uv (KHR_mesh_quantization, GLTFLoader doc san, khong can decoder).
python3 pack.py rocks|boat|kelp"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *; import json,struct
from PIL import Image
def quantize(file):
    b=open(file,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); B=b[28+n:]; ac,bv=j['accessors'],j['bufferViews']; out=bytearray(); views=[]
    def add(data,**k):
        while len(out)%4: out.append(0)
        views.append({'buffer':0,'byteOffset':len(out),'byteLength':len(data),**k}); out.extend(data); return len(views)-1
    def read(a): t={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']]; w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]; v=bv[a['bufferView']]; return np.frombuffer(B,t,a['count']*w,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,w)
    done=set()
    for m in j['meshes']:
        for p in m['primitives']:
            for k,i in [('I',p['indices']),*p['attributes'].items()]:
                if i in done: continue
                done.add(i); a=ac[i]; d=read(a); a.pop('byteOffset',0); kw={'target':34962}
                if k=='I': d=d.astype(np.uint16 if d.max()<65535 else np.uint32); a['componentType']=5123 if d.dtype==np.uint16 else 5125; kw={'target':34963}
                elif k=='NORMAL': d=np.c_[np.round(d*127),np.zeros(len(d))].astype(np.int8); a.update(componentType=5120,normalized=True); kw['byteStride']=4
                elif k.startswith('TEXCOORD') and d.min()>=0 and d.max()<=1: d=np.round(d*65535).astype(np.uint16); a.update(componentType=5123,normalized=True); kw['byteStride']=4
                elif k.startswith('COLOR') and d.dtype!=np.uint8: s=65535 if d.dtype==np.uint16 else 1; d=np.round(d/s*255).astype(np.uint8); a.update(componentType=5121,normalized=True); kw['byteStride']=4
                if k!='POSITION': a.pop('min',0); a.pop('max',0)
                a['bufferView']=add(np.ascontiguousarray(d).tobytes(),**kw)
    for im in j.get('images',[]): v=bv[im['bufferView']]; im['bufferView']=add(B[v.get('byteOffset',0):][:v['byteLength']])
    while len(out)%4: out.append(0)
    j['bufferViews']=views; j['buffers']=[{'byteLength':len(out)}]
    for k in('extensionsUsed','extensionsRequired'): j[k]=sorted(set(j.get(k,[]))|{'KHR_mesh_quantization'})
    s=json.dumps(j,separators=(',',':')).encode(); s+=b' '*(-len(s)%4); open(file,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(s)+len(out))+struct.pack('<I4s',len(s),b'JSON')+s+struct.pack('<I4s',len(out),b'BIN\0')+out); print('PACK',os.path.basename(file),round(os.path.getsize(file)/1e6,3),'MB',flush=True)
def webp(im,name,q): p=f'{TMP}{name}.webp'; im.save(p,quality=q,method=6); print(' ',name,im.size,os.path.getsize(p)//1000,'KB'); return p
def unao(n,k):
    """go phan AO cu (bake sai vi hai mo hinh trung nhau che sang) ra khoi mau"""
    c=np.asarray(Image.open(f'{TMP}{n}_color.png').convert('RGB'),np.float32)/255; ao=np.asarray(Image.open(f'{TMP}{n}_orm.png').split()[0].resize(c.shape[1::-1]),np.float32)/255; return np.clip(c/(1-k+k*ao[...,None]),0,1)
def bake_ao(objs,w,h,name,dist=.7,floor=.47,samples=24):
    """AO tren chinh mo hinh nhe, moi vat mot minh, chi che trong tam dist met; san toi thieu de anh sang moi truong khong mat"""
    S=C.scene; S.render.engine='CYCLES'; S.cycles.samples=samples; S.render.bake.use_selected_to_active=False; S.render.bake.margin=4; S.render.bake.use_clear=False
    W=S.world or D.worlds.new('w'); S.world=W; W.light_settings.distance=dist; im=D.images.new('ao_'+name,w,h); im.colorspace_settings.name='Non-Color'; m=mat('ao_'+name); t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; m.node_tree.nodes.active=t
    al=[o for o in D.objects if o.type=='MESH']
    for o in objs:
        for q in al: q.hide_render=q is not o
        keep=list(o.data.materials); o.data.materials.clear(); o.data.materials.append(m); sel(o); bpy.ops.object.bake(type='AO'); o.data.materials.clear()
        for k in keep: o.data.materials.append(k)
    a=np.empty(w*h*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(h,w,4)[::-1,:,0]; print('PACK AO',name,'tb',round(float(a[a>.01].mean()),2)); return np.where(a>.01,np.maximum(a,floor),1.)
def atlas(names,cell,cols,name,qc,qn,gain=1.):
    rows=-(-len(names)//cols); P={}
    AO=bake_ao([D.objects[n] for n in names],cols*cell//2,rows*cell//2,name)
    for k,sc,q in(('color',1,qc),('normal',1,qn),('orm',.25,70)):
        c=int(cell*sc); H=Image.new('RGB',(cols*c,rows*c))
        for i,n in enumerate(names):
            im=Image.open(f'{TMP}{n}_{k}.png').convert('RGB') if k!='color' else Image.fromarray((unao(n,.35)*255).astype('uint8')); a=np.asarray(im.resize((c,c),Image.LANCZOS),np.float32)
            if k=='color': a=255*np.clip(a/255*gain,0,1)
            if k=='normal': v=a/127.5-1; v/=np.linalg.norm(v,axis=-1,keepdims=True)+1e-6; a=(v*.5+.5)*255
            H.paste(Image.fromarray(a.round().astype('uint8')),(i%cols*c,i//cols*c))
        aa=np.asarray(Image.fromarray((AO*255).astype('uint8')).resize(H.size),np.float32); h=np.asarray(H,np.float32).copy()
        if k=='color': h*=(.78+.22*aa/255)[...,None]
        if k=='orm': h[...,0]=aa
        P[k]=webp(Image.fromarray(np.clip(h,0,255).astype('uint8')),f'{name}_{k}',q)
    return P,{n:(i%cols/cols,1-(i//cols+1)/rows,1/cols,1/rows) for i,n in enumerate(names)}
def place(o,r_):
    uv=o.data.uv_layers[0].data; a=np.empty(len(uv)*2,np.float32); uv.foreach_get('uv',a); a=np.clip(a.reshape(-1,2),0,1)*[r_[2],r_[3]]+[r_[0],r_[1]]; uv.foreach_set('uv',a.astype(np.float32).ravel())
def rocks():
    T={'den_0':5600,'den_1':5600,'rock_0':2200,'rock_1':4200,'rock_2':3600,'rock_3':2200,'rock_4':4200,'rock_5':1400,'rock_6':2400,'rock_7':3800}; SINK={'rock_0':.14,'rock_2':.06,'rock_3':.30,'rock_5':.16,'rock_6':.18}; SC={'rock_4':.65}; O=[]
    for k in T:
        with D.libraries.load(TMP+f'part_{k}.blend') as (a,b): b.objects=[x for x in a.objects if 'lod1' not in x]
        o=b.objects[0]; C.scene.collection.objects.link(o); o.name=k; a=coords(o)*SC.get(k,1); a[:,2]-=SINK.get(k,0); setco(o,a); 
        if k=='rock_4':                                                # ban quet vach chi co mat truoc: ghep lung voi chinh no xoay 180 do
            decimate(o,T[k]//2); a=coords(o); a[:,1]-=.28; setco(o,a); q=dup(o); b_=coords(q)*[-1,-1,1]+[.25,0,-.12]; setco(q,b_); o=join([q,o],k)
        decimate(o,T[k]); l=dup(o,k+'_lod1'); decimate(l,T[k]//5); O+=[o,l]
    for names,cell,cols,nm,qc,qn in((['den_0','den_1'],1024,2,'den_atlas',68,62),([k for k in T if k[0]=='r'],512,4,'rock_atlas',69,62)):
        rw=-(-len(names)//cols); R_={n:(i%cols/cols,1-(i//cols+1)/rw,1/cols,1/rw) for i,n in enumerate(names)}
        for n in names:
            for o in(D.objects[n],D.objects[n+'_lod1']): place(o,R_[n])
        P,_=atlas(names,cell,cols,nm,qc,qn,1.0)
        for n in names:
            for o in(D.objects[n],D.objects[n+'_lod1']): pbr(o,nm,P,double=nm=='rock_atlas')
    USED=('den_0','den_1','rock_0','rock_3')                            # tang nao code chua dat thi khong xuat, do nang lan tai dau tren dien thoai
    exp([o for o in O if o.name.removesuffix('_lod1') in USED],'rocks.glb')
def exp(O,f):
    sel(*O); bpy.ops.export_scene.gltf(filepath=OUT+f+'.tmp.glb',use_selection=True,export_format='GLB',export_image_format='AUTO',export_yup=True,export_animations=False,export_vertex_color='NONE'); quantize(OUT+f+'.tmp.glb'); os.replace(OUT+f+'.tmp.glb',OUT+f)
def tyres(o):
    """day lop xe dem ra khoi man ghe cho khoi cam vao go"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components as cc
    a=coords(o); _,inv=np.unique(a.round(4),axis=0,return_inverse=True); inv=inv.ravel(); e=np.array([tuple(x.vertices) for x in o.data.edges]); n=inv.max()+1; _,lab=cc(coo_matrix((np.ones(len(e)),(inv[e[:,0]],inv[e[:,1]])),shape=(n,n)),directed=False); lab=lab[inv]; k=0
    nn=np.empty(len(o.data.loops)*3,np.float32); o.data.corner_normals.foreach_get('vector',nn); nn=nn.reshape(-1,3); vi=np.empty(len(o.data.loops),np.int32); o.data.loops.foreach_get('vertex_index',vi)
    for l in np.unique(lab):
        m=lab==l; d=np.ptp(a[m],axis=0); c=(a[m].min(0)+a[m].max(0))/2
        if .5<d[0]<.6 and d[1]<.2 and .5<d[2]<.6 and c[2]<.6 and abs(c[0])>.9:
            s=np.sign(c[0]); t=.10*s; q=a[m]-c; x,y=-q[:,1],q[:,0].copy(); a[m]=np.c_[x+t*q[:,2],y,q[:,2]]+c+[.04*s,0,0]; h=m[vi]; nn[h]=np.c_[-nn[h][:,1],nn[h][:,0],nn[h][:,2]]; k+=1
    setco(o,a); o.data.normals_split_custom_set(nn.tolist()); print('PACK lop xe',k)
def boat():
    import shutil; src=TMP+'boat_src.glb'                          # ban xuat day du tu boat.py
    if not os.path.exists(src): shutil.copy(OUT+'boat.glb',src)
    bpy.ops.import_scene.gltf(filepath=src); O=[o for o in D.objects if o.name in('boat','ladder')]; D.objects.remove(D.objects['anchor_line']); tyres(D.objects['boat'])
    for n,sc,sn,so in(('boat',2048,1024,512),('ladder',256,128,64)):
        a=unao(n,.45); ao=bake_ao([D.objects[n]],so*2,so*2,n,.5); ao=Image.fromarray((ao*255).astype('uint8')); a*=(.82+.18*np.asarray(ao.resize(a.shape[1::-1]),np.float32)/255)[...,None]; L=a.mean(2,keepdims=True); k=np.where(L>.002,np.clip(L,.01,1)**.80/np.clip(L,.01,1),1); a=a*k; L=a.mean(2,keepdims=True); a=np.clip(L+(a-L)*1.12,0,1)   # nang son sang han, giu xuoc
        Q={'color':webp(Image.fromarray((a*255).astype('uint8')).resize((sc,sc),Image.LANCZOS),n+'_c',74),'normal':webp(Image.open(f'{TMP}{n}_normal.png').resize((sn,sn),Image.LANCZOS),n+'_n',72),'orm':webp(Image.merge('RGB',(ao.resize((so,so)),*Image.open(f'{TMP}{n}_orm.png').convert('RGB').resize((so,so)).split()[1:])),n+'_o',66)}; pbr(D.objects[n],n,Q)
    # day neo 2 cm, vong nhe theo dong nuoc
    p0=V3=Vector((0.0,-3.95,1.38)); pts=[]
    for i in range(41): t=i/40; pts.append(p0+Vector((1.1*math.sin(t*2.6)*t,-3.4*t**.75-.35*math.sin(t*5)*t*(1-t),-10.8*t)))
    v=[];uv=[];s=0
    for i,p in enumerate(pts):
        d=(pts[min(i+1,40)]-pts[max(i-1,0)]).normalized(); x=d.cross(Vector((0,1,0))).normalized(); y=x.cross(d); s+=(p-pts[i-1]).length if i else 0
        for j in range(7): a=j/6*2*math.pi; v.append(tuple(p+(x*math.cos(a)+y*math.sin(a))*.010)); uv.append((j/6,s*4))
    o=obj('anchor_line',v,[(i*7+j,i*7+j+1,i*7+8+j,i*7+7+j) for i in range(40) for j in range(6)]); U=o.data.uv_layers.new(name='UVMap').data
    for l in o.data.loops: U[l.index].uv=uv[l.vertex_index]
    smooth(o); t=glob.glob(f'{REF}*/Rope001/1K-JPG/Rope001_1K-JPG_')[0:1]; R=f'{REF}ambientcg-materials-more-6/Rope001/1K-JPG/Rope001_1K-JPG_'
    pbr(o,'rope',{'color':webp(Image.open(R+'Color.jpg').convert('RGB').resize((128,128)),'rope_c',80),'normal':webp(Image.open(R+'NormalGL.jpg').convert('RGB').resize((128,128)),'rope_n',80)}); D.materials['rope'].node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value=.9; exp([*O,o],'boat.glb')
def kelp(): quantize(OUT+'kelp.glb')
if __name__=='__main__':
    for k in sys.argv[1:]: reset(); globals()[k]()
