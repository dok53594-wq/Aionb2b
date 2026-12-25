"""WORLD008: explicit sentence attribution candidates, not semantic truth or admission.
Offline only. Caller supplies permitted snapshots and optional exact claim bindings.
"""
import re
from dataclasses import dataclass
from world_extract import extract, uri_ok, URL, REFERENCE, SOURCE, TOKEN
from world_origin import Record, discover, utc

# Only these explicit syntactic forms can produce attribution candidates.
TOK = r'(?:https?://[^\s<>\[\]"\'“”]+|\[[0-9]+\])'
MULTI = rf'{TOK}(?:[ \t]+(?:and|및|와|과)[ \t]+{TOK})*'
PREFIX = re.compile(rf'^(?:According to|출처)[ \t]+(?P<src>{MULTI}),[ \t]+(?P<body>.+)$',re.I)
POST = re.compile(rf'^(?P<body>.+?)[ \t]+(?:according to)[ \t]+(?P<src>{MULTI})[.!?]?$' ,re.I)
OPINION = re.compile(r'^(?:In my opinion|In our opinion|I think|We think|I believe|We believe|필자의 의견|제 생각에는|우리의 견해)(?:\b|[,: \t])',re.I)
TRAILING = re.compile(r'(?:\s*\[[0-9]+\])+\s*[.!?]?\s*$')
QUOTES = {'"':'"','“':'”','‘':'’'}
# Scope breakers: conservative refusal, not complete discourse parsing.
MIXED = re.compile(r'\b(?:but|however|whereas|although|except|unlike|instead|not according to|according to|in my opinion|we think|i think)\b|그러나|하지만|반면|필자의 의견|제 생각에는',re.I)
ABBREV = re.compile(r'(?:\b(?:Mr|Mrs|Ms|Dr|Prof|vs|etc|e\.g|i\.e)|\b[A-Z])\.$')

@dataclass(frozen=True)
class Binding:
    record_id: str
    start: int
    end: int
    claim_id: str


def _span(txt,a,b):
    return {'start':a,'end':b,'text':txt[a:b], 'line':len(re.findall(r'\r\n|[\r\n\v\f\x1c\x1d\x1e\x85\u2028\u2029]',txt[:a]))+1,
            'byte_start':len(txt[:a].encode('utf-8')), 'byte_end':len(txt[:b].encode('utf-8'))}


def _sentences(line,base):
    # Line-bounded; preserve punctuation in explicit URLs, decimal values, quotes.
    # URL final punctuation is ambiguous and is not stripped for URI resolution.
    blocked=set()
    for m in re.finditer(URL,line):
        blocked.update(range(m.start(),m.end()))
    start=0; quote=None
    for i,c in enumerate(line):
        if i in blocked: continue
        if quote:
            if c==quote: quote=None
            continue
        if c in QUOTES: quote=QUOTES[c]; continue
        if c in '.!?。！？' and (i+1==len(line) or line[i+1].isspace()):
            if c=='.' and ABBREV.search(line[:i+1]): continue
            yield base+start,base+i+1
            start=i+1
    if start<len(line): yield base+start,base+len(line)


def _trim(txt,a,b):
    while a<b and txt[a].isspace(): a+=1
    while b>a and txt[b-1].isspace(): b-=1
    return a,b


def _quote_state(body):
    q=None; seen=False
    for ch in body:
        if q:
            if ch==q:q=None
        elif ch in QUOTES:q=QUOTES[ch];seen=True
        elif ch in ('”','’'):return 'UNBALANCED'
    if q:return 'UNBALANCED'
    if not seen:return 'NONE'
    clean=body.strip().rstrip('.!?。！？').rstrip()
    if clean and clean[0] in QUOTES and clean[-1]==QUOTES[clean[0]] and clean.count(clean[0])==(2 if clean[0]=='"' else 1): return 'WHOLE'
    return 'MIXED'


