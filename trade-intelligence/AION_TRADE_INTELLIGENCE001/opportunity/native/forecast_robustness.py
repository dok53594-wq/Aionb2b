"""Research-only finite-outcome forecast sensitivity; no I/O, RNG, model or execution.
Exact rational arithmetic. Radius is a caller-supplied sensitivity assumption,
not learned calibration or an authenticated bound. No selection of live actions.
"""
from fractions import Fraction as F
from dataclasses import dataclass
from typing import Tuple


def rational(x):
    if isinstance(x, bool) or not isinstance(x, (int, str, F)):
        raise ValueError('explicit exact rational required (int, string or Fraction)')
    try:
        return F(x)
    except (ValueError, ZeroDivisionError, OverflowError) as e:
        raise ValueError('invalid rational') from e


@dataclass(frozen=True)
class Bounds:
    nominal: F
    lower: F
    upper: F
    lower_witness: Tuple[F, ...]
    upper_witness: Tuple[F, ...]


def _check(p, values, radius):
    p = tuple(map(rational, p)); values = tuple(map(rational, values)); r = rational(radius)
    if not p or len(p) != len(values):
        raise ValueError('same nonempty outcome support required')
    if any(x < 0 or x > 1 for x in p) or sum(p) != 1:
        raise ValueError('probabilities must sum to exactly one')
    if not 0 <= r <= 1:
        raise ValueError('TV radius must be in [0,1]')
    return p, values, r


def _dot(p, v):
    return sum((a*b for a,b in zip(p,v)), F(0))


def _minimize(p, v, r):
    # Optimal exchange: transfer mass from highest-valued donor to lowest-valued recipient.
    order = sorted(range(len(p)), key=lambda i: (v[i],i))
    q = list(p); lo = 0; hi = len(p)-1; budget = r
    while lo < hi and budget > 0:
        a,b = order[lo],order[hi]
        if v[a] >= v[b]: break
        if q[a] == 1:
            lo += 1; continue
        if q[b] == 0:
            hi -= 1; continue
        t = min(budget, 1-q[a], q[b]); q[a] += t; q[b] -= t; budget -= t
        if q[a] == 1: lo += 1
        if q[b] == 0: hi -= 1
    return _dot(q,v), tuple(q)


def expectation_bounds(probabilities, outcome_values, radius):
    """Exact extrema over q on the declared finite support with TV(q,p)<=radius.
    Missing/unrepresented outcomes are not covered. User must supply support and radius.
    """
    p,v,r = _check(probabilities,outcome_values,radius)
    low,ql = _minimize(p,v,r)
    minus_high,qh = _minimize(p,tuple(-x for x in v),r)
    return Bounds(_dot(p,v), low, -minus_high, ql,qh)


def event_bounds(probabilities, event_membership, radius):
    flags = tuple(event_membership)
    if not all(type(x) is bool for x in flags):
        raise ValueError('event membership must be explicit bools')
    return expectation_bounds(probabilities,tuple(int(x) for x in flags),radius)


def paired_advantage(probabilities, candidate_values, reference_values, radius):
    """Paired same-outcome value difference. Values supplied by domain owner, not CORE.
    No decision to trade, no auto-selection. Equality is not strict dominance.
    """
    a=tuple(map(rational,candidate_values)); b=tuple(map(rational,reference_values))
    if len(a)!=len(b): raise ValueError('paired support mismatch')
    bounds=expectation_bounds(probabilities,tuple(x-y for x,y in zip(a,b)),radius)
    status = ('ROBUST_POSITIVE' if bounds.lower>0 else
              'ROBUST_NEGATIVE' if bounds.upper<0 else 'SIGN_UNRESOLVED')
    return bounds,status


def minimum_radius_to_lose_positive(probabilities, candidate_values, reference_values):
    """Exact minimum TV mass transfer needed to make a nominal positive gap <=0.
    None means gap positive on every outcome in declared support, not real-world guarantee.
    """
    a=tuple(map(rational,candidate_values)); b=tuple(map(rational,reference_values))
    if len(a)!=len(b): raise ValueError('paired support mismatch')
    p,v,_=_check(probabilities,tuple(x-y for x,y in zip(a,b)),1)
    gap=_dot(p,v)
    if gap<=0: return F(0)
    if min(v)>0: return None
    order=sorted(range(len(p)),key=lambda i:(v[i],i)); q=list(p)
    lo=0; hi=len(p)-1; used=F(0)
    while lo<hi:
        i,j=order[lo],order[hi]; gain=v[j]-v[i]
        if gain<=0: break
        if q[i]==1: lo+=1; continue
        if q[j]==0: hi-=1; continue
        t=min(1-q[i],q[j]); required=gap/gain
        if required<=t: return used+required
        q[i]+=t; q[j]-=t; used+=t; gap-=t*gain
        if q[i]==1: lo+=1
        if q[j]==0: hi-=1
    raise ArithmeticError('inconsistent extrema')
