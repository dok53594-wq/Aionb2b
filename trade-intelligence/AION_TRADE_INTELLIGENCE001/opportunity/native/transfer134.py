"""New EOG implementation of reviewed GAEDDONGI engineering principles, offline only."""
from decimal import Decimal, localcontext
from collections import deque
import math

def dec(v):
    d=Decimal(str(v))
    if not d.is_finite(): raise ValueError('nonfinite')
    return d

def exact_quote_pnl(entry_book,exit_book,side,notional,fee_bp=5,slip_bp=2):
    if side not in (-1,1): raise ValueError('side')
    with localcontext() as ctx:
        ctx.prec=40
        n,fee,slip=map(dec,(notional,fee_bp,slip_bp)); fee/=10000; slip/=10000
        if n<=0 or not 0<=fee<1 or not 0<=slip<1: raise ValueError('cost/notional')
        for b in (entry_book,exit_book):
            if not 0<dec(b['bid'])<=dec(b['ask']):raise ValueError('crossed quote')
        a=dec(entry_book['ask' if side==1 else 'bid'])*(1+side*slip)
        b=dec(exit_book['bid' if side==1 else 'ask'])*(1-side*slip)
        q=n/a; gross=q*side*(b-a); turnover=q*(a+b); fees=turnover*fee
        return {'gross':gross,'fee':fees,'turnover':turnover,'net':gross-fees}

def recost_fixed(gross,maker_turnover,taker_turnover,maker_bp,taker_bp,extra_bp=0):
    g,m,t,mr,tr,e=map(dec,(gross,maker_turnover,taker_turnover,maker_bp,taker_bp,extra_bp))
    if min(m,t,mr,tr,e)<0:raise ValueError('negative turnover/rate not supported')
    return g-(m*mr+t*tr+(m+t)*e)/10000

def completed_bars(bars,decision_ms,interval_ms,count):
    # Explicit receipt time as well as bar close; reject missing bars, never forward-fill.
    if type(interval_ms)!=int or interval_ms<=0 or type(count)!=int or count<=0:raise ValueError('interval/count')
    cutoff=decision_ms//interval_ms*interval_ms
    observed={}
    for b in bars:
        if b['available_ms']>decision_ms:continue
        t=b['start_ms']
        if t+interval_ms>decision_ms:continue
        if t%interval_ms or b['available_ms']<t+interval_ms or t in observed:raise ValueError('time/duplicate')
        o,h,l,c,v=map(dec,[b[k] for k in ('open','high','low','close','volume')])
        if not (0<l<=min(o,c)<=max(o,c)<=h and v>=0):raise ValueError('OHLCV')
        observed[t]=b
    wanted=range(cutoff-count*interval_ms,cutoff,interval_ms)
    if any(t not in observed for t in wanted):return None
    return [observed[t] for t in wanted]

def position_episodes(fills):
    # Per-symbol, one account. Ambiguous same-time order is rejected, not guessed.
    episodes=[]; pending=[]; prev=None; last=None
    for f in sorted(fills,key=lambda a:a['time_ms']):
        t=f['time_ms']; st,q,px=map(dec,(f['start_position'],f['quantity'],f['price']))
        if t==last or q<=0 or px<=0 or f['side'] not in (-1,1):raise ValueError('ambiguous/invalid fill')
        en=st+q*f['side']
        if prev is not None and prev!=st:pending=[]
        if st==0:pending=[f]
        elif pending:pending.append(f)
        if st*en<0:pending=[]
        if en==0 and pending:episodes.append(tuple(pending));pending=[]
        prev=en;last=t
    return episodes

def settled_history(events,decision_ms,window=48):
    # Strictly earlier completion, not same timestamp.
    seen=set(); out=[]
    for e in events:
        if e['settled_ms']>=decision_ms:continue
        if e['settled_ms']<=e['decision_ms'] or e['id'] in seen:raise ValueError('invalid/duplicate settlement')
        val=float(e['net_bp'])
        if not math.isfinite(val):raise ValueError('nonfinite outcome')
        seen.add(e['id']);out.append(e)
    return sorted(out,key=lambda e:(e['settled_ms'],e['id']))[-window:]

def assert_future_invariant(fn,prefix,future_a,future_b):
    if fn(prefix+future_a,len(prefix)-1)!=fn(prefix+future_b,len(prefix)-1):raise ValueError('future dependency')
    return True
