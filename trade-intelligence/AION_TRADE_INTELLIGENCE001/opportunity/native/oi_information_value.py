"""Fixed matched economic comparisons; no forecasting, data acquisition or policy selection."""
from dataclasses import dataclass
from fractions import Fraction as F
from typing import Mapping, Optional, Tuple
from oi_capital_collision import Context, Plan, Occupancy, _exact, _validate, _metrics
from forecast_robustness import paired_advantage

@dataclass(frozen=True)
class Outcome:
    entry: Optional[F]
    settlement: Optional[F]
    gross: F
    trade_cost: F

@dataclass(frozen=True)
class Arm:
    policy_id: str
    reservation: Tuple[Occupancy, ...]
    outcomes: Mapping[str, Outcome]

@dataclass(frozen=True)
class Delay:
    acquisition: F
    analysis: F
    execution: F


def need(ok, msg):
    if not ok: raise ValueError(msg)


def covers(reservations, start, end):
    points=sorted({start,end}|{t for o in reservations for t in (o.start,o.end) if start<t<end})
    return all(any(o.start<=a and o.end>=b for o in reservations) for a,b in zip(points,points[1:]))


def evaluate(c: Context, immediate: Arm, delayed: Arm, informed: Arm, *, delay: Delay,
             expiry: Mapping[str,F], acquisition_cost: Mapping[str,F], radius: F,
             matched_policy_design_attested: bool):
    """Compare fixed owner-supplied policies on common outcomes, currency and horizon.
    Immediate and delayed arms differ by waiting; delayed and informed must use
    same decision clock. Caller attests matched design, not independently verified.
    All financial costs except incremental acquisition costs included in trade_cost.
    Reservations are fixed conservative commitments, not predicted actual margin.
    Information cost is incurred even if no trade. No event replay or optimized action.
    """
    _validate(c,())
    need(matched_policy_design_attested is True,'matched design required')
    need(len({a.policy_id for a in (immediate,delayed,informed)})==3 and all(a.policy_id for a in (immediate,delayed,informed)),'distinct policy IDs')
    aq,an,ex=map(_exact,(delay.acquisition,delay.analysis,delay.execution))
    need(min(aq,an,ex)>=0,'negative latency')
    ready=c.start+aq+an
    keys=tuple(sorted(c.weights)); ks=set(keys)
    need(set(expiry)==set(acquisition_cost)==ks,'missing common scenario')
    for k in keys:
        need(c.start<=_exact(expiry[k])<=c.end,'expiry outside horizon')
        need(_exact(acquisition_cost[k])>=0,'negative acquisition cost')
    def make(arm, earliest, fees):
        need(set(arm.outcomes)==ks,'outcome mismatch')
        gross={}; costs={}; expired=[]; skipped=[]
        for k in keys:
            o=arm.outcomes[k]; g=_exact(o.gross); tc=_exact(o.trade_cost)
            need(tc>=0,'negative trade cost')
            if o.entry is None:
                need(o.settlement is None and g==tc==0,'no-trade cashflows must be zero')
                skipped.append(k)
                if earliest>=expiry[k]: expired.append(k)
            else:
                t=_exact(o.entry); s=_exact(o.settlement)
                need(earliest<=t<expiry[k] and t<s<=c.end,'entry before readiness/at expiry or settlement invalid')
                need(covers(arm.reservation,t,s),'missing capital reservation through settlement')
            gross[k]=g; costs[k]=tc+fees[k]
        p=Plan(arm.policy_id,'fixed-owner-policy',arm.reservation,gross,costs)
        if p.occupancy: _validate(c,(p,))
        else: need(all(o.entry is None for o in arm.outcomes.values()),'no trade without capital')
        m=_metrics(c,(p,))
        m.update(expired_probability=sum((c.weights[k] for k in expired),F(0)),
                 no_trade_probability=sum((c.weights[k] for k in skipped),F(0)), earliest_entry=earliest)
        return m
    zero=dict.fromkeys(keys,F(0))
    m={'IMMEDIATE':make(immediate,c.start+ex,zero),'WAIT':make(delayed,ready+ex,zero),
       'INFO_FREE':make(informed,ready+ex,zero),'INFO_PAID':make(informed,ready+ex,acquisition_cost),
       'CASH':_metrics(c,())}
    p=[c.weights[k] for k in keys]
    def diff(a,b):
        bounds,status=paired_advantage(p,[m[a]['net_by_scenario'][k] for k in keys],
                                      [m[b]['net_by_scenario'][k] for k in keys],_exact(radius))
        return dict(nominal=bounds.nominal,lower=bounds.lower,upper=bounds.upper,status=status,
                    capacity_comparable=m[a]['capacity_feasible'] and m[b]['capacity_feasible'])
    contrasts={'delay_effect':diff('WAIT','IMMEDIATE'),'information_effect_before_fee':diff('INFO_FREE','WAIT'),
               'fee_effect':diff('INFO_PAID','INFO_FREE'),'total_vs_immediate':diff('INFO_PAID','IMMEDIATE'),
               'total_vs_wait':diff('INFO_PAID','WAIT'),'total_vs_cash':diff('INFO_PAID','CASH')}
    feasible=[a for a in ('IMMEDIATE','WAIT','CASH') if m[a]['capacity_feasible']]
    # A constant extra fee can be supported only relative to all feasible fixed alternatives.
    # These are gross headroom before the supplied fees, not a fee recommendation.
    nominal_headroom=min(diff('INFO_FREE',a)['nominal'] for a in feasible) if m['INFO_FREE']['capacity_feasible'] else None
    robust_headroom=min(diff('INFO_FREE',a)['lower'] for a in feasible) if m['INFO_FREE']['capacity_feasible'] else None
    return dict(metrics=m,contrasts=contrasts,feasible_references=feasible,
                nominal_constant_fee_headroom=nominal_headroom,robust_constant_fee_headroom=robust_headroom,
                acquisition_cost_expected=sum((c.weights[k]*acquisition_cost[k] for k in keys),F(0)),
                execution_authorized=False, empirical_value_verified=False, promotion_allowed=False,
                currency=c.currency,time_unit=c.time_unit, radius=F(radius))
