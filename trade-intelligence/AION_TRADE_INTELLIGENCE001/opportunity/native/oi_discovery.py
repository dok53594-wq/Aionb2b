"""OI010 economic route discovery on supplied event metadata; no predictor or trading.
Uses explicit research route catalogue, not learned causal graph. All inputs declared.
No I/O except caller loading catalogue. Fixed comparisons delegate to OI008/OI007.
"""
from dataclasses import dataclass
from typing import Optional, Tuple
from fractions import Fraction as F
from hashlib import sha256
import json
from oi_economic_bridge import information_value, identifier, need
from oi_capital_collision import _exact

@dataclass(frozen=True)
class Interval:
    low: F
    high: F
    clock: str
    unit: str

@dataclass(frozen=True)
class Event:
    event_id: str  # declared root event, not document count
    source_kind: str
    version_digest: str
    record_id: str
    receipt: Optional[Interval] = None

@dataclass(frozen=True)
class Timing:
    expiry: Optional[Interval] = None  # owner-supplied last executable opportunity, not predicted here
    analysis: Optional[Tuple[F,F]] = None
    execution: Optional[Tuple[F,F]] = None


def _range(pair, nonnegative=False):
    need(len(pair)==2,'two interval bounds required')
    a,b=map(_exact,pair);need(a<=b and (not nonnegative or a>=0),'invalid bounds')
    return a,b


def remaining_window(receipt, timing):
    """Receipt already includes acquisition. Subtract only post-receipt delays.
    Strictly positive residual needed; zero is expired. No probabilities assigned.
    The enclosing rectangular interval need not be tight under dependent clocks.
    """
    if receipt is None or timing is None or timing.expiry is None or timing.analysis is None or timing.execution is None:
        return {'status':'UNKNOWN','bounds':None}
    e=timing.expiry
    for v in (receipt,e):
        identifier(v.clock);identifier(v.unit);_range((v.low,v.high))
    a,b=_range(timing.analysis,True);x,y=_range(timing.execution,True)
    if (receipt.clock,receipt.unit)!=(e.clock,e.unit):return {'status':'UNKNOWN_CLOCK_OR_UNIT','bounds':None}
    lo=_exact(e.low)-_exact(receipt.high)-b-y
    hi=_exact(e.high)-_exact(receipt.low)-a-x
    return {'status':'NO_REMAINING_WINDOW' if hi<=0 else 'POSITIVE_CONDITIONAL_WINDOW' if lo>0 else 'WINDOW_UNRESOLVED', 'bounds':(lo,hi), 'unit':receipt.unit}


def _core_shape(core,target_label):
    """Consume CORE SYNTHESIS declared output shape; not a forecast or money conversion."""
    if core is None:return 'MISSING_CORE_OUTPUT'
    if core.get('scope')!='DECLARED_SYMBOLIC_AND_ABSTRACT_RESEARCH_ONLY':return 'UNSUPPORTED_CORE_SCOPE'
    if core.get('model_probabilities') is not None:return 'UNSUPPORTED_MODEL_WEIGHTS'
    branches=core.get('branches',())
    if core.get('status')!='CONDITIONAL_FAMILY_FORECAST' or not branches or any(b.get('status')!='CONDITIONAL_FORECAST' for b in branches):return 'UNRESOLVED_CORE_FAMILY'
    if not target_label or target_label not in (core.get('bounds') or {}):return 'TARGET_MAPPING_MISSING'
    return 'DECLARED_CONDITIONAL_FAMILY_ONLY'