def extract_claims(snapshot):
    parent=extract(snapshot)  # reuse actual 007 validation, metadata and digest
    txt=snapshot.raw.decode('utf-8'); refs={}; rows=[]; offset=0
    lo,hi=snapshot.claim_lines; hlo,hhi=snapshot.header_lines
    for n,raw in enumerate(txt.splitlines(keepends=True),1):
        line=raw.rstrip('\r\n\v\f\x1c\x1d\x1e\x85\u2028\u2029'); start=offset; offset+=len(raw)
        if not lo<=n<=hi and not hlo<=n<=hhi:
            m=REFERENCE.fullmatch(line)
            if m and uri_ok(m.group(2)):refs.setdefault(m.group(1),[]).append(_span(txt,start+m.start(2),start+m.end(2)))
        if lo<=n<=hi: rows.append((line,start))
    result=[]
    for line,base in rows:
        # Standalone source labels have no automatic sentence scope. Never fan out.
        if SOURCE.fullmatch(line.strip()):
            a,b=_trim(txt,base,base+len(line));result.append({'span':_span(txt,a,b),'kind':'UNSCOPED_SOURCE_LABEL','claim_span':None,'sources':[]});continue
        if REFERENCE.fullmatch(line.strip()):continue
        for a,b in _sentences(line,base):
            a,b=_trim(txt,a,b)
            if a==b:continue
            val=txt[a:b]; m=PREFIX.fullmatch(val) or POST.fullmatch(val)
            entry={'span':_span(txt,a,b),'claim_span':_span(txt,a,b),'kind':'UNATTRIBUTED','sources':[]}
            if OPINION.match(val):entry['kind']='AUTHOR_OPINION_MARKER'
            elif m:
                body=m.group('body'); q=_quote_state(body)
                # Scope not asserted when nested attribution, mixed quotes or discourse breaks.
                if (q in ('UNBALANCED','MIXED') or MIXED.search(body) or OPINION.match(body)
                        or TRAILING.search(body) or ';' in body or re.search(r'\b(?:not|never)\s*[,;:]?\s*$',body,re.I)):
                    entry['kind']='AMBIGUOUS_SCOPE'
                else:
                    entry['kind']='DIRECT_QUOTE_CANDIDATE' if q=='WHOLE' else 'REPORTED_CLAIM_CANDIDATE'
                    entry['claim_span']=_span(txt,a+m.start('body'),a+m.end('body'))
                    for token in re.finditer(TOK,m.group('src')):
                        v=token.group(); p=a+m.start('src')+token.start(); defs=refs.get(v,[]) if v.startswith('[') else []
                        targets={d['text'] for d in defs} if v.startswith('[') else ({v} if uri_ok(v) else set())
                        entry['sources'].append({'mention':_span(txt,p,p+len(v)),'definitions':defs,'target_uri':next(iter(targets)) if len(targets)==1 else None,'status':'EXPLICIT_CANDIDATE' if len(targets)==1 else 'AMBIGUOUS_REFERENCE' if targets else 'UNRESOLVED_REFERENCE'})
            elif TRAILING.search(val) or _quote_state(val)!='NONE' or re.search(r'\baccording to\b|출처',val,re.I):entry['kind']='AMBIGUOUS_SCOPE'
            result.append(entry)
    return {'record_id':snapshot.record_id,'sha256_exact_utf8_bytes':parent['sha256_exact_utf8_bytes'],'metadata':parent['metadata'],'metadata_spans':parent['metadata_spans'],'metadata_conflicts':parent['metadata_conflicts'],'segments':result,'authenticated':False,'independence_verified':False}


def analyze_claims(snapshots,cutoff,bindings=()):
    """Only explicit caller-bound *exact segment spans* may reach existing graph.
    No automatic cross-document semantic identity. Never use a later-observed target.
    """
    limit=utc(cutoff); visible={}; excluded=[]; seen=set()
    for s in snapshots:
        if s.record_id in seen:raise ValueError('duplicate snapshot ID')
        seen.add(s.record_id)
        if utc(s.observed_at)>limit:excluded.append(s.record_id);continue
        visible[s.record_id]=(s,extract_claims(s))
    bound={}; used=set()
    for b in bindings:
        key=(b.record_id,b.start,b.end)
        if key in used:raise ValueError('duplicate binding')
        used.add(key)
        if not isinstance(b.claim_id,str) or not b.claim_id.strip() or type(b.start) is not int or type(b.end) is not int:raise ValueError('invalid binding')
        if b.record_id not in visible:raise ValueError('binding not visible')
        s,e=visible[b.record_id]
        seg=[x for x in e['segments'] if (x['span']['start'],x['span']['end'])==(b.start,b.end)]
        if len(seg)!=1 or seg[0]['kind'] in ('UNSCOPED_SOURCE_LABEL','AMBIGUOUS_SCOPE','AUTHOR_OPINION_MARKER'):raise ValueError('not a bindable exact claim segment')
        rid=f'{len(b.record_id)}:{b.record_id}:{b.start}:{b.end}'
        bound[rid]=(b,s,e,seg[0]);seg[0]['declared_claim_id']=b.claim_id
    idx={}
    for rid,(b,s,e,seg) in bound.items():idx.setdefault((b.claim_id,s.uri),[]).append(rid)
    records=[]
    for rid,(b,s,e,seg) in sorted(bound.items()):
        upstream=set()
        for source in seg['sources']:
            uri=source['target_uri']; candidates=sorted(x for x in idx.get((b.claim_id,uri),[]) if utc(bound[x][1].observed_at)<=utc(s.observed_at)) if uri else []
            source['candidate_record_ids']=candidates
            if len(candidates)==1 and candidates[0]!=rid and bound[candidates[0]][1].record_id!=s.record_id:
                upstream.add(candidates[0]);source['resolution']='UNIQUE_DECLARED_TARGET_CANDIDATE'
            else:source['resolution']='AMBIGUOUS_TARGET' if len(candidates)>1 else 'SELF_REFERENCE' if candidates else 'NO_MATCHING_VISIBLE_TARGET'
        m=e['metadata'];records.append(Record(rid,b.claim_id,s.observed_at,s.publisher,m.get('issuer',''),m.get('document_id',''),m.get('version',''),e['sha256_exact_utf8_bytes'],tuple(sorted(upstream))))
    return {'extractions':[e for s,e in (visible[k] for k in sorted(visible))],'graph':discover(records,cutoff),'excluded_after_cutoff':sorted(excluded),'unbound_segments':sum(len(e['segments']) for s,e in visible.values())-len(bound),'authenticated':False,'independence_verified':False,'admitted_signals':0}
