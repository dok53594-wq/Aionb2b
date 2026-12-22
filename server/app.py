import json,sqlite3,os,urllib.request
from http.server import BaseHTTPRequestHandler,HTTPServer
DB=sqlite3.connect('/opt/aion/events.db',check_same_thread=False)
DB.execute('create table if not exists events(id integer primary key,kind text,payload text,created_at text default current_timestamp)');DB.commit()
class H(BaseHTTPRequestHandler):
 def _j(self,o,s=200):
  b=json.dumps(o).encode();self.send_response(s);self.send_header('Content-Type','application/json');self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS');self.send_header('Access-Control-Allow-Headers','Content-Type');self.end_headers();self.wfile.write(b)
 def do_OPTIONS(self): self._j({})
 def do_GET(self):
  if self.path=='/health': self._j({'ok':True,'service':'aion'})
  elif self.path=='/summary':
   r=DB.execute('select kind,count(*) from events group by kind').fetchall();self._j({'ok':True,'rows':r})
  else: self._j({'ok':False},404)
 def do_POST(self):
  n=int(self.headers.get('Content-Length',0));body=self.rfile.read(min(n,8000)).decode('utf-8','ignore')

  if self.path=='/chat':
   try:
    d=json.loads(body or '{}');q=str(d.get('question',''))[:1000];ctx=str(d.get('context',''))[:4000]
    key=os.environ.get('AI_API_KEY','')
    if not key: self._j({'ok':False,'error':'AI key not set'});return
    req=urllib.request.Request('https://api.deepseek.com/chat/completions',data=json.dumps({'model':'deepseek-chat','messages':[{'role':'system','content':'You are AION assistant. Answer only from context. If unknown, say you will ask the factory. Never invent price, certification, or delivery.'},{'role':'user','content':ctx+'\nQuestion: '+q}]}).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+key})
    r=json.load(urllib.request.urlopen(req,timeout=30));self._j({'ok':True,'answer':r['choices'][0]['message']['content']})
   except Exception as e: self._j({'ok':False,'error':str(e)})
   return
  kind=self.path.strip('/')
  if kind in ('insight','inquiry','seller-input'):
   DB.execute('insert into events(kind,payload) values(?,?)',(kind,body));DB.commit();self._j({'ok':True})
  else: self._j({'ok':False},404)
HTTPServer(('0.0.0.0',8080),H).serve_forever()
