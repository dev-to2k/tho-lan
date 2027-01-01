"""Dựng riêng cái đầu để thử nhanh, khoảng 30 giây. Chạy: thu_mat.py <ra.glb> [cỡ ảnh]. Xem bằng tools/blender/view.cjs."""
import sys
import numpy as np,bpy,time
T=time.time()
import body as B,hero as H,skeleton as S,mat,toc,build
from bakelib import ss
bpy.ops.wm.read_factory_settings(use_empty=True)
near=(B.CEN[:,1]>.50)&(np.abs(B.CEN[:,0])<.2)
skin,eyes,strips=H.make_skin(near),mat.eyeballs(),B.hair_strips()
W=skin.A['W'];skin.A['leg']=W[:,0]*0;skin.A['headw']=ss(.5,.9,W[:,S.NAMES.index('head')]);print('hình',time.time()-T)
H.pack(skin,eyes,strips) if hasattr(H,'pack') else B.pack([skin,eyes,strips],[1.,1.3,1.9],'CONCAVE')
tree=B.bvh(skin.P,skin.tri()[0]);body=[('skin',skin),('eyes',eyes),('strips',strips)];B.add_ao(body,[tree],9000);print('ao',time.time()-T)
B.SIZE=int(sys.argv[2]) if len(sys.argv)>2 else 1024
H.suit.NECK=(np.array([0,-1.,0]),H.suit.NECK[1])
parts=H.split_head(skin,eyes,strips,B.bake(body,H.paint),7600)
parts=[p for p in parts if len(p.F)]
build.build(sys.argv[1],parts,{});print(time.time()-T)
c=parts[0].P[parts[0].F].mean(1);print('tam giác da đầu',sum((c[:,1]>.62)&(np.arange(len(c))<7000)))
