from separate import *
import meshoptimizer as mo, io
from PIL import Image
aid={q[0]:k for k,q in enumerate(O)}; own=own.copy()
tri=own[L]; W_,D_=3.78,2.56
sky=base64.b64decode(json.load(open(D+'atlas66.json'))['skyMap'])
DT=np.concatenate([P,N,uv],1)
def clip_triangles(T,ax,v,keep_above):
    # Clip a triangle array of shape (n, 3, 9) against a plane, keeping either side.
    s=1 if keep_above else -1; d=(T[:,:,ax]-v)*s; ins=d>=-1e-7; c_=ins.sum(1); out=[T[c_==3]]
    for n in(1,2):
        q=T[c_==n]; dq=d[c_==n]; iq=ins[c_==n]
        if not len(q): continue
        lone=np.argmax(iq if n==1 else ~iq,1); r=np.arange(len(q)); a,b,e=q[r,lone],q[r,(lone+1)%3],q[r,(lone+2)%3]; da,db,de=dq[r,lone],dq[r,(lone+1)%3],dq[r,(lone+2)%3]
        ab=a+(b-a)*(da/(da-db))[:,None]; ae=a+(e-a)*(da/(da-de))[:,None]
        out+= [np.stack([a,ab,ae],1)] if n==1 else [np.stack([ab,b,e],1),np.stack([ab,e,ae],1)]
    return np.concatenate(out)
own[15144]=aid['tv']; tri=own[L]
def triangles_for(nome):
    f=F[tri==aid[nome]]; return np.concatenate([DT[f],np.repeat(key[f[:,:1]],3,1)[:,:,None]],2)
items=[(q[0],q[1],q[2],q[3],triangles_for(q[0])) for q in O if q[1]]
bl=triangles_for('_balcao'); ae=triangles_for('_aereo')
import shapely, shapely.ops as so
from shapely.geometry import Polygon, LineString
def triangulate_plane(pol,ax,v,k,sgn):
    # Triangulate an (h, z) polygon in the plane ax=v with outward normals.
    o=[]
    for t in shapely.constrained_delaunay_triangles(pol).geoms:
        q=np.array(t.exterior.coords)[:3]; r=np.zeros((3,9)); r[:,ax]=v; r[:,1-ax]=q[:,0]; r[:,2]=q[:,1]; r[:,3+ax]=sgn; r[:,8]=k; o.append(r)
    return np.array(o).reshape(-1,3,9)
def cap_section(T,ax,v,sgn,fora=None):
    # Cap each solid cut by the plane with the solid?s material.
    d=T[:,:,ax]-v; m=(d.min(1)<-1e-6)&(d.max(1)>1e-6); seg={}
    for t,dd in zip(T[m],d[m]):
        p=[]
        for a_ in range(3):
            b_=(a_+1)%3
            if (dd[a_]<0)!=(dd[b_]<0): p.append(t[a_,:3]+(t[b_,:3]-t[a_,:3])*dd[a_]/(dd[a_]-dd[b_]))
        if len(p)==2:
            q=[(round(float(x_[1-ax]),4),round(float(x_[2]),4)) for x_ in p]
            if q[0]!=q[1]: seg.setdefault(int(t[0,8]),[]).append(LineString(q))
    o=[np.zeros((0,3,9))]
    for k,l in seg.items():
        for p in so.polygonize(so.unary_union(l)):
            # Cap thin sections such as plates, profiles, and strips. The side panel covers cavities.
            if p.area>1e-6 and not p.buffer(-.016).area>0:
                if fora is not None: p=p.difference(fora)
                for z__ in getattr(p,'geoms',[p]):
                    if z__.geom_type=='Polygon' and z__.area>1e-6: o.append(triangulate_plane(z__,ax,v,k,sgn))
    return np.concatenate(o)
