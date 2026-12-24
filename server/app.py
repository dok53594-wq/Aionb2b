import json,sqlite3,os,urllib.request,threading,time
from datetime import datetime,timezone
from http.server import BaseHTTPRequestHandler,HTTPServer

DB_PATH=os.environ.get('AION_DB_PATH','/opt/aion/events.db')
try:
 DB=sqlite3.connect(DB_PATH,check_same_thread=False)
 DB.execute('create table if not exists events(id integer primary key,kind text,payload text,created_at text default current_timestamp)');DB.commit()
except Exception:
 DB=None

# ---------- GET /market/live — live_market.v1 ----------
# Contract: aion-hq/briefings/schema/live_market.v1.schema.json (additionalProperties:false)
MARKET_TTL_SECONDS=900
MARKET_STALE_AFTER_SECONDS=86400
MARKET_FETCH_TIMEOUT=5
MARKET_CACHE_DEFAULT='/opt/aion/market_cache.json'
MARKET_STATIC_DEFAULT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'market_static.json')
FX_CURRENCIES=('CNY','KRW','EUR','GBP','CAD','AUD','JPY')
FRANKFURTER_URL='https://api.frankfurter.dev/v2/rates?base=USD&quotes=CNY,KRW,EUR,GBP,CAD,AUD,JPY'
ER_API_URL='https://open.er-api.com/v6/latest/USD'

FX_SOURCE_FRANKFURTER={
 'name':'Frankfurter — central-bank reference rates (api.frankfurter.dev v2)',
 'url':FRANKFURTER_URL,
 'license':'API code MIT; data are public central-bank reference rates (frankfurter.dev/license)',
 'attribution_required':False,
}
FX_FALLBACK_ER_API={
 'name':'ExchangeRate-API Open Access',
 'url':ER_API_URL,
 'attribution_required':True,
 'attribution_html':'<a href="https://www.exchangerate-api.com">Rates By Exchange Rate API</a>',
}
FX_SOURCE_ER_API={
 'name':'ExchangeRate-API Open Access',
 'url':ER_API_URL,
 'license':'Open Access — free with attribution (exchangerate-api.com/terms)',
 'attribution_required':True,
}
FX_FALLBACK_FRANKFURTER={
 'name':FX_SOURCE_FRANKFURTER['name'],
 'url':FRANKFURTER_URL,
 'attribution_required':False,
}
ROW_FIELDS=('dest','hs','duty_rate','duty_stack','vat_rate','vat_label','mpf_rate','clearance_usd','schedule')
DEST_ENUM=('US','GB','DE','NL','CA','AU','KR','JP')
HS_ENUM=('8512.20','8531.80')

_market_lock=threading.Lock()
_market_mem={'record':None}

def reset_market_state():
 with _market_lock:
  _market_mem['record']=None

def _market_cache_path():
 return os.environ.get('MARKET_CACHE_PATH') or MARKET_CACHE_DEFAULT

def _market_static_path():
 return os.environ.get('MARKET_STATIC_PATH') or MARKET_STATIC_DEFAULT

def _iso_local(ts):
 return datetime.fromtimestamp(ts).astimezone().isoformat(timespec='seconds')

def _iso_utc(ts):
 return datetime.fromtimestamp(ts,timezone.utc).isoformat(timespec='seconds')

def _http_get_json(url,timeout=MARKET_FETCH_TIMEOUT):
 req=urllib.request.Request(url,headers={'Accept':'application/json','User-Agent':'aion-market-live/1.0 (+https://api.aionindustry.com)'})
 with urllib.request.urlopen(req,timeout=timeout) as resp:
  raw=resp.read(262144)
 return json.loads(raw.decode('utf-8'))

def _clean_rates(raw):
 rates={}
 if not isinstance(raw,dict): return rates
 for c in FX_CURRENCIES:
  v=raw.get(c)
  if isinstance(v,(int,float)) and not isinstance(v,bool) and v>0:
   rates[c]=float(v)
 return rates

