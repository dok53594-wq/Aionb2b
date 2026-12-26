/* Browser UI for AION-owned v2 visual shell; v3 engine is pure and separately tested. v3.3: zh/en/ko i18n + shareable quote link (ddp-quote.html#q=...). */
(function(){
'use strict';
const E=window.AionDDP,I=window.AionDDPI18N,$=id=>document.getElementById(id),v=id=>$(id).value,check=id=>$(id).checked;
if(!E||!I)throw Error('AION_DDP_ASSETS_MISSING');
let lang='zh';
const t=(key,vars)=>I.t(lang,key);
const tf=code=>I.flag(lang,code);
function tr(key){const s=t(key);return s===null?key:s;}
let current=null,request=null,seq=0,quoteUrl=null,liveRef=null,advRun=false;
let liveState={kind:'offline'};
const labels={LCL:'option.LCL',AIR:'option.AIR',EXPRESS:'option.EXPRESS',FCL:'option.FCL'};
const feeKeys={origin:'fee.origin',surcharge:'fee.surcharge',destination:'fee.destination',last_mile:'fee.last_mile',broker:'fee.broker',other:'fee.other'};
const modeLabel=m=>tr(labels[m]||m);
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function applyLang(root){
 root=root||document;
 root.querySelectorAll('[data-i18n]').forEach(n=>{const s=t(n.getAttribute('data-i18n'));if(s!==null)n.textContent=s+(n.dataset.i18nSuffix||'');});
 root.querySelectorAll('[data-i18n-ph]').forEach(n=>{const s=t(n.getAttribute('data-i18n-ph'));if(s!==null)n.setAttribute('placeholder',s);});
}
function renderLive(){
 const s=$('liveStatus'),d=$('liveDetails');if(!s)return;
 if(liveState.kind==='offline'){s.dataset.state='demo';s.textContent=tr('live.offline_full');}
 else if(liveState.kind==='loading'){s.dataset.state='loading';s.textContent=tr('live.loading');}
 else if(liveState.kind==='ok'){s.dataset.state='ok';s.textContent=t('live.connected',liveState.data)||tr('live.connected');}
 else{s.dataset.state='fail';s.textContent=t('live.fail',{error:liveState.error})||tr('live.fail');}
 if(d)d.textContent=liveState.kind==='ok'?JSON.stringify(liveState.data.ref,null,2):liveState.kind==='fail'?tr('live.details.stale'):tr('live.details.empty');
}
function control(parent,key,field,type,value='',options=[],suffix=''){
 const wrap=el('div',undefined,'col'),id='aion-'+(++seq);
 if(type==='select'){const lab=el('label',tr(key));lab.htmlFor=id;lab.dataset.i18n=key;const n=el('select');n.id=id;n.dataset.field=field;for(const [val,ok] of options){const o=el('option',tr(ok));o.value=val;o.dataset.i18n=ok;n.append(o)}n.value=value;wrap.append(lab,n);parent.append(wrap);return n}
 if(type==='checkbox'){const lab=el('label',undefined,'check');const n=el('input');n.id=id;n.dataset.field=field;n.type='checkbox';n.checked=!!value;const sp=el('span',tr(key));sp.dataset.i18n=key;lab.prepend(n);lab.append(sp);wrap.append(lab);parent.append(wrap);return n}
 const lab=el('label',tr(key)+suffix);lab.htmlFor=id;lab.dataset.i18n=key;if(suffix)lab.dataset.i18nSuffix=suffix;const n=el('input');n.id=id;n.dataset.field=field;n.type=type;if(type==='number'){n.min='0';n.step='any';}n.value=value;wrap.append(lab,n);parent.append(wrap);return n;
}
function invalidate(){current=null;quoteUrl=null;request=null;$('copyBtn').disabled=true;$('printBtn').disabled=true;$('jsonBtn').disabled=true;if($('quoteBtn'))$('quoteBtn').disabled=true;document.body.classList.remove('print-ok');if(!$('resultBox').hidden){$('riskBox').replaceChildren(el('div',tr('result.changed_long'),'alert warning'));$('channelDetail').replaceChildren();$('measureTable').replaceChildren();$('channelTable').replaceChildren();$('kpis').replaceChildren();$('termLadder').replaceChildren();}}
function carton(data={}){const b=el('div',undefined,'carton'),row=el('div',undefined,'row');for(const [key,k] of [['count','carton.count'],['length_cm','carton.length_cm'],['width_cm','carton.width_cm'],['height_cm','carton.height_cm'],['gross_kg','carton.gross_kg']])control(row,k,key,'number',data[key]??'');control(row,'carton.stackable','stackable','checkbox',data.stackable!==false);control(row,'carton.rotate','rotate','checkbox',data.rotate!==false);const btn=el('button',tr('carton.remove'),'ghost');btn.type='button';btn.dataset.i18n='carton.remove';btn.addEventListener('click',()=>{b.remove();invalidate()});b.append(row,btn);$('cartons').append(b)}
function channel(mode='LCL',data={}){const b=el('fieldset',undefined,'channel');const leg=el('legend',tr('channel.legend'));leg.dataset.i18n='channel.legend';b.append(leg);let row=el('div',undefined,'row');
 control(row,'channel.mode','mode','select',mode,Object.entries(labels));control(row,'channel.provider','provider','text',data.provider??'');control(row,'channel.rate','rate','number',data.rate??'');control(row,'channel.scope','scope','select',data.scope??'UNBUNDLED',[['UNBUNDLED','option.UNBUNDLED'],['DDP_INCLUDED','option.DDP_INCLUDED']]);control(row,'channel.valid_until','valid_until','date',data.valid_until??'');control(row,'channel.source_url','source_url','url',data.source_url??'');control(row,'channel.eta_days','eta_days','number',data.eta_days??'');b.append(row);
 row=el('div',undefined,'row');control(row,'channel.quote_validity_basis','quote_validity_basis','select',data.quote_validity_basis??'ENTRY',[['ENTRY','option.ENTRY'],['BOOKING','option.BOOKING']]);control(row,'channel.booking_date','booking_date','date',data.booking_date??'');control(row,'channel.booking_evidence','booking_evidence','url',data.booking_evidence??'');control(row,'channel.booking_confirmed','booking_confirmed','checkbox',data.booking_confirmed??false);control(row,'channel.surcharge_stage','surcharge_stage','select',data.surcharge_stage??'UNKNOWN',[['UNKNOWN','option.unknown'],['PRE_IMPORT','option.pre_import'],['POST_IMPORT','option.post_import'],['SPLIT','option.split']]);control(row,'channel.surcharge_post','surcharge_post_import_usd','number',data.surcharge_post_import_usd??'');b.append(row);
 row=el('div',undefined,'row');control(row,'channel.overrides','overrides','text',data.overrides??'');b.append(row);
 row=el('div',undefined,'row');
 control(row,'channel.scope_confirmed','scope_confirmed','checkbox',data.scope_confirmed??false);control(row,'channel.weight_rule_confirmed','weight_rule_confirmed','checkbox',data.weight_rule_confirmed??false);control(row,'channel.all_in_costs_confirmed','all_in_costs_confirmed','checkbox',data.all_in_costs_confirmed??false);control(row,'channel.total_covers_goods','total_covers_goods','checkbox',data.total_covers_goods??false);control(row,'channel.insurance_pct','insurance_pct','number',data.insurance_pct??'');control(row,'channel.max_piece_kg','max_piece_kg','number',data.max_piece_kg??'');b.append(row);
 const fees=el('div',undefined,'row');for(const [key,fk] of Object.entries(feeKeys)){const block=el('div',undefined,'col');control(block,fk,key,'number',data.fees?.[key]?.amount??data.fees?.[key]??'','',' USD');control(block,'channel.fee_scope',key+'_scope','select',data.fees?.[key]?.scope??'SHIPMENT',[['SHIPMENT','option.SHIPMENT'],['CONTAINER','option.CONTAINER'],['PACKAGE','option.PACKAGE'],['CHARGE_UNIT','option.CHARGE_UNIT']]);fees.append(block)}b.append(fees);
 const button=el('button',tr('channel.remove'),'ghost');button.type='button';button.dataset.i18n='channel.remove';button.addEventListener('click',()=>{b.remove();invalidate()});b.append(button);$('channels').append(b);
}
function fields(node){return Object.fromEntries([...node.querySelectorAll('[data-field]')].map(n=>[n.dataset.field,n.type==='checkbox'?n.checked:n.value]));}
function collect(){const taxComponents=v('components').trim()?JSON.parse(v('components')):v('baseRate')!==''&&v('addRate')!==''?[{code:'BASE',kind:'PERCENT',value:v('baseRate')},{code:'ADDITIONAL',kind:'PERCENT',value:v('addRate')}]:[];
 const origin=v('origin').trim().toUpperCase(),destination=v('country').trim().toUpperCase(),hs=v('hs').trim();
 const settings={lclMinimum:v('minLcl'),lclStep:v('stepLcl'),air:{divisor:v('airDiv'),mode:v('airMode'),step:v('stepKg'),minimum:v('airMin')},express:{divisor:v('expDiv'),mode:v('expMode'),step:v('stepKg'),minimum:v('expMin')},container:{type:v('container'),confirmed:check('packingConfirmed')}};
 if(v('bookedCount')){settings.container.booked_count=v('bookedCount');settings.container.booking_source=v('bookingSource');}if(v('capVol'))settings.container.volume=v('capVol');if(v('payload'))settings.container.payload=v('payload');
 const channels=[...$('channels').querySelectorAll('.channel')].map((n,i)=>{const x=fields(n);let extra=x.overrides.trim()?JSON.parse(x.overrides):{};if(!extra||typeof extra!=='object'||Array.isArray(extra)||Object.keys(extra).some(k=>!['weight_rule','container','tax','minimum','step'].includes(k)))throw Error('INVALID_CHANNEL_OVERRIDES');return {...extra,id:'Q'+(i+1),mode:x.mode,provider:x.provider,rate:x.rate,scope:x.scope,rate_kind:x.scope==='DDP_INCLUDED'?'SHIPMENT_TOTAL':'UNIT',valid_until:x.valid_until,quote_validity_basis:x.quote_validity_basis,booking_date:x.booking_date,booking_evidence:x.booking_evidence,booking_confirmed:x.booking_confirmed,surcharge_stage:x.surcharge_stage,surcharge_post_import_usd:x.surcharge_post_import_usd,source_url:x.source_url,scope_confirmed:x.scope_confirmed,weight_rule_confirmed:x.weight_rule_confirmed,insurance_pct:x.insurance_pct,all_in_costs_confirmed:x.all_in_costs_confirmed,total_covers_goods:x.total_covers_goods,max_piece_kg:x.max_piece_kg,eta_days:x.eta_days,fees:Object.fromEntries(Object.keys(feeKeys).map(k=>[k,x[k]===''?null:{amount:x[k],scope:x[k+'_scope']}]))};});
 return {product:v('prodName').trim(),unit_price:v('unitPrice'),quantity:v('qty'),price_basis:v('basis'),origin,destination,named_place:v('named').trim(),hs_code:hs,entry_date:v('entry'),cartons:[...$('cartons').querySelectorAll('.carton')].map(fields),settings,channels,import_clearance_confirmed:check('clearance'),shipping_eligibility_confirmed:check('eligible'),demo:check('demo'),display_fx:v('fx'),display_currency:v('currency').trim().toUpperCase(),
 tax:{origin,destination,hs_code:hs,source_url:v('taxUrl'),effective_from:v('taxFrom'),effective_to:v('taxTo'),confirmed:check('taxConfirmed'),valuation_confirmed:check('valuationConfirmed'),components:taxComponents,vat_rate:v('vat'),other_import_tax:v('otherTax'),valuation_adjustment:v('adjust'),adjustment_reason:v('adjustReason'),customs_value:v('manualBase'),vat_basis:v('vatBasis'),vat_base:v('vatBase'),entry_type:v('entryType'),mpf_exemption_reason:v('mpfReason'),hmf:v('hmf'),hmf_exemption_reason:v('hmfReason'),hmf_exemption_source:v('hmfExemptionSource'),informal_eligibility:v('informalEligibility'),informal_basis:v('informalBasis'),chapter99_iii_iv:v('chapter99'),chapter99_article_value_usd:v('articleValue'),chapter99_evidence:v('chapter99Evidence'),formal_required:check('formalRequired'),hmf_port_code:v('hmfPortCode'),hmf_port_covered:v('hmfPortCovered')===''?null:v('hmfPortCovered')==='true',hmf_port_evidence:v('hmfPortEvidence'),hmf_sole_payment_confirmed:check('hmfSoleConfirmed'),hmf_sole_payment_source:v('hmfSoleSource'),kr_vat_exempt_confirmed:check('krVatConfirmed'),kr_vat_exemption_reason:v('krVatReason'),kr_vat_exemption_source:v('krVatSource'),duty_rounding:v('dutyRounding'),fta_requested:check('fta'),certificate:check('co'),origin_criteria:check('originRule'),transit_eligible:check('transit'),fta_eligibility_confirmed:check('ftaConfirmed'),common_base_confirmed:check('commonBase')}};
}
const fmt=x=>x===null||x===undefined?'—':typeof x==='number'?x.toLocaleString('en-US',{maximumFractionDigits:4}):String(x);
function table(parent,headers,rows){parent.replaceChildren();let body=el('tbody'),h=el('tr');headers.forEach(x=>h.append(el('th',x)));body.append(h);for(const r of rows){const trn=el('tr');r.forEach(x=>trn.append(el('td',fmt(x))));body.append(trn)}parent.append(body)}
let ladderPick=null;
function renderLadder(res){
 const box=$('termLadder');if(!box)return;box.replaceChildren();if(!res||!res.channels||!res.channels.length)return;
 const comp=id=>res.comparable.find(r=>r.id===id);
 let pick=ladderPick;if(!res.channels.some(c=>c.id===pick))pick=res.best_channel||(res.comparable[0]&&res.comparable[0].id)||res.channels[0].id;
 const wrap=el('div',undefined,'ladder-top');const head=el('div',undefined,'ladder-head');head.append(el('b',tr('ladder.title')),el('span',tr('ladder.sub'),'small'));wrap.append(head);
 const chips=el('div',undefined,'ladder-chips');
 res.channels.forEach(c=>{const bt=el('button',(c.provider||c.id)+' · '+modeLabel(c.mode),'ladder-chip');bt.type='button';bt.setAttribute('aria-pressed',c.id===pick?'true':'false');bt.addEventListener('click',()=>{ladderPick=c.id;renderLadder(res)});chips.append(bt)});
 wrap.append(chips);
 const c=res.channels.find(x=>x.id===pick);const row=el('div',undefined,'ladder-row');
 const steps=(c.ladder||[]).map(s=>({term:s.term==='DDP_ESTIMATE'?'DDP':s.term,value:s.value}));const ddp=comp(c.id)?.ddp;if(!steps.some(s=>s.term==='DDP')&&ddp!==null&&ddp!==undefined)steps.push({term:'DDP',value:ddp});
 if(steps.length){steps.forEach((s,i)=>{if(i)row.append(el('span','→','ladder-arrow'));const st=el('div',undefined,'ladder-step'+(s.term==='DDP'?' ddp':(/^(FOB|FCA|CIF|CIP|DAP)$/.test(s.term)?' hi':'')));st.append(el('b',s.term),el('span',fmt(s.value)+' USD'));row.append(st)});wrap.append(row);}
 else wrap.append(el('div',c.delivered_cost_kind==='PROVIDER_ALL_IN'?tr('ladder.provider_all_in'):tr('ladder.none'),'alert info'));
 wrap.append(el('div',tr('ladder.note'),'ladder-note'));
 box.append(wrap);
}
function render(req,res){$('resultBox').hidden=false;const risk=$('riskBox');risk.replaceChildren(el('div',res.status==='ESTIMATE_READY'?tr('result.estimate_long'):tr('result.review_long'),'alert '+(res.status==='ESTIMATE_READY'?'success':'warning')));
 if(res.global_flags.length)risk.append(el('div',res.global_flags.map(tf).join(' · '),'alert warning'));const m=res.measurements;
 $('kpis').replaceChildren(...[[tr('result.boxes'),m.boxes],[tr('result.cbm'),m.cbm],[tr('result.best'),res.comparable[0]?.ddp??null]].map(([k,x])=>{const b=el('div',undefined,'kpi');b.append(el('span',k),el('b',fmt(x)));return b}));
 ladderPick=null;renderLadder(res);
 table($('measureTable'),[tr('result.item'),tr('result.value'),tr('result.basis')],[[tr('result.gross'),m.kg,tr('result.basis_box')],[tr('result.density'),m.density,tr('result.basis_box')],[tr('result.lcl'),m.lcl,tr('result.basis_step')],[tr('result.air'),m.air,tr('option.'+m.air_mode)],[tr('result.express'),m.express,tr('option.'+m.express_mode)],[tr('result.fcl'),m.packing.count,m.packing.type+' / '+tr('packing.min')+' '+m.packing.lower_bound]]);
 table($('channelTable'),[tr('result.forwarder'),tr('channel.mode'),tr('result.charge'),tr('result.freight'),tr('result.dap'),tr('result.ddp'),tr('result.per_unit'),tr('result.display'),tr('result.days'),tr('result.status')],res.channels.map(c=>{const cp=res.comparable.find(r=>r.id===c.id);const st=c.id===res.best_channel?tr('status.BEST'):(t('status.'+c.status)||c.status);return [c.provider||c.id,modeLabel(c.mode),c.charge,c.main_freight,c.dap,c.ddp,cp?.per_unit,cp?.display_cost===null||!cp?null:fmt(cp.display_cost)+' '+cp.display_currency,c.eta_days,st]}));
 $('channelDetail').replaceChildren();
 for(const b of res.break_even){$('channelDetail').append(el('div',t('result.breakeven_long',{lcl:b.lcl,fcl:b.fcl,wm:fmt(b.one_container_main_wm_threshold),diff:fmt(b.full_cost_difference)})||tr('result.breakeven_long'),'alert warning'));}
 for(const c of res.channels){const b=el('article',undefined,'quote-card');b.append(el('h4',(c.provider||c.id)+' · '+modeLabel(c.mode)));if(c.flags.length)b.append(el('div',c.flags.map(tf).join(' · '),'alert warning'));if(c.conditional_total!==null&&c.conditional_total!==undefined)b.append(el('div',t('result.conditional_long',{amount:fmt(c.conditional_total)})||tr('result.conditional_long'),'alert info'));const tb=el('table');table(tb,[tr('result.term'),'USD'],(c.ladder||[]).map(x=>[x.term,x.value]));b.append(tb);
 const d=el('details');d.append(el('summary',tr('result.evidence')),el('pre',JSON.stringify({fees:c.fees,surcharge_breakdown:c.surcharge_breakdown,quote_validity_basis:c.quote_validity_basis,booking_date:c.booking_date,insurance:c.insurance,tax:c.tax,packing:c.packing,valid_until:c.valid_until,source:c.quote_source},null,2)));b.append(d);$('channelDetail').append(b)}
 $('sourceBox').textContent=tr('result.source_prefix')+(t('fxnote.'+res.fx_note)||'');
 $('copyBtn').disabled=!res.quote_exportable;$('printBtn').disabled=!res.quote_exportable;$('jsonBtn').disabled=false;const qb=$('quoteBtn');if(qb)qb.disabled=!res.quote_exportable;
 quoteUrl=null;if(res.quote_exportable){try{buildQuoteUrl().then(u=>{quoteUrl=u}).catch(()=>{})}catch(e){}}
}
function fail(e){invalidate();$('resultBox').hidden=false;$('riskBox').replaceChildren(el('div',tr('result.error_prefix')+e.message,'alert danger'));}
/* ── shareable quote snapshot: compact JSON → deflate-raw → base64url in #q= ── */
function b64u(u8){let s='';const CH=0x8000;for(let i=0;i<u8.length;i+=CH)s+=String.fromCharCode.apply(null,u8.subarray(i,i+CH));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function encodeSnapshot(snap){const bytes=new TextEncoder().encode(JSON.stringify(snap));
 if(typeof CompressionStream==='function'){try{const buf=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());if(buf.length+16<bytes.length)return 'z'+b64u(buf)}catch(e){}}
 return 'p'+b64u(bytes);
}
function snapshot(res,req){
 const r=res.channels.find(x=>x.id===res.best_channel);if(!r||r.ddp===null||r.ddp===undefined)throw Error('UNCONFIRMED_NO_EXPORT');
 const cp=res.comparable.find(x=>x.id===r.id)||{};
 return {v:1,ev:res.version,lg:lang,d:res.as_of,p:res.scope.product,q:res.scope.quantity,o:res.scope.origin,t:res.scope.destination,n:res.scope.named_place||'',h:res.scope.hs_code||'',b:res.scope.price_basis,e:res.scope.entry_date||'',
  ch:{id:r.id,m:r.mode,pv:r.provider||r.id,rc:r.charge,f:r.main_freight,dap:r.dap,ddp:r.ddp,eta:r.eta_days??null,vu:r.valid_until,vb:r.quote_validity_basis||'ENTRY',bd:r.booking_date||null,src:r.quote_source||''},
  l:(r.ladder||[]).map(x=>[x.term==='DDP_ESTIMATE'?'DDP':x.term,x.value]),
  pu:cp.per_unit??null,dc:cp.display_cost??null,fxc:cp.display_currency||req.display_currency||'CNY',fxf:req.display_fx?String(req.display_fx):''};
}
async function buildQuoteUrl(){if(!current)throw Error('STALE_RECALCULATE');const req=collect(),g=E.guard(req,current);if(!g.ok)throw Error(g.reason);const snap=snapshot(current,req);return 'ddp-quote.html#q='+await encodeSnapshot(snap);}
$('quoteBtn').addEventListener('click',async()=>{try{const u=quoteUrl||await buildQuoteUrl();window.open(u,'_blank')}catch(e){$('sourceBox').textContent=tr('result.error_prefix')+e.message}});
$('quoteForm').addEventListener('input',invalidate);$('quoteForm').addEventListener('change',invalidate);
$('addCarton').addEventListener('click',()=>{carton();invalidate()});$('addChannel').addEventListener('click',()=>{channel();invalidate()});
$('quoteForm').addEventListener('submit',e=>{e.preventDefault();try{const r=collect(),out=E.calculate(r);request=r;current=out;render(r,out);}catch(e){fail(e)}});
function fresh(){if(!current)throw Error('STALE_RECALCULATE');const g=E.guard(collect(),current);if(!g.ok)throw Error(g.reason);return E.quoteText(collect(),current);}
$('copyBtn').addEventListener('click',async()=>{try{const txt=fresh();if(!navigator.clipboard?.writeText)throw Error('CLIPBOARD_UNAVAILABLE');await navigator.clipboard.writeText(txt);$('sourceBox').textContent=tr('result.copied_long');}catch(e){$('sourceBox').textContent=tr('result.copy_failed_prefix')+e.message;}});
$('printBtn').addEventListener('click',()=>{try{fresh();document.body.classList.add('print-ok');window.print();}catch(e){$('sourceBox').textContent=tr('result.print_failed_prefix')+e.message;}finally{document.body.classList.remove('print-ok');}});
window.addEventListener('beforeprint',()=>{try{fresh();document.body.classList.add('print-ok')}catch(e){document.body.classList.remove('print-ok')}});window.addEventListener('afterprint',()=>document.body.classList.remove('print-ok'));
$('jsonBtn').addEventListener('click',()=>{try{if(!current||current.input_snapshot!==E.stable(collect())||current.as_of!==E.todayCN())throw Error('STALE_RECALCULATE');const a=el('a'),url=URL.createObjectURL(new Blob([JSON.stringify({request:collect(),result:current},null,2)],{type:'application/json'}));a.href=url;a.download='aion-ddp-estimate.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){$('sourceBox').textContent=e.message}});
$('liveBtn').addEventListener('click',async()=>{const b=$('liveBtn');b.disabled=true;liveState={kind:'loading'};renderLive();try{const r=await fetch('https://api.aionindustry.com/market/live',{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('HTTP '+r.status);const ref=E.inspectLive(await r.json());if(ref.status!=='REFERENCE_ONLY')throw Error(ref.reason);liveRef=ref;liveState={kind:'ok',data:{fx:ref.fx,version:ref.version,as_of:ref.as_of,ref}};renderLive();if(!$('fx').value&&v('currency').trim().toUpperCase()==='CNY')$('fx').value=ref.fx;invalidate();}catch(e){liveRef=null;liveState={kind:'fail',error:e.message};renderLive();invalidate();}finally{b.disabled=false}});
$('profitBtn').addEventListener('click',()=>{advRun=true;try{if(!current||current.input_snapshot!==E.stable(collect())||current.as_of!==E.todayCN())throw Error('STALE_RECALCULATE');$('advancedResult').textContent=JSON.stringify(E.profit({quantity:v('qty'),sale_per_unit:v('sales'),selling_fee_pct:v('saleFee'),other_selling_cost:v('sellCost'),recoverable_vat:v('recoverVat'),vat_recovery_confirmed:check('recoverConfirmed')},current),null,2)}catch(e){$('advancedResult').textContent=e.message}});
$('advancedBtn').addEventListener('click',async()=>{advRun=true;const n=$('advancedBtn');n.disabled=true;try{const x=JSON.parse(v('advanced')),kind=v('advancedType');let out;if(kind==='scenario')out=E.scenario(collect(),x,E.todayCN());else if(kind==='optimize')out=E.optimize(x,E.todayCN());else if(kind==='audit')out=E.auditQuoteLines(x);else{const r=await fetch('/api/eog-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('EOG backend '+r.status);out=await r.json();}$('advancedResult').textContent=JSON.stringify(out,null,2)}catch(e){$('advancedResult').textContent=tr('result.tool_failed_prefix')+e.message;}finally{n.disabled=false}});
function set(id,x){$(id).value=x;}
$('demoBtn').addEventListener('click',()=>{set('prodName','DEMO · 工业安全警示灯');set('unitPrice','10');set('qty','2000');set('basis','EXW');set('origin','CN');set('country','KR');set('named','DEMO Busan');set('hs','8531809000');set('entry',E.todayCN());$('demo').checked=true;$('clearance').checked=false;$('eligible').checked=false;$('taxConfirmed').checked=false;$('valuationConfirmed').checked=false;set('baseRate','8');set('addRate','0');set('vat','10');set('otherTax','0');set('container','40HQ');set('bookedCount','');set('bookingSource','');$('packingConfirmed').checked=false;$('cartons').replaceChildren();carton({count:1000,length_cm:60,width_cm:50,height_cm:40,gross_kg:10});$('channels').replaceChildren();for(const [mode,rate] of [['LCL','100'],['AIR','4'],['EXPRESS','5'],['FCL','1000']])channel(mode,{provider:'DEMO '+mode,rate,valid_until:E.todayCN(),insurance_pct:1,surcharge_stage:'PRE_IMPORT',fees:{origin:50,surcharge:20,destination:30,last_mile:40,broker:25,other:0}});invalidate();});
/* ── language ── */
function setLang(l,opts={}){
 if(!I.LANGS.includes(l))l='zh';lang=l;
 if(opts.persist!==false){try{localStorage.setItem('aionDdpLang',lang)}catch(e){}}
 document.documentElement.lang=I.HTML[lang]||'zh-CN';
 document.title=tr('doc.title');
 applyLang(document);
 const sel=$('langSel');if(sel){sel.value=lang;sel.setAttribute('aria-label',tr('lang.label'));}
 if(!advRun&&$('advancedResult'))$('advancedResult').textContent=tr('advanced_result');
 renderLive();
 if(current)render(null,current);else invalidate();
}
(function initLang(){
 let stored=null;try{stored=localStorage.getItem('aionDdpLang')}catch(e){}
 const qp=new URLSearchParams(location.search).get('lang');const q=qp?qp.toLowerCase():'';
 let l=I.LANGS.includes(q)?q:(I.LANGS.includes(stored)?stored:'zh');
 if(I.LANGS.includes(q)){try{localStorage.setItem('aionDdpLang',q)}catch(e){}}
 setLang(l,{persist:false});
 $('langSel').addEventListener('change',e=>{const nl=e.target.value;setLang(nl);try{const u=new URL(location.href);u.searchParams.set('lang',lang);history.replaceState(null,'',u.pathname+u.search+u.hash)}catch(err){}});
})();
carton({count:50,length_cm:60,width_cm:50,height_cm:40,gross_kg:10});for(const mode of Object.keys(labels))channel(mode);set('entry',E.todayCN());invalidate();
})();
