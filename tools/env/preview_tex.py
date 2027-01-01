"""Render mat phang lat 2x2 cho tung bo texture."""
import bpy,sys,math
T='/root/w/tho-lan/public/assets/textures/'
bpy.ops.wm.read_factory_settings(use_empty=True); S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.samples=24; S.cycles.use_denoising=True
S.render.resolution_x=640; S.render.resolution_y=420; S.view_settings.view_transform='AgX'
w=bpy.data.worlds.new('w'); S.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.35,.55,.65,1); w.node_tree.nodes['Background'].inputs[1].default_value=.5
l=bpy.data.objects.new('l',bpy.data.lights.new('l','SUN')); l.data.energy=4; l.data.angle=.03; l.rotation_euler=(.9,.1,.6); S.collection.objects.link(l)
c=bpy.data.objects.new('c',bpy.data.cameras.new('c')); c.location=(0,-2.6,1.5); c.rotation_euler=(math.radians(62),0,0); c.data.lens=30; S.collection.objects.link(c); S.camera=c
bpy.ops.mesh.primitive_plane_add(size=12); p=bpy.context.object
for n in sys.argv[1:]:
    m=bpy.data.materials.new(n); m.use_nodes=True; N=m.node_tree; b=N.nodes['Principled BSDF']; uv=N.nodes.new('ShaderNodeTexCoord'); mp=N.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(6,6,6); N.links.new(uv.outputs['UV'],mp.inputs[0])
    def im(k,cs):
        t=N.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f'{T}{n}_{k}.webp'); t.image.colorspace_settings.name=cs; N.links.new(mp.outputs[0],t.inputs[0]); return t
    co,nor,orh=im('color','sRGB'),im('normal','Non-Color'),im('orh','Non-Color'); s=N.nodes.new('ShaderNodeSeparateColor'); N.links.new(orh.outputs[0],s.inputs[0]); nm=N.nodes.new('ShaderNodeNormalMap')
    N.links.new(co.outputs[0],b.inputs['Base Color']); N.links.new(s.outputs[1],b.inputs['Roughness']); N.links.new(nor.outputs[0],nm.inputs['Color']); N.links.new(nm.outputs[0],b.inputs['Normal'])
    p.data.materials.clear(); p.data.materials.append(m); S.render.filepath=f'/root/w/tho-lan/tools/env/previews/tex_{n}.png'; bpy.ops.render.render(write_still=True)