def _missing(rates):
 return [c for c in FX_CURRENCIES if c not in rates]

def _date_only(v):
 if isinstance(v,str) and len(v)==10 and v[4]=='-' and v[7]=='-' and v[:4].isdigit() and v[5:7].isdigit() and v[8:].isdigit():
  return v
 return None

def fetch_fx_frankfurter(get_json=None):
 get_json=get_json or _http_get_json
 data=get_json(FRANKFURTER_URL)
 raw={}
 date=None
 if isinstance(data,list):
  # v2 shape: [{"date":"2026-12-24","base":"USD","quote":"CNY","rate":6.7}, ...]
  for row in data:
   if not isinstance(row,dict): continue
   if row.get('base') not in (None,'USD'): continue
   q=row.get('quote') or row.get('symbol')
   if q in FX_CURRENCIES: raw[q]=row.get('rate')
   d=_date_only(row.get('date'))
   if d: date=d
 elif isinstance(data,dict) and isinstance(data.get('rates'),dict):
  raw=data['rates'];date=_date_only(data.get('date'))
 rates=_clean_rates(raw)
 miss=_missing(rates)
 if miss: raise ValueError('frankfurter: missing/invalid rates '+','.join(miss))
 return {'provider':'frankfurter','rates':rates,'source_updated_at':(date+'T00:00:00+00:00') if date else None}

def fetch_fx_erapi(get_json=None):
 get_json=get_json or _http_get_json
 data=get_json(ER_API_URL)
 if not isinstance(data,dict): raise ValueError('er-api: response is not an object')
 if data.get('result') not in (None,'success'): raise ValueError('er-api: result=%r'%(data.get('result'),))
 if data.get('base_code') not in (None,'USD'): raise ValueError('er-api: base_code=%r'%(data.get('base_code'),))
 rates=_clean_rates(data.get('rates'))
 miss=_missing(rates)
 if miss: raise ValueError('er-api: missing/invalid rates '+','.join(miss))
 ts=data.get('time_last_update_unix')
 sup=_iso_utc(float(ts)) if isinstance(ts,(int,float)) and not isinstance(ts,bool) and ts>0 else None
 return {'provider':'er-api','rates':rates,'source_updated_at':sup}

def fetch_fx(get_json=None):
 get_json=get_json or _http_get_json
 errors=[]
 try:
  r=fetch_fx_frankfurter(get_json)
  r['source']=dict(FX_SOURCE_FRANKFURTER);r['fallback_source']=dict(FX_FALLBACK_ER_API)
  return r
 except Exception as e:
  errors.append('frankfurter: '+str(e))
 try:
  r=fetch_fx_erapi(get_json)
  r['source']=dict(FX_SOURCE_ER_API);r['fallback_source']=dict(FX_FALLBACK_FRANKFURTER)
  return r
 except Exception as e:
  errors.append('er-api: '+str(e))
 raise RuntimeError('fx fetch failed ('+'; '.join(errors)+')')

def _load_market_cache(path):
 try:
  with open(path,'r',encoding='utf-8') as f: rec=json.load(f)
 except Exception:
  return None
 if not isinstance(rec,dict): return None
 ts=rec.get('fetched_at_ts')
 if not isinstance(ts,(int,float)) or isinstance(ts,bool): return None
 rates=_clean_rates(rec.get('rates'))
 if _missing(rates): return None
 rec['rates']=rates
 if not isinstance(rec.get('source'),dict): return None
 if not isinstance(rec.get('fetched_at'),str): rec['fetched_at']=_iso_local(float(ts))
 return rec

def _save_market_cache(path,rec):
 try:
  d=os.path.dirname(path)
  if d: os.makedirs(d,exist_ok=True)
  tmp=path+'.tmp'
  with open(tmp,'w',encoding='utf-8') as f: json.dump(rec,f,ensure_ascii=False)
  os.replace(tmp,path)
 except Exception:
  pass  # cache write failure must never break /market/live

