import json,subprocess,os
from PIL import Image,ImageDraw
D=os.path.dirname(os.path.abspath(__file__)); R=D+'/../r'; NEW=D+'/../out/lure_rod-blender.glb'; OLD='/home/user/tho-lan/public/assets/tools/lure_rod.glb'
V=[('toan',dict(cam=[-.55,.32,.10],look=[0,0,-.31],fov=52)),('can',dict(cam=[-.17,.13,.10],look=[0,0,-.03],fov=40)),('ngon',dict(cam=[-.13,.09,-.58],look=[0,.004,-.64],fov=40)),('tay',dict(hands=True,fov=70)),('mau',dict(cam=[-.14,.14,-.25],look=[0,0,-.24],fov=40))]
J=[dict(w=960,h=540,url=u,out=f'{R}/{n}_{k}.jpg',**v) for n,v in V for k,u in (('cu',OLD),('moi',NEW))]+[dict(w=960,h=540,url=NEW,node='lure_rod_lod1',out=R+'/lod1.jpg',**V[0][1])]
json.dump(J,open(R+'/v.json','w')); subprocess.run(['node',D+'/chup.cjs',R+'/v.json'],check=True)
im=Image.new('RGB',(1920,540*len(V)))
for i,(n,_) in enumerate(V):
    for j,k in enumerate(('cu','moi')): a=Image.open(f'{R}/{n}_{k}.jpg'); ImageDraw.Draw(a).text((14,10),('CU','MOI')[j],fill='white',font_size=30); im.paste(a,(j*960,i*540))
im.save(R+'/so-sanh.jpg',quality=90)
# cach mat 40 cm, FOV game: may tinh va dien thoai
q=dict(cam=[-.16,.24,.27],look=[0,0,-.06],fov=60); t=dict(cam=[-.19,.19,-.34],look=[0,0,-.63],fov=60)
J=[dict(w=w,h=h,url=NEW,out=f'{R}/{n}_{w}.jpg',**v) for n,v in (('g40',q),('n40',t)) for w,h in ((1600,900),(844,390))]; json.dump(J,open(R+'/v.json','w')); subprocess.run(['node',D+'/chup.cjs',R+'/v.json'],check=True)
im=Image.new('RGB',(1700,1300)); im.paste(Image.open(R+'/g40_1600.jpg').crop((380,200,1230,1100-200)),(0,0)); im.paste(Image.open(R+'/n40_1600.jpg').crop((380,200,1230,900)),(850,0)); im.paste(Image.open(R+'/g40_844.jpg'),(0,800)); im.paste(Image.open(R+'/n40_844.jpg'),(850,800)); im.save(R+'/40cm.jpg',quality=92)
