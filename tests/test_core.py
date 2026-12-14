import re
import numpy as np
from rag.chunking import Chunker
from rag.retrieval import Retriever, BM25
from rag.metrics import measure
from rag.common import sources
from evaluate import make_queries,run_one
from collect import extract

class FakeTokenizer:
    def encode(self,text,**kw): return text.split()
    def decode(self,ids,**kw): return ' '.join(ids)
    def __call__(self,text,**kw): return {'offset_mapping':[m.span() for m in re.finditer(r'\S+',text)]}
class FakeEncoder:
    tokenizer=FakeTokenizer()
    def encode(self,texts,kind='passage'):
        vals=[]
        for t in texts:
            v=np.array([1+int('python' in t.lower()),1+int('sql' in t.lower()),1+int('web' in t.lower())],dtype=np.float32); vals.append(v/np.linalg.norm(v))
        return np.array(vals)

def docs():
    return [dict(doc_id=t,topic=t,title=t,url='https://example.com/'+t,text=(t+' fundamentals data examples.\n\n')*9) for t in ('python','sql','web')]

def test_all_configurations():
    e=FakeEncoder(); c=Chunker(e.tokenizer,12,2)
    q=[{'query_id':'q1','query':'python','topic':'python','split':'validation','relevant_doc_ids':['python']}]
    for method in ('fixed','recursive','semantic'):
        chunks=c.build(docs(),method,e)
        assert chunks and all(len(c.ids(x['text']))<=12 for x in chunks)
        idx=Retriever(chunks,e,e.encode([x['text'] for x in chunks]))
        for ret in ('bm25','dense','hybrid'):
            summary,rows=run_one(idx,q,ret,method,5)
            assert summary['recall']==1 and summary['mrr']==1 and rows[0]['retrieved_chunk_ids']
            assert all(x['topic']=='sql' for x in idx.search('python',ret,5,topic='sql'))

def test_metrics():
    r=[{'doc_id':'a'},{'doc_id':'a'},{'doc_id':'b'}]
    m=measure(r,['a','b'],3); assert m['precision']==2/3 and m['recall']==1 and m['mrr']==1
    assert measure([],['a'],5)['hit_rate']==0
    assert measure([{'doc_id':'z'},{'doc_id':'a'}],['a'],5)['mrr']==.5

def test_manifest():
    q=make_queries(); assert len(sources())==40 and len(q)==120
    assert sum(x['split']=='validation' for x in q)==40
    assert len({x['query'] for x in q})==120 and q==make_queries()

def test_extract():
    html='<html><main><div class="body"><h1>Title</h1><p>'+('Example text. '*30)+'</p><pre>def test():\n    return 1</pre><nav>IGNORE ME</nav></div></main></html>'
    out=extract(html,'https://docs.python.org/3.13/tutorial/foo.html'); assert 'IGNORE ME' not in out and '    return 1' in out

def test_bm25_empty_match():
    assert BM25(['python','sql']).score('unmatched').sum()==0