def load_market_static(path=None):
 """server/market_static.json -> schema-shaped tariffs block (confirmed rows only)."""
 p=path or _market_static_path()
 with open(p,'r',encoding='utf-8') as f: doc=json.load(f)
 t=doc.get('tariffs') if isinstance(doc,dict) else None
 if not isinstance(t,dict): raise ValueError('market_static.json: tariffs missing')
 for k in ('version','checked_at','refresh_policy'):
  if not isinstance(t.get(k),str) or not t.get(k): raise ValueError('market_static.json: tariffs.%s missing'%k)
 srcs=[]
 for s in t.get('sources') or []:
  if isinstance(s,dict) and s.get('name') and isinstance(s.get('url'),str) and s['url'].startswith('https://') and s.get('checked_at'):
   srcs.append({'name':s['name'],'url':s['url'],'checked_at':s['checked_at']})
 if not srcs: raise ValueError('market_static.json: tariffs.sources empty')
 rows=[]
 for r in t.get('rows') or []:
  if not isinstance(r,dict): continue
  if r.get('status') not in (None,'ok'): continue  # checking/unconfirmed rows are not emitted as numbers
  dr=r.get('duty_rate')
  if r.get('dest') not in DEST_ENUM or r.get('hs') not in HS_ENUM: continue
  if not isinstance(dr,(int,float)) or isinstance(dr,bool) or dr<0 or dr>1: continue
  row={}
  for k in ROW_FIELDS:
   if k in r: row[k]=r[k]
  rows.append(row)
 if not rows: raise ValueError('market_static.json: no confirmed duty rows')
 return {'version':t['version'],'checked_at':t['checked_at'],'refresh_policy':t['refresh_policy'],'sources':srcs,'rows':rows}

def build_market_payload(rec,status,now_ts,tariffs):
 fx={
  'base':'USD',
  'rates':{c:rec['rates'][c] for c in FX_CURRENCIES},
  'source':rec['source'],
  'fetched_at':rec['fetched_at'],
  'source_updated_at':rec.get('source_updated_at'),
  'ttl_seconds':MARKET_TTL_SECONDS,
 }
 if rec.get('fallback_source'): fx['fallback_source']=rec['fallback_source']
 return {
  'schema':'live_market.v1',
  'status':status,
  'as_of':_iso_local(now_ts),
  'fetched_at':rec['fetched_at'],
  'source_updated_at':rec.get('source_updated_at'),
  'next_refresh_at':_iso_local(rec['fetched_at_ts']+MARKET_TTL_SECONDS),
  'ttl_seconds':MARKET_TTL_SECONDS,
  'stale_after_seconds':MARKET_STALE_AFTER_SECONDS,
  'fx':fx,
  'tariffs':tariffs,
 }

def get_market_live(now_ts=None,get_json=None,cache_path=None,static_path=None):
 """Returns (http_status, payload). Never raises for FX failures; only a missing/broken static file raises."""
 now_ts=time.time() if now_ts is None else float(now_ts)
 cp=cache_path or _market_cache_path()
 tariffs=load_market_static(static_path)
 with _market_lock:
  rec=_market_mem['record']
  if rec is None:
   rec=_load_market_cache(cp)
   if rec is not None: _market_mem['record']=rec
  if rec is not None:
   age=now_ts-rec['fetched_at_ts']
   if age<MARKET_TTL_SECONDS:
    status='stale' if age>MARKET_STALE_AFTER_SECONDS else 'live'
    return 200,build_market_payload(rec,status,now_ts,tariffs)
  try:
   fx=fetch_fx(get_json)
  except Exception as e:
   if rec is not None:
    age=now_ts-rec['fetched_at_ts']
    status='stale' if age>MARKET_STALE_AFTER_SECONDS else 'cached'
    return 200,build_market_payload(rec,status,now_ts,tariffs)
   return 503,{'ok':False,'error':'fx unavailable: '+str(e)}
  new_rec={
   'schema':'live_market.cache.v1',
   'fetched_at':_iso_local(now_ts),
   'fetched_at_ts':now_ts,
   'source_updated_at':fx.get('source_updated_at'),
   'provider':fx.get('provider'),
   'rates':{c:fx['rates'][c] for c in FX_CURRENCIES},
   'source':fx['source'],
   'fallback_source':fx.get('fallback_source'),
   'ttl_seconds':MARKET_TTL_SECONDS,
  }
  _market_mem['record']=new_rec
  _save_market_cache(cp,new_rec)
  return 200,build_market_payload(new_rec,'live',now_ts,tariffs)

