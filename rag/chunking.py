import re
import numpy as np

class Chunker:
    def __init__(self, tokenizer, size=256, overlap=32, semantic_threshold=.80):
        if not 0 <= overlap < size <= 480: raise ValueError('Require 0 <= overlap < size <= 480')
        self.tok=tokenizer; self.size=size; self.overlap=overlap; self.threshold=semantic_threshold
    def ids(self,text): return self.tok.encode(text,add_special_tokens=False, truncation=False, verbose=False)
    def decode(self,ids): return self.tok.decode(ids,skip_special_tokens=True,clean_up_tokenization_spaces=False)
    def fixed(self,text,overlap=None):
        # Slice original character spans using offsets to preserve code, punctuation and casing.
        overlap=self.overlap if overlap is None else overlap
        offsets=self.tok(text,add_special_tokens=False,return_offsets_mapping=True,truncation=False,verbose=False)['offset_mapping']
        step=self.size-overlap; result=[]
        for i in range(0,len(offsets),step):
            end=min(i+self.size,len(offsets)); piece=text[offsets[i][0]:offsets[end-1][1]].strip()
            if piece: result.append(piece)
            if end==len(offsets): break
        return result
    def units(self,text,seps):
        if len(self.ids(text))<=self.size: return [text.strip()] if text.strip() else []
        if not seps: return self.fixed(text,0)
        parts=re.split(seps[0],text)
        if len(parts)==1: return self.units(text,seps[1:])
        return [piece for p in parts if p.strip() for piece in self.units(p,seps[1:])]
    def recursive(self,text):
        units=self.units(text,[r'\n\n+',r'\n',r'(?<=[.!?])\s+'])
        out=[]; buf=''
        for unit in units:
            candidate=(buf+'\n\n'+unit).strip()
            if len(self.ids(candidate))<=self.size: buf=candidate; continue
            if buf:
                out.append(buf)
                # Reduce overlap if the next unit is large.
                tail=self.ids(buf)[-self.overlap:] if self.overlap else []
                while tail and len(self.ids(self.decode(tail)+'\n\n'+unit))>self.size: tail=tail[1:]
                buf=(self.decode(tail)+'\n\n'+unit).strip()
            else: buf=unit
        if buf: out.append(buf)
        return out
    def semantic(self,text,embed):
        # Greedy adjacent-unit cosine similarity, bounded by max token length.
        units=[u for part in re.split(r'\n\n+|(?<=[.!?])\s+(?=[A-Z0-9])',text) if part.strip() for u in self.units(part,[r'\n'])]
        if not units: return []
        vectors=embed.encode(units,kind='passage'); out=[]; buf=units[0]
        for i,u in enumerate(units[1:],1):
            candidate=buf+'\n\n'+u
            similarity=float(np.dot(vectors[i-1],vectors[i]))
            if similarity<self.threshold or len(self.ids(candidate))>self.size:
                out.append(buf); buf=u
            else: buf=candidate
        if buf: out.append(buf)
        return out
    def build(self,docs,method,embed):
        chunks=[]
        for d in docs:
            fn={'fixed':self.fixed,'recursive':self.recursive,'semantic':lambda t:self.semantic(t,embed)}[method]
            for i,text in enumerate(fn(d['text'])):
                if text.strip(): chunks.append({**{k:d[k] for k in ('doc_id','topic','title','url')},'chunk_id':f"{d['doc_id']}:{i:04}",'text':text})
        return chunks
