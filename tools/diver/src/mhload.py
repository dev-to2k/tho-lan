import numpy as np,json,os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','mh')
def load(targets=(('caucasian-male-young.target',1.),)):
    V=[];VT=[];F=[];FT=[];g=None
    for l in open(D+'/base.obj'):
        a=l.split()
        if not a: continue
        if a[0]=='v':V.append([float(x) for x in a[1:4]])
        elif a[0]=='vt':VT.append([float(x) for x in a[1:3]])
        elif a[0]=='g':g=a[1]
        elif a[0]=='f' and g=='body':
            q=[[int(y) for y in x.split('/')[:2]] for x in a[1:]];F.append([x[0]-1 for x in q]);FT.append([x[1]-1 for x in q])
    V=np.array(V)
    for t,w in targets:
        for l in open(D+'/'+t):
            a=l.split()
            if len(a)==4 and a[0][0]!='#':V[int(a[0])]+=w*np.array([float(x) for x in a[1:]])
    s=json.load(open(D+'/default.mhskel'));w=json.load(open(D+'/default_weights.mhw'))['weights']
    J=lambda n:V[s['joints'][n]].mean(0)
    B={k:(J(b['head']),J(b['tail']),b['parent']) for k,b in s['bones'].items()}
    return V,np.array(VT),np.array([f if len(f)==4 else f+[f[-1]] for f in F]),np.array([f if len(f)==4 else f+[f[-1]] for f in FT]),B,w
