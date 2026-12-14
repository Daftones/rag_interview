import argparse, csv, json, time, random, statistics, platform, importlib.metadata
from collections import defaultdict
import numpy as np
from rag.common import DATA, OUT, MODEL, sources, read_jsonl, write_jsonl, dump, sha
from rag.chunking import Chunker
from rag.retrieval import Encoder, Retriever
from rag.metrics import measure

METHODS=['bm25','dense','hybrid']; CHUNKS=['fixed','recursive','semantic']

def make_queries(seed=42):
    # One validation and two held-out questions per source; same source corpus, distinct query strings.
    rng=random.Random(seed); rows=[]
    for s in sources():
        order=list(range(len(s['queries']))); rng.shuffle(order)
        for i,q in enumerate(s['queries']):
            rows.append({'query_id':f"{s['doc_id']}_q{i+1}",'query':q,'topic':s['topic'],'split':'validation' if i==order[0] else 'test','relevant_doc_ids':[s['doc_id']]})
    return rows

def write_csv(path,rows):
    if not rows: return
    with path.open('w',newline='',encoding='utf-8-sig') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)

def run_one(index,queries,method,chunking,k):
    rows=[]
    for q in queries:
        start=time.perf_counter(); hits=index.search(q['query'],method,k); elapsed=(time.perf_counter()-start)*1000
        rows.append({'retrieval':method,'chunking':chunking,'k':k,'query_id':q['query_id'],'topic':q['topic'],'query':q['query'],'split':q['split'],**measure(hits,q['relevant_doc_ids'],k),'latency_ms':elapsed,'retrieved_doc_ids':'|'.join(x['doc_id'] for x in hits),'retrieved_chunk_ids':'|'.join(x['chunk_id'] for x in hits)})
    summary={'retrieval':method,'chunking':chunking,'k':k,'split':queries[0]['split'],'queries':len(rows)}
    for m in ('precision','recall','hit_rate','mrr','ndcg','latency_ms'): summary[m]=statistics.mean(r[m] for r in rows)
    summary['p95_latency_ms']=float(np.percentile([r['latency_ms'] for r in rows],95))
    return summary,rows

def main():
    p=argparse.ArgumentParser(); p.add_argument('--methods',nargs='+',choices=METHODS,default=METHODS); p.add_argument('--chunkers',nargs='+',choices=CHUNKS,default=CHUNKS); p.add_argument('--k',nargs='+',type=int,default=[5]); p.add_argument('--size',type=int,default=256); p.add_argument('--overlap',type=int,default=32); p.add_argument('--threshold',type=float,default=.80); p.add_argument('--device',default=None); p.add_argument('--labels',default=None,help='Optional reviewed JSONL qrels'); a=p.parse_args()
    if min(a.k)<1 or not -1<=a.threshold<=1: p.error('Invalid k or threshold')
    corpus_path=DATA/'corpus.jsonl'
    if not corpus_path.exists(): raise SystemExit('Run python collect.py first.')
    docs=read_jsonl(corpus_path); actual={d['doc_id'] for d in docs}; expected={d['doc_id'] for d in sources()}
    if actual!=expected: raise SystemExit('Incomplete or unexpected corpus. Run collect.py again.')
    queries=read_jsonl(a.labels) if a.labels else make_queries()
    if len({q['query_id'] for q in queries})!=len(queries) or len({q['query'].strip().lower() for q in queries})!=len(queries): raise SystemExit('Duplicate query IDs or texts')
    for q in queries:
        if q['split'] not in ('validation','test') or not q['relevant_doc_ids'] or not set(q['relevant_doc_ids'])<=actual: raise SystemExit('Invalid qrels')
    val=[q for q in queries if q['split']=='validation']; test=[q for q in queries if q['split']=='test']
    if not val or not test: raise SystemExit('Both splits required')
    OUT.mkdir(exist_ok=True); (OUT/'best_config.json').unlink(missing_ok=True)
    write_jsonl(OUT/'evaluation_queries.jsonl',queries)
    encoder=Encoder(device=a.device); chunker=Chunker(encoder.tokenizer,a.size,a.overlap,a.threshold)
    summaries=[]; detail=[]; stats=[]; indexes={}
    for c in dict.fromkeys(a.chunkers):
        start=time.perf_counter(); chunks=chunker.build(docs,c,encoder)
        write_jsonl(OUT/f'chunks_{c}.jsonl',chunks)
        vectors=encoder.encode([x['text'] for x in chunks]) if any(m!='bm25' for m in a.methods) else None
        if vectors is not None: np.save(OUT/f'vectors_{c}.npy',vectors,allow_pickle=False)
        indexes[c]=Retriever(chunks,encoder,vectors)
        stats.append({'chunking':c,'chunks':len(chunks),'mean_tokens':statistics.mean(len(chunker.ids(x['text'])) for x in chunks),'max_tokens':max(len(chunker.ids(x['text'])) for x in chunks),'index_seconds':time.perf_counter()-start})
        print('Index',c,len(chunks),flush=True)
        for m in dict.fromkeys(a.methods):
            for k in sorted(set(a.k)):
                # Warm-up excluded from latency.
                indexes[c].search(val[0]['query'],m,k)
                s,r=run_one(indexes[c],val,m,c,k); summaries.append(s); detail.extend(r)
                print(c,m,k,'Recall',round(s['recall'],4),'MRR',round(s['mrr'],4),flush=True)
    # Only validation chooses winner; deterministic tie-break, latency excluded from selection.
    ranked=sorted(summaries,key=lambda s:(-s['recall'],-s['mrr'],-s['ndcg'],s['k'],CHUNKS.index(s['chunking']),METHODS.index(s['retrieval'])))
    best=ranked[0]; baseline=next((x for x in summaries if x['retrieval']=='bm25' and x['chunking']=='fixed' and x['k']==best['k']),None)
    test_s,test_r=run_one(indexes[best['chunking']],test,best['retrieval'],best['chunking'],best['k'])
    test_s['role']='selected'; tests=[test_s]; detail.extend(test_r)
    if baseline and (best['retrieval'],best['chunking'])!=('bm25','fixed'):
        s,r=run_one(indexes['fixed'],test,'bm25','fixed',best['k']); s['role']='baseline'; tests.append(s); detail.extend(r)
    write_csv(OUT/'validation_results.csv',ranked); write_csv(OUT/'test_results.csv',tests); write_csv(OUT/'per_query_results.csv',detail); write_csv(OUT/'chunk_statistics.csv',stats)
    versions={x:importlib.metadata.version(x) for x in ['numpy','sentence-transformers','torch','transformers']}
    cfg={'retrieval':best['retrieval'],'chunking':best['chunking'],'k':best['k'],'chunk_size':a.size,'overlap':a.overlap,'semantic_threshold':a.threshold,'embedding_model':MODEL,'corpus_sha256':sha(corpus_path),'chunks_sha256':sha(OUT/f"chunks_{best['chunking']}.jsonl"),'vectors_sha256':sha(OUT/f"vectors_{best['chunking']}.npy") if best['retrieval']!='bm25' else None,'qrels_sha256':sha(OUT/'evaluation_queries.jsonl'),'versions':versions,'platform':platform.platform(),'validation':best,'test':test_s,'methods':a.methods,'chunkers':a.chunkers,'k_grid':a.k}
    dump(OUT/'best_config.json',cfg); print(json.dumps(cfg,indent=2,ensure_ascii=False))
if __name__=='__main__': main()
