/* AION DDP v3 — pure offline calculation engine. No I/O or execution authorization. */
(function(root,factory){const e=factory();if(typeof module==='object'&&module.exports)module.exports=e;else root.AionDDP=e;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const VERSION='AION_DDP_V32_20261226';
const MODES=['LCL','AIR','EXPRESS','FCL'];
const COST_FIELDS=['origin','surcharge','destination','last_mile','broker','other'];
const CONTAINERS={
 '20GP':{l:589,w:235,h:239,volume:28,payload:28300},
 '40GP':{l:1203,w:235,h:239,volume:57,payload:28870},
 '40HQ':{l:1203,w:235,h:269,volume:65,payload:28690},
 '45HQ':{l:1355,w:235,h:269,volume:73,payload:27650}
};
const RULE_SOURCES={
 US:'https://cbpcomplaints.cbp.gov/s/article/Article1126?language=en_US',
 US_MPF:'https://www.govinfo.gov/content/pkg/FR-2026-07-31/html/2026-15530.htm',
 US_HMF:'https://www.law.cornell.edu/cfr/text/19/24.24',
 US_INFORMAL:'https://www.law.cornell.edu/cfr/text/19/143.21',
 US_FORMAL_REQUIRED:'https://www.law.cornell.edu/cfr/text/19/143.22',
 US_VALUE:'https://www.law.cornell.edu/cfr/text/19/152.103',
 US_7501:'https://www.reginfo.gov/public/do/DownloadDocument?objectID=164267701',
 KR_VAT_EXEMPT:'https://www.law.go.kr/법령/부가가치세법/제27조',
 KR:'https://unipass.customs.go.kr/clip/lworsrch/openULS0101032Q.do?lworAdmnRulNo=001556&lworUtSrno=44&pmgtDtTpNo=2025122301',
 KR_VAT:'https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1032155397',
 CONTAINER:'https://www.maersk.com/support/faqs/cargo-weight-limit',
 EXPRESS:'https://www.dhl.com/discover/en-gb/ship-with-dhl/products-and-services/weight-and-dimensions'
};
function gcd(a,b){a=a<0n?-a:a;b=b<0n?-b:b;while(b){const r=a%b;a=b;b=r}return a||1n}
class R{
 constructor(n,d=1n){if(!d)throw Error('ZERO_DIVISOR');if(d<0n){n=-n;d=-d}const g=gcd(n,d);this.n=n/g;this.d=d/g;}
 add(x){x=rat(x);return new R(this.n*x.d+x.n*this.d,this.d*x.d)}
 sub(x){x=rat(x);return new R(this.n*x.d-x.n*this.d,this.d*x.d)}
 mul(x){x=rat(x);return new R(this.n*x.n,this.d*x.d)}
 div(x){x=rat(x);return new R(this.n*x.d,this.d*x.n)}
 cmp(x){x=rat(x);const a=this.n*x.d-x.n*this.d;return a>0n?1:a<0n?-1:0}
 floor(){return this.n>=0n?this.n/this.d:(this.n-this.d+1n)/this.d}
 ceil(){return -new R(-this.n,this.d).floor()}
 num(){const v=Number(this.n)/Number(this.d);if(!Number.isFinite(v)||Math.abs(v)>1e13)throw Error('OUTPUT_RANGE');return v}
}
function rat(x){if(x instanceof R)return x;if(typeof x==='bigint')return new R(x);if(typeof x!=='string'&&typeof x!=='number')throw Error('INVALID_NUMBER');const s=String(x).trim();if(!/^-?\d+(?:\.\d{1,6})?$/.test(s))throw Error('INVALID_DECIMAL '+s);const neg=s.startsWith('-'),parts=(neg?s.slice(1):s).split('.'),d=10n**BigInt((parts[1]||'').length);return new R((BigInt(parts[0])*d+BigInt(parts[1]||'0'))*(neg?-1n:1n),d);}
const zero=rat(0),one=rat(1);
function val(x,name,{min=0,max=1000000000,integer=false,optional=false,positive=false}={}){if((x===null||x===undefined||x==='')&&optional)return null;let a;try{a=rat(x)}catch(e){throw Error('INVALID_'+name)}if(a.cmp(min)<0||a.cmp(max)>0||(positive&&a.cmp(0)<=0)||(integer&&a.d!==1n))throw Error('INVALID_'+name);return a}
function max(...xs){return xs.reduce((a,b)=>a.cmp(b)>=0?a:b)}
function min(...xs){return xs.reduce((a,b)=>a.cmp(b)<=0?a:b)}
function ceilStep(x,s){if(s.cmp(0)<=0)throw Error('INVALID_ROUNDING_STEP');return s.mul(x.div(s).ceil())}
function cents(x){x=rat(x);if(x.cmp(0)<0)return new R(-cents(new R(-x.n,x.d)).n,cents(new R(-x.n,x.d)).d);return new R(x.mul(100).add('0.5').floor(),100n)}
function money(x){return cents(x).num()}
function sum(xs){return xs.reduce((a,b)=>a.add(b),zero)}
function date(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;let d=new Date(s+'T00:00:00Z');return !Number.isNaN(+d)&&d.toISOString().slice(0,10)===s}
function todayCN(){return new Date(Date.now()+8*3600000).toISOString().slice(0,10)}
function validText(v,n=300){return typeof v==='string'&&v.trim().length>0&&v.length<=n}
function httpUrl(s){try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)&&!!u.hostname&&!u.username&&!u.password&&!u.hostname.endsWith('.invalid')&&!u.hostname.endsWith('.local')&&u.hostname!=='localhost'}catch(e){return false}}
function stable(x){if(x===null||typeof x!=='object')return JSON.stringify(x);if(Array.isArray(x))return '['+x.map(stable).join(',')+']';return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}'}
function clone(x){return JSON.parse(JSON.stringify(x))}
function readCartons(cartons){if(!Array.isArray(cartons)||!cartons.length||cartons.length>100)throw Error('INVALID_CARTONS');let boxes=zero,kg=zero,cbm=zero;const rows=cartons.map((x,i)=>{
 const n=val(x.count,'BOX_COUNT_'+i,{integer:true,positive:true,max:1000000}),l=val(x.length_cm,'LENGTH_'+i,{positive:true,max:3000}),w=val(x.width_cm,'WIDTH_'+i,{positive:true,max:3000}),h=val(x.height_cm,'HEIGHT_'+i,{positive:true,max:3000}),g=val(x.gross_kg,'GROSS_'+i,{positive:true,max:100000});
 const cubic=l.mul(w).mul(h),v=cubic.div(1000000);boxes=boxes.add(n);kg=kg.add(n.mul(g));cbm=cbm.add(n.mul(v));return {n,l,w,h,g,v,cubic,stackable:x.stackable!==false,rotate:x.rotate!==false};});
 return {rows,boxes,kg,cbm,density:kg.div(cbm),wm:max(cbm,kg.div(1000))};
}
function weights(m,rule={}){const step=val(rule.step??'0.5','STEP_KG',{positive:true,max:1000}),divisor=val(rule.divisor??5000,'DIVISOR',{positive:true,max:100000}),mode=rule.mode??'PIECE',minimum=val(rule.minimum??0,'MIN_KG');if(!['PIECE','TOTAL'].includes(mode))throw Error('INVALID_WEIGHT_MODE');
 const volumetric=m.cbm.mul(1000000).div(divisor);let charge;
 if(mode==='TOTAL')charge=ceilStep(max(m.kg,volumetric,minimum),step);
 else charge=ceilStep(max(sum(m.rows.map(x=>ceilStep(max(x.g,x.cubic.div(divisor)),step).mul(x.n))),minimum),step);
 return {charge,volumetric,mode,divisor,step};}