def clip_strip(T,x0=None,x1=None,y0=None,y1=None,fx=None,fy=None):
    r=cx(T,x0,x1,y0,y1); o=[r]
    for ax,v,sg in((0,x0,-1),(0,x1,1),(1,y0,-1),(1,y1,1)):
        if v is None: continue
        c_=cap_section(T,ax,v,sg,fx if ax==0 else fy)
        if len(c_):
            h=c_[:,:,1-ax].mean(1); a_,b_=((y0,y1) if ax==0 else (x0,x1)); ok=np.ones(len(c_),bool)
            if a_ is not None: ok&=h>=a_
            if b_ is not None: ok&=h<=b_
            o.append(c_[ok])
    return np.concatenate(o)
LAT=1006
def side_panel(ax,v,sgn,pts,k=LAT,e=.015):
    # Add a side panel absent from the source atlas. v is the cut plane and sgn points outward.
    v=v+sgn*.0006; w=v-sgn*e; pol=Polygon(pts); o=[triangulate_plane(pol,ax,v,k,sgn),triangulate_plane(pol,ax,w,k,-sgn)]
    c=np.array(pol.exterior.coords)[:-1]; ce=c.mean(0)
    for n in range(len(c)):
        p,q=c[n],c[(n+1)%len(c)]; nn=np.array([q[1]-p[1],p[0]-q[0]]); nn=nn/np.linalg.norm(nn); nn=nn if nn@((p+q)/2-ce)>0 else -nn
        r=np.zeros((2,3,9)); 
        for i_,tr in enumerate((((p,v),(q,v),(q,w)),((p,v),(q,w),(p,w)))):
            for j_,(h_,z_) in enumerate(tr): r[i_,j_,ax]=z_; r[i_,j_,1-ax]=h_[0]; r[i_,j_,2]=h_[1]; r[i_,j_,4-ax-0 if ax==0 else 3]=nn[0]; r[i_,j_,5]=nn[1]; r[i_,j_,8]=k
        o.append(r)
    return np.concatenate(o)
X0,X1,Y0,Y1=.62,3.16,.47,2.04; ZB,ZT=2.156,2.571
PO=[(.002,ZB),(.385,ZB),(.592,ZT),(.002,ZT)]; PM=[(W_-x_,z_) for x_,z_ in PO]
PT=[(2.064,ZB),(2.558,ZB),(2.558,ZT),(2.064,ZT)]; PA=[(.002,ZB),(.447,ZB),(.447,ZT),(.002,ZT)]
fO,fM,fT,fA=[Polygon(p_) for p_ in(PO,PM,PT,PA)]
J=lambda *l: np.concatenate(l)
def cx(T,x0=None,x1=None,y0=None,y1=None):
    for ax,v,g in((0,x0,1),(0,x1,0),(1,y0,1),(1,y1,0)):
        if v is not None: T=clip_triangles(T,ax,v,g)
    return T
CB=.5; CJ=2.06
borda=lambda v,sg: np.concatenate([side_panel(1,v,sg,[(.001,.142),(.486,.142),(.486,.733),(.001,.733)]),side_panel(1,v,sg,[(.001,.003),(.376,.003),(.376,.142),(.001,.142)]),side_panel(1,v+sg*.0006,sg,[(.001,.7485),(.499,.7485),(.499,.7795),(.001,.7795)],19,.0009)])
items+=[('bancada-cidade','Bancada da cidade','A','piso',J(clip_strip(bl,y1=CB),cx(bl,x0=.52,y0=CB,y1=1.),borda(CB,1))),
 ('bancada-oficina','Bancada da oficina','O','piso',J(clip_strip(bl,x1=.52,y0=CB,y1=CJ),borda(CB,-1),borda(CJ,1))),
 ('bancada-janela','Bancada da janela','T','piso',J(clip_strip(bl,y0=CJ),cx(bl,x0=.52,y0=1.,y1=CJ),borda(CJ,-1)))]
