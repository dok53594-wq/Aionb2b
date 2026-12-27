(function(){
  var FX = 7.2, FEE_PCT = 0.044, FEE_FIX = 0.30;
  var IMG_DEMO = "data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'><rect width='120' height='120' fill='#E6F4EF'/><rect x='7' y='7' width='106' height='106' rx='16' fill='none' stroke='#0E7C66' stroke-width='2' stroke-dasharray='6 5'/><text x='60' y='52' text-anchor='middle' font-family='Arial,sans-serif' font-size='22' font-weight='800' fill='#0E7C66'>예시</text><text x='60' y='72' text-anchor='middle' font-family='sans-serif' font-size='11' font-weight='700' fill='#5C6B66'>가상 합성</text><text x='60' y='88' text-anchor='middle' font-family='sans-serif' font-size='9.5' fill='#5C6B66'>실제 상품 아님</text></svg>");
  var IMG_NONE = "data:image/svg+xml;charset=utf-8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'><rect width='120' height='120' fill='#EEF2F6'/><rect x='7' y='7' width='106' height='106' rx='16' fill='none' stroke='#B7C4BE' stroke-width='2' stroke-dasharray='6 5'/><g fill='none' stroke='#8FA39B' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'><rect x='38' y='42' width='44' height='34' rx='7'/><circle cx='60' cy='59' r='9'/><path d='M52 42l4-6h8l4 6'/></g><text x='60' y='96' text-anchor='middle' font-family='sans-serif' font-size='11' font-weight='700' fill='#5C6B66'>사진 미수집</text></svg>");

  var CANDS = [
    { id:"DEMO", cat:"예시", big:"예시", subcat:"가상 합성", demo:true, name:"검증 통과 예시 (가상 합성 상품)", img:IMG_DEMO, verdict:"go", vlabel:"예시 · 통과",
      sub:"실제 상품이 아니라 흐름을 보여 드리는 예시예요",
      cny:38, cnyShip:3, retail:44.99, priceNote:"예시 가정가",
      wh:5.28, ship:0.42, ddp:8.00, fee:2.28, reserve:2.00, profit:27.01, margin:60.04,
      wlow:25.96, sLow:19.18, sHigh:32.06, passLine:19.26,
      concl:"검증을 모두 통과하면 이런 결과가 나옵니다 — 남는 돈 $27.01, 마진 60.0%.",
      ok:["가상 합성 입력값","통과 흐름 예시","원장 합계 = $44.99 검산"],
      pend:["실제 상품·문서 아님","1688 실측 없음","실제 DDP·인증 확인 전"], link:null },

    { id:"921042475784", cat:"휴대폰 거치대", big:"생활용품", subcat:"휴대폰 거치대", name:"자석 휴대폰 거치대", img:"assets/cand-921042475784.jpg", verdict:"cond", vlabel:"조건부 가능",
      sub:"1688 사입가 ¥2.0 · 판매가 $34.99는 가정값",
      cny:2.0, cnyShip:6, retail:34.99, priceNote:"가정가 · Amazon 실측 아님",
      wh:0.28, ship:0.83, ddp:8.00, fee:1.84, reserve:4.50, profit:19.54, margin:55.84,
      wlow:19.49, sLow:12.71, sHigh:24.34, passLine:15.29,
      concl:"돈은 남아요. 다만 무게·인증·IP를 확인하기 전에는 팔지 마세요 — 확인되면 팔 수 있는 후보예요.",
      ok:["1688 제목에서 본 가격 ¥2.0","공급사 평점 4.33 · 거래 1,438건","업력 8년 · 슈퍼공장"],
      pend:["무게 미확인 (200g 모델로 가정)","인증(CE·FCC·CPC) 미확인","수요 조사 전"],
      link:"https://detail.1688.com/offer/921042475784.html" },

    { id:"904111948166", cat:"휴대폰 거치대", big:"생활용품", subcat:"휴대폰 거치대", name:"자석 휴대폰 거치대 · N52 에어백", img:IMG_NONE, verdict:"cond", vlabel:"조건부 가능",
      sub:"1688 사입가 ¥2.92 · 판매가 $34.99는 가정값",
      cny:2.92, cnyShip:6, retail:34.99, priceNote:"가정가 · Amazon 실측 아님",
      wh:0.41, ship:0.83, ddp:8.00, fee:1.84, reserve:4.50, profit:19.41, margin:55.47,
      wlow:19.33, sLow:12.55, sHigh:24.21, passLine:15.29,
      concl:"돈은 남아요. 품질 점수는 낮은 편(72)이라 무게·인증을 먼저 확인하세요.",
      ok:["1688 제목에서 본 가격 ¥2.92","공급사 평점 5.0 · 거래 7,385건","최소주문 2개"],
      pend:["무게 미확인 (200g 모델로 가정)","인증(CE·FCC·CPC) 미확인","수요 조사 전"],
      link:"https://detail.1688.com/offer/904111948166.html" },

    { id:"957591123310", cat:"휴대폰 거치대", big:"생활용품", subcat:"휴대폰 거치대", name:"자석 휴대폰 거치대 · 로고 커스텀", img:IMG_NONE, verdict:"cond", vlabel:"조건부 가능",
      sub:"1688 사입가 ¥2.0 · 판매가 $34.99는 가정값",
      cny:2.0, cnyShip:6, retail:34.99, priceNote:"가정가 · Amazon 실측 아님",
      wh:0.28, ship:0.83, ddp:8.00, fee:1.84, reserve:4.50, profit:19.54, margin:55.84,
      wlow:19.49, sLow:12.71, sHigh:24.34, passLine:15.29,
      concl:"돈은 남아요. 로고·캐릭터 문구가 있어 IP 확인이 꼭 필요해요.",
      ok:["1688 제목에서 본 가격 ¥2.0","공급사 평점 4.33 · 거래 1,309건","업력 7년 · 공장"],
      pend:["무게 미확인 (200g 모델로 가정)","인증(CE·FCC·CPC) 미확인","IP(로고·캐릭터) 확인 필요"],
      link:"https://detail.1688.com/offer/957591123310.html" },

    { id:"945318677118", cat:"휴대폰 거치대", big:"생활용품", subcat:"휴대폰 거치대", name:"자석 휴대폰 거치대 · IP 커스텀", img:IMG_NONE, verdict:"cond", vlabel:"조건부 가능",
      sub:"1688 사입가 ¥2.0 · 판매가 $34.99는 가정값",
      cny:2.0, cnyShip:6, retail:34.99, priceNote:"가정가 · Amazon 실측 아님",
      wh:0.28, ship:0.83, ddp:8.00, fee:1.84, reserve:4.50, profit:19.54, margin:55.84,
      wlow:19.49, sLow:12.71, sHigh:24.34, passLine:15.29,
      concl:"돈은 남아요. 캐릭터 IP가 들어가 있어 확인 없이는 팔 수 없어요.",
      ok:["1688 제목에서 본 가격 ¥2.0","공급사 평점 5.0 · 거래 1,121건","재구매율 28%"],
      pend:["무게 미확인 (200g 모델로 가정)","인증(CE·FCC·CPC) 미확인","IP(캐릭터) 확인 필요"],
      link:"https://detail.1688.com/offer/945318677118.html" },

    { id:"893365640391", cat:"RC 자동차", big:"장난감·취미", subcat:"RC 자동차", name:"1:64 레트로 미니 RC 자동차", img:"assets/cand-893365640391.jpg", verdict:"hold", vlabel:"보류",
      sub:"1688 사입가 ¥39.9 · 판매가 $30.62 (Amazon 실제 14건 중앙값)",
      cny:39.9, cnyShip:5, retail:30.62, priceNote:"Amazon 실제 가격",
      wh:5.54, ship:0.69, ddp:14.00, fee:1.65, reserve:4.50, profit:4.24, margin:13.85,
      wlow:3.13, sLow:-5.65, sHigh:9.30, passLine:9.30,
      concl:"지금은 보류예요. 배송·관세를 $6.24 아래로 낮추는 견적이 나오면 다시 볼게요.",
      ok:["1688 상세 원문 확인","무게 0.35kg (공급사 표기)","Amazon 실가 14건"],
      pend:["대량 단가·포장 치수 미확인","인증(CE·FCC·CPC) 미확인","수요 조사 전"],
      link:"https://detail.1688.com/offer/893365640391.html" }
  ];

  function money(v){ return (v<0?"−$":"$") + Math.abs(v).toFixed(2); }
  function won(v){ return "¥" + (Math.round(v*100)/100).toFixed(v<10?2:1); }
  var state = { q:"", f:"all", cat:"all", sub:"all", scen:"base", sort:"default", preset:"all", price:"all", page:1 };
  var PAGE_SIZE = 10;
  var pagerEl = document.getElementById("pager");
  var catsEl = document.getElementById("cats"), subsEl = document.getElementById("subs"), scenEl = document.getElementById("scen"), sortsEl = document.getElementById("sorts");
  var chipsEl = document.getElementById("chips"), rowsEl = document.getElementById("rows"), emptyEl = document.getElementById("empty");

  function counts(){
    return { all:CANDS.length, cond:CANDS.filter(function(c){return c.verdict==="cond"}).length,
             hold:CANDS.filter(function(c){return c.verdict==="hold"}).length,
             go:CANDS.filter(function(c){return c.verdict==="go"}).length };
  }
  var selBig=document.getElementById("f_big"), selSub=document.getElementById("f_sub"), selScen=document.getElementById("f_scen"), selSort=document.getElementById("f_sort"), resCount=document.getElementById("rescount"), presetsEl=document.getElementById("presets"), pricesEl=document.getElementById("prices");
  function opt(sel,val,label){ var o=document.createElement("option"); o.value=val; o.textContent=label; sel.appendChild(o); }
  function fillControls(){
    selBig.innerHTML=""; opt(selBig,"all","전체 "+CANDS.length);
    var bigs=[]; CANDS.forEach(function(c){ if(bigs.indexOf(c.big)<0) bigs.push(c.big); });
    bigs.forEach(function(b){ opt(selBig,b, b+" "+CANDS.filter(function(c){return c.big===b}).length); });
    selBig.value=state.cat;
    var pool = state.cat==="all" ? CANDS : CANDS.filter(function(c){return c.big===state.cat});
    var subs=[]; pool.forEach(function(c){ if(subs.indexOf(c.subcat)<0) subs.push(c.subcat); });
    selSub.innerHTML=""; opt(selSub,"all","전체 "+pool.length);
    subs.forEach(function(s){ opt(selSub,s, s+" "+pool.filter(function(c){return c.subcat===s}).length); });
    if(subs.indexOf(state.sub)<0) state.sub="all";
    selSub.value=state.sub;
    selScen.innerHTML=""; opt(selScen,"base","기준"); opt(selScen,"s","S 스트레스"); opt(selScen,"w","W 도매 +20%"); selScen.value=state.scen;
    selSort.innerHTML=""; opt(selSort,"default","기본 순서"); opt(selSort,"profit","남는 돈 높은 순"); opt(selSort,"margin","마진 높은 순"); opt(selSort,"cost","사입가 낮은 순"); selSort.value=state.sort;
    drawPresets(); drawPrices();
  }
  function drawPresets(){
    var n=counts();
    var defs=[["all","전체 "+n.all],["recommend","오늘의 추천 "+n.cond],["cond","조건부 가능 "+n.cond],["hold","보류 "+n.hold]];
    presetsEl.innerHTML="";
    defs.forEach(function(d){
      var b=document.createElement("button"); b.type="button"; b.textContent=d[1];
      b.setAttribute("aria-pressed", state.preset===d[0] ? "true":"false");
      b.onclick=function(){ state.preset=d[0]; state.page=1; drawPresets(); drawRows(); };
      presetsEl.appendChild(b);
    });
  }
  function drawPrices(){
    var defs=[["all","가격 전체"],["low","판매가 $20 이하"],["mid","$20~35"],["high","$35 이상"],["wholesale","사입 ¥5 이하"]];
    pricesEl.innerHTML="";
    defs.forEach(function(d){
      var b=document.createElement("button"); b.type="button"; b.textContent=d[1];
      b.setAttribute("aria-pressed", state.price===d[0] ? "true":"false");
      b.onclick=function(){ state.price=d[0]; state.page=1; drawPrices(); drawRows(); };
      pricesEl.appendChild(b);
    });
  }
  selBig.onchange=function(){ state.cat=this.value; state.sub="all"; state.page=1; fillControls(); drawRows(); };
  selSub.onchange=function(){ state.sub=this.value; state.page=1; drawRows(); };
  selScen.onchange=function(){ state.scen=this.value; state.page=1; drawRows(); };
  selSort.onchange=function(){ state.sort=this.value; state.page=1; drawRows(); };
  function numbersLine(c){
    if(state.scen==="s"){
      var lo=c.sLow, hi=c.sHigh;
      var cls = hi<0 ? ' style="color:var(--red)"' : '';
      return 'S 스트레스 (판매가 −$5 · 도매 +20% · 배송·관세 ×1.25) → 남는 돈 <b'+cls+'>'+money(lo)+' ~ '+money(hi)+'</b>';
    }
    if(state.scen==="w"){
      return 'W 도매 +20% → 남는 돈 <b>'+money(c.wlow)+' ('+(c.wlow/c.retail*100).toFixed(1)+'%)</b> · 기준 '+money(c.profit);
    }
    return '사입 <b>'+won(c.cny)+'</b> · 판매가 <b>'+money(c.retail)+'</b> · 남는 돈 <b>'+money(c.profit)+' ('+c.margin.toFixed(1)+'%)</b>';
  }
  function filtered(){
    var q = state.q.trim();
    var out = CANDS.filter(function(c){
      if(state.preset==="cond" && c.verdict!=="cond") return false;
      if(state.preset==="hold" && c.verdict!=="hold") return false;
      if(state.preset==="recommend" && c.verdict!=="cond") return false;
      if(state.cat!=="all" && c.big!==state.cat) return false;
      if(state.sub!=="all" && c.subcat!==state.sub) return false;
      if(state.price==="low" && !(c.retail<=20)) return false;
      if(state.price==="mid" && !(c.retail>20 && c.retail<=35)) return false;
      if(state.price==="high" && !(c.retail>35)) return false;
      if(state.price==="wholesale" && !(c.cny<=5)) return false;
      if(!q) return true;
      return c.name.indexOf(q)>=0 || (c.id.indexOf(q)>=0);
    });
    if(state.preset==="recommend") out.sort(function(a,b){return b.profit-a.profit});
    if(state.sort==="profit") out.sort(function(a,b){return b.profit-a.profit});
    if(state.sort==="margin") out.sort(function(a,b){return b.margin-a.margin});
    if(state.sort==="cost") out.sort(function(a,b){return a.cny-b.cny});
    return out;
  }
  function drawRows(){
    var list = filtered();
    var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
    if(state.page > pages) state.page = pages;
    if(state.page < 1) state.page = 1;
    rowsEl.innerHTML = "";
    emptyEl.hidden = list.length>0;
    if(!list.length){
      emptyEl.textContent = "이 상품은 아직 검사하지 않았어요. 아래 계산기로 숫자를 직접 넣어 보시거나, 검사한 상품을 눌러 보세요.";
      resCount.textContent = "검색 결과 0개";
      pagerEl.innerHTML = "";
      if(state.q){ state.q=""; }
      CANDS.forEach(addCard);
      return;
    }
    var start = (state.page-1)*PAGE_SIZE;
    list.slice(start, start+PAGE_SIZE).forEach(addCard);
    resCount.textContent = "검색 결과 " + list.length + "개" + (list.length>PAGE_SIZE ? " · " + (start+1) + "–" + Math.min(start+PAGE_SIZE, list.length) + " 표시" : "");
    drawPager(pages, list.length, start);
  }
  function drawPager(pages, total, start){
    pagerEl.innerHTML = "";
    if(pages<=1) return;
    var info=document.createElement("span"); info.className="info";
    info.textContent = (start+1)+"–"+Math.min(start+PAGE_SIZE,total)+" / "+total;
    pagerEl.appendChild(info);
    var prev=document.createElement("button"); prev.type="button"; prev.textContent="‹"; prev.disabled=state.page===1;
    prev.setAttribute("aria-label","이전 쪽"); prev.onclick=function(){ state.page--; drawRows(); window.scrollTo({top:listTop(),behavior:"smooth"}); };
    pagerEl.appendChild(prev);
    for(var p=1;p<=pages;p++){
      (function(p){
        var b=document.createElement("button"); b.type="button"; b.textContent=p;
        if(p===state.page) b.setAttribute("aria-current","true");
        b.onclick=function(){ state.page=p; drawRows(); window.scrollTo({top:listTop(),behavior:"smooth"}); };
        pagerEl.appendChild(b);
      })(p);
    }
    var next=document.createElement("button"); next.type="button"; next.textContent="›"; next.disabled=state.page===pages;
    next.setAttribute("aria-label","다음 쪽"); next.onclick=function(){ state.page++; drawRows(); window.scrollTo({top:listTop(),behavior:"smooth"}); };
    pagerEl.appendChild(next);
  }
  function listTop(){ var el=document.getElementById("list"); return el.getBoundingClientRect().top + window.pageYOffset - 8; }
  function addCard(c){
    var b=document.createElement("button"); b.type="button"; b.className="card";
    b.innerHTML =
      '<img src="'+c.img+'" alt="" loading="lazy">' +
      '<div style="min-width:0">' +
        '<div class="nm">'+c.name+'<span class="badge b-'+c.verdict+'">'+c.vlabel+'</span></div>' +
        '<div class="nums">'+numbersLine(c)+'</div>' +
      '</div>' +
      '<span class="chev" aria-hidden="true">›</span>';
    b.setAttribute("aria-label", c.name + " 자세히 보기");
    b.onclick=function(){ openDetail(c); };
    rowsEl.appendChild(b);
  }

  var detail=document.getElementById("detail");
  function openDetail(c){
    document.getElementById("d_img").src=c.img;
    document.getElementById("d_name").textContent=c.name;
    document.getElementById("d_sub").textContent=c.sub;
    document.getElementById("d_profit").textContent=money(c.profit);
    document.getElementById("d_margin").textContent="한 개당 · 마진 " + c.margin.toFixed(1) + "%";
    document.getElementById("d_concl").innerHTML='<b class="'+(c.verdict==="go"?"ok":c.verdict==="cond"?"warn":"hold")+'">'+c.vlabel+'</b> — '+c.concl;
    function row(k,v,cls){ return '<tr class="'+(cls||"")+'"><td>'+k+'</td><td>'+v+'</td></tr>'; }
    var html = row("판매가", money(c.retail) + ' <span class="sub">(' + c.priceNote + ')</span>') +
      row("사입가 ("+won(c.cny)+" ÷ 7.2)", "−" + money(c.wh)) +
      row("중국 내 배송", "−" + money(c.ship)) +
      row("미국 배송·관세", "−" + money(c.ddp)) +
      row("플랫폼 수수료 (4.4% + $0.30)", "−" + money(c.fee)) +
      row("반품 충당", "−" + money(c.reserve)) +
      row("남는 돈 (한 개당)", money(c.profit) + ' <span class="sub">' + c.margin.toFixed(1) + '%</span>', "total");
    document.getElementById("d_ledger").innerHTML = html;
    document.getElementById("d_ddpnote").innerHTML = "통과선: 미국 배송·관세가 <b>"+money(c.passLine)+"</b> 이하여야 목표 수익을 남겨요. 지금은 "+money(c.ddp)+" — "+(c.ddp<=c.passLine?"통과":"넘음")+
      ". · 도매가가 20% 오르면 남는 돈 "+money(c.wlow)+" · 판매가가 $5 내려가면 "+money(c.sLow)+"~"+money(c.sHigh)+".";
    var pend=document.getElementById("d_pend"); pend.innerHTML="";
    c.pend.forEach(function(t){ var li=document.createElement("li"); li.textContent=t; pend.appendChild(li); });
    var ok=document.getElementById("d_ok"); ok.innerHTML="";
    c.ok.forEach(function(t){ var li=document.createElement("li"); li.textContent=t; ok.appendChild(li); });
    var lk=document.getElementById("d_link");
    lk.innerHTML = c.link ? '<a class="linkbtn" href="'+c.link+'" target="_blank" rel="noopener">1688에서 이 상품 보기</a>' : '<p class="sub">예시 상품이라 1688 링크가 없어요.</p>';
    detail.classList.add("on"); detail.setAttribute("aria-hidden","false");
  }
  document.getElementById("d_close").onclick=closeDetail;
  detail.onclick=function(e){ if(e.target===detail) closeDetail(); };
  function closeDetail(){ detail.classList.remove("on"); detail.setAttribute("aria-hidden","true"); }

  document.getElementById("qbtn").onclick=function(){ state.q=document.getElementById("q").value; state.preset="all"; state.price="all"; state.page=1; fillControls(); drawRows(); };
  document.getElementById("q").addEventListener("input", function(){ state.q=this.value; state.page=1; drawRows(); });

  // calculator
  function num(id){ var v=parseFloat(document.getElementById(id).value); return isNaN(v)?0:v; }
  function calc(){
    var cny=num("c_cny"), cship=num("c_ship"), price=num("c_price"), ddp=num("c_ddp"), res=num("c_res");
    var wh=cny/FX, ship=cship/FX, fee=price*FEE_PCT+FEE_FIX;
    var profit=price-wh-ship-ddp-fee-res;
    var margin=price>0 ? profit/price*100 : 0;
    document.getElementById("o_profit").textContent=money(profit);
    document.getElementById("o_margin").textContent="남는 돈 · 마진 " + margin.toFixed(1) + "%";
    document.getElementById("o_formula").textContent="판매가 "+money(price)+" − 사입 "+money(wh)+" − 중국 배송 "+money(ship)+" − 미국 배송·관세 "+money(ddp)+" − 수수료 "+money(fee)+" − 반품 충당 "+money(res);
  }
  ["c_cny","c_ship","c_price","c_ddp","c_res"].forEach(function(id){ document.getElementById(id).addEventListener("input",calc); });

  fillControls(); drawRows(); calc();
})();
