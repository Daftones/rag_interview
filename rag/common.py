from pathlib import Path
import hashlib, json

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
OUT = ROOT / 'artifacts'
MODEL = 'intfloat/multilingual-e5-small'
TOPICS = {'python': 'Python & OOP', 'sql': 'Database & SQL', 'web': 'Web Development'}

def read_jsonl(path):
    return [json.loads(line) for line in Path(path).read_text(encoding='utf-8').splitlines() if line.strip()]

def write_jsonl(path, rows):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(''.join(json.dumps(x, ensure_ascii=False)+'\n' for x in rows), encoding='utf-8')

def dump(path, value):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding='utf-8')

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def sources():
    rows = []
    for line in (DATA/'sources.tsv').read_text(encoding='utf-8').splitlines():
        if not line.strip(): continue
        doc_id, topic, title, url, queries = line.split('\t')
        rows.append(dict(doc_id=doc_id, topic=topic, title=title, url=url, queries=queries.split('|')))
    return rows