items+=[('aereo-oficina','Aéreo da oficina','O','parede',J(clip_strip(ae,x1=X0,y0=Y0,y1=Y1,fy=fO),side_panel(1,Y0,-1,PO),side_panel(1,Y1,1,PO))),
 ('aereo-mesa','Aéreo da mesa','M','parede',J(clip_strip(ae,x0=X1,y0=Y0,y1=Y1,fy=fM),side_panel(1,Y0,-1,PM),side_panel(1,Y1,1,PM))),
 ('aereo-tv','Aéreo da TV','T','parede',J(clip_strip(ae,X0,X1,y0=Y1,fx=fT),side_panel(0,X0,-1,PT),side_panel(0,X1,1,PT))),
 ('aereo-ar-1','Aéreo ao lado do ar 1','A','parede',J(clip_strip(ae,X0,1.25,y1=Y0,fx=fA),side_panel(0,X0,-1,PA))),
 ('aereo-ar-2','Aéreo ao lado do ar 2','A','parede',J(clip_strip(ae,2.55,X1,y1=Y0,fx=fA),side_panel(0,X1,1,PA))),
 ('canto-1','Canto aéreo 1','A','alto',J(clip_strip(ae,x1=X0,y1=Y0,fx=fA,fy=fO),side_panel(0,X0,1,PA),side_panel(1,Y0,1,PO))),
 ('canto-2','Canto aéreo 2','T','alto',J(clip_strip(ae,x1=X0,y0=Y1,fx=fT,fy=fO),side_panel(0,X0,1,PT),side_panel(1,Y1,-1,PO))),
 ('canto-3','Canto aéreo 3','T','alto',J(clip_strip(ae,x0=X1,y0=Y1,fx=fT,fy=fM),side_panel(0,X1,-1,PT),side_panel(1,Y1,-1,PM))),
 ('canto-4','Canto aéreo 4','A','alto',J(clip_strip(ae,x0=X1,y1=Y0,fx=fA,fy=fM),side_panel(0,X1,-1,PA),side_panel(1,Y0,1,PM)))]
resto=cx(ae,X0,X1,Y0,Y1); print('Geometry left in the middle of the room',len(resto), resto[:,:,:3].reshape(-1,3).min(0) if len(resto) else '')
meio=clip_strip(ae,1.25,2.55,y1=Y0)
items=[(i,n,w,p,J(T,meio,*[side_panel(0,v_,g_,[(.02,2.138),(.432,2.138),(.432,2.4785),(.02,2.4785)],1002,.0009) for v_,g_ in((1.2467,-1),(2.5533,1))]) if i=='grade' else T) for i,n,w,p,T in items]
NM={'maleta':'Osciloscópio','interruptor':'Relógio digital','caixa-som-1':'Caixa de som direita','caixa-som-2':'Caixa de som esquerda','miniaturas':'Prateleira com miniaturas','monitor-3':'Monitor pequeno','prateleira':'Prateleira'}
GR={'Marcenaria':'bancada-cidade bancada-oficina bancada-janela balcao carrinho-1 carrinho-2 carrinho-3 gaveteiro banco nicho prateleira divisoria aereo-oficina aereo-mesa aereo-tv aereo-ar-1 aereo-ar-2 canto-1 canto-2 canto-3 canto-4 grade miniaturas','Escritório':'mesa cadeira monitor-1 monitor-2 monitor-3 teclado pc fone','Eletrônicos':'tv caixa-som-1 caixa-som-2 ar console controle-1 controle-2 luminaria neon interruptor','Oficina':'ferramentas bancada-solda maleta caixas caixas-2','Decoração':'cidade carro foguete rover fliperama','Portas e janela':'porta-entrada porta-interna janela'}
GI={i:g for g,l in GR.items() for i in l.split()}
GIRO={'T':0,'O':90,'A':180,'M':270}
SUP={'bancada-cidade':[.78],'bancada-oficina':[.78],'bancada-janela':[.78],'mesa':[.65,.75],'prateleira':[1.83],'nicho':[1.45,1.79],'balcao':[1.01],'banco':[.457],'gaveteiro':[.72]}
def rotate_vertices(q,g):
    c_,s_=round(np.cos(np.radians(g))),round(np.sin(np.radians(g))); r=q.copy(); r[...,0]=q[...,0]*c_+q[...,2]*s_; r[...,2]=-q[...,0]*s_+q[...,2]*c_; return r
