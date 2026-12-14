import json
import numpy as np
from rag.common import DATA, OUT, sha, read_jsonl
from rag.retrieval import Encoder, Retriever

def load_runtime():
    cfg_path=OUT/'best_config.json'
    if not cfg_path.exists(): raise RuntimeError('Jalankan collect.py dan evaluate.py dahulu.')
    cfg=json.loads(cfg_path.read_text(encoding='utf-8')); c=cfg['chunking']; p=OUT/f'chunks_{c}.jsonl'
    if sha(DATA/'corpus.jsonl')!=cfg['corpus_sha256'] or sha(p)!=cfg['chunks_sha256']: raise RuntimeError('Korpus/indeks berubah. Jalankan ulang evaluate.py.')
    chunks=read_jsonl(p); enc=None; vectors=None
    if cfg['retrieval']!='bm25':
        vp=OUT/f'vectors_{c}.npy'
        if sha(vp)!=cfg['vectors_sha256']: raise RuntimeError('Embedding berubah. Jalankan ulang evaluate.py.')
        enc=Encoder(cfg['embedding_model']); vectors=np.load(vp,allow_pickle=False)
    return cfg,Retriever(chunks,enc,vectors)
