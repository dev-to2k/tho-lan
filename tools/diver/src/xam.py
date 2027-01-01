"""Ảnh xám của cái đầu, chưa có da: chính diện, 40 độ, nghiêng, từ dưới lên. Khối phải đẹp ở đây rồi mới nướng da. Chạy: xam.py <ra.png>, 40 giây."""
import sys,os,tempfile
import numpy as np,bpy,math
import body as B,hero as H,mat
from PIL import Image
TAM=os.path.join(tempfile.mkdtemp(),'x.png')
bpy.ops.wm.read_factory_settings(use_empty=True)
near=(B.CEN[:,1]>.50)&(np.abs(B.CEN[:,0])<.2)
m=H.make_skin(near);e=mat.eyeballs()
sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.samples=10;sc.cycles.use_denoising=True
sc.view_settings.view_transform='Standard'
def mk(n,c,r):
    x=bpy.data.materials.new(n);x.use_nodes=True;b=x.node_tree.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*c,1);b.inputs['Roughness'].default_value=r;return x
Z=lambda P:np.stack([P[:,0],-P[:,2],P[:,1]],1)
for q,c,r in((m,(.55,.52,.50),.5),(e,(.75,.75,.75),.15)):
    me=bpy.data.meshes.new('a');f=q.Q.tolist();me.from_pydata(Z(q.P).tolist(),[],[list(dict.fromkeys(k)) for k in f]);me.shade_smooth();o=bpy.data.objects.new('a',me);o.data.materials.append(mk('m',c,r));sc.collection.objects.link(o)
# tròng đen để thấy hướng nhìn và độ mở
e2=[(s*B.J_EYE[0],B.J_EYE[1]+.0017,B.J_EYE[2]) for s in(1,-1)]
R=np.linalg.norm(e.P[e.P[:,0]>0]-B.J_EYE,axis=1).mean()
for c in e2:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=R*.55,location=(c[0],-(c[2]+R*.853),c[1]));o=bpy.context.object;o.data.shade_smooth();o.data.materials.append(mk('i',(.02,.015,.01),.1))
w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.4,.45,1)
for a,el,p,s in((-40,42,9,.25),(70,10,2.2,.4)):
    l=bpy.data.lights.new('l','AREA');l.energy=p;l.size=s;o=bpy.data.objects.new('l',l);a,el=map(math.radians,(a,el))
    d=np.array([math.sin(a)*math.cos(el),-math.cos(a)*math.cos(el),math.sin(el)]);o.location=d*.9+[0,-.06,.68];sc.collection.objects.link(o)
    from mathutils import Vector
    o.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
cam=bpy.data.cameras.new('c');cam.lens=85;co=bpy.data.objects.new('c',cam);sc.collection.objects.link(co);sc.camera=co
ims=[]
for a,el,dist,cy in((0,0,.95,.675),(40,0,.95,.675),(90,0,.95,.675),(0,-22,.55,.67)):
    sc.render.resolution_x,sc.render.resolution_y=560,720
    a,el=map(math.radians,(a,el));d=np.array([math.sin(a)*math.cos(el),-math.cos(a)*math.cos(el),math.sin(el)])
    co.location=d*dist+[0,-.08,cy];co.rotation_euler=(-Vector(d)).to_track_quat('-Z','Y').to_euler()
    sc.render.filepath=TAM;bpy.ops.render.render(write_still=True);ims.append(Image.open(TAM).convert('RGB'))
c=Image.new('RGB',(2240,720))
for i,x in enumerate(ims):c.paste(x,(560*i,0))
c.save(sys.argv[1])
