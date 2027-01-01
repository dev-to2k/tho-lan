import json,struct,sys,io; from PIL import Image
for f in sys.argv[1:]:
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); d=b[28+n:]; t=0;L=[]
    for i in j.get('images',[]):
        v=j['bufferViews'][i['bufferView']]; im=Image.open(io.BytesIO(d[v.get('byteOffset',0):][:v['byteLength']])); t+=im.size[0]*im.size[1]*4*4/3/2**20; L.append(im.size[0])
    print(f.split('/')[-1],len(b)//1024,'KB',round(t,1),'MB GPU',L)
