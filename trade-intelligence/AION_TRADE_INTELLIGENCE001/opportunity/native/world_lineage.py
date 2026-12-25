"""WORLD009: bounded lexical overlap candidates, no provenance authentication.
Only permitted UTF-8 snapshots supplied by caller. No IO, retrieval, inference,
causal direction, identity resolution or independence decisions.
"""
import re
import unicodedata
from collections import defaultdict
from hashlib import sha256
from itertools import combinations
import json
from world_claim import analyze_claims, _span
from world_origin import utc
from world_extract import URL

# Keep lexical order, numbers and negations; do not stem or remove stopwords.
# Break at URI / reference markers, never concatenate across them.
LEX = re.compile(rf'(?P<skip>{URL}|\[[0-9]+\])|(?P<word>[^\W_]+)', re.UNICODE)
QUOTE = re.compile(r'“([^“”\r\n]+)”|"([^"“”\r\n]+)"')

def chunks(text, start, end):
    row=[]
    for m in LEX.finditer(text,start,end):
        if m.lastgroup=='skip':
            if row: yield row; row=[]
        else:
            norm=unicodedata.normalize('NFKC',m.group()).casefold()
            row.append((norm,m.start(),m.end()))
    if row: yield row

def key(tokens): return tuple(t[0] for t in tokens)
def digest(k):
    # unambiguous serialization; not exact-document digest
    return sha256(json.dumps(k,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

def discover_lineage(snapshots,cutoff,bindings=(),*,phrase_tokens=6,max_phrase_documents=2,max_documents=60,max_tokens=20000,max_hits=30000):
    """Return lexical evidence and separate existing explicit graph.
    Frequencies are distinct visible record IDs in this batch, not global rarity.
    Quotes and full-span matches may occur in many documents; no inferred edges.
    Limits raise rather than silently truncating or claiming completeness.
    """
    for n,v,lo,hi in [('phrase_tokens',phrase_tokens,3,20),('max_phrase_documents',max_phrase_documents,2,60),('max_documents',max_documents,1,100),('max_tokens',max_tokens,1,100000),('max_hits',max_hits,1,100000)]:
        if type(v) is not int or not lo<=v<=hi: raise ValueError('invalid '+n)
    snapshots=list(snapshots)
    if len(snapshots)>max_documents: raise ValueError('document budget exceeded')
    limit=utc(cutoff)
    # Exclude before any decoding by parent; bound total visible bytes before parsing.
    if sum(len(s.raw) for s in snapshots if utc(s.observed_at)<=limit)>max_tokens*100:
        raise ValueError('visible byte budget exceeded')
    parent=analyze_claims(snapshots,cutoff,bindings)
    visible={s.record_id:s for s in snapshots if utc(s.observed_at)<=limit}
    texts={rid:s.raw.decode('utf-8') for rid,s in visible.items()}
    index=defaultdict(list); count=0
    # occurrence = (record id, parent segment start, lexical evidence start/end, kind)
    def add(kind,ts,rid,seg):
        if len(ts)>=phrase_tokens:
            index[(kind,key(ts))].append((rid,seg['span']['start'],ts[0][1],ts[-1][2],seg['kind']))
    for e in parent['extractions']:
        rid=e['record_id']; txt=texts[rid]
        for seg in e['segments']:
            if seg['kind'] in ('AUTHOR_OPINION_MARKER','UNSCOPED_SOURCE_LABEL'):continue
            p=seg['claim_span']
            if not p:continue
            a,b=p['start'],p['end']; cs=list(chunks(txt,a,b))
            count+=sum(map(len,cs))
            if count>max_tokens:raise ValueError('lexical token budget exceeded')
            if len(cs)==1: add('NORMALIZED_SPAN_MATCH',cs[0],rid,seg)
            for ts in cs:
                for i in range(len(ts)-phrase_tokens+1):add('BATCH_RARE_PHRASE',ts[i:i+phrase_tokens],rid,seg)
            # Match balanced simple quote delimiters only; nested/malformed quote syntax unsupported.
            # If delimiters in a segment are unbalanced, suppress quote classification.
            val=txt[a:b]
            if val.count('"')%2 or val.count('“')!=val.count('”'):continue
            for m in QUOTE.finditer(txt,a,b):
                q1,q2=m.span(1 if m.group(1) is not None else 2)
                qt=list(chunks(txt,q1,q2))
                if len(qt)==1:add('NORMALIZED_QUOTE_MATCH',qt[0],rid,seg)
    pairs=defaultdict(list); hits=0; suppressed=0
    for (kind,k),occs in sorted(index.items()):
        bydoc=defaultdict(set)
        for o in occs:bydoc[o[0]].add(o)
        df=len(bydoc)
        if df<2:continue
        if kind=='BATCH_RARE_PHRASE' and df>max_phrase_documents:
            suppressed+=1;continue
        for a,b in combinations(sorted(bydoc),2):
            for x in sorted(bydoc[a]):
                for y in sorted(bydoc[b]):
                    hits+=1
                    if hits>max_hits:raise ValueError('candidate hit budget exceeded')
                    pairs[(a,b)].append({'kind':kind,'fingerprint_sha256':digest(k),'token_count':len(k),'visible_document_frequency':df,
                        'a_segment_start':x[1],'b_segment_start':y[1], 'a_kind':x[4],'b_kind':y[4],
                        'a_span':_span(texts[a],x[2],x[3]),'b_span':_span(texts[b],y[2],y[3])})
    out=[]
    for (a,b), clues in sorted(pairs.items()):
        t1,t2=utc(visible[a].observed_at),utc(visible[b].observed_at)
        out.append({'a':a,'b':b,'status':'LEXICAL_LINEAGE_CANDIDATE_ONLY','clues':clues,
            'same_declared_publisher':visible[a].publisher==visible[b].publisher,
            'observation_order':'A_BEFORE_B' if t1<t2 else 'B_BEFORE_A' if t2<t1 else 'TIE',
            'b_minus_a_observation_seconds':(t2-t1).total_seconds(),
            'transmission_direction':'UNKNOWN','common_origin_verified':False,'claim_equivalence_verified':False,'independence_verified':False})
    return {'explicit_analysis':parent,'lexical_pairs':out,'visible_document_count':len(visible),'lexical_tokens':count,
        'suppressed_common_phrase_keys':suppressed,'candidate_hit_count':hits,'phrase_tokens':phrase_tokens,'max_phrase_documents':max_phrase_documents,
        'authenticated':False,'independence_verified':False,'admitted_signals':0}