def start_market_warmer(interval=None):
 """Background warm thread: first fetch right away, then every TTL (900s). Never kills the app."""
 interval=MARKET_TTL_SECONDS if interval is None else interval
 def _run():
  while True:
   try: get_market_live()
   except Exception: pass
   time.sleep(interval)
 t=threading.Thread(target=_run,name='aion-market-warmer',daemon=True)
 t.start()
 return t

# ---------- Seller auth: factory accounts, 3 roles, security-first ----------
# Roles: owner(全部) / export(订单·询盘) / finance(付款·应收 只读)
# Passwords are stored only as PBKDF2-HMAC-SHA256 hashes with per-user salt;
# nobody (including AION) can read the original password.
# Sessions: random token returned once; only its SHA-256 hash is stored.
# Lockout: 5 failed logins -> locked 15 minutes. Every attempt is logged.
# Factory isolation: a session is bound to one factory; /auth/me reports it and
# the seller page refuses to open another factory's console with that token.
import hashlib, hmac, secrets
AUTH_ITERATIONS=600000
AUTH_MAX_FAIL=5
AUTH_LOCK_SECONDS=900
AUTH_SESSION_SECONDS=12*3600
AUTH_ROLES={
 'owner':['overview','buyers','inbox','quotes','orders','payments','logistics','insights','tools'],
 'export':['overview','buyers','inbox','quotes','orders','logistics','tools'],
 'finance':['overview','payments','insights'],
}
_auth_ready=False
def _auth_init():
 global _auth_ready
 if _auth_ready or DB is None: return _auth_ready
 try:
  DB.execute('PRAGMA journal_mode=WAL')
  DB.execute('create table if not exists users(username text primary key,factory text not null,role text not null,pw_hash text not null,salt text not null,iterations integer not null,failed integer not null default 0,locked_until real not null default 0,created_at text default current_timestamp)')
  DB.execute('create table if not exists sessions(token_hash text primary key,username text not null,factory text not null,role text not null,expires_at real not null,created_at text default current_timestamp)')
  DB.execute('create table if not exists login_log(id integer primary key,username text,factory text,ip text,ok integer,reason text,created_at text default current_timestamp)')
  DB.commit();_auth_ready=True
 except Exception:
  _auth_ready=False
 return _auth_ready
def _pw_hash(password,salt_hex,iterations):
 return hashlib.pbkdf2_hmac('sha256',password.encode('utf-8'),bytes.fromhex(salt_hex),iterations).hex()
def _auth_log(username,factory,ip,ok,reason):
 try:
  DB.execute('insert into login_log(username,factory,ip,ok,reason) values(?,?,?,?,?)',(username,factory,ip,1 if ok else 0,reason));DB.commit()
 except Exception: pass
