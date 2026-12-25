"""Offline cross-engine economic comparison of externally fixed, additive plans.
No source acquisition, forecasting, simulation, execution or allocation decisions.
All amounts and timestamps use exact rational arithmetic; unit of time is caller-declared.
"""
from dataclasses import dataclass
from fractions import Fraction as F
from typing import Mapping, Tuple

@dataclass(frozen=True)
class Occupancy:
    start: F
    end: F
    capital: F

@dataclass(frozen=True)
class Plan:
    plan_id: str
    engine: str
    occupancy: Tuple[Occupancy, ...]
    gross: Mapping[str, F]
    costs: Mapping[str, F]

@dataclass(frozen=True)
class Context:
    currency: str
    time_unit: str
    start: F
    end: F
    budget: F
    weights: Mapping[str, F]
    tail_mass: F

def _exact(x):
    if isinstance(x, bool) or not isinstance(x, (int, F)):
        raise ValueError('use integer or Fraction, no float or missing values')
    return F(x)

def _validate(c, plans):
    if not c.currency or not c.time_unit or _exact(c.end)<=_exact(c.start) or _exact(c.budget)<=0:
        raise ValueError('invalid common context')
    if not c.weights or any(_exact(w)<=0 for w in c.weights.values()) or sum(c.weights.values())!=1:
        raise ValueError('common joint scenario probabilities must be positive and sum to one')
    if not 0<_exact(c.tail_mass)<=1: raise ValueError('invalid tail mass')
    if len({p.plan_id for p in plans})!=len(plans) or len({p.engine for p in plans})!=len(plans):
        raise ValueError('distinct plan IDs and engine owners required')
    for p in plans:
        if not p.plan_id or not p.engine or not p.occupancy: raise ValueError('missing plan metadata/occupancy')
        if set(p.gross)!=set(c.weights) or set(p.costs)!=set(c.weights): raise ValueError('joint scenario mismatch')
        for k in c.weights:
            _exact(p.gross[k]);
            if _exact(p.costs[k])<0: raise ValueError('negative incremental cost')
        for o in p.occupancy:
            if not c.start<=_exact(o.start)<_exact(o.end)<=c.end or _exact(o.capital)<=0:
                raise ValueError('invalid capital reservation')

def _capital(c, plans):
    # Sum fixed capital reservations, including overlapping tranches within a plan.
    points=sorted({c.start,c.end}|{t for p in plans for o in p.occupancy for t in (o.start,o.end)})
    peak=area=excess_area=excess_time=overlap=F(0)
    for a,b in zip(points, points[1:]):
        per=[sum((o.capital for o in p.occupancy if o.start<=a<o.end), F(0)) for p in plans]
        used=sum(per,F(0)); dt=b-a
        peak=max(peak,used); area+=used*dt
        excess=max(F(0),used-c.budget); excess_area+=excess*dt
        if excess: excess_time+=dt
        if len(per)==2: overlap+=min(per)*dt
    return dict(peak_capital=peak,capital_time=area,extra_peak_capital=max(F(0),peak-c.budget),
                capital_shortfall_time=excess_time,capital_shortfall_integral=excess_area,
                overlapping_capital_time=overlap,capacity_feasible=peak<=c.budget)

def _metrics(c, plans):
    out=_capital(c,plans)
    net={k:sum((p.gross[k]-p.costs[k] for p in plans),F(0)) for k in c.weights}
    expected=sum((c.weights[k]*v for k,v in net.items()),F(0))
    downside=sum((c.weights[k]*max(F(0),-v) for k,v in net.items()),F(0))
    remaining=F(c.tail_mass); tail=F(0)
    for k in sorted(net,key=lambda k:(net[k],k)):
        mass=min(remaining,c.weights[k]);tail+=mass*net[k];remaining-=mass
        if remaining==0:break
    out.update(net_by_scenario=net,expected_net=expected,expected_downside=downside,
               loss_probability=sum((c.weights[k] for k,v in net.items() if v<0),F(0)),
               worst_net=min(net.values()),lower_tail_mean_net=tail/c.tail_mass,
               net_per_capital_time=expected/out['capital_time'] if out['capital_time'] else None,
               net_per_peak_capital=expected/out['peak_capital'] if out['peak_capital'] else None,
               net_per_elapsed_time=expected/(c.end-c.start))
    return out

def compare(c: Context, a: Plan, b: Plan, *, additive_cashflows_confirmed: bool):
    """Compare fixed A/B/combined/cash under supplied common scenario distribution.
    Caller must attest additive cash flows (no duplicated costs/cross-impact). No optimizer,
    no inference, no real execution. Capacity only; margin/liquidation/settlement must be
    represented by upstream owners in supplied reservation and cashflow paths.
    """
    _validate(c,(a,b))
    if additive_cashflows_confirmed is not True: raise ValueError('joint cashflow additivity not established')
    m={k:_metrics(c,p) for k,p in [('A',(a,)),('B',(b,)),('JOINT',(a,b)),('CASH',())]}
    # Compare against every feasible single, not against an impossible alternative.
    singles=[m[k]['expected_net'] for k in ('A','B','CASH') if m[k]['capacity_feasible']]
    joint=m['JOINT']; baseline=max(singles)
    joint['incremental_net_vs_best_feasible_single_or_cash']=joint['expected_net']-baseline if joint['capacity_feasible'] else None
    # No risk penalty or optimizer-selected plan. Metrics describe tradeoffs, not advice.
    return dict(context=dict(currency=c.currency,time_unit=c.time_unit,start=c.start,end=c.end,budget=c.budget,tail_mass=c.tail_mass),
                plan_ids={'A':a.plan_id,'B':b.plan_id},metrics=m)
