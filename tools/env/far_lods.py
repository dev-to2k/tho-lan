"""reef_far.glb: ban xa cua san ho va da, chi co hinh khoi, dung chung vat lieu voi ban gan. python3 far_lods.py"""
import bpy,bmesh,math
ENV='/root/w/tho-lan/public/assets/env/'
JOBS=[('coral/brain_coral','brain_coral_lod1','brain_coral',260),('coral/staghorn','staghorn_lod1','staghorn',520),('coral/table_coral','table_coral_lod1','table_coral',360),
      ('coral/plate_coral','plate_coral_lod1','plate_coral',320),('coral/sea_fan','sea_fan_lod1','sea_fan',360),('coral/tube_sponge','tube_sponge_lod1','tube_sponge',340),('coral/soft_coral','soft_coral_lod1','soft_coral',420),('rock/rock_boulder_05_lod1',None,'boulder',240)]
bpy.ops.wm.read_factory_settings(use_empty=True)
C=bpy.context; done=[]
for path,pick,name,n in JOBS:
    before=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=ENV+path+'.glb'); new=[o for o in bpy.data.objects if o not in before]
    o=next(o for o in new if o.type=='MESH' and (pick is None or o.name.split('.')[0]==pick)); o.parent=None
    for x in new:
        if x is not o: bpy.data.objects.remove(x)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active=o; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    if 'custom_normal' in o.data.attributes: o.data.attributes.remove(o.data.attributes['custom_normal'])
    bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-4); bm.to_mesh(o.data); t=len(bm.faces); bm.free()
    m=o.modifiers.new('m','DECIMATE'); m.ratio=n/t; bpy.ops.object.modifier_apply(modifier='m'); o.data.shade_smooth()
    o.data.materials.clear(); o.name=name+'_lod2'; done.append(o); print(name,t,len(o.data.polygons),[round(d,2) for d in o.dimensions])
bpy.ops.object.select_all(action='DESELECT')
for o in done: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=ENV+'reef_far.glb',use_selection=True,export_format='GLB',export_materials='NONE',export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_animations=False,export_yup=True)
