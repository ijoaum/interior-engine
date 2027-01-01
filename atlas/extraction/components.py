from decode import *
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
Q=np.round(P*1e4).astype(np.int64); _,w=np.unique(Q,axis=0,return_inverse=True); w=w.ravel()
f=w[F]; n=w.max()+1
g=coo_matrix((np.ones(2*len(f)),(np.r_[f[:,0],f[:,1]],np.r_[f[:,1],f[:,2]])),shape=(n,n))
_,l=connected_components(g,directed=False); L=l[f[:,0]]; _,L=np.unique(L,return_inverse=True)
k=L.max()+1; T_=P[F]; lo=np.full((k,3),9.); hi=np.full((k,3),-9.); np.minimum.at(lo,L,T_.min(1)); np.maximum.at(hi,L,T_.max(1))
v0=np.full(k,1<<40); np.minimum.at(v0,L,F.min(1)); nt=np.bincount(L); cm=np.zeros(k,int); cm[L]=c[F[:,0]]; km=np.zeros(k,int); km[L]=key[F[:,0]]
np.savez('components.npz',L=L,lo=lo,hi=hi,v0=v0,nt=nt,cm=cm,km=km)
print(k)
