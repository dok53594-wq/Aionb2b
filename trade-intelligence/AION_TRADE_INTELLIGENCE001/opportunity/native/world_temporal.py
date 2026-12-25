"""WORLD010: observed version differences and interval chronology of permitted snapshots.
No network, authentication, inferred release time, causal edges or execution authority.
"""
from dataclasses import dataclass
from collections import defaultdict
from itertools import combinations
from difflib import SequenceMatcher
from hashlib import sha256
from world_origin import utc
from world_claim import _span
from world_lineage import discover_lineage

@dataclass(frozen=True)
class ObservationBounds:
    record_id: str
    earliest: str
    latest: str
    clock_domain: str  # declared comparable UTC reference, never authenticated here


def _iso(t):
    return t.isoformat().replace('+00:00','Z')


def _order(a,b):
    """Conditional interval arithmetic only; no order across unknown clock domains."""
    if a is None or b is None or a[2]!=b[2]:
        return {'order':'UNKNOWN_CLOCK_OR_BOUNDS','b_minus_a_seconds':None}
    low=(b[0]-a[1]).total_seconds(); high=(b[1]-a[0]).total_seconds()
    order='A_BEFORE_B' if low>0 else 'B_BEFORE_A' if high<0 else 'TIE' if low==high==0 else 'OVERLAP_OR_TOUCH'
    return {'order':order,'b_minus_a_seconds':[low,high]}


def _first_observed(rs,byid):
    """Minimum of independently variable declared intervals; conditional, not release time."""
    rs=sorted(rs); times=[byid.get(r) for r in rs]
    if not times or not all(v is not None for v in times) or len({v[2] for v in times})!=1:
        return {'first_observed_bounds':None,'possible_first_observed_record_ids':None}
    lower=min(v[0] for v in times); upper=min(v[1] for v in times)
    return {'first_observed_bounds':[_iso(lower),_iso(upper)],
            'possible_first_observed_record_ids':[r for r in rs if byid[r][0]<=upper]}


def _scope_lines(s,txt):
    lines=txt.splitlines(keepends=True)
    lo,hi=s.claim_lines
    base=sum(map(len,lines[:lo-1])); vals=lines[lo-1:hi]; offsets=[base]
    for line in vals: offsets.append(offsets[-1]+len(line))
    return vals,offsets


def _diff(s1,s2,max_lines,max_cells):
    """Exact, line-level edit candidates within caller-selected claim regions."""
    t1,t2=s1.raw.decode('utf-8'),s2.raw.decode('utf-8')
    a,ao=_scope_lines(s1,t1); b,bo=_scope_lines(s2,t2)
    if len(a)>max_lines or len(b)>max_lines or len(a)*len(b)>max_cells:
        raise ValueError('version diff budget exceeded')
    ops=[]
    for op,i,j,k,l in SequenceMatcher(None,a,b,autojunk=False).get_opcodes():
        if op=='equal': continue
        ops.append({'operation':{'insert':'ADDED_IN_B','delete':'ABSENT_IN_B','replace':'REPLACED_BLOCK'}[op],
                    'a_span':_span(t1,ao[i],ao[j]),'b_span':_span(t2,bo[k],bo[l])})
    return ops


