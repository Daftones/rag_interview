from fastapi.testclient import TestClient
import app as a

class FakeIndex:
    def search(self,query,method,k,topic=None):
        return [{'title':'Test source','url':'https://example.com','text':'Example reference','doc_id':'test'}]
class FakeLLM:
    def call(self,instructions,payload,schema):
        if 'question' in schema['properties']:
            return {'question':'Jelaskan konsep dan contoh.', 'source_ids':['1']}
        return {'accuracy':35,'completeness':20,'example':10,'clarity':8,'feedback':'Test','strengths':['Jawaban jelas'],'improvements':['Tambahkan contoh'],'reference_answer':'Test reference','source_ids':['1'],'follow_up':'Pertanyaan lanjutan'}

def test_session(monkeypatch):
    monkeypatch.setattr(a,'load_runtime',lambda:({'retrieval':'bm25','chunking':'fixed','k':5},FakeIndex()))
    monkeypatch.setattr(a,'LLM',FakeLLM)
    with TestClient(a.app) as client:
        assert client.get('/').status_code==200
        assert client.get('/api/config').json()['ready']
        r=client.post('/api/start',json={'topic':'python','level':'Beginner','count':2}); assert r.status_code==200
        sid=r.json()['session_id']
        for i in (1,2):
            r=client.post('/api/answer',json={'session_id':sid,'answer':'Jawaban','question_number':i}); assert r.status_code==200
            assert r.json()['feedback']['score']==73
            assert r.json()['feedback']['strengths']==['Jawaban jelas']
            assert r.json()['feedback']['improvements']==['Tambahkan contoh']
        assert r.json()['done'] and r.json()['summary']['average']==73
        assert client.post('/api/answer',json={'session_id':sid,'answer':'Jawaban','question_number':2}).status_code==409
