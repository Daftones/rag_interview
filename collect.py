"""Download public official documentation; no fabricated fallback."""
import argparse, datetime, hashlib, time
from urllib.parse import urlparse
import requests
from bs4 import BeautifulSoup
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from rag.common import DATA, sources, write_jsonl, read_jsonl, dump

def extract(html, url):
    soup = BeautifulSoup(html, 'html.parser')
    host = urlparse(url).netloc
    selectors = {'docs.python.org': ['main .body', 'div.body', 'main'],
                 'www.postgresql.org': ['#docContent', '#doccontent', '.sect1', 'main'],
                 'developer.mozilla.org': ['main article', 'article.main-page-content', 'main']}
    root = next((found for s in selectors[host] if (found := soup.select_one(s)) is not None), None)
    if root is None: raise ValueError('Content selector not found')
    for node in root.select('nav, script, style, footer, .headerlink, .toc, .prev-next, .feedback, .article-footer, .on-this-page'):
        node.decompose()
    # Preserve paragraphs and code blocks; avoid duplicate nested blocks.
    tags = ('h1','h2','h3','h4','p','pre','li','dt','dd','table')
    blocks = []
    for node in root.find_all(tags):
        if any(p.name in tags for p in node.parents if p is not root): continue
        txt = node.get_text(' ' if node.name != 'pre' else '', strip=True)
        if txt: blocks.append(txt)
    text = '\n\n'.join(blocks)
    if len(text) < 250: raise ValueError('Extracted content too short')
    return text

def main():
    p=argparse.ArgumentParser(); p.add_argument('--refresh', action='store_true'); a=p.parse_args()
    path=DATA/'corpus.jsonl'; old={x['doc_id']:x for x in read_jsonl(path)} if path.exists() and not a.refresh else {}
    session=requests.Session(); session.headers['User-Agent']='RAGInterviewEducationalPrototype/1.0 (documentation research)'
    session.mount('https://', HTTPAdapter(max_retries=Retry(total=2, backoff_factor=1, status_forcelist=[429,500,502,503,504], allowed_methods=['GET'])))
    docs=[]; failures=[]
    for s in sources():
        d={k:v for k,v in s.items() if k!='queries'}
        if d['doc_id'] in old and old[d['doc_id']]['url']==d['url']:
            docs.append(old[d['doc_id']]); print('CACHE', d['doc_id']); continue
        try:
            r=session.get(d['url'],timeout=40); r.raise_for_status()
            d['text']=extract(r.text,d['url']); d['resolved_url']=r.url
            d['fetched_at']=datetime.datetime.now(datetime.timezone.utc).isoformat()
            d['text_sha256']=hashlib.sha256(d['text'].encode()).hexdigest()
            d['license_note']={'python':'Python documentation license: https://docs.python.org/3.13/license.html','sql':'PostgreSQL license: https://www.postgresql.org/about/licence/','web':'MDN content attribution/license: https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Attrib_copyright_license'}[d['topic']]
            docs.append(d); print('OK',d['doc_id'],len(d['text']))
        except (requests.RequestException,ValueError) as exc:
            failures.append({'doc_id':d['doc_id'],'url':d['url'],'error':str(exc)}); print('FAIL', d['doc_id'],exc)
        time.sleep(.3)
    write_jsonl(path,docs); dump(DATA/'collection_report.json',{'downloaded':len(docs),'failed':failures})
    print(f'{len(docs)} documents saved; {len(failures)} failed.')
    if failures: raise SystemExit('Some sources failed. Re-run collect.py to retry. Do not silently drop test labels.')
if __name__=='__main__': main()