cat=[]; cena=[]; bufs=[]; pos=0; pre=post=0; wo={}
def append_mesh(arr):
    global pos
    b_=arr.tobytes(); b_+=b'\0'*(-len(b_)%4); o_=pos; bufs.append(b_); pos+=len(b_); return o_
chaves=set()
for i,nome,par,ap,T in items:
    g=GIRO[par]; q=T.copy(); q[...,0]=T[...,0]; q[...,1]=T[...,2]; q[...,2]=D_-T[...,1]; q[...,3]=T[...,3]; q[...,4]=T[...,5]; q[...,5]=-T[...,4]
    l,h=q[...,:3].reshape(-1,3).min(0),q[...,:3].reshape(-1,3).max(0)
    if ap in('parede','abertura'):
        if par=='T': l[2]=0
        if par=='A': h[2]=D_
        if par=='O': l[0]=0
        if par=='M': h[0]=W_
    if ap in('piso',): l[1]=0
    l=np.maximum(l,[0,-.3,0]); h=np.minimum(h,[W_,9,D_])
    if ap=='abertura' and 'porta' in i: l[1]=0
    ce=(l+h)/2; ce[1]=l[1]
    if i=='monitor-2': ce[1]=.65
    P3=rotate_vertices(q[...,:3]-ce,-g); N3=rotate_vertices(q[...,3:6],-g); sz=np.abs(rotate_vertices(h-l,-g)); pre+=len(P3)
    ks=q[:,0,8].astype(int); grupos=[]; ext=np.abs(P3).max()
    for k in np.unique(ks):
        s=ks==k; pp=P3[s].reshape(-1,3); nn=N3[s].reshape(-1,3); u=q[s][...,6:8].reshape(-1,2); tx=k<1000 and int(mats[k,6]+.5)==4
        pq=np.round(pp*2e4).astype(np.int32); nq=np.round(np.clip(nn/np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-6),-1,1)*127).astype(np.int32)
        uq=np.round(u*65535).astype(np.int32) if tx else np.zeros((len(pp),2),np.int32)
        uu,ix=np.unique(np.concatenate([pq,nq,uq],1),axis=0,return_inverse=True); ix=ix.ravel().astype(np.uint32)
        t_=ix.reshape(-1,3); t_=t_[(t_[:,0]!=t_[:,1])&(t_[:,1]!=t_[:,2])&(t_[:,0]!=t_[:,2])]; ix=t_.ravel()
        vf=(uu[:,:3]/2e4).astype(np.float32)
        if len(ix)>300 and not tx:
            # Simplify by position: weld, reduce, then restore the original normals.
            nf=(uu[:,3:6]/127*.02*max(ext,.05)).astype(np.float32)
            dst=np.zeros(len(ix),np.uint32); e_=np.ptp(vf,axis=0).max(); err=.0005
            n=mo.simplify(dst,ix,vf,target_index_count=0,target_error=float(err/max(e_,1e-4))); r=dst[:int(n)] 
            if len(r)>=3: ix=r
        t_=ix.reshape(-1,3); fn=np.cross(vf[t_[:,1]]-vf[t_[:,0]],vf[t_[:,2]]-vf[t_[:,0]]); vn=uu[t_][:,:,3:6].sum(1); bad=(fn*vn).sum(1)<0; t_=t_.copy(); t_[bad]=t_[bad][:,::-1]
        fn=np.cross(vf[t_[:,1]]-vf[t_[:,0]],vf[t_[:,2]]-vf[t_[:,0]]); fn=fn/np.maximum(np.linalg.norm(fn,axis=1,keepdims=True),1e-12); cv=uu[t_].copy(); d_=(cv[:,:,3:6]*fn[:,None]).sum(2)/127
        ruim=(d_<.86)&(np.abs(fn).sum(1)>0)[:,None]; cv[:,:,3:6]=np.where(ruim[:,:,None],np.round(fn*127).astype(np.int32)[:,None],cv[:,:,3:6])
        vv,r=np.unique(cv.reshape(-1,cv.shape[2]),axis=0,return_inverse=True); ii=r.ravel()
        if len(ii)==0: continue
        p16=np.round(vv[:,:3]).astype(np.int32); assert abs(p16).max()<2**31
        esc=max(1,abs(vv[:,:3]).max()/32767); pi=np.round(vv[:,:3]/esc).astype('<i2'); ni=np.c_[vv[:,3:6],np.zeros(len(vv))].astype('i1')
        gg=dict(k=int(k),v=len(vv),n=len(ii),e=float(esc/2e4),p=append_mesh(np.c_[pi,np.zeros(len(pi),'<i2')]),N=append_mesh(ni),i=append_mesh(ii.astype('<u2' if len(vv)<65536 else '<u4')))
        if tx: gg['uv']=append_mesh(vv[:,6:8].astype('<u2'))
        grupos.append(gg); post+=len(ii)//3; chaves.add(int(k))
    # Merge collision voxels into boxes.
    pt=P3; mn=np.array([-sz[0]/2,0,-sz[2]/2]); cel=.05; nn_=np.maximum(1,np.minimum(40,np.round(sz/cel))).astype(int); occ=np.zeros(nn_,bool)
    ar=np.linalg.norm(np.cross(pt[:,1]-pt[:,0],pt[:,2]-pt[:,0]),axis=1)/2; m_=np.ceil(np.sqrt(ar)/.03).astype(int).clip(1,60)
    for k in np.unique(m_):
        t=pt[m_==k]; bb=[(x_/k,y_/k) for x_ in range(k+1) for y_ in range(k+1-x_)]
        for x_,y_ in bb:
            w_=t[:,0]*(1-x_-y_)+t[:,1]*x_+t[:,2]*y_; w_=w_*.999+t.mean(1)*.001; id_=np.floor((w_-mn)/np.maximum(sz,1e-6)*nn_).astype(int); ok=np.all((id_>=0)&(id_<nn_),1); occ[tuple(id_[ok].T)]=True
    caixas=[]; oc=occ.copy()
    for x_ in range(nn_[0]):
        for y_ in range(nn_[1]):
            for z__ in range(nn_[2]):
                if not oc[x_,y_,z__]: continue
                x2=x_+1; y2=y_+1; z2=z__+1
                while x2<nn_[0] and oc[x2,y_,z__]: x2+=1
                while z2<nn_[2] and oc[x_:x2,y_,z2].all(): z2+=1
                while y2<nn_[1] and oc[x_:x2,y2,z__:z2].all(): y2+=1
                oc[x_:x2,y_:y2,z__:z2]=False; A_=mn+np.array([x_,y_,z__])/nn_*sz; B__=mn+np.array([x2,y2,z2])/nn_*sz
                caixas.append([round(float(v)*100,1) for v in(A_[0],B__[0],A_[1],B__[1],A_[2],B__[2])])
    sup=[]
    fn=np.cross(P3[:,1]-P3[:,0],P3[:,2]-P3[:,0]); up=(np.abs(fn[:,1])>.9*np.linalg.norm(fn,axis=1))
    for z0 in SUP.get(i,[]):
        s=up&(np.abs(P3[:,:,1].mean(1)+ce[1]-z0)<.012); r=P3[s].reshape(-1,3)
        if len(r): sup.append([round(float(v)*100,1) for v in(r[:,0].min(),r[:,0].max(),r[:,2].min(),r[:,2].max(),r[:,1].max())])
        else: print('No surface',i,z0)
    cat.append(dict(id=i,nome=NM.get(i,nome),grupo=GI[i],apoio=ap,medidas=[round(float(v)*100,1) for v in(sz[0],sz[2],sz[1])],elevacao=round(float(ce[1])*100,1) if ap in('parede','alto','teto','abertura') else 0,superficies=sup,caixas=caixas,grupos=grupos))
    cena.append(dict(id=i,modulo=i,x=round(float(ce[0])*100,1),y=round(float(ce[2])*100,1),z=float(ce[1])*100,giro=g))
