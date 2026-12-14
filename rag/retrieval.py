import re, math
from collections import Counter, defaultdict
import numpy as np
from rag.common import MODEL

class Encoder:
    def __init__(self,model=MODEL,device=None):
        from sentence_transformers import SentenceTransformer
        self.model=SentenceTransformer(model,device=device); self.tokenizer=self.model.tokenizer
    def encode(self,texts,kind='passage'):
        return np.asarray(self.model.encode([kind+': '+s for s in texts],normalize_embeddings=True,convert_to_numpy=True,batch_size=32,show_progress_bar=False),dtype=np.float32)

def tokenize(text):
    return re.findall(r'\w+|[+\-*/=<>]+',text.lower(),flags=re.UNICODE)

class BM25:
    """BM25 Okapi with positive IDF, k1=1.5, b=0.75."""
    def __init__(self,texts,k1=1.5,b=.75):
        self.n=len(texts); self.postings=defaultdict(list); self.k1=k1; self.b=b
        lengths=[]
        for i,t in enumerate(texts):
            terms=tokenize(t); lengths.append(len(terms))
            for term,freq in Counter(terms).items(): self.postings[term].append((i,freq))
        self.lengths=np.asarray(lengths,dtype=float); self.avg=max(1,self.lengths.mean())
    def score(self,query):
        scores=np.zeros(self.n,dtype=float)
        for term in set(tokenize(query)):
            rows=self.postings.get(term,[])
            if not rows: continue
            idf=math.log(1+(self.n-len(rows)+.5)/(len(rows)+.5))
            for i,f in rows:
                scores[i]+=idf*f*(self.k1+1)/(f+self.k1*(1-self.b+self.b*self.lengths[i]/self.avg))
        return scores

class Retriever:
    def __init__(self,chunks,encoder=None,vectors=None):
        if not chunks: raise ValueError('Empty corpus')
        self.chunks=chunks; self.encoder=encoder
        self.bm25=BM25([x['text'] for x in chunks]); self.vectors=vectors
        if vectors is not None and (vectors.ndim!=2 or len(vectors)!=len(chunks)): raise ValueError('Embedding mismatch')
    def search(self,query,method,k=5,topic=None):
        idx=np.array([i for i,c in enumerate(self.chunks) if topic is None or c['topic']==topic],dtype=int)
        if len(idx)==0: return []
        def rank(scores): return idx[np.argsort(-scores[idx],kind='stable')]
        if method not in ('bm25','dense','hybrid'): raise ValueError('Invalid retrieval method')
        if method in ('bm25','hybrid'):
            sparse=self.bm25.score(query); sr=rank(sparse); sr=sr[sparse[sr]>0]
        if method in ('dense','hybrid'):
            if self.encoder is None or self.vectors is None: raise ValueError('Dense index not loaded')
            q=self.encoder.encode([query],kind='query')[0]; dense=self.vectors@q; dr=rank(dense)
        if method=='bm25': order=sr; scores=sparse
        elif method=='dense': order=dr; scores=dense
        else:
            scores=np.zeros(len(self.chunks)); eligible=set()
            for ranks in (sr,dr):
                for r,i in enumerate(ranks[:max(50,k)],1): scores[i]+=1/(60+r); eligible.add(int(i))
            order=sorted(eligible,key=lambda i:(-scores[i],i))
        return [{**self.chunks[int(i)],'score':float(scores[i])} for i in order[:k]]
