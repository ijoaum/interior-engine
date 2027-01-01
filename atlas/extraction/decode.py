import json,gzip,base64,struct,re,sys
import numpy as np
import os
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
D=os.path.join(ROOT,'atlas','source','')
raw=lambda f:gzip.decompress(base64.b64decode(json.load(open(D+f))['geometry']))
dt=np.dtype([('p','<u2',3),('n','u1',3),('mid','u1'),('uv','<u2',2),('b','u1',3),('c','u1')])
A=raw('atlas66.json'); nv,op,tr,nm=struct.unpack('<4I',A[:16]); st=16+nm*32
V=[np.frombuffer(A,dt,nv,st)]; I0=np.frombuffer(A,'<u4',op+tr,st+nv*18+(nv&1)*2)
M=[np.frombuffer(A,'<f4',nm*8,16).reshape(-1,8)]
H=raw('hs5.json'); hv,hi,_,hm=struct.unpack('<4I',H[:16]); hs=16+hm*32
V.append(np.frombuffer(H,dt,hv,hs)); IH=np.frombuffer(H,'<u4',hi,hs+hv*18+(hv&1)*2); M.append(np.frombuffer(H,'<f4',hm*8,16).reshape(-1,8))
P_=raw('divisorias68.json'); r=struct.unpack('<10I',P_[:40]); IP=np.frombuffer(P_,'<u4',r[1],40); V.append(np.frombuffer(P_,dt,r[0],40+4*r[1])); rg=r[2:]
B=raw('fundos71.json'); bv,bn=struct.unpack('<2I',B[:8]); IB=np.frombuffer(B,'<u4',bn,8); V.append(np.frombuffer(B,dt,bv,8+4*bn))
S=open(D+'index.html',encoding='utf8').read()
m=re.search(r'const ranges81=(\[\[.*?\]\]);',S); R=json.loads(m.group(1))
mats=np.concatenate(M).copy(); mats[92]=[.010,.013,.017,.24,.08,0,0,0]; mats[88]=[.026,.031,.038,.23,.12,0,0,0]
base=nv+hv; b71=base+r[0]
# Draw every range except the original partition (1,701,249 through the next 1,980 indices).
I0=np.concatenate([I0[:1701249],I0[1701249+1980:]])
kr=lambda k:IB[k[0]:k[0]+k[1]]+b71
W=[6,8,10,12,18,24,30,36]; g=7; at=g+1+7*W.index(24)
# Determine whether hs5 stores global indices.
print('hs idx',IH.min(),IH.max(),'nv',nv,'hv',hv,'rg',rg)
hsI=IH if IH.min()>=nv else IH+nv
I=np.concatenate([I0,hsI,IP[rg[2]:rg[2]+rg[3]]+base,kr(R[0]),kr(R[g]),kr(R[at]),kr(R[at+1])])
v=np.concatenate(V); i=np.arange(len(v)); P=(v['p'].astype(float)-15000)*1e-4; N=v['n']/255*2-1; uv=v['uv']/65535; c=v['c'].astype(int); mid=v['mid'].astype(int); hide=np.zeros(len(v),bool)
P0=P.copy(); x,y,z=P.T
lift=-.10
hair=(i>=101641)&(i<137569); stat=((i>=137569)&(i<216661))|((i>=228484)&(i<232432))|((c>=52)&(c<66))
a=((i>=137569)&(i<188095))|((i>=188527)&(i<188959)&(z>.6))|((i>=188959)&(i<189175))|((i>=189607)&(i<216661))|((i>=228484)&(i<232432))|((c>=52)&(c<66)); z[a]+=lift
x[stat]-=.4; x[hair]-=.4; y[hair]+=.094
a=((i>=11743)&(i<17623)&(x>2.7))|((i>=60056)&(i<60488)&(x>2))|((i>=61352)&(i<63656)); x[a]-=.4
a=(i>=93995)&(i<99465); x[a]-=1.238; y[a]-=.104
hide|=(i>=220743)&(i<222008)
a=(i>=222008)&(i<223692); x[a]+=.019*np.clip((x[a]-3.461)/.3,0,1)
a=c==50; X=x[a].copy(); x[a]-=.1*sum(np.clip((X-k)/.128,0,1) for k in(1.3,1.728,1.924,2.352))
a=c==47; s=np.array([837/900,189/215,308/320]); b=np.array([1.9,0,2.147]); P[a]=b+(P[a]-b)*s; N[a]/=s
x[c==12]-=.51
a=c==3; z[a]=np.minimum(z[a],2.156)
hide|=(c==10)==True if False else False
g60=1
a=(c>=6)&(c<=10); hide|=a&((c==10)==(g60>.5)); mode=c.copy(); mode[a&((c==6)|(c==10))]=49; mode[c==7]=67; mode[c==8]=68; c=mode
hide|=((i>=193808)&(i<193985))|((i>=11083)&(i<11179))
seg=[63,6,91,79,102,109,125,7,127,111]
a=(c>=52)&(c<66); d=np.where(c<59,6,5); hide|=a&np.array([(seg[q]>>((k-52)%7))&1==0 if t else False for q,k,t in zip(d,c,a)])
hide|=(c==5)|((c==20)&(mid==5)); hide|=c==46
# Materials.
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-6)
id=mid.copy()
id[(c>=70)&(c<=73)&((id==4)|(id==19))]=21
id[(c==67)&(y<.44)&(abs(N[:,0])>.8)&(abs(abs(x-1.9)-(.54+(2.572-z)*(.2/.416)))<.0005)]=21
key=id.copy() # Material index. Values from 1000 identify finish groups.
light=(id==16)&(np.isin(c,[39,38,32,35,16,17])|(i<76568)); main=(c==3)&(id==21)
blue=main|((id==4)&((i<22000)|((i>=30331)&(i<52000))|(i>=226228)))|np.isin(id,[66,85,198,207,222])
wd=~main&np.isin(id,[21,22,94,197,206,223]); G=np.where(light,0,np.where(blue,1,np.where(wd,2,-1)))
def put(m,g): G[m]=g
put((c==3)&np.isin(id,[21,4,85]),3); put((id==4)&(i<22000),4)
a=np.isin(c,[31,32,35])&np.isin(id,[16,85]); put(a&(uv[:,1]>.9),11); put(a&(uv[:,1]<=.9),10)
put((c==32)&(id==16)&(z>.557)&(uv[:,1]>.9),14)
put(((c>=70)&(c<=73)&np.isin(id,[21,22]))|((c==77)&(id==22))|((i>=190687)&(i<190903)&np.isin(id,[22,27])),13)
a=(c==30)|(c==34); put(a&np.isin(id,[16,85]),6); rim=np.where(c==30,(N[:,1]<-.99)&(y<2.1),(N[:,1]>.99)&(y>.45)); put(a&(id==15)&rim,6); put(a&(id==15)&~rim,12); put(a&(id==5),12)
a=(i>=17623)&(i<18055)&(id==20); put(a&(N[:,0]>.2),6); put(a&(N[:,0]<=.2),12)
put(((i>=18055)&(i<18271)&(id==21))|((i>=19999)&(i<20839)&(id==22)),12); put((id==5)&(((i>=18703)&(i<19999))|((i>=31587)&(i<32355))),12)
put((c==25)&(id==85),5); put((c==38)&(id==21),15); put(((c==16)|(c==17))&(id==16),8)
a=(c==18)|((c==20)&(i<266642))|np.isin(c,[44,45,67,15,68,49]); put(a&np.isin(id,[85,198,207]),7); put(a&np.isin(id,[21,22,197,206,223]),9)
key=np.where(G>=0,1000+G,key)
key[((c==25)&(id==85)&(uv[:,0]>.9))|((c==32)&(id==16)&(abs(uv[:,1]-.735)<.001))]=2000
key[(c==49)&(mats[id,5]>0)]=2001  # LED strip.
key[np.isin(c,[26,28,29])]=2001; key[c==43]=2002
F=I.reshape(-1,3); F=F[~hide[F].any(1)]
if __name__=='__main__':
    print(len(F),'tri'); 
    from collections import Counter
    for k in range(256):
        f=F[c[F[:,0]]==k]
        if len(f): 
            q=P[f].reshape(-1,3); vi=f.reshape(-1); print(k,len(f),'v',vi.min(),vi.max(),'bb',np.round(q.min(0),2),np.round(q.max(0),2),'mat',Counter(key[f[:,0]]).most_common(6))
def hx(h): 
    q=np.array([int(h[k:k+2],16)/255 for k in(1,3,5)]); return ((q+.055)/1.055)**2.4
TOM={}
for m_ in re.finditer(r'\{"id":"([\w-]+)","name":"([^"]+)"[^{}]*?"tone":"(#\w+)"',S): TOM.setdefault(m_.group(1),(m_.group(2),m_.group(3)))
PROJ='areia,areia,marsala,areia,areia,areia,azul-petroleo,lume,marsala,azul-petroleo,azul-petroleo,areia,azul-petroleo,areia,cinza-urban,marsala'.split(',')
def material_properties(k):  # Linear RGB, roughness, metalness, emission, and material type.
    if k==2000: return (.52,.287,.123),.94,0,0,0
    if k==2001: return (.55,.93,.9),.5,0,1.5,0
    if k==2002: return (1,.05,.05),.5,0,1.5,0
    if k>=1000: 
        t=TOM[PROJ[k-1000]]; return tuple(hx(t[1])),.7,.01,0,0
    q=mats[k]; return tuple(q[:3]),q[3],q[4],q[5],int(q[6]+.5)