por={c_['id']:c_ for c_ in cat}; pc={c_['id']:c_ for c_ in cena}
R2=lambda x,y,g:(x*round(np.cos(np.radians(g)))+y*round(np.sin(np.radians(g))),-x*round(np.sin(np.radians(g)))+y*round(np.cos(np.radians(g))))
for e in cena:
    ap=por[e['id']]['apoio']
    if ap=='superficie':
        best=None
        for q in cat:
            for n_,s_ in enumerate(q['superficies']):
                p=pc[q['id']]; pz=(por[q['id']]['elevacao'])+s_[4]; lx,ly=R2(e['x']-p['x'],e['y']-p['y'],-p['giro'])
                if abs(pz-e['z'])<2.5 and s_[0]-3<=lx<=s_[1]+3 and s_[2]-3<=ly<=s_[3]+3: best=(q['id'],n_,lx,ly,p['giro'])
        if best: e.update(sobre=best[0],nivel=best[1],x=round(float(best[2]),1),y=round(float(best[3]),1),giro=(e['giro']-best[4])%360)
        else: print('No supporting surface',e)
    elif ap!='piso': e['elevacao']=round(e['z'],1)
    del e['z']
def srgb(c_): return '#'+''.join('%02x'%int(round(255*(1.055*max(0,min(1,v))**(1/2.4)-.055 if v>.0031308 else 12.92*max(v,0)))) for v in c_)
ALVO=['Destaque','Principal','Fundo','Divisória','Portas','Placas','Estrutura','Frontal','Portas','Interior','Portas e gavetas','Placas','Interior','Prateleiras','Placas de cima','Painel da TV']
mt={}
for k in sorted(chaves):
    c_,r_,me,em,ty=material_properties(k); q=dict(cor=srgb(c_),r=round(float(r_),3),m=round(float(me),3))
    if em>0: q['luz']=round(float(em),2)
    if ty==4: q['tela']=1
    if ty in(5,6): q['vidro']=.28 if k!=61 else .5
    if ty in(1,2): q['madeira']=1
    if k>=1000 and k<2000: q.update(alvo=ALVO[k-1000],padrao=PROJ[k-1000])
    mt[k]=q
