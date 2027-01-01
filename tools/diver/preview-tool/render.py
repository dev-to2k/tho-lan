"""render.py out.png parts.npz|- : helper used as module too"""
import sys,bpy,numpy as np,math,tempfile,os
def scene(w,h,samples=12):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.device='CPU'; s.cycles.use_denoising=True; s.cycles.max_bounces=3
    s.render.resolution_x=w; s.render.resolution_y=h
    s.view_settings.view_transform='AgX'
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.35,.45,.5,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.7
    for rot,e,c in (((.6,.5,0),3.2,(1,.97,.9)),((1.0,-.6,2.6),1.4,(.7,.85,1))):
        l=bpy.data.lights.new('s','SUN'); l.energy=e; l.angle=.15; l.color=c; o=bpy.data.objects.new('s',l); o.rotation_euler=rot; s.collection.objects.link(o)
    return s
B=lambda P:np.stack([P[:,0],-P[:,2],P[:,1]],-1)  # y-up -> z-up
def mesh(name,P,F,N=None,UV=None,mat=None,offset=(0,0,0)):
    m=bpy.data.meshes.new(name); m.from_pydata((B(np.asarray(P,float))+np.array(offset)).tolist(),[],np.asarray(F).tolist()); m.update()
    if UV is not None:
        l=m.uv_layers.new(); l.data.foreach_set('uv',UV[np.asarray(F).reshape(-1)].astype('f').reshape(-1))
    for p in m.polygons:p.use_smooth=True
    if N is not None: m.normals_split_custom_set_from_vertices(B(np.asarray(N,float)).tolist())
    o=bpy.data.objects.new(name,m); bpy.context.scene.collection.objects.link(o)
    if mat: m.materials.append(mat)
    return o
def mat_flat(c,r=.7):
    m=bpy.data.materials.new('f'); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; return m
def mat_tex(color,normal,orm):
    m=bpy.data.materials.new('t'); m.use_nodes=True; t=m.node_tree; b=t.nodes['Principled BSDF']
    def im(p,nc):
        n=t.nodes.new('ShaderNodeTexImage'); n.image=bpy.data.images.load(p); 
        if nc:n.image.colorspace_settings.name='Non-Color'
        return n
    c=im(color,0);n=im(normal,1);o=im(orm,1)
    sp=t.nodes.new('ShaderNodeSeparateColor'); t.links.new(o.outputs[0],sp.inputs[0]); t.links.new(sp.outputs[1],b.inputs['Roughness'])
    mx=t.nodes.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=.6
    t.links.new(c.outputs[0],mx.inputs[6]); t.links.new(sp.outputs[0],mx.inputs[7]); t.links.new(mx.outputs[2],b.inputs['Base Color'])
    nm=t.nodes.new('ShaderNodeNormalMap'); t.links.new(n.outputs[0],nm.inputs[1]); t.links.new(nm.outputs[0],b.inputs['Normal']); return m
def cam(target,direction,scale,persp=None):
    from mathutils import Vector
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera=o
    d=Vector(B(np.array([direction],float))[0]).normalized(); t=Vector(B(np.array([target],float))[0])
    if persp: c.lens=50; o.location=t+d*persp
    else: c.type='ORTHO'; c.ortho_scale=scale; o.location=t+d*5
    o.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
def render(p): bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)