def discover(routes, events, *, target, world=None, core=None, target_label=None, timing=None):
    """Match explicitly catalogued economic mechanisms to root-event metadata.
    No automated event equivalence, likelihood, causal proof, or route profitability.
    WORLD010 observations remain documentary; conflict/exclusion blocks that record.
    Every candidate includes predeclared control and falsifier obligations.
    """
    identifier(target);need(len(routes)<=64 and len(events)<=256,'catalogue budget')
    route_ids=[identifier(r['route_id']) for r in routes];need(len(route_ids)==len(set(route_ids)),'duplicate route ID')
    groups={};seen_records=set()
    for ev in events:
        for k in (ev.event_id,ev.source_kind,ev.record_id):identifier(k)
        need(isinstance(ev.version_digest,str) and len(ev.version_digest)==64 and all(ch in '0123456789abcdef' for ch in ev.version_digest),'invalid digest')
        need(ev.record_id not in seen_records,'duplicate record ID');seen_records.add(ev.record_id)
        groups.setdefault((ev.event_id,ev.source_kind),[]).append(ev)
    # A root ID must not have contradictory classifications. No automatic merging.
    need(len({k[0] for k in groups})==len(groups),'conflicting event classifications')
    if world is not None:
        visible=set(world.get('visible_record_ids',()))
        uncertain=set(world.get('missing_observation_bounds',()))|set(world.get('unresolved_version_identity',()))
        variants=world.get('observed_version_variants',())
    else:visible=set();uncertain=set();variants=()
    out=[];core_status=_core_shape(core,target_label)
    for r in sorted(routes,key=lambda x:(x['research_priority'],x['route_id'])):
        if r['target']!=target:continue
        for (eid,kind),rows in sorted(groups.items()):
            if kind!=r['source_kind']:continue
            digests={e.version_digest for e in rows};records=tuple(sorted(e.record_id for e in rows))
            conflict=len(digests)!=1
            qualified=[]
            if world is not None and not conflict:
                for e in rows:
                    matches=[v for v in variants if e.record_id in v.get('record_ids',()) and v.get('sha256_exact_utf8_bytes')==e.version_digest]
                    if e.record_id in visible and e.record_id not in uncertain and len(matches)==1 and matches[0].get('declared_version_digest_conflict') is False and matches[0].get('first_observed_bounds') is not None:
                        qualified.append(e.record_id)
            # Do not infer first receipt from duplicated or conflicting records. Caller must
            # explicitly resolve revision/receipt ambiguity before a quantitative time check.
            unique=rows[0] if len(rows)==1 and not conflict else None
            w=remaining_window(unique.receipt,(timing or {}).get((eid,r['route_id']))) if unique and unique.record_id in qualified else {'status':'UNKNOWN','bounds':None}
            status='DECLARED_VERSION_CONFLICT' if conflict else 'SOURCE_METADATA_UNRESOLVED' if not qualified else 'RESEARCH_CANDIDATE_ONLY'
            if w['status']=='NO_REMAINING_WINDOW':status='CONDITIONAL_TIMING_REJECTED'
            ident=sha256(json.dumps([r['route_id'],eid,target],separators=(',',':'),ensure_ascii=False).encode()).hexdigest()
            out.append({'candidate_id':ident,'route_id':r['route_id'],'parent':r['parent'],'event_id':eid,'target':target,'owner':r['owner'],'mode':r['economic_mode'],'mechanism':r['mechanism'],'record_ids':records,'qualified_declared_records':tuple(sorted(qualified)),'status':status,'timing':w,'core_status':core_status,'controls':r['controls'],'falsifiers':r['falsifiers'],'required_evidence':r['required'],'literature':r['literature'],'actual_expected_net':None,'actual_probability':None,'execution_authorized':False,'promotion_allowed':False})
    return out


def fixed_economic_falsifier(c,scope,immediate,delayed,informed,**kwargs):
    """Delegate all cost, timing, risk and capacity arithmetic to OI008/007.
    A positive fixed result is not independent evidence. Reject only conditionally.
    """
    result=information_value(c,scope,immediate,delayed,informed,**kwargs)
    m=result['metrics']; contrasts=result['contrasts']
    relevant={'IMMEDIATE':'total_vs_immediate','WAIT':'total_vs_wait','CASH':'total_vs_cash'}
    comparisons={ref:contrasts[relevant[ref]] for ref in result['feasible_references']}
    if not m['INFO_PAID']['capacity_feasible']:status='CONDITIONAL_CAPACITY_REJECTED'
    elif any(v['upper']<=0 for v in comparisons.values()):status='CONDITIONAL_NO_STRICT_ADVANTAGE'
    elif all(v['lower']>0 for v in comparisons.values()):status='CONDITIONAL_POSITIVE_ONLY'
    else:status='CONDITIONAL_UNRESOLVED'
    return {'status':status,'comparisons':comparisons,'existing_oi_result':result,'actual_expected_net':None,'independent_validation':False,'promotion_allowed':False,'execution_authorized':False}
