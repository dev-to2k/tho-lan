"""Nap lai glb da dong goi va render kiem tra. python3 view.py rocks|boat|wreck"""
import sys; sys.path.insert(0,'/root/w/tho-lan/tools/env'); from common import *
k=sys.argv[1]; report(k+'.glb'); G=[o for o in D.objects if o.type=='MESH']
if k=='rocks':
    stage(res=(420,300),samples=20); F=[]
    for o in G:
        if 'lod1' in o.name: o.hide_render=True; continue
    M=[o for o in G if 'lod1' not in o.name]
    for o in M:
        for q in M: q.hide_render=q is not o
        r=max(o.dimensions); f=PRE+f'_{o.name}.png'; den=o.name.startswith('den'); shot(f,(0.1,-.9,.3) if den else (r*.75,-r*1.3,r*.55),(0,.6,.26) if den else (0,0,o.dimensions.z*.33),26 if den else 40); F.append(f)
    for o in M:
        if o.name[:3]!='den':
            for q in M: q.hide_render=q is not o
            r=max(o.dimensions); f=PRE+f'_{o.name}b.png'; shot(f,(-r*.75,r*1.3,r*.55),(0,0,o.dimensions.z*.33),40); F.append(f)
    sheet(F,PRE+'rocks_all.png',5)
    for f in F: os.remove(f)
if k=='boat':
    stage(floor=False,env=(.45,.62,.80),estr=1.0,sun=4.,rot=(.75,.3,.9),samples=24); bpy.ops.mesh.primitive_plane_add(size=60); w=C.object; mw=mat('water'); n=N(mw); n.set(n.b.inputs['Base Color'],(.01,.10,.12)); n.set(n.b.inputs['Roughness'],.05); w.data.materials.append(mw)
    shot(PRE+'boat_a.png',(5.2,-5.6,2.3),(0,-.2,.5),35); shot(PRE+'boat_b.png',(-2.6,3.9,1.9),(0,.3,.6),28); shot(PRE+'boat_e.png',(2.6,-1.5,.35),(.7,.0,.5),24); w.hide_render=True; shot(PRE+'boat_c.png',(4,-4,-5),(0,-1.5,-2),22); sheet([PRE+f'boat_{k}.png' for k in 'abec'],PRE+'boat_all.png')