def auth_login(username,password,ip):
 """Returns (http_status, payload). Generic errors; never reveals which part failed."""
 if DB is None or not _auth_init(): return 503,{'ok':False,'error':'auth unavailable'}
 username=str(username or '').strip()[:64];password=str(password or '')[:256]
 now=time.time()
 row=DB.execute('select factory,role,pw_hash,salt,iterations,failed,locked_until from users where username=?',(username,)).fetchone()
 if row is None:
  _pw_hash(password,'00'*16,AUTH_ITERATIONS)  # equalize timing
  _auth_log(username,None,ip,False,'unknown_user')
  return 401,{'ok':False,'error':'账号或密码不正确'}
 factory,role,pw_hash,salt,iterations,failed,locked_until=row
 if locked_until and locked_until>now:
  _auth_log(username,factory,ip,False,'locked')
  return 423,{'ok':False,'error':'登录失败次数过多，账号已临时锁定，请15分钟后再试','retry_after_seconds':int(locked_until-now)}
 if not hmac.compare_digest(_pw_hash(password,salt,iterations),pw_hash):
  failed=int(failed or 0)+1
  lock=now+AUTH_LOCK_SECONDS if failed>=AUTH_MAX_FAIL else 0
  DB.execute('update users set failed=?,locked_until=? where username=?',(0 if lock else failed,lock,username));DB.commit()
  _auth_log(username,factory,ip,False,'bad_password')
  if lock: return 423,{'ok':False,'error':'登录失败次数过多，账号已临时锁定，请15分钟后再试','retry_after_seconds':AUTH_LOCK_SECONDS}
  return 401,{'ok':False,'error':'账号或密码不正确'}
 DB.execute('update users set failed=0,locked_until=0 where username=?',(username,))
 token=secrets.token_urlsafe(32)
 token_hash=hashlib.sha256(token.encode()).hexdigest()
 DB.execute('delete from sessions where expires_at<?',(now,))
 DB.execute('insert into sessions(token_hash,username,factory,role,expires_at) values(?,?,?,?,?)',(token_hash,username,factory,role,now+AUTH_SESSION_SECONDS))
 DB.commit()
 _auth_log(username,factory,ip,True,'ok')
 return 200,{'ok':True,'token':token,'username':username,'factory':factory,'role':role,'tabs':AUTH_ROLES.get(role,[]),'expires_in_seconds':AUTH_SESSION_SECONDS}
def auth_session(token):
 """Returns session dict or None. Token itself is never stored."""
 if DB is None or not _auth_init() or not token: return None
 token_hash=hashlib.sha256(str(token).encode()).hexdigest()
 row=DB.execute('select username,factory,role,expires_at from sessions where token_hash=?',(token_hash,)).fetchone()
 if row is None: return None
 if row[3]<time.time():
  DB.execute('delete from sessions where token_hash=?',(token_hash,));DB.commit();return None
 return {'username':row[0],'factory':row[1],'role':row[2],'tabs':AUTH_ROLES.get(row[2],[])}
def auth_logout(token):
 if DB is None or not _auth_init() or not token: return False
 token_hash=hashlib.sha256(str(token).encode()).hexdigest()
 DB.execute('delete from sessions where token_hash=?',(token_hash,));DB.commit();return True
def auth_change_password(token,old_password,new_password,ip):
 sess=auth_session(token)
 if sess is None: return 401,{'ok':False,'error':'登录已过期，请重新登录'}
 new_password=str(new_password or '')
 if len(new_password)<10: return 400,{'ok':False,'error':'新密码至少10位'}
 row=DB.execute('select pw_hash,salt,iterations from users where username=?',(sess['username'],)).fetchone()
 if row is None or not hmac.compare_digest(_pw_hash(str(old_password or ''),row[1],row[2]),row[0]):
  _auth_log(sess['username'],sess['factory'],ip,False,'change_password_bad_old')
  return 401,{'ok':False,'error':'原密码不正确'}
 salt=secrets.token_hex(16)
 DB.execute('update users set pw_hash=?,salt=?,iterations=?,failed=0,locked_until=0 where username=?',(_pw_hash(new_password,salt,AUTH_ITERATIONS),salt,AUTH_ITERATIONS,sess['username']))
 DB.execute('delete from sessions where username=?',(sess['username'],))  # force re-login everywhere
 DB.commit()
 _auth_log(sess['username'],sess['factory'],ip,True,'change_password')
 return 200,{'ok':True,'message':'密码已修改，请重新登录'}

