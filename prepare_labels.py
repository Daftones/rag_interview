"""Export provisional evaluation labels for human review before running experiments."""
from evaluate import make_queries
from rag.common import DATA,write_jsonl
if __name__=='__main__':
    path=DATA/'review_labels.jsonl'
    if path.exists(): raise SystemExit('File already exists; edit it or remove it manually first.')
    write_jsonl(path,make_queries()); print(path)