def temporal_lineage(snapshots,cutoff,bounds=(),bindings=(),*,max_version_pairs=300,max_diff_lines=500,max_diff_cells=100000,**lineage_options):
    """Reuse WORLD009 and compare observed snapshot versions, not actual revisions.
    Bounds and common clock labels are external declarations. Unknown intervals do
    not imply zero error. Declared bounds crossing cutoff are excluded before decode.
    Do not treat lexical clue groups as independent events or causal paths.
    """
    for name,v,hi in [('max_version_pairs',max_version_pairs,5000),('max_diff_lines',max_diff_lines,2000),('max_diff_cells',max_diff_cells,1000000)]:
        if type(v) is not int or not 1<=v<=hi: raise ValueError('invalid '+name)
    limit=utc(cutoff); ss=list(snapshots); ids={}; nominal={}
    for s in ss:
        if not isinstance(s.record_id,str) or not s.record_id.strip() or s.record_id in ids: raise ValueError('invalid or duplicate snapshot ID')
        ids[s.record_id]=s; nominal[s.record_id]=utc(s.observed_at)
    byid={}
    for b in bounds:
        if b.record_id not in ids or b.record_id in byid: raise ValueError('unknown or duplicate observation bounds')
        if not isinstance(b.clock_domain,str) or not b.clock_domain.strip(): raise ValueError('missing declared clock domain')
        a,z=utc(b.earliest),utc(b.latest)
        if not a<=nominal[b.record_id]<=z: raise ValueError('invalid bounds or nominal outside bounds')
        byid[b.record_id]=(a,z,b.clock_domain)
    visible={}; excluded=[]
    for rid in sorted(ids):
        v=byid.get(rid)
        if nominal[rid]>limit or (v and v[1]>limit):
            excluded.append({'record_id':rid,'reason':'DECLARED_OBSERVATION_AFTER_CUTOFF' if nominal[rid]>limit else 'OBSERVATION_INTERVAL_STRADDLES_CUTOFF'})
        else: visible[rid]=ids[rid]
    parent=discover_lineage(list(visible.values()),cutoff,bindings,**lineage_options)
    meta={e['record_id']:e for e in parent['explicit_analysis']['extractions']}
    # Same declared publisher, issuer, document ID, legacy claim scope; URI may change by version.
    lanes=defaultdict(list); unresolved=[]
    for rid in sorted(visible):
        s=visible[rid]; e=meta[rid]; m=e['metadata']
        if any(k in e['metadata_conflicts'] for k in ('issuer','document_id','version')) or not all(m.get(k) for k in ('issuer','document_id','version')):
            unresolved.append(rid); continue
        lanes[(s.publisher,m['issuer'],m['document_id'],s.claim_id)].append(rid)
    versions=[]; variants=[]; comparisons=0
    for lane,rs in sorted(lanes.items()):
        version_groups=defaultdict(lambda:defaultdict(list))
        for rid in rs:
            e=meta[rid]
            version_groups[e['metadata']['version']][e['sha256_exact_utf8_bytes']].append(rid)
        for version,hashes in sorted(version_groups.items()):
            for exact_hash,members in sorted(hashes.items()):
                variants.append({'lane':list(lane),'declared_version':version,'sha256_exact_utf8_bytes':exact_hash,
                                 'record_ids':sorted(members),'declared_version_digest_conflict':len(hashes)>1,
                                 **_first_observed(members,byid),'scope':'MATCHED_VISIBLE_RECORDS_ONLY',
                                 'first_publication_time':None,'authenticated':False})
        for a,b in combinations(rs,2):
            comparisons+=1
            if comparisons>max_version_pairs:raise ValueError('version pair budget exceeded')
            sa,sb=visible[a],visible[b]; ma,mb=meta[a],meta[b]
            v1,v2=ma['metadata']['version'],mb['metadata']['version']; h1,h2=ma['sha256_exact_utf8_bytes'],mb['sha256_exact_utf8_bytes']
            timing=_order(byid.get(a),byid.get(b)); conflict=v1==v2 and h1!=h2
            # Compare in stable record-ID order, never infer actual revision sequence.
            # For same-version conflicts, retain both; no winner chosen.
            if v1==v2:
                status='SAME_DECLARED_VERSION_DIGEST_CONFLICT' if conflict else 'SAME_DECLARED_VERSION_SAME_BYTES'
                changes=None
            else:
                status='DECLARED_VERSION_COMPARISON_ONLY'
                changes=_diff(sa,sb,max_diff_lines,max_diff_cells)
            versions.append({'a':a,'b':b,'lane':list(lane),'a_version':v1,'b_version':v2,'a_sha256':h1,'b_sha256':h2,
                'status':status,'scope':'CALLER_SELECTED_CLAIM_LINES_NOT_AUTHENTICATED_COMPARABLE',
                'a_claim_lines':list(sa.claim_lines),'b_claim_lines':list(sb.claim_lines),'observed_timing':timing,
                'changes_a_to_b':changes,'actual_revision_order':'UNKNOWN','first_publication_time':None,'authenticated':False})
    # Link exact lexical clues from parent with interval chronology. Keep evidence types separate.
    evidence=defaultdict(set); pairs=[]
    for p in parent['lexical_pairs']:
        a,b=p['a'],p['b']; timing=_order(byid.get(a),byid.get(b))
        pairs.append({'a':a,'b':b,'observed_timing':timing,'clue_count':len(p['clues']),
                      'transmission_direction':'UNKNOWN','causal_relation_verified':False})
        for c in p['clues']:
            evidence[(c['kind'],c['fingerprint_sha256'])].update((a,b))
    groups=[]
    for (kind,digest),rs in sorted(evidence.items()):
        rs=sorted(rs)
        groups.append({'kind':kind,'fingerprint_sha256':digest,'visible_matching_record_ids':rs,
                       **_first_observed(rs,byid),
                       'scope':'MATCHED_VISIBLE_RECORDS_ONLY','first_publication_time':None,'origin_verified':False})
    return {'parent_analysis':parent,'excluded':excluded,'visible_record_ids':sorted(visible),
            'missing_observation_bounds':sorted(set(visible)-set(byid)), 'unresolved_version_identity':unresolved,
            'version_comparisons':versions,'observed_version_variants':variants,'lexical_observation_pairs':pairs,'lexical_first_observed_candidates':groups,
            'parent_nominal_chronology_only':True,'declared_clock_only':True,'authenticated':False,'causal_relation_verified':False,'independence_verified':False,'admitted_signals':0}