class H(BaseHTTPRequestHandler):
 def _j(self,o,s=200,extra=None):
  b=json.dumps(o).encode();self.send_response(s);self.send_header('Content-Type','application/json');self.send_header('Access-Control-Allow-Origin','*');self.send_header('Access-Control-Allow-Methods','GET,POST,OPTIONS');self.send_header('Access-Control-Allow-Headers','Content-Type,Authorization')
  for k,v in (extra or {}).items(): self.send_header(k,v)
  self.end_headers();self.wfile.write(b)
 def _bearer(self):
  a=self.headers.get('Authorization','')
  return a[7:].strip() if a.startswith('Bearer ') else ''
 def do_OPTIONS(self): self._j({})
 def do_GET(self):
  path=self.path.split('?')[0]
  if path=='/health': self._j({'ok':True,'service':'aion'})
  elif path=='/auth/me':
   sess=auth_session(self._bearer())
   if sess is None: self._j({'ok':False,'error':'登录已过期，请重新登录'},401)
   else: self._j({'ok':True,'username':sess['username'],'factory':sess['factory'],'role':sess['role'],'tabs':sess['tabs']})
  elif path=='/summary':
   if DB is None: self._j({'ok':False,'error':'db unavailable'},503);return
   r=DB.execute('select kind,count(*) from events group by kind').fetchall();self._j({'ok':True,'rows':r})
  elif path=='/market/live':
   try:
    code,payload=get_market_live()
   except Exception as e:
    code,payload=503,{'ok':False,'error':str(e)}
   self._j(payload,code,{'Cache-Control':'no-store'})
  else: self._j({'ok':False},404)
 def do_POST(self):
  path=self.path.split('?')[0]
  n=int(self.headers.get('Content-Length',0));body=self.rfile.read(min(n,8000)).decode('utf-8','ignore')

  if path in ('/auth/login','/auth/logout','/auth/change-password'):
   try: d=json.loads(body or '{}')
   except Exception: d={}
   ip=self.headers.get('X-Real-IP') or self.client_address[0]
   if path=='/auth/login':
    code,payload=auth_login(d.get('username'),d.get('password'),ip);self._j(payload,code,{'Cache-Control':'no-store'})
   elif path=='/auth/logout':
    auth_logout(self._bearer());self._j({'ok':True})
   else:
    code,payload=auth_change_password(self._bearer(),d.get('old_password'),d.get('new_password'),ip);self._j(payload,code,{'Cache-Control':'no-store'})
   return
  if path=='/chat':
   try:
    d=json.loads(body or '{}');q=str(d.get('question',''))[:1000];ctx=str(d.get('context',''))[:4000]
    key=os.environ.get('AI_API_KEY','')
    if not key: self._j({'ok':False,'error':'AI key not set'});return
    req=urllib.request.Request('https://api.deepseek.com/chat/completions',data=json.dumps({'model':'deepseek-chat','messages':[{'role':'system','content':'You are AION assistant. Answer only from context. If unknown, say you will ask the factory. Never invent price, certification, or delivery.'},{'role':'user','content':ctx+'\nQuestion: '+q}]}).encode(),headers={'Content-Type':'application/json','Authorization':'Bearer '+key})
    r=json.load(urllib.request.urlopen(req,timeout=30));self._j({'ok':True,'answer':r['choices'][0]['message']['content']})
   except Exception as e: self._j({'ok':False,'error':str(e)})
   return
  kind=path.strip('/')
  if kind in ('insight','inquiry','seller-input'):
   if DB is None: self._j({'ok':False,'error':'db unavailable'},503);return
   DB.execute('insert into events(kind,payload) values(?,?)',(kind,body));DB.commit();self._j({'ok':True})
  else: self._j({'ok':False},404)

if __name__=='__main__':
 start_market_warmer()
 HTTPServer(('0.0.0.0',8080),H).serve_forever()
