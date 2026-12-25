"""OI008: bounded fixed receipt adapter. No market, model, allocation or network.
All IDs, provenance and economic completeness are supplied by the owner, not authenticated.
"""
from dataclasses import dataclass
from fractions import Fraction as F
from decimal import Decimal, localcontext
from typing import Mapping, Tuple, Optional
from oi_capital_collision import Context, Plan, Occupancy, compare, _exact, _validate
from oi_information_value import Outcome, Arm, Delay, evaluate
from transfer134 import recost_fixed

@dataclass(frozen=True)
class Scope:
    scenario_set: str
    accounting_basis: str
    currency: str
    time_unit: str
    start: F
    end: F
    weights: Mapping[str,F]

@dataclass(frozen=True)
class Cost:
    event_id: str
    amount: F

@dataclass(frozen=True)
class Row:
    entry: Optional[F]
    settlement: Optional[F]
    gross_event_id: str
    economics: Mapping[str,F] # MASTER002 pre-aggregation recost_fixed inputs
    turnover_cost_id: str
    other_costs: Tuple[Cost,...]
    owner_reported_net: F # excludes incremental acquisition fee

@dataclass(frozen=True)
class Receipt:
    scope: Scope
    engine: str
    plan_id: str
    rows: Mapping[str,Row]
    reservation: Tuple[Occupancy,...]
    complete_costs_attested: bool
    acquisition_excluded_attested: bool


def need(ok,msg):
    if not ok: raise ValueError(msg)


def identifier(x):
    need(isinstance(x,str) and bool(x.strip()) and x==x.strip(),'missing/invalid ID')
    return x


def validate_scope(c,scope):
    _validate(c,())
    identifier(scope.scenario_set);identifier(scope.accounting_basis)
    need((scope.currency,scope.time_unit,_exact(scope.start),_exact(scope.end))==(c.currency,c.time_unit,c.start,c.end),'currency/time/horizon mismatch')
    need(set(scope.weights)==set(c.weights),'scenario ID mismatch')
    for k,v in scope.weights.items():
        identifier(k);need(_exact(v)==_exact(c.weights[k]),'scenario weight mismatch')


def as_decimal(x):
    # Accept only bounded finite decimal representations for unchanged MASTER recost.
    q=_exact(x); den=q.denominator
    for f in (2,5):
        while den%f==0:den//=f
    need(den==1 and len(str(abs(q.numerator)))<=40 and len(str(q.denominator))<=40,'unsupported decimal input')
    return Decimal(q.numerator)/Decimal(q.denominator)


def row_values(row):
    keys={'gross','maker_turnover','taker_turnover','maker_bp','taker_bp'}
    need(set(row.economics) in (keys,keys|{'extra_bp'}),'MASTER economic field mismatch')
    e={k:_exact(v) for k,v in row.economics.items()};e.setdefault('extra_bp',F(0))
    g=e['gross'];m=e['maker_turnover'];t=e['taker_turnover'];mr=e['maker_bp'];tr=e['taker_bp'];ex=e['extra_bp']
    need(min(m,t,mr,tr,ex)>=0,'negative turnover or rate')
    # Exact rational reconciliation checks MASTER decimal recost; no new fee model.
    exact_cost=(m*mr+t*tr+(m+t)*ex)/10000
    with localcontext() as ctx:
        ctx.prec=256
        master=F(recost_fixed(**{k:as_decimal(v) for k,v in e.items()}))
    need(master==g-exact_cost,'MASTER arithmetic reconciliation mismatch')
    ids=[]
    if g!=0 or row.gross_event_id:ids.append(identifier(row.gross_event_id))
    if exact_cost or row.turnover_cost_id:ids.append(identifier(row.turnover_cost_id))
    costs=exact_cost
    for line in row.other_costs:
        ids.append(identifier(line.event_id));amount=_exact(line.amount);need(amount>=0,'negative expense');costs+=amount
    need(len(ids)==len(set(ids)),'duplicate cashflow/cost ID within row')
    need(g-costs==_exact(row.owner_reported_net),'owner net reconciliation mismatch')
    if row.entry is None:
        need(row.settlement is None and g==costs==0 and m==t==0,'no trade with nonzero trading flows')
    else:
        need(row.settlement is not None,'missing settlement');_exact(row.entry);_exact(row.settlement)
    return g,costs,set(ids)


def normalize(c,scope,receipt):
    validate_scope(c,scope);validate_scope(c,receipt.scope)
    need(scope==receipt.scope,'scenario set or accounting basis mismatch')
    identifier(receipt.engine);identifier(receipt.plan_id)
    need(receipt.complete_costs_attested is True and receipt.acquisition_excluded_attested is True,'cost coverage/exclusion not attested')
    need(set(receipt.rows)==set(c.weights),'missing/extra row')
    gross={};costs={};events={};outcomes={}
    for k,row in receipt.rows.items():
        g,tc,ids=row_values(row)
        if row.entry is not None:
            need(c.start<=row.entry<row.settlement<=c.end,'entry/settlement outside horizon')
            from oi_information_value import covers
            need(covers(receipt.reservation,row.entry,row.settlement),'uncovered trade interval')
        gross[k]=g;costs[k]=tc;events[k]=ids;outcomes[k]=Outcome(row.entry,row.settlement,g,tc)
    p=Plan(receipt.plan_id,receipt.engine,receipt.reservation,gross,costs)
    if p.occupancy:_validate(c,(p,))
    else:need(all(o.entry is None for o in outcomes.values()),'no reservation for trade')
    return p,Arm(receipt.plan_id,receipt.reservation,outcomes),events


def cross_engine(c,scope,a,b,*,additive_cashflows_confirmed):
    pa,_,ea=normalize(c,scope,a);pb,_,eb=normalize(c,scope,b)
    for k in c.weights:need(not ea[k]&eb[k],'joint duplicated economic event')
    # Native OI006 comparison, identical module used by MASTER004. No allocation.
    result=compare(c,pa,pb,additive_cashflows_confirmed=additive_cashflows_confirmed)
    return {'comparison':result,'scope':scope,'owner_cost_reconciled':True,
            'execution_authorized':False,'promotion_allowed':False,'empirical_gain':None}


def information_value(c,scope,immediate,delayed,informed,*,delay,expiry,fees,radius,matched_policy_design_attested):
    # Alternative policies, not simultaneous cashflows: shared IDs across arms are OK.
    need(immediate.engine==delayed.engine==informed.engine,'different owner for matched policy')
    _,i,ei=normalize(c,scope,immediate);_,w,ew=normalize(c,scope,delayed);_,f,ef=normalize(c,scope,informed)
    need(set(fees)==set(c.weights),'fee scenario mismatch')
    amount={}
    for k,line in fees.items():
        tag=identifier(line.event_id);v=_exact(line.amount);need(v>=0,'negative information fee')
        need(tag not in (ei[k]|ew[k]|ef[k]),'acquisition already present in trading ledger');amount[k]=v
    # Dedicated conservative prefunding across entire horizon. Preserve common reserve
    # in INFO_FREE and INFO_PAID to isolate fee effect. No fee financing/recycling.
    reserve=max(amount.values()); extra=(Occupancy(c.start,c.end,reserve),) if reserve else ()
    f=Arm(f.policy_id,f.reservation+extra,f.outcomes)
    out=evaluate(c,i,w,f,delay=delay,expiry=expiry,acquisition_cost=amount,radius=radius,matched_policy_design_attested=matched_policy_design_attested)
    out.update(scope=scope,information_cash_reserve=reserve,common_informed_reservation=True,owner_cost_reconciled=True)
    return out
