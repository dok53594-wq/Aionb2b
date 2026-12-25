"""WORLD007: conservative explicit attribution extraction, offline only.
Inputs must be caller-authorized UTF-8 text snapshots and claim/header line scopes.
No fetching, NLP model, trust scoring, or authentication. All edges are candidates.
"""
from dataclasses import dataclass
from hashlib import sha256
from urllib.parse import urlsplit
import re
from world_origin import Record, discover, utc

@dataclass(frozen=True)
class Snapshot:
    record_id: str
    claim_id: str
    publisher: str
    uri: str
    observed_at: str
    raw: bytes
    claim_lines: tuple  # inclusive 1-based line range supplied by caller
    header_lines: tuple = (0, 0)  # optional explicitly selected metadata block

URL = r'https?://[^\s<>\[\]"\']+'
TOKEN = rf'(?:{URL}|\[[0-9]+\])'
SOURCE = re.compile(rf'^(?:Source|Original source|출처|원문 출처):[ \t]*({TOKEN})[ \t]*$', re.I)
ACCORDING = re.compile(rf'^(?:According to)[ \t]+({TOKEN}),[ \t]+\S.*$', re.I)
REFERENCE = re.compile(rf'^Reference[ \t]+(\[[0-9]+\]):[ \t]*({URL})[ \t]*$', re.I)
HEADER = re.compile(r'^(Issuer|Document ID|Version|발행기관|문서번호|버전):[ \t]*(\S(?:.*\S)?)[ \t]*$', re.I)
KEY = {'issuer':'issuer','document id':'document_id','version':'version','발행기관':'issuer','문서번호':'document_id','버전':'version'}

def uri_ok(v):
    if not isinstance(v,str) or not re.fullmatch(URL,v) or v.endswith(('.',',',';',')')): return False
    try:
        u=urlsplit(v)
        return u.scheme in ('http','https') and bool(u.hostname) and u.username is None and u.password is None and not any(ord(c)<33 for c in v) and not u.fragment and (u.port is None or 0<u.port<=65535)
    except ValueError:
        return False

def extract(snapshot):
    if not isinstance(snapshot.raw,bytes): raise ValueError('exact UTF-8 bytes required')
    if not uri_ok(snapshot.uri): raise ValueError('invalid declared snapshot URI')
    utc(snapshot.observed_at)
    if not all(isinstance(v,str) and v.strip() for v in (snapshot.record_id,snapshot.claim_id,snapshot.publisher)): raise ValueError('missing identity')
    txt=snapshot.raw.decode('utf-8',errors='strict')
    lines=txt.splitlines(keepends=True)
    def scope(bounds,optional=False):
        if optional and bounds==(0,0): return set()
        if len(bounds)!=2 or any(type(n) is not int for n in bounds) or not 1<=bounds[0]<=bounds[1]<=len(lines): raise ValueError('invalid line scope')
        return set(range(bounds[0],bounds[1]+1))
    claim,head=scope(snapshot.claim_lines),scope(snapshot.header_lines,True)
    if claim & head: raise ValueError('claim/header overlap')
    offset=0; refs={}; fields={}; mentions=[]
    def span(m,g,n,base):
        a,b=m.span(g); return {'line':n,'start':base+a,'end':base+b,'text':m.group(g)}
    for n,rawline in enumerate(lines,1):
        line=rawline.rstrip('\r\n')
        if n in head:
            m=HEADER.fullmatch(line)
            if m: fields.setdefault(KEY[m.group(1).casefold()],[]).append(span(m,2,n,offset))
        if n not in claim and n not in head:
            m=REFERENCE.fullmatch(line)
            if m and uri_ok(m.group(2)): refs.setdefault(m.group(1),[]).append(span(m,2,n,offset))
        if n in claim:
            m=SOURCE.fullmatch(line) or ACCORDING.fullmatch(line)
            if m: mentions.append(span(m,1,n,offset))
        offset+=len(rawline)
    metadata={}; conflicts=[]
    for k,items in sorted(fields.items()):
        vals={i['text'] for i in items}
        if len(vals)==1: metadata[k]=next(iter(vals))
        else: conflicts.append(k)
    evidence=[]
    for m in mentions:
        token=m['text']; definitions=refs.get(token,[]) if token.startswith('[') else []
        urls={x['text'] for x in definitions}
        if token.startswith('['):
            target=next(iter(urls)) if len(urls)==1 else None
            status='EXPLICIT_REFERENCE_CANDIDATE' if target else ('AMBIGUOUS_REFERENCE' if urls else 'MISSING_REFERENCE')
        else:
            target=token if uri_ok(token) else None
            status='EXPLICIT_URI_CANDIDATE' if target else 'INVALID_URI'
        evidence.append({'mention':m,'reference_definitions':definitions,'target_uri':target,'status':status})
    return {'record_id':snapshot.record_id,'claim_id':snapshot.claim_id,'uri':snapshot.uri,
            'sha256_exact_utf8_bytes':sha256(snapshot.raw).hexdigest(),'metadata':metadata,'metadata_spans':fields,
            'metadata_conflicts':conflicts,'attributions':evidence,'authenticated':False,'independence_verified':False}

def analyze(snapshots, cutoff):
    """Extract only visible snapshots; exact URI + same claim + unique target only.
    Unresolved targets stay explicit. No inferred link from generic hyperlinks.
    """
    limit=utc(cutoff); seen=set(); visible={}; excluded=[]
    for s in snapshots:
        if s.record_id in seen: raise ValueError('duplicate snapshot ID')
        seen.add(s.record_id)
        if utc(s.observed_at)>limit: excluded.append(s.record_id); continue
        visible[s.record_id]=(s,extract(s))
    index={}
    for rid,(s,e) in visible.items(): index.setdefault((s.claim_id,s.uri),[]).append(rid)
    records=[]; result=[]
    for rid,(s,e) in sorted(visible.items()):
        upstream=set()
        for a in e['attributions']:
            if a['target_uri'] is None: a['resolution']=a['status']; continue
            candidates=sorted(index.get((s.claim_id,a['target_uri']),[]))
            a['candidate_record_ids']=candidates
            if len(candidates)==1 and candidates[0]!=rid:
                a['resolution']='UNIQUE_DECLARED_TARGET_CANDIDATE'; upstream.add(candidates[0])
            elif candidates==[rid]: a['resolution']='SELF_REFERENCE'
            else: a['resolution']='AMBIGUOUS_TARGET' if candidates else 'NO_VISIBLE_SAME_CLAIM_TARGET'
        m=e['metadata']; records.append(Record(rid,s.claim_id,s.observed_at,s.publisher,m.get('issuer',''),m.get('document_id',''),m.get('version',''),e['sha256_exact_utf8_bytes'],tuple(sorted(upstream))))
        result.append(e)
    graph=discover(records,cutoff)
    graph['excluded_after_cutoff']=sorted(excluded)
    return {'extractions':result,'graph':graph,'authenticated':False,'admitted_signals':0,'independence_verified':False}