USA=['areia','lume','azul-petroleo','marsala','cinza-urban']; acab={}
extra=[t for t in ('titanio','grafite','carvalho-natural','branco','preto','verde-salvia','alecrim','cobre','terracota','rosa','nogueira','azul-marinho','cristal','off-white','grafito','cinza-sagrado') if t in TOM]
for t in USA+extra: acab[t]=dict(nome=TOM[t][0],cor=TOM[t][1])
print('Finishes',list(acab)); print([t for t in TOM][:90])
bin_=gzip.compress(b''.join(bufs),9)
SA=os.environ.get('DESTINO') or os.path.join(ROOT,'site','data','atlas'); os.makedirs(SA,exist_ok=True); SA=os.path.join(SA,'')
json.dump(dict(malhas=base64.b64encode(bin_).decode(),ceu=base64.b64encode(sky).decode()),open(SA+'meshes.json','w'))
json.dump(dict(catalogo=cat,cena=cena,materiais=mt,acabamentos=acab),open(SA+'atlas.json','w'),ensure_ascii=False,separators=(',',':'))
import os
print('tri',pre,'->',post,'bytes',pos,len(bin_),os.path.getsize(SA+'atlas.json'))
for c_ in cat: print(c_['id'],c_['apoio'],c_['medidas'],c_['elevacao'],sum(g_['n'] for g_ in c_['grupos'])//3,'cx',len(c_['caixas']),c_['superficies'])