function packing(m,config={}){const type=config.type??'40HQ';if(!Object.hasOwn(CONTAINERS,type))throw Error('INVALID_CONTAINER');const def=CONTAINERS[type],l=val(config.l??def.l,'CONTAINER_L',{positive:true,max:1500}),w=val(config.w??def.w,'CONTAINER_W',{positive:true,max:300}),h=val(config.h??def.h,'CONTAINER_H',{positive:true,max:350});
 const volume=val(config.volume??def.volume,'CONTAINER_VOLUME',{positive:true,max:100}),payload=val(config.payload??def.payload,'CONTAINER_PAYLOAD',{positive:true,max:50000});
 if(volume.cmp(l.mul(w).mul(h).div(1000000))>0)throw Error('CONTAINER_VOLUME_EXCEEDS_GEOMETRY');
 const lower=max(new R(m.cbm.div(volume).ceil()),new R(m.kg.div(payload).ceil()));let total=zero;const details=[];
 for(const x of m.rows){const a=x.l,b=x.w,c=x.h,orient=x.rotate?[[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]:[[a,b,c]];
 // For non-stackable packages vertical count is one. Every orientation must fit the height.
 const slots=orient.map(([u,v,z])=>z.cmp(h)>0?0n:l.div(u).floor()*w.div(v).floor()*(x.stackable?h.div(z).floor():1n));
 const cap=min(new R(slots.reduce((a,b)=>a>b?a:b,0n)),new R(volume.div(x.v).floor()),new R(payload.div(x.g).floor()));
 if(cap.cmp(0)<=0)return {type,status:'NOT_FEASIBLE',reason:'CARTON_EXCEEDS_FIT_OR_PAYLOAD',lower_bound:lower.num(),count:null};
 const count=new R(x.n.div(cap).ceil());total=total.add(count);details.push({cartons:x.n.num(),max_per_container:cap.num(),containers:count.num()});}
 let count=total.num(),status='CONSERVATIVE_GROUP_GRID_ESTIMATE';if(config.booked_count!==undefined&&config.booked_count!==null&&config.booked_count!==''){const b=val(config.booked_count,'BOOKED_CONTAINER_COUNT',{integer:true,positive:true,max:1000000});if(b.cmp(lower)<0||config.confirmed!==true||!httpUrl(config.booking_source))throw Error('BOOKED_CONTAINER_EVIDENCE_OR_CAPACITY_INVALID');count=b.num();status='DECLARED_CONFIRMED_CONTAINER_COUNT';}return {type,status,count,conservative_count:total.num(),lower_bound:lower.num(),detail:details,confirmed:config.confirmed===true,booking_source:config.booking_source??null,source:RULE_SOURCES.CONTAINER,limitation:'Dedicated grid containers per carton group; not 3D mixed optimization, load distribution, pallet, booking or door-clearance approval.'};}
function measure(cartons,settings={}){const m=readCartons(cartons),lcl=ceilStep(max(m.wm,val(settings.lclMinimum??1,'LCL_MIN')),val(settings.lclStep??'0.1','LCL_STEP',{positive:true})),air=weights(m,{divisor:6000,mode:'TOTAL',...settings.air}),exp=weights(m,{divisor:5000,mode:'PIECE',...settings.express});
 return {boxes:m.boxes.num(),kg:m.kg.num(),cbm:m.cbm.num(),density:m.density.num(),wm:m.wm.num(),lcl:lcl.num(),air:air.charge.num(),air_vol:air.volumetric.num(),air_mode:air.mode,express:exp.charge.num(),express_vol:exp.volumetric.num(),express_mode:exp.mode,packing:packing(m,settings.container)};}
function feeValue(x,k,units,missing){if(x===null||x===undefined||x===''){missing.push('FEE_UNKNOWN_'+k.toUpperCase());return zero}let scope='SHIPMENT',value=x;if(typeof x==='object'){scope=x.scope;value=x.amount;if(!['SHIPMENT','CONTAINER','PACKAGE','CHARGE_UNIT'].includes(scope))throw Error('INVALID_FEE_SCOPE_'+k);}
 const amount=val(value,'FEE_'+k);if(scope==='CONTAINER'&&units.containers===null)throw Error('FEE_SCOPE_CONTAINER_WITHOUT_FCL');const q=scope==='CONTAINER'?units.containers:scope==='PACKAGE'?units.boxes:scope==='CHARGE_UNIT'?units.charge:1;return cents(amount.mul(q));}
function tariffPlan(req,c,base,goods,goodsExact,fee,preSurcharge,ins,freight,flags,asof){const p={...(req.tax||{}),...(c.tax||{})},dest=req.destination,mode=c.mode,sea=mode==='FCL'||mode==='LCL';
 const missing=[];if(!date(req.entry_date)||req.entry_date<asof)missing.push('ENTRY_DATE_UNKNOWN_OR_PAST');
 if(!validText(req.origin,2)||!validText(req.hs_code,14)||!/^\d{8,12}$/.test(req.hs_code.replace(/[. -]/g,'')))missing.push('ORIGIN_OR_NATIONAL_HS_UNCONFIRMED');
 if(p.confirmed!==true||!httpUrl(p.source_url)||!date(p.effective_from)||!date(p.effective_to)||!date(req.entry_date)||p.effective_from>req.entry_date||p.effective_to<req.entry_date||p.origin!==req.origin||p.destination!==dest||String(p.hs_code)!==String(req.hs_code))missing.push('TARIFF_EVIDENCE_SCOPE_OR_DATE_UNCONFIRMED');
 if(p.fta_requested===true&&!(p.certificate===true&&p.origin_criteria===true&&p.transit_eligible===true&&p.fta_eligibility_confirmed===true))missing.push('FTA_EVIDENCE_INCOMPLETE');
 let value;
 const adjustment=val(p.valuation_adjustment??0,'VALUATION_ADJUSTMENT',{min:-100000000,max:100000000});
 if(adjustment.cmp(0)!==0&&!validText(p.adjustment_reason))missing.push('VALUATION_ADJUSTMENT_REASON_REQUIRED');
 if(dest==='US'){value=goodsExact.add(adjustment);if(p.valuation_confirmed!==true)missing.push('US_TRANSACTION_VALUE_UNCONFIRMED');}
 else if(dest==='KR'){value=base.add(freight).add(preSurcharge).add(ins).add(adjustment);if(p.valuation_confirmed!==true)missing.push('KR_CUSTOMS_VALUE_UNCONFIRMED');}
 else{value=val(p.customs_value,'CUSTOMS_VALUE',{optional:true});if(value===null||p.valuation_confirmed!==true)missing.push('MANUAL_CUSTOMS_VALUE_REQUIRED');if(req.channels.filter(x=>x.rate!==undefined&&x.rate!==null&&x.rate!==''&&x.scope!=='DDP_INCLUDED').length>1&&c.tax?.customs_value===undefined&&p.common_base_confirmed!==true)missing.push('MANUAL_CHANNEL_TAX_BASE_REQUIRED');}
 if(value&&value.cmp(0)<0)throw Error('NEGATIVE_CUSTOMS_VALUE');const exactValue=value;if(value)value=cents(value);
 let parts=[],duty=zero,rawDuty=zero;const rounding=p.duty_rounding||'PER_COMPONENT';if(!['PER_COMPONENT','AGGREGATE'].includes(rounding))throw Error('INVALID_DUTY_ROUNDING');
 if(!Array.isArray(p.components)||!p.components.length||p.components.length>30)missing.push('DUTY_COMPONENTS_REQUIRED');
 else if(value!==null){let keys=new Set();for(const part of p.components){if(!validText(part.code,80)||keys.has(part.code)||!['PERCENT','FIXED'].includes(part.kind))throw Error('INVALID_OR_DUPLICATE_DUTY_COMPONENT');keys.add(part.code);const rate=val(part.value,'DUTY_COMPONENT',{max:part.kind==='PERCENT'?1000:1000000000});const raw=part.kind==='PERCENT'?value.mul(rate).div(100):rate;rawDuty=rawDuty.add(raw);const amount=cents(raw);parts.push({code:part.code,kind:part.kind,value:rate.num(),amount:amount.num()});duty=duty.add(amount);}}
 const componentDuty=duty,aggregateDuty=cents(rawDuty);if(rounding==='AGGREGATE')duty=aggregateDuty;const dutyRounding={method:rounding,per_component:componentDuty.num(),aggregate:aggregateDuty.num(),aggregate_minus_components:aggregateDuty.sub(componentDuty).num(),filing_rounding_verified:false};
 let mpf=zero,hmf=zero,hmfAssessed=zero,hmfReason='NOT_APPLICABLE',other=val(p.other_import_tax,'OTHER_IMPORT_TAX',{optional:true});if(other===null){missing.push('OTHER_IMPORT_TAX_UNKNOWN');other=zero;}const otherExact=other;other=cents(other);
 if(dest==='US'&&value!==null){const informal=['INFORMAL_AUTO','INFORMAL_MANUAL','INFORMAL_CBP'].includes(p.entry_type);
  const over2500=exactValue.cmp('2500')>0;
  const eligibility=p.informal_eligibility||'UNKNOWN',ch99=p.chapter99_iii_iv||'UNKNOWN';
  if(!['ELIGIBLE','NOT_ELIGIBLE','UNKNOWN'].includes(eligibility)||!['YES','NO','UNKNOWN'].includes(ch99))throw Error('INVALID_INFORMAL_CLASSIFICATION');
  const detected99=(Array.isArray(p.components)?p.components:[]).some(x=>/\b990[34](?:[. -]?\d|\b)/i.test(String(x.code)))||/^990[34]/.test(String(req.hs_code).replace(/[. -]/g,''));
  const article=val(p.chapter99_article_value_usd,'CHAPTER99_ARTICLE_VALUE',{optional:true});
  if(article!==null&&article.cmp(exactValue)>0)missing.push('US_CHAPTER99_ARTICLE_VALUE_CONFLICT');
  const ch99Over=ch99==='YES'&&article!==null&&article.cmp(250)>0;
  const classificationOK=(ch99==='NO'||ch99==='YES'&&article!==null)&&validText(p.chapter99_evidence)&&!(detected99&&ch99==='NO');
  const eligible=eligibility==='ELIGIBLE'&&validText(p.informal_basis)&&classificationOK&&!over2500&&!ch99Over&&p.formal_required!==true;
  const ineligible=over2500||ch99Over&&classificationOK||eligibility==='NOT_ELIGIBLE'&&validText(p.informal_basis)||p.formal_required===true&&validText(p.informal_basis);
  if((informal||sea)&&eligibility==='ELIGIBLE'&&!eligible)missing.push('US_INFORMAL_ELIGIBILITY_CONFLICT_OR_UNCONFIRMED');
  if((informal||sea)&&detected99&&ch99==='NO')missing.push('US_CHAPTER99_CLASSIFICATION_CONFLICT');
  if(informal&&over2500)missing.push('US_INFORMAL_ENTRY_NOT_ELIGIBLE_OVER_2500');
  if(informal&&ch99Over)missing.push('US_CHAPTER99_ARTICLE_OVER_250');
  if(informal&&!eligible)missing.push('US_INFORMAL_ELIGIBILITY_REQUIRED');
  if(!date(req.entry_date)||req.entry_date<'2026-10-01'||req.entry_date>'2027-09-30')missing.push('US_MPF_RULE_OUT_OF_VERSION');
  else if(p.entry_type==='FORMAL')mpf=cents(min(max(value.mul('0.003464'),rat('34.58')),rat('670.86')));
  else if(p.entry_type==='FORMAL_MANUAL')mpf=cents(min(max(value.mul('0.003464'),rat('34.58')),rat('670.86')).add('4.15'));
  else if(p.entry_type==='INFORMAL_AUTO')mpf=rat('2.77');else if(p.entry_type==='INFORMAL_MANUAL')mpf=rat('8.30');else if(p.entry_type==='INFORMAL_CBP')mpf=rat('12.45');
  else if(p.entry_type==='EXEMPT'&&validText(p.mpf_exemption_reason))mpf=zero;else missing.push('US_ENTRY_TYPE_REQUIRED');
  // Eligibility, not the chosen filing type, controls the informal shipment exemption.
  if(sea){
   if(eligible)hmfReason='INFORMAL_ELIGIBLE';
   else if(p.hmf==='EXEMPT'&&validText(p.hmf_exemption_reason)&&httpUrl(p.hmf_exemption_source)){hmfReason='DECLARED_OTHER_EXEMPTION';}
   else if(!ineligible)missing.push('US_HMF_INFORMAL_ELIGIBILITY_REQUIRED');
   else if(!/^\d{4}$/.test(String(p.hmf_port_code??''))||typeof p.hmf_port_covered!=='boolean'||!httpUrl(p.hmf_port_evidence))missing.push('US_HMF_PORT_COVERAGE_REQUIRED');
   else if(p.hmf_port_covered===false){if(p.hmf==='APPLICABLE')missing.push('US_HMF_PORT_SCOPE_CONFLICT');else hmfReason='DECLARED_NON_COVERED_PORT';}
   else if(p.hmf==='APPLICABLE'){hmfAssessed=cents(value.mul('0.00125'));hmf=hmfAssessed;hmfReason='COVERED_PORT_ASSESSED';}
   else missing.push('US_HMF_SCOPE_REQUIRED');
  }
  // Form 7501 sole-payment collection exception. No fee is silently waived.
  if(hmf.cmp(0)>0&&hmf.cmp(3)<=0&&duty.cmp(0)===0&&rawDuty.cmp(0)===0&&mpf.cmp(0)===0&&otherExact.cmp(0)===0){
   if(p.hmf_sole_payment_confirmed===true&&httpUrl(p.hmf_sole_payment_source)){hmf=zero;hmfReason='SOLE_PAYMENT_LE_3_NOT_COLLECTED';}
   else hmfReason='SOLE_PAYMENT_LE_3_REVIEW_INCLUDED_CONSERVATIVELY';
  }
 }
 const vatRate=val(p.vat_rate,'VAT_RATE',{optional:true,max:1000});let vat=null,vatBase=null;
 if(vatRate===null)missing.push('VAT_RATE_UNKNOWN');
 else if(value!==null){if(dest==='US'){if(vatRate.cmp(0)!==0)missing.push('US_FEDERAL_IMPORT_VAT_NOT_APPLICABLE');vatBase=zero;vat=zero;}
  else if(dest==='KR'){if(vatRate.cmp(10)!==0&&vatRate.cmp(0)!==0)missing.push('KR_VAT_RATE_UNSUPPORTED');if(vatRate.cmp(0)===0&&!(p.kr_vat_exempt_confirmed===true&&validText(p.kr_vat_exemption_reason)&&httpUrl(p.kr_vat_exemption_source)))missing.push('KR_VAT_EXEMPTION_EVIDENCE_REQUIRED');vatBase=value.add(duty).add(other);vat=cents(vatBase.mul(vatRate).div(100));}
  else if(p.vat_basis==='CUSTOMS_DUTY_OTHER'){vatBase=value.add(duty).add(other);vat=cents(vatBase.mul(vatRate).div(100));}
  else if(p.vat_basis==='EXPLICIT'){vatBase=val(p.vat_base,'VAT_BASE',{optional:true});if(vatBase===null)missing.push('MANUAL_VAT_BASE_REQUIRED');else vat=cents(vatBase.mul(vatRate).div(100));}
  else if(p.vat_basis==='NONE'&&vatRate.cmp(0)===0){vat=zero;vatBase=zero;}else missing.push('VAT_BASIS_REQUIRED');}
 if(missing.length){flags.push(...missing);return {status:'UNCONFIRMED',customs_value:value?.num()??null,conditional_components:parts,conditional_duty:parts.length?duty.num():null,conditional_vat:vat?.num()??null,duty_rounding:dutyRounding,hmf_assessed:hmfAssessed.num(),hmf_reason:hmfReason,source_url:p.source_url??null,missing};}
 return {status:'DECLARED_RULE_ESTIMATE',customs_value:value.num(),duty:duty.num(),components:parts,duty_rounding:dutyRounding,vat:vat.num(),vat_base:vatBase.num(),mpf:mpf.num(),hmf:hmf.num(),hmf_assessed:hmfAssessed.num(),hmf_reason:hmfReason,other_import_tax:other.num(),total:sum([duty,vat,mpf,hmf,other]).num(),source_url:p.source_url,effective_from:p.effective_from,effective_to:p.effective_to,sources:dest==='US'?[RULE_SOURCES.US,RULE_SOURCES.US_MPF,RULE_SOURCES.US_HMF,RULE_SOURCES.US_INFORMAL,RULE_SOURCES.US_FORMAL_REQUIRED,RULE_SOURCES.US_VALUE,RULE_SOURCES.US_7501]:dest==='KR'?[RULE_SOURCES.KR,RULE_SOURCES.KR_VAT,RULE_SOURCES.KR_VAT_EXEMPT]:[],authenticated:false};
}
function calculate(req,asof=todayCN()){
 if(!req||typeof req!=='object'||!date(asof))throw Error('INVALID_REQUEST');if(!validText(req.product??'',200)||!validText(req.destination,2)||!validText(req.origin,2)||!validText(req.named_place??'',200)||!/^([A-Z]{2})$/.test(req.destination)||!/^([A-Z]{2})$/.test(req.origin))throw Error('PRODUCT_ROUTE_REQUIRED');
 const settings=req.settings||{},m=readCartons(req.cartons),measurements=measure(req.cartons,settings),goodsUnit=val(req.unit_price,'GOODS_UNIT',{optional:true}),goodsQty=val(req.quantity,'GOODS_QUANTITY',{optional:true,integer:true,positive:true,max:100000000}),goodsExact=goodsUnit===null||goodsQty===null?null:goodsUnit.mul(goodsQty),goods=goodsExact===null?null:cents(goodsExact);
 if(!['EXW','FOB','FCA'].includes(req.price_basis))throw Error('INVALID_PRICE_BASIS');
 if(!Array.isArray(req.channels)||req.channels.length>100)throw Error('INVALID_CHANNELS');
 const names=new Set(),results=[],globalFlags=[];if(goods===null)globalFlags.push('GOODS_PRICE_OR_QTY_MISSING');
 if(req.import_clearance_confirmed!==true)globalFlags.push('IMPORTER_OF_RECORD_OR_CLEARANCE_UNCONFIRMED');
 if(req.shipping_eligibility_confirmed!==true)globalFlags.push('TRANSPORT_ELIGIBILITY_UNCONFIRMED');
 if(req.demo===true)globalFlags.push('DEMO_NO_COMMERCIAL_QUOTE');
 if(!/^\d{8,12}$/.test(String(req.hs_code??'').replace(/[. -]/g,'')))globalFlags.push('NATIONAL_HS_UNCONFIRMED');
 if(!date(req.entry_date)||req.entry_date<asof)globalFlags.push('ENTRY_DATE_UNKNOWN_OR_PAST');
 for(const c of req.channels){if(!validText(c.id,100)||names.has(c.id)||!MODES.includes(c.mode))throw Error('INVALID_CHANNEL_ID_OR_MODE');names.add(c.id);const flags=[...globalFlags];if(c.rate===null||c.rate===undefined||c.rate==='')continue;
 const validity=c.quote_validity_basis||'ENTRY';
 if(!date(c.valid_until)||!date(req.entry_date))flags.push('QUOTE_EXPIRED_OR_DATE_UNCONFIRMED');
 else if(validity==='BOOKING'){
  if(!date(c.booking_date)||c.booking_date>asof||c.booking_date>c.valid_until||c.booking_date>req.entry_date||c.booking_confirmed!==true||!httpUrl(c.booking_evidence))flags.push('QUOTE_BOOKING_EVIDENCE_REQUIRED');
 }else if(validity==='ENTRY'){if(c.valid_until<asof)flags.push('QUOTE_EXPIRED_OR_DATE_UNCONFIRMED');if(c.valid_until<req.entry_date)flags.push('QUOTE_EXPIRES_BEFORE_ENTRY');}
 else flags.push('QUOTE_VALIDITY_SCOPE_UNCONFIRMED');
 if(!validText(c.provider,100)||!httpUrl(c.source_url))flags.push('QUOTE_SOURCE_UNCONFIRMED');
 if(c.scope_confirmed!==true)flags.push('QUOTE_SCOPE_UNCONFIRMED');
 const eta=val(c.eta_days,'ETA_DAYS',{optional:true,positive:true,max:3650});
 const sea=c.mode==='LCL'||c.mode==='FCL';if(req.price_basis==='FOB'&&!sea)flags.push('FOB_NOT_APPLICABLE_TO_NON_MARITIME');
 const rate=val(c.rate,'RATE_'+c.id),pk=c.mode==='FCL'?packing(m,{...settings.container,...c.container}):null;
 const w=c.mode==='AIR'?weights(m,{divisor:6000,mode:'TOTAL',...settings.air,...c.weight_rule}):c.mode==='EXPRESS'?weights(m,{divisor:5000,mode:'PIECE',...settings.express,...c.weight_rule}):null;
 const charge=c.mode==='FCL'?(pk.count===null?null:rat(pk.count)):c.mode==='LCL'?ceilStep(max(m.wm,val(c.minimum??settings.lclMinimum??1,'LCL_MIN')),val(c.step??settings.lclStep??'0.1','LCL_STEP',{positive:true})):w.charge;
 if(charge===null){results.push({id:c.id,mode:c.mode,status:'NOT_FEASIBLE',flags:[...flags,'CONTAINER_NOT_FEASIBLE'],packing:pk,ddp:null});continue;}
 if(pk&&!pk.confirmed)flags.push('CONTAINER_PACKING_UNCONFIRMED');
 if(w&&c.max_piece_kg!==undefined&&c.max_piece_kg!==null&&c.max_piece_kg!==''){const cap=val(c.max_piece_kg,'MAX_PIECE',{positive:true});if(m.rows.some(x=>x.g.cmp(cap)>0))flags.push('CARRIER_PIECE_LIMIT_EXCEEDED');}
 if(w&&c.weight_rule_confirmed!==true)flags.push('CARRIER_WEIGHT_RULE_UNCONFIRMED');
 const scope=c.scope??'UNBUNDLED',f={};const units={containers:pk?pk.count:null,boxes:m.boxes,charge};
 // Tax-inclusive quote must be an explicitly confirmed total, not a rate per kg. Never re-add taxes/fees.
 if(scope==='DDP_INCLUDED'){
   if(c.all_in_costs_confirmed!==true||c.rate_kind!=='SHIPMENT_TOTAL'||c.total_covers_goods!==true&&c.total_covers_goods!==false)flags.push('DDP_INCLUDED_SCOPE_UNCONFIRMED');
   if(Object.values(c.fees||{}).some(x=>x!==null&&x!==''&&x!==undefined&&val(typeof x==='object'?x.amount:x,'BUNDLED_FEE').cmp(0)!==0))flags.push('DDP_BUNDLED_EXTRA_FEE_CONFLICT');
   if(c.insurance_pct!==undefined&&c.insurance_pct!==null&&c.insurance_pct!==''&&val(c.insurance_pct,'BUNDLED_INSURANCE').cmp(0)!==0) flags.push('DDP_BUNDLED_EXTRA_INSURANCE_CONFLICT');
   if(goods!==null&&c.total_covers_goods===true&&rate.cmp(goods)<0)flags.push('DDP_INCLUDES_GOODS_BELOW_GOODS_VALUE');
   const raw=goods===null?null:c.total_covers_goods===true?rate:goods.add(rate);
   // No numerical duty or tax inferred; source is the carrier's provided all-in quote.
   const ddp=raw===null||flags.length?null:money(raw);
   results.push({id:c.id,mode:c.mode,provider:c.provider,status:ddp===null?'REVIEW_REQUIRED':'PROVIDER_DDP_ESTIMATE',flags,charge:charge.num(),packing:pk,main_freight:null,ddp,conditional_total:raw===null?null:money(raw),tax:{status:'INCLUDED_NOT_INDEPENDENTLY_COMPUTED'},quote_source:c.source_url,valid_until:c.valid_until,quote_validity_basis:validity,booking_date:c.booking_date??null,ladder:[],delivered_cost_kind:'PROVIDER_ALL_IN',eta_days:eta?.num()??null});continue;
 }
 if(scope!=='UNBUNDLED'||(c.rate_kind!==undefined&&c.rate_kind!=='UNIT'))throw Error('INVALID_RATE_SCOPE');
 for(const k of COST_FIELDS)f[k]=feeValue(c.fees?.[k],k,units,flags);
 const surchargeStage=c.surcharge_stage||'UNKNOWN';let preSurcharge=f.surcharge,postSurcharge=zero;
 if(!['PRE_IMPORT','POST_IMPORT','SPLIT','UNKNOWN'].includes(surchargeStage))throw Error('INVALID_SURCHARGE_STAGE');
 if(surchargeStage==='POST_IMPORT'){preSurcharge=zero;postSurcharge=f.surcharge;}
 else if(surchargeStage==='SPLIT'){const post=val(c.surcharge_post_import_usd,'SURCHARGE_POST_IMPORT',{optional:true});if(post===null||post.cmp(f.surcharge)>0||post.cmp(cents(post))!==0)flags.push('SURCHARGE_SPLIT_INVALID');else{postSurcharge=post;preSurcharge=f.surcharge.sub(post);}}
 else if(f.surcharge.cmp(0)>0&&surchargeStage==='UNKNOWN')flags.push('SURCHARGE_STAGE_REQUIRED');
 if(surchargeStage!=='SPLIT'&&c.surcharge_post_import_usd!==undefined&&c.surcharge_post_import_usd!==null&&c.surcharge_post_import_usd!==''&&val(c.surcharge_post_import_usd,'SURCHARGE_POST_IMPORT').cmp(0)!==0)flags.push('SURCHARGE_SPLIT_INVALID');
 if(req.price_basis!=='EXW'&&f.origin.cmp(0)!==0)flags.push('ORIGIN_FEE_ALREADY_INCLUDED_IN_PRICE');
 const insrate=val(c.insurance_pct,'INSURANCE_RATE',{optional:true,max:100});if(insrate===null)flags.push('INSURANCE_UNKNOWN');
 const insurance=goods===null||insrate===null?zero:cents(goods.mul(insrate).div(100)),freight=cents(rate.mul(charge)),base=goods===null?null:goods.add(req.price_basis==='EXW'?f.origin:zero);
 let tax={status:'UNCONFIRMED'},ladder=[],ddp=null,partial=null,dap=null;
 if(base!==null){const main=base.add(freight).add(preSurcharge),cif=main.add(insurance);dap=cif.add(postSurcharge).add(f.destination).add(f.last_mile).add(f.other);
  ladder.push({term:req.price_basis,value:goods.num()});if(req.price_basis==='EXW')ladder.push({term:sea?'FOB':'FCA',value:base.num()});
  ladder.push({term:sea?'CFR':'CPT',value:main.num()},{term:sea?'CIF':'CIP',value:cif.num()},{term:'DAP',value:dap.num()});
  tax=tariffPlan(req,c,base,goods,goodsExact,f,preSurcharge,insurance,freight,flags,asof);
  partial=dap.add(f.broker);
  if(tax.status==='DECLARED_RULE_ESTIMATE'){const full=partial.add(tax.total);if(!flags.length){ddp=money(full);ladder.push({term:'DDP_ESTIMATE',value:ddp});}else tax.conditional_total=money(full);}
 }
 results.push({id:c.id,mode:c.mode,provider:c.provider,status:ddp===null?'REVIEW_REQUIRED':'DDP_ESTIMATE',flags:[...new Set(flags)],charge:charge.num(),packing:pk,weight_mode:w?.mode??null,
  main_freight:freight.num(),fees:Object.fromEntries(Object.entries(f).map(([k,v])=>[k,v.num()])),surcharge_breakdown:{stage:surchargeStage,pre_import:preSurcharge.num(),post_import:postSurcharge.num()},insurance:insurance.num(),dap:dap?.num()??null,partial_before_tax:partial?.num()??null,ddp,conditional_total:tax.conditional_total??null,tax,ladder,valid_until:c.valid_until,quote_validity_basis:validity,booking_date:c.booking_date??null,quote_source:c.source_url,delivered_cost_kind:'COMPONENT_ESTIMATE',eta_days:eta?.num()??null});
 }
 const eligible=results.filter(r=>r.ddp!==null).sort((a,b)=>a.ddp-b.ddp||a.id.localeCompare(b.id)),best=eligible[0]??null;
 const fx=val(req.display_fx,'DISPLAY_FX',{optional:true,positive:true,max:1000000});
 if(fx!==null&&!/^[A-Z]{3}$/.test(req.display_currency??'CNY'))throw Error('INVALID_DISPLAY_CURRENCY');
 const lcl=results.filter(r=>r.mode==='LCL'&&r.main_freight!==null&&r.main_freight!==undefined&&r.charge>0),fcl=results.filter(r=>r.mode==='FCL'&&r.main_freight!==null&&r.main_freight!==undefined&&r.charge>0);
 const breakEven=lcl.flatMap(l=>fcl.filter(f=>l.main_freight>0).map(f=>({lcl:l.id,fcl:f.id,one_container_main_wm_threshold:Math.round((f.main_freight/f.charge)/(l.main_freight/l.charge)*1000)/1000,full_cost_difference:l.ddp!==null&&f.ddp!==null?money(rat(f.ddp).sub(l.ddp)):null,note:'MAIN_FREIGHT_ONLY_THRESHOLD; actual container count and fees differ'})));
 const comparable=eligible.map(r=>({id:r.id,mode:r.mode,ddp:r.ddp,per_unit:goodsQty?money(rat(r.ddp).div(goodsQty)):null,display_currency:req.display_currency??'CNY',display_cost:fx===null?null:money(rat(r.ddp).mul(fx))}));
 return {version:VERSION,as_of:asof,scope:{origin:req.origin,destination:req.destination,hs_code:req.hs_code,named_place:req.named_place,entry_date:req.entry_date,product:req.product,price_basis:req.price_basis,quantity:goodsQty?.num()??null},measurements,break_even:breakEven,goods_value:goods?.num()??null,channels:results,best_channel:best?.id??null,comparable,global_flags:globalFlags,
  status:best?'ESTIMATE_READY':'REVIEW_REQUIRED',commercial_verified:false,execution_authorized:false,quote_exportable:!!best,quote_kind:'NON_BINDING_ESTIMATE',input_snapshot:stable(req),fx_note:fx===null?'DISPLAY_FX_UNKNOWN':'DISPLAY_FX_ONLY_NOT_CUSTOMS_FX'};
}
function guard(req,result,asof=todayCN()){if(!result||result.version!==VERSION||result.input_snapshot!==stable(req)||result.as_of!==asof)return {ok:false,reason:'STALE_RECALCULATE'};try{if(stable(result)!==stable(calculate(req,asof)))return {ok:false,reason:'RESULT_RECALCULATE_REQUIRED'};}catch(e){return {ok:false,reason:'RESULT_RECALCULATE_REQUIRED'};}if(!result.quote_exportable||!result.best_channel)return {ok:false,reason:'UNCONFIRMED_NO_EXPORT'};return {ok:true,reason:'NON_BINDING_ESTIMATE'};}
function quoteText(req,result,asof=todayCN()){const g=guard(req,result,asof);if(!g.ok)throw Error(g.reason);const r=result.channels.find(x=>x.id===result.best_channel);return ['AION DDP · NON-BINDING ESTIMATE / 非约束性测算',req.product+' | '+req.origin+' → '+req.destination+' | '+req.named_place,'HS '+req.hs_code+' | '+req.quantity+' pcs | '+req.price_basis,'Date '+asof+' / Valid until '+r.valid_until+' ('+r.quote_validity_basis+') / Entry '+req.entry_date+(r.booking_date?' / Booked '+r.booking_date:''),'Provider '+r.provider+' / '+r.mode+' / Charge '+r.charge,'DDP estimate USD '+r.ddp.toFixed(2),...r.ladder.map(x=>x.term+' USD '+x.value.toFixed(2)), 'Tax evidence '+(r.tax.source_url??'Provider all-in (not independently calculated)'), 'Rate quote '+r.quote_source,'Final broker/carrier confirmation required; no guarantee or execution.'].join('\n');}
function profit(input,result){const q=val(input.quantity,'PROFIT_QTY',{integer:true,positive:true}),sale=val(input.sale_per_unit,'SALE_PER_UNIT'),feePct=val(input.selling_fee_pct,'SALE_FEE',{max:100}),extra=val(input.other_selling_cost,'OTHER_SELLING_COST'),recover=val(input.recoverable_vat,'RECOVERABLE_VAT');const best=result.channels.find(r=>r.id===result.best_channel);
 if(!best||best.ddp===null)return {status:'REVIEW_REQUIRED',net:null};if(recover.cmp(best.tax.vat??0)>0||recover.cmp(0)>0&&input.vat_recovery_confirmed!==true)throw Error('VAT_RECOVERY_UNCONFIRMED_OR_EXCESS');
 const revenue=cents(q.mul(sale)),fees=cents(revenue.mul(feePct).div(100)),cash=rat(best.ddp),econ=cash.sub(recover),net=revenue.sub(fees).sub(extra).sub(econ);
 if(q.num()!==result.scope.quantity)throw Error('PROFIT_QUANTITY_MISMATCH');return {status:net.cmp(0)<0?'LOSS_RISK':'CONDITIONAL_PROFIT',revenue:revenue.num(),cash_landed:cash.num(),economic_landed:econ.num(),sales_fees:fees.num(),net:net.num(),margin_pct:revenue.cmp(0)>0?net.div(revenue).mul(100).num():null,conditional:true,execution_authorized:false};}
function scenario(req,variants,asof){if(!Array.isArray(variants)||!variants.length||variants.length>50)throw Error('INVALID_SCENARIOS');return variants.map(v=>{if(!validText(v.name,100))throw Error('SCENARIO_NAME_REQUIRED');const q=clone(req),mul=val(v.freight_multiplier,'FREIGHT_MULTIPLIER',{positive:true,max:10});for(let c of q.channels){if(c.scope==='DDP_INCLUDED'&&mul.cmp(1)!==0)throw Error('BUNDLED_FREIGHT_SCENARIO_UNSUPPORTED');if(c.rate!==null&&c.rate!==undefined&&c.rate!=='')c.rate=String(Number(rat(c.rate).mul(mul).mul(1000000).add('0.5').floor())/1000000);}if(v.extra_duty_pct!==undefined){if(q.channels.some(c=>c.scope==='DDP_INCLUDED'||c.tax?.components))throw Error('BUNDLED_TARIFF_SCENARIO_UNSUPPORTED');q.tax.components=[...q.tax.components,{code:'SCENARIO_EXTRA_ONLY',kind:'PERCENT',value:val(v.extra_duty_pct,'SCENARIO_DUTY',{max:1000}).num()}];}if(v.display_fx!==undefined)q.display_fx=v.display_fx;const out=calculate(q,asof);return {name:v.name,mode:'CONDITIONAL_NOT_FORECAST',status:out.status,best_channel:out.best_channel,ddp:out.comparable[0]?.ddp??null,display_cost:out.comparable[0]?.display_cost??null,flags:out.channels.flatMap(r=>r.flags),execution_authorized:false};});}
function optimize(candidates,asof){if(!Array.isArray(candidates)||!candidates.length||candidates.length>100)throw Error('INVALID_CANDIDATES');const rows=candidates.map((x,i)=>{const r=calculate(x.request,asof);let p=null;if(x.sales)p=profit(x.sales,r);return {id:x.id??String(i),origin:x.request.origin,destination:x.request.destination,quantity:x.request.quantity,status:r.status,ddp:r.comparable[0]?.ddp??null,per_unit:r.comparable[0]?.per_unit??null,channel:r.best_channel,net:p?.net??null,flags:r.channels.flatMap(c=>c.flags)};});
 return {rows,cost_rank:rows.filter(x=>x.per_unit!==null).sort((a,b)=>a.per_unit-b.per_unit).map(x=>x.id),profit_rank:rows.filter(x=>x.net!==null).sort((a,b)=>b.net-a.net).map(x=>x.id),basis:'EXPLICIT_CANDIDATES_ONLY_NOT_DEMAND_FORECAST',execution_authorized:false};}
function auditQuoteLines(lines){if(!Array.isArray(lines)||lines.length>300)throw Error('INVALID_LINES');let seen=new Map(),warnings=[],total=zero;for(const l of lines){if(!validText(l.id,100)||!validText(l.category,80)||!validText(l.scope,100)||l.currency!=='USD')throw Error('QUOTE_LINE_SCOPE_OR_CURRENCY_INVALID');const k=l.category.trim().toLowerCase()+'|'+l.scope.trim().toLowerCase(),amount=val(l.amount,'LINE_AMOUNT');if(seen.has(k)){const first=seen.get(k);warnings.push({code:first.amount.cmp(amount)===0?'DUPLICATE_COST_CANDIDATE':'CONFLICTING_COST_CANDIDATE',line_ids:[first.id,l.id],key:k});}else{seen.set(k,{id:l.id,amount});total=total.add(amount);}}return {status:warnings.length?'REVIEW_REQUIRED':'NO_DUPLICATE_BY_DECLARED_KEY',warnings,nonduplicate_subtotal:money(total),final_total:warnings.length?null:money(total),authenticated:false};}
function inspectLive(payload,asof=todayCN()){try{if(!payload||typeof payload!=='object'||typeof payload.as_of!=='string'||!date(payload.as_of.slice(0,10))||payload.as_of.slice(0,10)>asof)throw Error('INVALID_LIVE_DATE');const age=(Date.parse(asof+'T00:00:00Z')-Date.parse(payload.as_of.slice(0,10)+'T00:00:00Z'))/86400000;if(age>3)throw Error('STALE_LIVE_DATA');const fx=val(payload.fx?.rates?.CNY,'LIVE_FX',{positive:true,max:100});if(!validText(payload.tariffs?.version,80)||!date(payload.tariffs.checked_at)||payload.tariffs.checked_at>asof||!Array.isArray(payload.tariffs.rows)||payload.tariffs.rows.length>10000)throw Error('INVALID_LIVE_TARIFF_SCHEMA');return {status:'REFERENCE_ONLY',fx:fx.num(),as_of:payload.as_of,version:payload.tariffs.version,checked_at:payload.tariffs.checked_at,tariffs:payload.tariffs.rows.slice(0,100).map(x=>({destination:String(x.dest),hs6:String(x.hs),rate:Number.isFinite(x.duty_rate)?x.duty_rate:null,detail:String(x.duty_stack??'').slice(0,500),source:String(x.schedule??'').slice(0,200)})),authority:false};}catch(e){return {status:'UNAVAILABLE',reason:String(e.message),authority:false};}}
return {VERSION,CONTAINERS,RULE_SOURCES,measure,calculate,guard,quoteText,profit,scenario,optimize,auditQuoteLines,inspectLive,todayCN,stable};
});
