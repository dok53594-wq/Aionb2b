/* ============================================================
   AION Product Radar — production app (v1.0 · 2026-12-26)
   Data: data/radar-feed.json (edit JSON only to add cases)
   Engines (v3.2 C2C modules): vendor/*
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.AION_RADAR_CONFIG || {};
  var SITE_URL = (CFG.SITE_URL || (location.origin + location.pathname)).replace(/\/+$/, '');
  var CONTACT_EMAIL = CFG.CONTACT_EMAIL || 'tnc.studio1@gmail.com';
  var FEED_URL = CFG.FEED_URL || 'data/radar-feed.json';
  var UTM_KEY = CFG.UTM_STORAGE_KEY || 'aion_radar_utm_v1';
  var WL_KEY = CFG.WAITLIST_STORAGE_KEY || 'aion_radar_waitlist_v1';
  var RS_KEY = CFG.REVERSE_REQ_STORAGE_KEY || 'aion_radar_reverse_requests_v1';

  var FEED = null, FEED_ITEMS = [], FX = 7.2;
  var LEDGER = { profitFloorUsd: 12, returnReserveUsd: 4.5, feePct: 4.4, feeFixedUsd: 0.3 };
  var PROFIT_FLOOR = 12, RETURN_RESERVE = 4.5, FEE_PCT = 4.4, FEE_FIXED = 0.3;
  var PROFIT_TARGET_PCT = 20; // v3.2 economics target_20pct

  var ESTIMATOR = null, RFQ_GEN = null, COMPLIANCE = null, AD_HOOKS = null;

  var state = { itemKey: null, route: null, dest: 'US', mode: 'S', filter: 'all', tab: 'forward',
                rfqTpl: 'first_inquiry', rfqQty: 100, rfqOut: null, hooksOut: null,
                compRes: null, compKey: '', deepLink: false };

  /* ---------- small helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function r2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function usd(n) { var v = Math.abs(n).toFixed(2); return (n < 0 ? '−$' : '$') + v; }
  function pct(n) { return (n < 0 ? '−' : '') + Math.abs(n).toFixed(1) + '%'; }
  function roasTxt(x) { return (x === null || x === undefined || !isFinite(x)) ? '—' : x.toFixed(1) + '×'; }
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  var IC = {
    arrow: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    copy: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg>',
    link: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 007.1 0l2.4-2.4a5 5 0 00-7.1-7.1L11 5"/><path d="M14 11a5 5 0 00-7.1 0L4.5 13.4a5 5 0 007.1 7.1L13 19"/></svg>',
    check: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
    shield: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6l7-3z"/><path d="M12 8v5M12 16h.01"/></svg>',
    x: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/></svg>',
    box: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>'
  };

  /* ---------- UTM capture (localStorage, no cookies) ---------- */
  function readUtm() {
    var out = {};
    try {
      var p = new URLSearchParams(location.search);
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
        var v = p.get(k);
        if (v) { out[k] = String(v).slice(0, 120); }
      });
      if (Object.keys(out).length) {
        try { localStorage.setItem(UTM_KEY, JSON.stringify(out)); } catch (e) {}
        return out;
      }
      var saved = localStorage.getItem(UTM_KEY);
      if (saved) { var s = JSON.parse(saved); if (s && typeof s === 'object') return s; }
    } catch (e) {}
    return out;
  }
  var UTM = readUtm();

  function withUtm(url, medium, campaign) {
    try {
      var u = new URL(url, location.href);
      var src = UTM.utm_source || 'radar_site';
      if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', src);
      if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', UTM.utm_medium || medium || 'cta');
      if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', UTM.utm_campaign || campaign || 'radar_launch');
      var c = UTM.utm_content; if (c && !u.searchParams.has('utm_content')) u.searchParams.set('utm_content', c);
      return u.toString();
    } catch (e) { return url; }
  }

  function utmLine() {
    var parts = [];
    if (UTM.utm_source) parts.push('utm_source=' + UTM.utm_source);
    if (UTM.utm_medium) parts.push('utm_medium=' + UTM.utm_medium);
    if (UTM.utm_campaign) parts.push('utm_campaign=' + UTM.utm_campaign);
    return parts.join('&');
  }

  /* ---------- share links ---------- */
  function caseUrl(key) {
    return SITE_URL + '/?case=' + encodeURIComponent(key) + '&utm_source=share&utm_medium=copy_link&utm_campaign=' + encodeURIComponent(key);
  }
  function summaryText(it) { return (it.summary || it.title) + ' ' + caseUrl(it.key); }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2800);
  }

  /* ---------- clipboard ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.left = '0'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); return ok;
  }
  function doCopy(text, okMsg, boxId) {
    copyText(text).then(function (ok) {
      if (ok) { toast('✓ ' + okMsg); }
      else {
        var box = boxId ? document.getElementById(boxId) : null;
        if (box) {
          var r = document.createRange(); r.selectNodeContents(box);
          var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        }
        toast('Clipboard blocked by the browser — text selected, press Ctrl / Cmd + C');
      }
    });
  }

  /* ---------- DDP + economics model ---------- */
  var ROUTES = {
    express: { key: 'express', name: 'Express shipping', eta: '5–9 days', sub: 'flat rate by weight ($14.00 under 0.5 kg · $18.50 under 1 kg)' },
    air: { key: 'air', name: 'Air shipping', eta: '8–14 days', sub: '$4.60 + $8.20 per kg' },
    sea: { key: 'sea', name: 'Sea shipping', eta: '25–35 days', sub: '$1.50 + $2.20 per kg' }
  };
  var DESTS = {
    US: { name: 'US', long: 'United States', adj: 0, sub: 'taxes included' },
    EU: { name: 'EU', long: 'European Union', adj: 0.22, sub: '+22% tax estimate' },
    UK: { name: 'UK', long: 'United Kingdom', adj: 0.21, sub: '+21% tax estimate' }
  };
  var MODES = {
    S: { key: 'S', name: 'Normal (S)', blurb: 'Normal — the factory price as listed, a standard shipping estimate, and today’s Amazon median price.',
         priceDrop: 0, whMult: 1.0, ddpMult: 1.0 },
    W: { key: 'W', name: 'Worst case (W)', blurb: 'Worst case — selling price −$5, factory price +20%, shipping +25%. If you still make money here, you are safe.',
         priceDrop: 5, whMult: 1.2, ddpMult: 1.25 }
  };

  function expressTier(w) {
    if (w <= 0.5) return 14.00;
    if (w <= 1.0) return 18.50;
    if (w <= 1.5) return 23.00;
    return 23.00 + 4.5 * Math.ceil((w - 1.5) / 0.5);
  }
  function routeBase(it, key) {
    var ov = it.routeDdp || {};
    if (typeof ov[key] === 'number') return ov[key];
    if (key === 'express') return expressTier(it.weightKg);
    if (key === 'air') return 4.60 + 8.20 * it.weightKg;
    return 1.50 + 2.20 * it.weightKg;
  }

  function calc(it, routeKey, destKey, modeKey) {
    var mode = MODES[modeKey] || MODES.S;
    var dest = DESTS[destKey] || DESTS.US;
    var rk = routeKey && ROUTES[routeKey] ? routeKey : (it.defaultRoute && ROUTES[it.defaultRoute] ? it.defaultRoute : 'sea');
    var route = ROUTES[rk];
    var retail = r2(Math.max(0.01, it.price - mode.priceDrop));
    var wholesale = r2(it.wholesaleCny / FX * mode.whMult);
    var ship = r2(it.chinaShipCny / FX);
    var base = r2(routeBase(it, rk) * mode.ddpMult);
    if (mode.ddpMult !== 1) base = Math.ceil(base); // v1.2 stress rounds DDP up to the next $1
    base = r2(base);
    var duty = r2(dest.adj * (wholesale + ship + base));
    var freight = r2(base + duty);
    var other = r2(ship + RETURN_RESERVE + FEE_FIXED);
    var E = null;
    if (ESTIMATOR) {
      try {
        E = ESTIMATOR.economics({
          selling_price_usd: retail, product_cost_usd: wholesale, duty_tax_usd: duty,
          other_cost_usd: other, freight_usd: base, current_cpa_usd: 0,
          selling_fee_pct: FEE_PCT, target_profit_floor_usd: PROFIT_FLOOR
        });
      } catch (e) { E = null; }
    }
    var fees, net, margin, redLine, beCpa, beRoas, targetCpa20, targetRoas20, feasible20, floorAchieved;
    if (E) {
      fees = r2(E.selling_fee_usd + FEE_FIXED);
      net = E.net_profit_usd;
      margin = E.net_margin_pct;
      redLine = E.freight_budget_signed_usd;      // signed: negative = no freight clears the $12 floor
      beCpa = E.break_even_cpa_usd;                // null when negative
      beRoas = E.break_even_roas;
      targetCpa20 = E.target_cpa_20pct_usd;
      targetRoas20 = E.target_roas_20pct;
      feasible20 = E.target_20pct_feasible;
      floorAchieved = E.target_floor_achieved;
    } else {
      fees = r2(retail * FEE_PCT / 100 + FEE_FIXED);
      var contrib = retail - wholesale - ship - fees - RETURN_RESERVE;
      net = r2(contrib - base);
      margin = net / retail * 100;
      redLine = r2(contrib - PROFIT_FLOOR);
      beCpa = net > 0 ? net : null;
      beRoas = net > 0 ? retail / net : null;
      targetCpa20 = r2(net - retail * PROFIT_TARGET_PCT / 100);
      targetRoas20 = targetCpa20 > 0 ? retail / targetCpa20 : null;
      feasible20 = targetCpa20 > 0;
      floorAchieved = net >= PROFIT_FLOOR;
    }
    var redLineTotal = r2(redLine + duty);   // break-even freight incl. destination duty
    var over = r2(freight - redLineTotal);
    var passes = over <= 0.004;
    var contribution = r2(retail - wholesale - ship - fees - RETURN_RESERVE);
    return { routeKey: rk, route: route, dest: dest, mode: mode, retail: retail, wholesale: wholesale, ship: ship,
      base: base, duty: duty, freight: freight, freightBase: base, fees: fees, returns: RETURN_RESERVE,
      landed: r2(wholesale + ship + freight), net: net, margin: margin, contribution: contribution,
      redLine: redLine, redLineTotal: redLineTotal, over: over, passes: passes,
      beCpa: beCpa, beRoas: beRoas, targetCpa20: targetCpa20, targetRoas20: targetRoas20, feasible20: feasible20,
      floorAchieved: floorAchieved, w: it.weightKg };
  }

  /* ---------- model helpers ---------- */
  function itemByKey(k) {
    for (var i = 0; i < FEED_ITEMS.length; i++) { if (FEED_ITEMS[i].key === k) return FEED_ITEMS[i]; }
    return FEED_ITEMS[0];
  }
  var FILTERS = [
    { key: 'all', label: 'All', test: function () { return true; } },
    { key: 'HOLD', label: 'HOLD', test: function (it) { return it.verdict === 'HOLD'; } },
    { key: 'GO', label: 'GO', test: function (it) { return it.verdict === 'GO'; } },
    { key: 'PASS', label: 'PASS', test: function (it) { return it.verdict === 'PASS'; } },
    { key: 'light', label: 'Light enough (≤0.5 kg)', test: function (it) { return it.weightKg <= 0.5; } },
    { key: 'ipsafe', label: 'No brand risk', test: function (it) { return it.ipSafe === true; } }
  ];
  function filterObj(k) { for (var i = 0; i < FILTERS.length; i++) { if (FILTERS[i].key === k) return FILTERS[i]; } return FILTERS[0]; }
  function visibleItems() { var f = filterObj(state.filter); return FEED_ITEMS.filter(f.test); }

  /* ---------- hero preview (data-driven) ---------- */
  function renderHero() {
    var host = $('heroPreview'); if (!host) return;
    var it = null;
    for (var i = 0; i < FEED_ITEMS.length; i++) { if (FEED_ITEMS[i].featured) { it = FEED_ITEMS[i]; break; } }
    if (!it) it = FEED_ITEMS[0]; if (!it) return;
    var c = calc(it, it.defaultRoute, 'US', 'S');
    var max = Math.max(16, Math.ceil(Math.max(c.freight, c.redLineTotal, 1) * 1.08 / 4) * 4);
    var redPct = Math.max(0, Math.min(100, c.redLineTotal / max * 100));
    var kPct = Math.max(0, Math.min(100, c.freight / max * 100));
    var h = '';
    h += '<div class="pv-top"><span class="pv-live"><i></i>REAL EXAMPLE · CHECKED PRODUCT</span><span class="pv-pill">REAL 1688 PRODUCT</span></div>';
    h += '<div class="pv-prod"><img src="' + esc(it.img) + '" alt="' + esc(it.title) + ' — real 1688 thumbnail">';
    h += '<div><b>' + esc(it.title) + '</b><small>1688 #' + esc(it.id) + ' · ¥' + it.wholesaleCny.toFixed(2) + ' MOQ-1 · ' + it.weightKg.toFixed(2) + ' kg</small></div>';
    h += '<span class="vd ' + it.verdict.toLowerCase() + ' big">' + it.verdict + '</span></div>';
    h += '<div class="pv-gauge"><div class="pv-gh"><span>Shipping budget (red line)</span><b class="mono">' + (c.redLineTotal > 0 ? usd(c.redLineTotal) : '$0.00') + '<small>/sale</small></b></div>';
    h += '<div class="pv-track" role="img" aria-label="Break-even freight line at ' + c.redLineTotal.toFixed(2) + ' dollars per unit; selected route ' + c.route.name + ' at ' + c.freight.toFixed(2) + ' dollars">';
    var pvPinLabel = (c.redLineTotal > 0 && Math.abs(kPct - redPct) >= 22) ? '<em>RED LINE ' + usd(c.redLineTotal) + '</em>' : '';
    h += '<span class="pv-safe" style="width:' + redPct.toFixed(1) + '%"></span><i class="pv-pin" style="left:' + redPct.toFixed(1) + '%">' + pvPinLabel + '</i><i class="pv-knob" style="left:' + kPct.toFixed(1) + '%"><em>' + c.route.name + ' ' + usd(c.freight) + '</em></i></div>';
    h += '<div class="pv-tags"><span class="t-red">' + (c.redLineTotal > 0 ? 'Above ' + usd(c.redLineTotal) + '/sale of shipping = lose money' : 'No shipping price can reach $12 profit') + '</span><span class="t-cur">' + c.route.name + ' ' + usd(c.freight) + '</span></div>';
    h += '<div class="pv-scale"><span>$0</span><span>' + usd(max / 2) + '</span><span>' + usd(max) + '</span></div></div>';
    h += '<div class="pv-stats"><div><small>PROFIT PER SALE</small><b class="mono' + (c.net < 0 ? ' hot' : '') + '">' + usd(c.net) + '</b><em>at ' + usd(c.freight) + ' ' + c.route.name + '</em></div>';
    h += '<div><small>MAX AD SPEND</small><b class="mono">' + (c.beCpa !== null ? usd(c.beCpa) : '$0.00') + '</b><em>per sale — above this you lose money</em></div>';
    h += '<div><small>MIN AD RETURN</small><b class="mono hot">' + roasTxt(c.beRoas) + '</b><em>to break even (sales ÷ ad spend)</em></div></div>';
    h += '<div class="pv-foot"><span class="dot-g"></span>Real product · real Amazon US prices · every number explained below</div>';
    host.innerHTML = h;
  }

  /* ---------- render: filters ---------- */
  function renderFilters() {
    var host = $('filters'); if (!host) return;
    var html = '';
    for (var i = 0; i < FILTERS.length; i++) {
      var f = FILTERS[i];
      var n = FEED_ITEMS.filter(f.test).length;
      var cls = 'chip' + (state.filter === f.key ? ' on' : '') + (f.key === 'GO' || f.key === 'HOLD' || f.key === 'PASS' ? ' ' + f.key.toLowerCase() : '');
      html += '<button type="button" class="' + cls + '" data-filter="' + f.key + '" role="tab" aria-selected="' + (state.filter === f.key) + '">' + f.label + ' <em>' + n + '</em></button>';
    }
    host.innerHTML = html;
  }

  /* ---------- render: rows ---------- */
  function rowHTML(it) {
    var c = calc(it, it.defaultRoute, state.dest, state.mode);
    var sel = it.key === state.itemKey;
    var thumb = '<img src="' + esc(it.img) + '" alt="' + esc(it.title) + ' — real 1688 thumbnail">';
    var src = '<span class="srcb real">VERIFIED 1688</span>';
    return '<div class="prow' + (sel ? ' sel' : '') + '" role="button" tabindex="0" aria-pressed="' + sel + '" data-key="' + it.key + '">' +
      '<div class="pthumb">' + thumb + '</div>' +
      '<div class="pmain">' +
        '<div class="ptitle"><span class="t">' + esc(it.title) + '</span><span class="vd ' + it.verdict.toLowerCase() + '">' + it.verdict + '</span></div>' +
        '<div class="pmeta">' + src + '<span class="mono">#' + esc(it.id) + '</span><span class="dot">·</span><span>¥' + it.wholesaleCny + '</span><span class="dot">·</span><span>' + (it.weightAssumed ? '~' : '') + it.weightKg.toFixed(2) + ' kg</span><span class="ipb ' + it.ip + '">' + esc(it.ipLabel) + '</span></div>' +
        '<div class="pnums"><span>Retail <b>' + usd(it.price) + '</b></span><span>Net <b class="' + (c.net < 0 ? 'neg' : '') + '">' + usd(c.net) + '</b></span><span class="pct' + (c.margin < 0 ? ' neg' : '') + '">' + pct(c.margin) + '</span></div>' +
        '<div class="prow-share"><button type="button" class="mini-btn accent" data-act="share" data-key="' + it.key + '">' + IC.link + ' Copy link</button>' +
        '<button type="button" class="mini-btn" data-act="summary" data-key="' + it.key + '">' + IC.copy + ' 1-line summary</button></div>' +
      '</div>' +
      '<span class="chev">' + IC.chev + '</span>' +
    '</div>';
  }
  function renderRows() {
    var list = visibleItems();
    var host = $('rows'); if (!host) return;
    if (!list.length) {
      host.innerHTML = '<div class="empty-box">No verified case in this bucket yet — all three live cases are HOLD. New cases are added by editing <b>data/radar-feed.json</b> only.</div>';
    } else {
      host.innerHTML = list.map(rowHTML).join('');
    }
    var cnt = $('rowCount'); if (cnt) cnt.textContent = list.length + (list.length === 1 ? ' item' : ' items');
    if (!list.some(function (it) { return it.key === state.itemKey; }) && list.length) {
      selectItem(list[0].key, true);
    }
  }

  /* ---------- compliance (curated list + v3.2 rule pre-screen) ---------- */
  function complianceCheck(it, destKey) {
    if (!COMPLIANCE) return null;
    var market = destKey === 'EU' ? 'EU' : (destKey === 'UK' ? 'GB' : 'US');
    var cacheKey = it.key + '|' + market;
    if (state.compKey === cacheKey && state.compRes) return state.compRes;
    try {
      var res = COMPLIANCE({
        product_title: it.title + ' · ' + it.zhTitle,
        category: it.category,
        description: it.description,
        tags: it.tags || [],
        destination_country: market
      });
      state.compKey = cacheKey; state.compRes = res;
      return res;
    } catch (e) { return null; }
  }

  function renderComplianceList(it) {
    var onfile = 0; for (var i = 0; i < it.compliance.length; i++) { if (it.compliance[i].status === 'onfile') onfile++; }
    var total = it.compliance.length;
    var html = '';
    html += '<div class="comp-sum"><span class="comp-count' + (onfile === total ? ' all' : '') + '">' + onfile + ' of ' + total + ' papers on file</span><span class="comp-auto">What to check: ' + esc(it.complianceAuto) + '</span></div>';
    html += '<ul class="comp-list">';
    for (var j = 0; j < it.compliance.length; j++) {
      var cm = it.compliance[j];
      html += '<li><span class="c-badge">' + esc(cm.badge) + '<em>' + esc(cm.region) + '</em></span><span class="c-st ' + cm.status + '">' + (cm.status === 'onfile' ? 'ON FILE' : 'ASK FACTORY') + '</span><span class="c-note">' + esc(cm.note) + '</span></li>';
    }
    html += '</ul>';
    return html;
  }

  function renderRuleBox(it) {
    var res = complianceCheck(it, state.dest);
    if (!res) return '';
    var h = '<div class="rule-box" id="ruleBox">';
    h += '<div class="rule-head"><b>Auto warning check (rule-based)</b><span class="rule-risk ' + esc(res.risk_level) + '">' + esc(res.risk_level) + ' risk</span><span class="comp-auto">selling in ' + esc(res.market) + ' · guide only</span></div>';
    if (res.required_certs && res.required_certs.length) {
      h += '<div class="rule-certs">' + res.required_certs.map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div>';
    } else {
      h += '<div class="rule-certs"><span>No specific certificate rule matched</span></div>';
    }
    if (res.warnings && res.warnings.length) {
      h += '<ul>' + res.warnings.slice(0, 4).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
    }
    if (res.checklist && res.checklist.length) {
      h += '<ul>' + res.checklist.slice(0, 4).map(function (w) { return '<li>To check: ' + esc(w) + '</li>'; }).join('') + '</ul>';
    }
    h += '<p class="rule-note">Rules matched: ' + esc((res.matched_rule_ids || []).join(', ') || 'none') + '. This is an automatic guide, not a certificate or legal advice — always ask the factory for the real papers before ordering.</p>';
    h += '</div>';
    return h;
  }

  /* ---------- gauge ---------- */
  function gaugeHTML(c) {
    var max = Math.max(16, Math.ceil(Math.max(c.freight, c.redLineTotal, 1) * 1.08 / 4) * 4);
    var redPct = Math.min(100, Math.max(0, c.redLineTotal / max * 100));
    var kPct = Math.min(100, Math.max(0, c.freight / max * 100));
    var pinCls = redPct < 16 ? ' edge-l' : (redPct > 84 ? ' edge-r' : '');
    var knobCls = kPct < 18 ? ' edge-l' : (kPct > 78 ? ' edge-r' : '');
    var pinLabel = (c.redLineTotal > 0 && Math.abs(kPct - redPct) >= 25) ? '<em>RED LINE ' + usd(c.redLineTotal) + '</em>' : '';
    var mid = max / 2;
    var html = '';
    html += '<div class="be-head"><span>Shipping budget (red line)' + (c.dest.adj > 0 ? ' — incl. tax estimate' : '') + '</span><b class="mono">' + (c.redLineTotal > 0 ? usd(c.redLineTotal) : '$0.00') + '<small>/sale</small></b></div>';
    html += '<div class="be-legend"><span class="lg red"><i></i>' + (c.redLineTotal > 0 ? 'Red line: above ' + usd(c.redLineTotal) + '/sale of shipping, you keep less than $12 profit' : 'No shipping price can get you to $12 profit per sale') + '</span><span class="lg cur"><i></i>' + c.route.name + ' ' + usd(c.freight) + '</span></div>';
    html += '<div class="g-track" role="img" aria-label="Break-even freight line at ' + Math.max(0, c.redLineTotal).toFixed(2) + ' dollars per unit; selected route ' + c.route.name + ' at ' + c.freight.toFixed(2) + ' dollars">' +
      '<span class="g-safe" style="width:' + redPct.toFixed(1) + '%"></span>' +
      '<i class="g-pin' + pinCls + '" style="left:' + redPct.toFixed(1) + '%">' + pinLabel + '</i>' +
      '<i class="g-knob' + knobCls + '" style="left:' + kPct.toFixed(1) + '%"><em>' + c.route.name + ' ' + usd(c.freight) + '</em></i>' +
    '</div>';
    html += '<div class="g-scale"><span>$0</span><span>' + usd(mid) + '</span><span>' + usd(max) + '</span></div>';

    if (c.redLine <= 0) {
      html += '<div class="g-status bad"><b>No shipping price can get you to $12 profit.</b> At a ' + usd(c.retail) + ' selling price, the money left before shipping is ' + usd(c.contribution) + ' — ' + usd(PROFIT_FLOOR - c.contribution) + ' short of $12 per sale. Even $0 shipping cannot reach it' + (c.net < 0 ? ' — at ' + usd(c.freight) + ' ' + c.route.name + ' you lose ' + usd(Math.abs(c.net)) + ' per sale.' : ' (at ' + usd(c.freight) + ' ' + c.route.name + ' profit is ' + usd(c.net) + ').') + '</div>';
    } else if (c.passes) {
      var room = r2(c.redLineTotal - c.freight);
      html += '<div class="g-status ok"><b>Good: you are ' + usd(room) + ' under the red line.</b> ' + c.route.name + ' at ' + usd(c.freight) + ' leaves you more than $12 profit per sale → ' + usd(c.net) + ' (' + pct(c.margin) + ').</div>';
      if (c.net > 0 && c.margin < 15) html += '<div class="g-whatif">Profit is under 15% — treat this shipping route as thin until a shipping company quotes it for real.</div>';
    } else {
      html += '<div class="g-status bad"><b>Over the red line by ' + usd(c.over) + '.</b> At ' + usd(c.freight) + ' ' + c.route.name + ' you keep less than $12 profit per sale' + (c.net < 0 ? ' and lose ' + usd(Math.abs(c.net)) + ' on every sale.' : ' (profit ' + usd(c.net) + ').') + '</div>';
    }
    return html;
  }

  /* ---------- ad math ---------- */
  function adMathHTML(it, c) {
    var span = it.priceMax - it.priceMin;
    var medPct = span > 0 ? (it.price - it.priceMin) / span * 100 : 50;
    medPct = Math.min(94, Math.max(6, medPct));
    var html = '';
    html += '<div class="range-head"><span>Amazon US prices today</span><b class="mono">' + usd(it.priceMin) + ' – ' + usd(it.priceMax) + '</b></div>';
    html += '<div class="range-track" role="img" aria-label="US retail comp range ' + usd(it.priceMin) + ' to ' + usd(it.priceMax) + ', median ' + usd(it.price) + '">' +
      '<i class="rm" style="left:2%"></i><i class="rm" style="left:98%"></i>' +
      '<i class="rmed" style="left:' + medPct.toFixed(1) + '%"><em>median ' + usd(it.price) + '</em></i>' +
    '</div>';
    html += '<div class="range-labels"><span>' + usd(it.priceMin) + '</span><span>' + usd(it.priceMax) + '</span></div>';
    html += '<div class="ad-stats">' +
      '<div class="ad-stat"><small>MAX AD SPEND PER SALE</small><b class="mono' + (c.beCpa !== null ? '' : ' hot') + '">' + (c.beCpa !== null ? usd(c.beCpa) : '$0.00') + '</b><em>' + (c.beCpa !== null ? 'spend more than this on ads at ' + usd(c.freight) + ' shipping and you lose money' : 'no ad budget can break even at this shipping cost') + '</em></div>' +
      '<div class="ad-stat"><small>MIN AD RETURN (ROAS)</small><b class="mono' + ((c.beRoas === null || c.beRoas > 4) ? ' hot' : '') + '">' + roasTxt(c.beRoas) + '</b><em>' + (c.beRoas !== null ? 'sales ÷ ad spend — just to break even at ' + usd(c.freight) + ' shipping' : 'any ad spend loses money') + '</em></div>' +
    '</div>';
    if (c.feasible20 && c.targetRoas20 !== null) {
      html += '<p class="ad-target">Ad return you need for a ' + PROFIT_TARGET_PCT + '% profit (v3.2 engine): <b class="mono">' + roasTxt(c.targetRoas20) + '</b> <span>(' + usd(c.targetCpa20) + ' ad budget per sale · target profit ' + usd(c.retail * PROFIT_TARGET_PCT / 100) + ')</span></p>';
    } else {
      html += '<p class="ad-target">Ad return you need for a ' + PROFIT_TARGET_PCT + '% profit: <b class="warn">not possible</b> <span>— profit ' + usd(c.net) + ' is already below the ' + usd(r2(c.retail * PROFIT_TARGET_PCT / 100)) + ' (' + PROFIT_TARGET_PCT + '%) target at this shipping cost.</span></p>';
    }
    html += '<p class="retail-basis">' + esc(it.priceBasis) + '</p>';
    return html;
  }

  /* ---------- suppliers ---------- */
  function supplierHTML(it) {
    var html = '';
    html += '<div class="sup-pair">';
    html += '<a class="sup-btn primary" href="https://detail.1688.com/offer/' + encodeURIComponent(it.id) + '.html" target="_blank" rel="noopener noreferrer"><span class="sb-t">' + IC.box + 'Open this 1688 product page #' + esc(it.id) + ' ' + IC.arrow + '</span><em>Main supplier · exact product page · Chinese site</em></a>';
    html += '<a class="sup-btn ali" href="https://www.alibaba.com/trade/search?SearchText=' + encodeURIComponent(it.alibabaQuery) + '" target="_blank" rel="noopener noreferrer"><span class="sb-t">' + IC.shield + 'Find it on Alibaba.com (English · buyer protection) ' + IC.arrow + '</span><em>Same product in US dollars with trade protection · search “' + esc(it.alibabaQuery) + '”</em></a>';
    html += '</div>';
    html += '<div class="bkp-head">Other 1688 factories to ask <small>picked for being real factories with repeat buyers</small></div>';
    html += '<div class="bkp-grid">';
    if (it.backups && it.backups.length) {
      for (var i = 0; i < it.backups.length; i++) {
        var b = it.backups[i];
        if (b.id) {
          html += '<a class="bkp" href="https://detail.1688.com/offer/' + encodeURIComponent(b.id) + '.html" target="_blank" rel="noopener noreferrer"><span class="bn">' + esc(b.name) + '</span><span class="bp">' + esc(b.price) + ' ↗</span><span class="bm">' + esc(b.meta) + ' · #' + esc(b.id) + '</span></a>';
        } else {
          html += '<span class="bkp"><span class="bn">' + esc(b.name) + '</span><span class="bp">' + esc(b.price) + '</span><span class="bm">' + esc(b.meta) + '</span></span>';
        }
      }
    } else {
      html += '<div class="bkp soon">No backup factories listed — products that fail are stopped before sourcing.</div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------- ad hooks & negative ICP ---------- */
  function generatedHooks(it) {
    if (!AD_HOOKS || !it.step0) return null;
    try {
      return AD_HOOKS.generateHooks({
        pain_quotes: it.step0.pain_quotes || [],
        top_complaints: it.step0.top_complaints || [],
        price_objections: it.step0.price_objections || []
      });
    } catch (e) { return null; }
  }

  function v32HooksHTML(it) {
    if (!it.step0) {
      return '<div class="v32-hooks"><div class="hk-lbl">Auto hooks from real buyer complaints</div><div class="empty-box">We have not collected real buyer complaints for this product yet, so no auto hooks are generated. The draft hooks above are labeled as drafts only.</div></div>';
    }
    var g = generatedHooks(it);
    if (!g) return '';
    var h = '<div class="v32-hooks"><div class="hk-lbl">Auto hooks from real buyer complaints <span style="font-weight:600;text-transform:none;letter-spacing:0">· ' + g.evidence_count + ' real quotes · main complaint: ' + esc(g.topic.replace(/_/g, ' ')) + '</span></div>';
    if (g.status !== 'DRAFT_EVIDENCE_GUIDED') {
      h += '<div class="empty-box">Insufficient classified evidence — no evidence-guided hook generated.</div>';
    } else {
      h += '<ol>';
      for (var i = 0; i < g.hooks.length; i++) {
        var hk = g.hooks[i];
        h += '<li><span>3s · ' + esc(hk.type) + '</span><div>' + esc(hk.text) + (hk.shot_direction ? '<div class="v32-ev-refs">shot: ' + esc(hk.shot_direction) + (hk.requires_real_footage ? ' · requires real footage' : '') + '</div>' : '') + '</div></li>';
      }
      h += '</ol>';
    }
    h += '<div class="v32-neg"><b>Who NOT to target (auto guess — not measured):</b> ' + esc(g.negative_icp.do_not_target) + '. Likely reason for returns: ' + esc(g.negative_icp.why_returns_happen) + '.</div>';
    if (g.evidence_refs && g.evidence_refs.length) {
      h += '<div class="v32-ev-refs">Quotes used: ' + g.evidence_refs.slice(0, 8).map(function (r) { return esc(r.field) + ' #' + (r.index + 1); }).join(', ') + (g.evidence_refs.length > 8 ? ' …' : '') + ' · draft script ideas only — test with real footage, no performance promise.</div>';
    }
    h += '</div>';
    return h;
  }

  function hooksHTML(it) {
    var html = '';
    html += '<div class="hook-grid"><div>';
    html += '<div class="hk-lbl">3-second hooks for your video ads <span style="font-weight:600;text-transform:none;letter-spacing:0">· from real buyer complaints</span></div>';
    if (it.hooks && it.hooks.length) {
      html += '<ol class="hooks">';
      for (var i = 0; i < it.hooks.length; i++) {
        html += '<li><span>3s · ' + (i + 1) + '</span><p>' + esc(it.hooks[i]) + '</p></li>';
      }
      html += '</ol>';
    }
    html += '<p class="mod-note">' + esc(it.hookNote) + '</p>';
    html += v32HooksHTML(it);
    html += '</div>';
    html += '<div class="neg-box"><div class="neg-title">' + IC.x + 'Who NOT to Target (Save Ad Money)</div><ul>';
    for (var j = 0; j < it.neg.length; j++) { html += '<li>' + esc(it.neg[j]) + '</li>'; }
    html += '</ul></div></div>';
    return html;
  }

  /* ---------- RFQ ---------- */
  function rfqGenHTML(it) {
    if (!RFQ_GEN) return '';
    var h = '<div class="gen-box" id="rfqGen">';
    h += '<div class="gen-head"><b>Need a shorter message? Pick a ready-made question</b><span class="gen-tag">6 Chinese templates · 1-click copy</span></div>';
    h += '<div class="gen-row">';
    h += '<div class="gen-field"><label for="rfqTpl">Question type</label><select id="rfqTpl" data-gen="tpl">';
    var TPLS = [
      ['first_inquiry', '01 · First question: real factory? price for my quantity?'],
      ['carton_details', '02 · Box size, weight &amp; carton details'],
      ['ddp_vs_exw', '03 · Factory price vs delivered-to-my-door price'],
      ['sample_inspection', '04 · Sample + inspection request'],
      ['certification_request', '05 · Safety certificates &amp; test reports'],
      ['backup_supplier', '06 · Backup supplier terms']
    ];
    for (var i = 0; i < TPLS.length; i++) {
      h += '<option value="' + TPLS[i][0] + '"' + (state.rfqTpl === TPLS[i][0] ? ' selected' : '') + '>' + TPLS[i][1] + '</option>';
    }
    h += '</select></div>';
    h += '<div class="gen-field"><label for="rfqQty">How many units?</label><input id="rfqQty" type="number" min="1" step="1" inputmode="numeric" value="' + state.rfqQty + '" data-gen="qty"></div>';
    h += '<div class="gen-field"><label>Selling to</label><input type="text" readonly value="' + esc(DESTS[state.dest].long) + '" aria-label="Destination country"></div>';
    h += '<button type="button" class="btn btn-primary btn-sm" data-act="gen-rfq">Make my message</button>';
    h += '</div>';
    var res = state.compRes;
    var certs = (res && res.required_certs && res.required_certs.length) ? res.required_certs.slice(0, 4) : [];
    h += '<div class="gen-certs"><small>Papers we ask about:</small>' + (certs.length ? certs.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') : '<span>To be confirmed for this product</span>') + '</div>';
    h += '<div class="gen-out" id="genOut">';
    if (state.rfqOut && state.rfqOut.zh) {
      h += '<div class="rfq-grid"><div class="rfq-col"><div class="rfq-bar"><span class="flag">中文</span><b>' + esc(state.rfqOut.template_id) + '</b><button type="button" class="btn btn-primary btn-sm" data-act="copy-gen-zh">' + IC.copy + ' Copy template ZH</button></div>';
      h += '<pre class="rfq-box" id="genZh" tabindex="0">' + esc(state.rfqOut.zh) + '</pre></div>';
      h += '<div class="rfq-col"><div class="rfq-bar"><span class="flag en">EN</span><b>English preview</b><button type="button" class="btn btn-ghost btn-sm" data-act="copy-gen-en">' + IC.copy + ' Copy EN</button></div>';
      h += '<pre class="rfq-box en" id="genEn" tabindex="0">' + esc(state.rfqOut.en) + '</pre></div></div>';
    } else {
      h += '<div class="gen-empty">Pick a question type and quantity, then press <b>Make my message</b>. Nothing is sent automatically — you copy and paste it into the chat yourself.</div>';
    }
    h += '</div></div>';
    return h;
  }

  function runRfqGen(it) {
    if (!RFQ_GEN) { toast('RFQ generator module did not load'); return; }
    var res = complianceCheck(it, state.dest);
    var certs = (res && res.required_certs) ? res.required_certs.slice(0, 6) : [];
    var qty = parseInt(state.rfqQty, 10);
    if (!isFinite(qty) || qty < 1) { toast('Enter a positive whole-number quantity'); return; }
    try {
      state.rfqOut = RFQ_GEN(state.rfqTpl, {
        product_title: it.zhTitle + '（' + it.title + '）',
        offer_url: 'https://detail.1688.com/offer/' + it.id + '.html',
        qty: qty,
        destination_country: DESTS[state.dest].long,
        required_certs: certs
      });
      renderDetail();
      toast('✓ Template generated — review, then copy');
    } catch (e) { toast('RFQ generator: ' + (e && e.message ? e.message : 'invalid input')); }
  }

  /* ---------- Step 1: Do People Actually Want It? ---------- */
  function demandHTML(it) {
    var h = '<section class="mod" id="mod-demand">';
    h += '<div class="mod-head"><span class="mod-num">★</span><h3>Step 1: Do People Actually Want It?</h3><span class="mod-tag">real Reddit demand check</span></div>';
    h += '<p class="helper">We search Reddit for real people complaining about this problem and asking what to buy. We only pick a product when the demand score is 8.0 or more out of 10.</p>';
    if (!it.step0) {
      h += '<div class="empty-box">Demand check is still pending for this product. The other two cases show how this step works.</div></section>';
      return h;
    }
    var s0 = it.step0;
    var quotes = (s0.pain_quotes || []).slice(0, 4);
    var complaints = (s0.top_complaints || []).slice(0, 4);
    var objections = (s0.price_objections || []).slice(0, 3);
    h += '<div class="demand-top"><div class="demand-score"><b class="mono">' + s0.score.toFixed(1) + '</b><small>/ 10 demand score</small></div>';
    h += '<div class="demand-meta"><span class="chip-s">' + s0.threads + ' real Reddit threads</span><span class="chip-s">willing to pay ' + s0.wtp.toFixed(1) + '</span><span class="chip-s">pain ' + s0.pain.toFixed(1) + '</span><span class="chip-s">repeats ' + s0.freq.toFixed(1) + '</span></div></div>';
    h += '<div class="demand-cols"><div><div class="hk-lbl">What real people wrote</div><ul class="dq">' + quotes.map(function (q) { return '<li>“' + esc(q) + '”</li>'; }).join('') + '</ul></div>';
    h += '<div><div class="hk-lbl">What they complain about</div><ul class="dq plain">' + complaints.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>';
    if (objections.length) {
      h += '<div class="hk-lbl" style="margin-top:8px">What they say about price</div><ul class="dq plain">' + objections.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>';
    }
    h += '</div></div>';
    h += '</section>';
    return h;
  }

  /* ---------- detail ---------- */
  function detailHTML(it) {
    var c = calc(it, state.route, state.dest, state.mode);
    var v = it.verdict.toLowerCase();
    var h = '';

    h += '<div class="dc-head">';
    h += '<div class="dc-thumb"><img src="' + esc(it.img) + '" alt="' + esc(it.title) + ' — real 1688 thumbnail"><span class="corner">1688 ↗</span></div>';
    h += '<div class="dc-main">';
    h += '<div class="dc-eyebrow">REAL PRODUCT · CHECKED ' + esc(FEED.updatedAt) + ' <span style="color:var(--faint)">·</span> <span style="color:var(--muted);letter-spacing:.04em;text-transform:none;font-weight:650">' + esc(it.cat) + '</span></div>';
    h += '<div class="dc-title">' + esc(it.title) + '<span class="zh">' + esc(it.zhTitle) + '</span></div>';
    h += '<div class="dc-sub"><span class="mono">1688 #' + esc(it.id) + '</span><span class="dot">·</span><span class="zh">' + esc(it.supplierZh) + '</span><span class="dot">·</span><span>' + esc(it.supplierEn) + '</span></div>';
    h += '<div class="dc-chips">';
    h += '<span class="chip-s">' + esc(it.supplierMeta) + '</span>';
    h += '<span class="chip-s">' + esc(it.moq && it.moq !== '—' ? 'MOQ ' + it.moq : 'MOQ not listed') + '</span>';
    h += '<span class="chip-s">' + esc(it.sold) + '</span>';
    if (it.stock && it.stock !== '—') h += '<span class="chip-s">' + esc(it.stock) + '</span>';
    h += '<span class="chip-s ip-' + it.ip + '">' + esc(it.ipLabel) + '</span>';
    if (it.listed && it.listed !== '—') h += '<span class="chip-s">' + esc(it.listed) + '</span>';
    h += '</div>';
    h += '<div class="ip-note"><b>' + esc(it.ipLabel) + ':</b> ' + esc(it.ipNote) + '</div>';
    h += '<div class="dc-actions"><button type="button" class="mini-btn accent" data-act="share" data-key="' + it.key + '">' + IC.link + ' Copy share link</button>' +
         '<button type="button" class="mini-btn" data-act="summary" data-key="' + it.key + '">' + IC.copy + ' Copy 1-line summary</button></div>';
    h += '</div>';
    h += '<span class="vd ' + v + ' big">' + it.verdict + '</span>';
    h += '</div>';

    h += '<div class="summary-card"><small>Shareable 1-line summary</small>' + esc(it.summary) + '</div>';
    h += demandHTML(it);

    /* ---- MODULE 1: DDP ---- */
    h += '<section class="mod" id="mod-ddp">';
    h += '<div class="mod-head"><span class="mod-num">1</span><h3>Will You Actually Make Money?</h3><span class="mod-tag">real cost + shipping + taxes</span></div>';
    h += '<p class="helper">Change the shipping method or the country to see if you still profit after shipping &amp; taxes. The red line is the most you can pay for shipping before you stop making $12 profit.</p>';
    h += '<div class="ddp-controls">';
    h += '<div class="ctl-group"><span class="ctl-lbl">Shipping method</span><div class="seg" role="group" aria-label="Shipping method">';
    ['express', 'air', 'sea'].forEach(function (k) {
      h += '<button type="button" class="segbtn' + (c.routeKey === k ? ' on' : '') + '" data-act="route" data-val="' + k + '" aria-pressed="' + (c.routeKey === k) + '">' + ROUTES[k].name + '<small>' + ROUTES[k].eta + '</small></button>';
    });
    h += '</div></div>';
    h += '<div class="ctl-group"><span class="ctl-lbl">Where will you sell?</span><div class="seg" role="group" aria-label="Destination">';
    ['US', 'EU', 'UK'].forEach(function (k) {
      h += '<button type="button" class="segbtn' + (state.dest === k ? ' on' : '') + '" data-act="dest" data-val="' + k + '" aria-pressed="' + (state.dest === k) + '">' + k + '<small>' + DESTS[k].sub + '</small></button>';
    });
    h += '</div></div>';
    h += '</div>';

    h += '<div class="ddp-grid">';
    h += '<div class="stack">';
    h += '<div class="srow"><span class="sl">Your selling price (Amazon US median)' + (c.mode.priceDrop ? ' <span class="ipb check">worst case −' + usd(c.mode.priceDrop) + '</span>' : '') + '<small>' + esc(it.priceBasis) + '</small></span><span class="sv mono">' + usd(c.retail) + '</span></div>';
    h += '<div class="srow ded"><span class="sl">Factory price (per unit)<small>' + esc(it.wholesaleNote) + (c.mode.whMult !== 1 ? ' · +20% worst case' : '') + '</small></span><span class="sv mono">' + usd(-c.wholesale) + '</span></div>';
    h += '<div class="srow ded"><span class="sl">China local shipping' + (it.chinaShipAssumed ? ' <span class="ipb check">assumed</span>' : '') + '<small>¥' + it.chinaShipCny + ' ≈ / FX ' + FX + '</small></span><span class="sv mono">' + usd(-c.ship) + '</span></div>';
    h += '<div class="srow ded hl"><span class="sl">Shipping + import taxes · ' + c.route.name + (it.weightAssumed ? ' <span class="ipb check">weight assumed</span>' : '') + '<small>' + c.route.eta + ' · ' + c.route.sub + (c.duty > 0 ? ' · incl. ' + usd(c.duty) + ' ' + c.dest.name + ' tax estimate' : ' · ' + c.dest.name + ' taxes assumed included') + (c.mode.ddpMult !== 1 ? ' · ×1.25 worst case' : '') + '</small></span><span class="sv mono">' + usd(-c.freight) + '</span></div>';
    h += '<div class="srow ded"><span class="sl">Platform + payment fees<small>4.4% of the sale + $0.30 (v1.2 ledger)</small></span><span class="sv mono">' + usd(-c.fees) + '</span></div>';
    h += '<div class="srow ded"><span class="sl">Returns fund<small>$4.50 flat reserve for refunds · ' + (state.mode === 'W' ? 'worst case' : 'normal') + '</small></span><span class="sv mono">' + usd(-c.returns) + '</span></div>';
    h += '<div class="srow total"><span class="sl">Your profit per sale<small>' + pct(c.margin) + ' margin · all-in cost ' + usd(c.landed) + ' (' + Math.round(c.landed / c.retail * 100) + '% of the sale price)</small></span><span class="sv mono' + (c.net < 0 ? ' neg' : '') + '">' + usd(c.net) + '</span></div>';
    h += '<div class="landed-line">';
    h += '<span class="mini-chip">All-in cost ' + usd(c.landed) + '</span>';
    if (it.weightAssumed) h += '<span class="mini-chip assumed">Weight assumed ' + it.weightKg.toFixed(2) + ' kg</span>';
    if (it.chinaShipAssumed) h += '<span class="mini-chip assumed">Domestic ship assumed</span>';
    if (it.priceAssumed) h += '<span class="mini-chip assumed">Retail assumed</span>';
    h += '</div>';
    h += '</div>';
    h += '<div class="be-card">' + gaugeHTML(c);
    if (c.passes && it.verdict !== 'GO') {
      h += '<div class="g-whatif"><b>What if?</b> At ' + c.route.name + ' ' + usd(c.freight) + ' you would pass the money check (profit ' + usd(c.net) + '). But the answer stays <b>' + it.verdict + '</b> until a real shipping quote matches this price and the problems listed below are fixed.</div>';
    } else if (!c.passes && it.verdict === 'GO') {
      h += '<div class="g-whatif"><b>What if?</b> This shipping method or country pushes shipping over the red line — profit falls to ' + usd(c.net) + '. Try the default shipping method for this product.</div>';
    }
    h += '</div>';
    h += '</div>';
    h += '<p class="mod-note">These are estimates: FX ¥' + FX + ' = $1, a shipping preset (or the case benchmark rate), a 4.4% + $0.30 payment fee, a $4.50 returns fund and a $12 minimum profit per sale. Always confirm shipping with a real shipping agent before you buy. Red line = selling price − factory price − China shipping − fees − returns − $12 (before import tax). Max ad spend, ROAS and the shipping budget come from the v3.2 C2C economics engine (guide only).</p>';
    h += '</section>';

    /* ---- MODULE 2: RFQ ---- */
    h += '<section class="mod" id="mod-rfq">';
    h += '<div class="mod-head"><span class="mod-num">2</span><h3>Copy Ready-to-Send Chinese Message</h3><span class="mod-tag">paste into 1688 chat</span></div>';
    h += '<p class="helper">Paste into Alibaba / 1688 chat to get the real price &amp; shipping weight in 1 minute. The factory replies in Chinese — the English translation is right beside it.</p>';
    h += '<div class="rfq-grid">';
    h += '<div class="rfq-col"><div class="rfq-bar"><span class="flag">中文</span><b>The message to send (中文)</b><button type="button" class="btn btn-primary btn-sm" data-act="copy-rfq">' + IC.copy + ' Copy Chinese message</button></div>';
    h += '<pre class="rfq-box" id="rfqZh" tabindex="0" aria-label="Mandarin RFQ message">' + esc(it.rfqZh) + '</pre></div>';
    h += '<div class="rfq-col"><div class="rfq-bar"><span class="flag en">EN</span><b>English translation (for you)</b><button type="button" class="btn btn-ghost btn-sm" data-act="copy-en">' + IC.copy + ' Copy English</button></div>';
    h += '<pre class="rfq-box en" id="rfqEn" tabindex="0" aria-label="English translation of the RFQ">' + esc(it.rfqEn) + '</pre></div>';
    h += '</div>';
    h += rfqGenHTML(it);
    h += '<p class="mod-note">The long message asks if they are a real factory, the minimum order, price for your quantity, box weight &amp; size, the delivered price with taxes, safety papers and real photos. The shorter questions above cover the same ground one topic at a time.</p>';
    h += '</section>';

    /* ---- MODULE 3 + 4 ---- */
    h += '<div class="duo">';
    h += '<section class="mod" id="mod-compliance">';
    h += '<div class="mod-head"><span class="mod-num">3</span><h3>Safety &amp; Paperwork Checklist</h3></div>';
    h += '<p class="helper">These are the papers and warnings to ask the factory about before you order — so your stock doesn\'t get held or banned.</p>';
    h += renderComplianceList(it);
    h += renderRuleBox(it);
    h += '<p class="mod-note">These are reminders, not legal advice. Ask the factory for every document through the message in step 2 before you order. The auto warning check follows the country you picked in Step 1.</p>';
    h += '</section>';
    h += '<section class="mod" id="mod-admath">';
    h += '<div class="mod-head"><span class="mod-num">4</span><h3>Can Ads Still Make You Money?</h3></div>';
    h += '<p class="helper">The most you can spend on ads for one sale before you lose money — compared with real Amazon prices today.</p>';
    h += adMathHTML(it, c);
    h += '</section>';
    h += '</div>';

    /* ---- MODULE 5 ---- */
    h += '<section class="mod" id="mod-suppliers">';
    h += '<div class="mod-head"><span class="mod-num">5</span><h3>Who Else Sells It? (Backup Suppliers)</h3><span class="mod-tag">1688 + Alibaba.com</span></div>';
    h += '<p class="helper">Two or three more real factories to ask if the first one is slow or unreliable — so you always have a plan B.</p>';
    h += supplierHTML(it);
    h += '</section>';

    /* ---- MODULE 6 ---- */
    h += '<section class="mod" id="mod-hooks">';
    h += '<div class="mod-head"><span class="mod-num">6</span><h3>Ad Ideas &amp; Who NOT to Target</h3><span class="mod-tag">built from real complaints</span></div>';
    h += '<p class="helper">Use these 3-second opening lines for your video ads — and don\'t waste ad money on the people in the red box.</p>';
    h += hooksHTML(it);
    h += '</section>';

    /* ---- evidence ---- */
    if (it.evidence && it.evidence.length) {
      h += '<section class="mod" id="mod-evidence"><div class="mod-head"><span class="mod-num">E</span><h3>Where These Numbers Come From</h3><span class="mod-tag">proof &amp; sources</span></div>';
      h += '<div class="ev-grid">' + it.evidence.map(function (e) { return '<div class="ev-item"><small>' + esc(e.label) + '</small><b>' + esc(e.value) + '</b></div>'; }).join('') + '</div></section>';
    }

    /* ---- verdict ---- */
    h += '<div class="vb ' + v + '">';
    h += '<div class="vb-head"><span class="vb-ico">' + (v === 'go' ? IC.check : (v === 'pass' ? IC.x : IC.shield)) + '</span><div><small>OUR HONEST ANSWER</small><b>' + esc(it.verdictTitle) + '</b></div><span class="vd ' + v + ' big">' + it.verdict + '</span></div>';
    h += '<p class="vb-line">' + esc(it.verdictLine) + '</p>';
    h += '<div class="vb-listlbl">' + (it.verdict === 'GO' ? 'What to check before your first order' : (it.verdict === 'PASS' ? 'Why it failed' : 'What must change before you order')) + '</div>';
    h += '<ul class="vb-list">';
    for (var i = 0; i < it.points.length; i++) { var pt = it.points[i]; if (typeof pt === 'string') { h += '<li>' + esc(pt) + '</li>'; } else { h += '<li>' + esc(pt.plain) + (pt.code ? ' <span class="code-tag">' + esc(pt.code) + '</span>' : '') + '</li>'; } }
    h += '</ul></div>';

    return h;
  }

  function renderDetail() {
    var host = $('detail'); if (!host || !FEED_ITEMS.length) return;
    var it = itemByKey(state.itemKey);
    host.innerHTML = detailHTML(it);
  }
  function renderModeBlurb() {
    var el = $('modeBlurb'); if (el) el.textContent = MODES[state.mode].blurb;
    var btns = document.querySelectorAll('#modeSeg .segbtn');
    for (var i = 0; i < btns.length; i++) { btns[i].classList.toggle('on', btns[i].getAttribute('data-mode') === state.mode); }
  }
  function renderAll() { renderFilters(); renderModeBlurb(); renderRows(); renderDetail(); }

  function updateUrlParam(key, caseKey) {
    try {
      var u = new URL(location.href);
      if (caseKey) u.searchParams.set('case', caseKey); else u.searchParams.delete('case');
      history.replaceState({ case: caseKey }, '', u.pathname + '?' + u.searchParams.toString() + (u.hash || ''));
    } catch (e) {}
  }

  function selectItem(key, silent) {
    if (!FEED_ITEMS.length) return;
    var it = itemByKey(key);
    state.itemKey = it.key;
    state.route = it.defaultRoute && ROUTES[it.defaultRoute] ? it.defaultRoute : 'sea';
    state.rfqOut = null; state.compRes = null; state.compKey = '';
    renderRows(); renderDetail();
    if (!silent) updateUrlParam('case', it.key);
  }

  /* ============================================================
     v1.2 — 2-TAB MODE SWITCHER
     Tab 1: 1688 → Check Profit (forward) · Tab 2: Amazon → Find Cheaper Factory (reverse)
     ============================================================ */
  function setTab(tab, scroll) {
    tab = tab === 'reverse' ? 'reverse' : 'forward';
    state.tab = tab;
    var pf = $('panelForward'), pr = $('panelReverse');
    if (pf) pf.hidden = tab !== 'forward';
    if (pr) pr.hidden = tab !== 'reverse';
    var btns = document.querySelectorAll('.mtab[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-tab') === tab;
      btns[i].classList.toggle('on', on);
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      btns[i].setAttribute('tabindex', on ? '0' : '-1');
    }
    try {
      var u = new URL(location.href);
      if (tab === 'reverse') u.searchParams.set('tab', 'reverse'); else u.searchParams.delete('tab');
      var qs = u.searchParams.toString();
      history.replaceState({ tab: tab, case: state.itemKey || null }, '', u.pathname + (qs ? '?' + qs : '') + (u.hash || ''));
    } catch (e) {}
    if (scroll) {
      var demo = $('demo');
      if (demo) { try { demo.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e2) {} }
      if (tab === 'reverse') {
        var inp = $('rsUrl');
        if (inp) { try { setTimeout(function () { inp.focus({ preventScroll: true }); }, 320); } catch (e3) {} }
      }
    }
  }

  /* ============================================================
     v1.2 — REVERSE SOURCING (Amazon / TikTok product → max factory price)
     100% instant client-side math. No server call, no scraping, no fake results.
     Honest label: "Live auto-lookup coming with API".
     ============================================================ */
  var RS = { url: '', price: 29.99, weight: 0.4, profit: 12, photoUrl: '', photoName: '' };

  function rsNum(v, fb) {
    var n = parseFloat(String(v === null || v === undefined ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : fb;
  }
  function plainUsd(n) { return (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(2).replace(/\.00$/, ''); }
  function cnyTxt(n) { return (n < 0 ? '−¥' : '¥') + Math.abs(n).toFixed(1); }
  function deductTxt(n) { return (n > 0.0001 ? '−$' : '$') + Math.abs(n).toFixed(2); }

  function rsCalc() {
    var price = Math.max(0, rsNum(RS.price, 0));
    var weight = Math.max(0.05, rsNum(RS.weight, 0.4));
    var profit = Math.max(0, rsNum(RS.profit, 0));
    var fee = r2(price * FEE_PCT / 100 + FEE_FIXED);
    var sea = r2(1.50 + 2.20 * weight);   // same route preset as the forward calculator (US DDP estimate)
    var air = r2(4.60 + 8.20 * weight);
    var base = price - fee - RETURN_RESERVE - profit;
    var maxUsd = r2(base - sea);
    var maxUsdAir = r2(base - air);
    return { price: price, weight: weight, profit: profit, fee: fee, sea: sea, air: air,
             maxUsd: maxUsd, maxUsdAir: maxUsdAir,
             maxCny: r2(maxUsd * FX), maxCnyAir: r2(maxUsdAir * FX) };
  }

  function rsFeasibility(c) {
    if (c.maxUsd <= 0 || c.maxCny < 5) {
      return { key: 'red', icon: '🔴',
        label: 'Too heavy or too cheap on Amazon — probably NOT worth sourcing!',
        sub: 'At ' + usd(c.price) + ' and ' + c.weight.toFixed(2) + ' kg, a factory price cannot leave you ' + usd(c.profit) + '/sale after fees, returns and sea shipping.' };
    }
    if (c.maxCny < 15) {
      return { key: 'amber', icon: '🟡',
        label: 'Tight — only works if you find a factory under ' + cnyTxt(c.maxCny) + '. Ask the factory first.',
        sub: 'Thin room. Confirm the real factory price (1-unit / MOQ-1) and box weight before you order.' };
    }
    return { key: 'green', icon: '🟢',
      label: 'Looks workable — room to source a factory under ' + cnyTxt(c.maxCny) + '.',
      sub: 'Plenty of room — but this is an estimate. Check the factory, real weight and shipping quote before you order.' };
  }

  function rsKeyword() {
    var raw = String(RS.url || '').trim();
    if (!raw) return '';
    var looksUrl = /^https?:\/\//i.test(raw) || /(^|[\s.])(amazon\.[a-z.]+|amzn\.to|tiktok\.com|shop\.tiktok\.com|1688\.com|alibaba\.com)\//i.test(raw);
    if (!looksUrl) return raw.replace(/\s+/g, ' ').slice(0, 120);
    var s = raw;
    var asinM = s.match(/\/(?:dp|gp\/product|product)\/([A-Z0-9]{10})/i);
    var slug = '';
    try {
      var u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
      var parts = u.pathname.split('/').filter(Boolean);
      var stop = /^(dp|gp|product|products|ref|sspa|ss|stores|store|shop|video|view|item|items|offer|goods|detail|p|pd|x)$/i;
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (stop.test(p) || p.charAt(0) === '@') break;
        if (/^[A-Za-z0-9][A-Za-z0-9\-_,]{2,}$/.test(p) && !/^[A-Z0-9]{10}$/.test(p)) { slug = p; break; }
      }
      if (slug) slug = decodeURIComponent(slug).replace(/[-_+,]+/g, ' ').replace(/\s+/g, ' ').trim();
    } catch (e) { slug = ''; }
    if (slug && slug.replace(/\s/g, '').length >= 3) return slug.slice(0, 120);
    if (asinM) return 'ASIN ' + asinM[1].toUpperCase();
    return '';
  }

  function rsMessageZh() {
    var kw = rsKeyword() || '(请填写产品名称/链接)';
    var raw = String(RS.url || '').trim();
    var isUrl = /^https?:\/\//i.test(raw);
    var c = rsCalc();
    var lines = [];
    lines.push('你好，我在找这款产品：' + kw);
    if (isUrl) lines.push('商品链接：' + raw);
    lines.push('目标采购价：' + (c.maxCny > 0 ? '¥' + c.maxCny.toFixed(2) + ' / 件以内' : '做不到（当前条件下无利润空间）') + '（1件样品价）。');
    lines.push('请帮忙确认：');
    lines.push('1) 单件价格（1件）和起订量是多少？');
    lines.push('2) 外箱重量和尺寸是多少（kg / cm）？');
    lines.push('3) 到美国的 DDP 价格（含运费和税）是多少？');
    lines.push('4) 有没有相关认证或质检报告？');
    lines.push('5) 可以先发 1 件样品吗？发什么快递、多少钱？');
    lines.push('谢谢！');
    return lines.join('\n');
  }

  function rsApplyLinks(kw) {
    var ali = $('rsAliLink'), s1688 = $('rs1688Link'), note = $('rsLinkNote');
    if (kw) {
      var aliUrl = 'https://www.alibaba.com/trade/search?SearchText=' + encodeURIComponent(kw);
      var sUrl = 'https://s.1688.com/selloffer/offer_search.htm?keywords=' + encodeURIComponent(kw);
      if (ali) { ali.setAttribute('href', aliUrl); ali.classList.remove('off'); ali.removeAttribute('aria-disabled'); ali.removeAttribute('tabindex'); }
      if (s1688) { s1688.setAttribute('href', sUrl); s1688.classList.remove('off'); s1688.removeAttribute('aria-disabled'); s1688.removeAttribute('tabindex'); }
      if (note) note.textContent = 'Search links use “' + kw + '” — they open in a new tab (Alibaba.com in English / 1688.com in Chinese).';
    } else {
      if (ali) { ali.setAttribute('href', '#'); ali.classList.add('off'); ali.setAttribute('aria-disabled', 'true'); ali.setAttribute('tabindex', '-1'); }
      if (s1688) { s1688.setAttribute('href', '#'); s1688.classList.add('off'); s1688.setAttribute('aria-disabled', 'true'); s1688.setAttribute('tabindex', '-1'); }
      if (note) note.textContent = 'Type a product URL or name above to build the Alibaba.com / 1688.com search links.';
    }
  }

  function rsRender() {
    var c = rsCalc(), f = rsFeasibility(c), kw = rsKeyword();
    var set = function (id, txt) { var el = $(id); if (el) el.textContent = txt; };
    set('rsAnsProfit', plainUsd(c.profit));
    set('rsAnsUsd', usd(c.maxUsd));
    set('rsAnsCny', '(' + cnyTxt(c.maxCny) + ')');
    var ans = $('rsAnswer'); if (ans) ans.classList.toggle('neg', c.maxUsd <= 0);
    var vb = $('rsVerdict');
    if (vb) vb.className = 'rs-verdict ' + f.key;
    var vdot = vb && vb.querySelector ? vb.querySelector('.rs-vdot') : null; if (vdot) vdot.textContent = f.icon;
    set('rsVerdictTxt', f.label);
    set('rsVerdictSub', f.sub);
    set('rsBPrice', usd(c.price));
    set('rsBFee', deductTxt(c.fee));
    set('rsBRet', deductTxt(RETURN_RESERVE));
    set('rsBProfit', deductTxt(c.profit));
    set('rsBShipLbl', 'Est. sea shipping (DDP, ' + c.weight.toFixed(2) + ' kg)');
    set('rsBShip', deductTxt(c.sea));
    set('rsBMax', usd(c.maxUsd) + ' (' + cnyTxt(c.maxCny) + ')');
    set('rsBMaxAir', usd(c.maxUsdAir) + ' (' + cnyTxt(c.maxCnyAir) + ')');
    rsApplyLinks(kw);
    var pills = document.querySelectorAll('#rsWeightPills .wpill');
    for (var i = 0; i < pills.length; i++) {
      var on = Math.abs(parseFloat(pills[i].getAttribute('data-w')) - c.weight) < 0.001;
      pills[i].classList.toggle('on', on);
      pills[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  /* ---------- reverse request modal (saves locally + mailto until live API) ---------- */
  var lastReq = null;
  function rsSnapshot() {
    var c = rsCalc(), f = rsFeasibility(c);
    return {
      product: String(RS.url || '').trim().slice(0, 300),
      keyword: rsKeyword(),
      price: c.price, weight: c.weight, profit: c.profit,
      maxFactoryUsd: c.maxUsd, maxFactoryCny: c.maxCny,
      maxFactoryAirUsd: c.maxUsdAir, maxFactoryAirCny: c.maxCnyAir,
      seaUsd: c.sea, airUsd: c.air, feasibility: f.key,
      photo: RS.photoName || null, photoUploaded: false,
      at: new Date().toISOString()
    };
  }
  function rsSummaryHTML(s) {
    var rows = [
      ['Product / URL', s.product || '— (not entered)'],
      ['Search keyword', s.keyword || '— (not entered)'],
      ['Amazon selling price', usd(s.price)],
      ['Estimated box weight', s.weight.toFixed(2) + ' kg'],
      ['Target profit', usd(s.profit) + ' / sale'],
      ['Max factory price — sea est.', usd(s.maxFactoryUsd) + ' (' + cnyTxt(s.maxFactoryCny) + ')'],
      ['Max factory price — air est.', usd(s.maxFactoryAirUsd) + ' (' + cnyTxt(s.maxFactoryAirCny) + ')'],
      ['Feasibility hint', s.feasibility.toUpperCase()],
      ['Photo', s.photo ? s.photo + ' (stays in your browser — not uploaded)' : 'none']
    ];
    var h = '<b>What we will check</b>';
    for (var i = 0; i < rows.length; i++) h += '<div class="rs-sum-row"><span>' + esc(rows[i][0]) + '</span><span>' + esc(rows[i][1]) + '</span></div>';
    return h;
  }
  function openReqModal() {
    var bg = $('reqModal'); if (!bg) return;
    lastReq = rsSnapshot();
    var sum = $('reqSummary'); if (sum) sum.innerHTML = rsSummaryHTML(lastReq);
    var form = $('reqForm'), ok = $('reqOk'), err = $('reqErr');
    if (form) form.style.display = ''; if (ok) ok.classList.remove('show'); if (err) err.textContent = '';
    bg.classList.add('open'); bg.setAttribute('aria-hidden', 'false');
    var em = $('reqEmail'); if (em) { setTimeout(function () { try { em.focus(); } catch (e) {} }, 30); }
  }
  function closeReqModal() {
    var bg = $('reqModal'); if (!bg) return;
    bg.classList.remove('open'); bg.setAttribute('aria-hidden', 'true');
  }
  function buildReqMailto(email, s, note) {
    var subject = 'Product Radar — Full Factory Check Request';
    var lines = ['Hi AION team,', '', 'I want a full factory check (Reverse Sourcing).'];
    lines.push('Amazon/TikTok product: ' + (s.product || '(not entered)'));
    lines.push('Search keyword: ' + (s.keyword || '—'));
    lines.push('Amazon selling price: $' + s.price.toFixed(2));
    lines.push('Estimated box weight: ' + s.weight.toFixed(2) + ' kg');
    lines.push('Target profit: $' + s.profit.toFixed(2) + ' / sale');
    lines.push('Max factory price (sea est.): ' + usd(s.maxFactoryUsd) + ' (' + cnyTxt(s.maxFactoryCny) + ')');
    lines.push('Max factory price (air est.): ' + usd(s.maxFactoryAirUsd) + ' (' + cnyTxt(s.maxFactoryAirCny) + ')');
    lines.push('Feasibility hint: ' + s.feasibility.toUpperCase());
    if (s.photo) lines.push('Photo reference: ' + s.photo + ' (kept in my browser — not uploaded)');
    if (note) lines.push('Notes: ' + note);
    lines.push('Email: ' + email);
    if (utmLine()) lines.push('Attribution: ' + utmLine());
    lines.push('Page: ' + location.href, '', 'Thanks!');
    return 'mailto:' + CONTACT_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
  }
  function submitReq(e) {
    if (e) e.preventDefault();
    var emailEl = $('reqEmail'), noteEl = $('reqNote'), err = $('reqErr');
    var email = (emailEl && emailEl.value || '').trim();
    var note = (noteEl && noteEl.value || '').trim().slice(0, 300);
    if (!validEmail(email)) { if (err) err.textContent = 'Please enter a valid email address.'; if (emailEl) emailEl.focus(); return; }
    var s = lastReq || rsSnapshot();
    var entry = { email: email, request: s, note: note, utm: UTM, caseKey: state.itemKey || null, at: new Date().toISOString() };
    try {
      var arr = JSON.parse(localStorage.getItem(RS_KEY) || '[]');
      if (!Array.isArray(arr)) arr = [];
      arr.push(entry); localStorage.setItem(RS_KEY, JSON.stringify(arr.slice(-50)));
    } catch (ex) {}
    var form = $('reqForm'), ok = $('reqOk');
    if (form) form.style.display = 'none';
    if (ok) {
      var mail = buildReqMailto(email, s, note);
      var a = $('reqMailto'); if (a) a.setAttribute('href', mail);
      var okt = $('reqOkText');
      if (okt) okt.textContent = '✓ Saved on this device (' + email + '). No account was created and nothing was sent automatically.';
      ok.classList.add('show');
    }
    toast('✓ Request saved locally — next step: send the pre-filled email');
  }

  /* ---------- waitlist modal ---------- */
  var lastModalPlan = 'Free';
  function openWaitlist(plan) {
    lastModalPlan = plan || 'Free';
    var bg = $('wlModal'); if (!bg) return;
    var pill = $('wlPlan'); if (pill) pill.textContent = lastModalPlan;
    var form = $('wlForm'); var ok = $('wlOk'); var err = $('wlErr');
    if (form) form.style.display = ''; if (ok) ok.classList.remove('show'); if (err) err.textContent = '';
    var title = $('wlTitle'); if (title) title.textContent = 'Claim your ' + lastModalPlan + ' access';
    bg.classList.add('open'); bg.setAttribute('aria-hidden', 'false');
    var em = $('wlEmail'); if (em) { setTimeout(function () { try { em.focus(); } catch (e) {} }, 30); }
  }
  function closeWaitlist() {
    var bg = $('wlModal'); if (!bg) return;
    bg.classList.remove('open'); bg.setAttribute('aria-hidden', 'true');
  }
  function validEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s); }

  function buildMailto(email, plan, note) {
    var it = state.itemKey ? itemByKey(state.itemKey) : null;
    var subject = 'Product Radar Early Access — ' + plan;
    var lines = ['Hi AION team,', '', 'I want Product Radar access.', 'Plan: ' + plan, 'Email: ' + email];
    if (note) lines.push('What I am sourcing: ' + note);
    if (it) lines.push('Case I was looking at: ' + it.title + ' (' + it.key + ')');
    if (utmLine()) lines.push('Attribution: ' + utmLine());
    lines.push('Page: ' + location.href, '', 'Thanks!');
    return 'mailto:' + CONTACT_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
  }

  function submitWaitlist(e) {
    if (e) e.preventDefault();
    var emailEl = $('wlEmail'); var noteEl = $('wlNote'); var err = $('wlErr');
    var email = (emailEl && emailEl.value || '').trim();
    var note = (noteEl && noteEl.value || '').trim().slice(0, 300);
    if (!validEmail(email)) { if (err) err.textContent = 'Please enter a valid email address.'; if (emailEl) emailEl.focus(); return; }
    var entry = { email: email, plan: lastModalPlan, note: note, caseKey: state.itemKey || null, utm: UTM, at: new Date().toISOString() };
    try {
      var arr = JSON.parse(localStorage.getItem(WL_KEY) || '[]');
      if (!Array.isArray(arr)) arr = [];
      arr.push(entry); localStorage.setItem(WL_KEY, JSON.stringify(arr.slice(-50)));
    } catch (ex) {}
    var form = $('wlForm'); var ok = $('wlOk');
    if (form) form.style.display = 'none';
    if (ok) {
      var mail = buildMailto(email, lastModalPlan, note);
      var a = $('wlMailto'); if (a) a.setAttribute('href', mail);
      var okt = $('wlOkText');
      if (okt) okt.textContent = '✓ Saved on this device (' + email + ' · ' + lastModalPlan + '). No account was created and nothing was sent automatically.';
      ok.classList.add('show');
    }
    toast('✓ Saved locally — next step: send the pre-filled email');
  }

  function startPlan(plan) {
    var url = plan === 'starter' ? CFG.CHECKOUT_STARTER_URL : (plan === 'pro' ? CFG.CHECKOUT_PRO_URL : '');
    if (url) {
      var target = withUtm(url, 'pricing_' + plan, 'radar_' + plan);
      window.open(target, '_blank', 'noopener');
      toast('Opening secure checkout…');
    } else {
      openWaitlist(plan === 'starter' ? 'Starter $19/mo' : (plan === 'pro' ? 'Pro $29/mo' : 'Free ($0)'));
    }
  }

  /* ---------- actions ---------- */
  function handleAction(actEl) {
    var act = actEl.getAttribute('data-act');
    var it = FEED_ITEMS.length ? itemByKey(state.itemKey) : null;
    if (!it) return;
    if (act === 'route') { state.route = actEl.getAttribute('data-val'); renderDetail(); return; }
    if (act === 'dest') { state.dest = actEl.getAttribute('data-val'); state.compRes = null; state.compKey = ''; renderDetail(); return; }
    if (act === 'share') {
      var k = actEl.getAttribute('data-key') || it.key;
      doCopy(caseUrl(k), 'Share link copied — ' + caseUrl(k));
      return;
    }
    if (act === 'summary') {
      var k2 = actEl.getAttribute('data-key') || it.key;
      doCopy(summaryText(itemByKey(k2)), '1-line summary + link copied');
      return;
    }
    if (act === 'copy-rfq') { doCopy(it.rfqZh, 'Chinese message copied — paste it into your 1688 supplier chat', 'rfqZh'); return; }
    if (act === 'copy-en') { doCopy(it.rfqEn, 'English translation copied', 'rfqEn'); return; }
    if (act === 'gen-rfq') { runRfqGen(it); return; }
    if (act === 'copy-gen-zh') { if (state.rfqOut) doCopy(state.rfqOut.zh, 'Template ZH copied', 'genZh'); return; }
    if (act === 'copy-gen-en') { if (state.rfqOut) doCopy(state.rfqOut.en, 'Template EN copied', 'genEn'); return; }
    if (act === 'open-waitlist') { openWaitlist(actEl.getAttribute('data-plan') || 'Free'); return; }
  }

  function bindEvents() {
    var filters = $('filters');
    if (filters) filters.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.chip') : null; if (!btn) return;
      state.filter = btn.getAttribute('data-filter'); renderFilters(); renderRows();
    });

    var modeSeg = $('modeSeg');
    if (modeSeg) modeSeg.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.segbtn') : null; if (!btn) return;
      state.mode = btn.getAttribute('data-mode'); renderModeBlurb(); renderRows(); renderDetail();
    });

    var rows = $('rows');
    if (rows) {
      rows.addEventListener('click', function (e) {
        var actEl = e.target.closest ? e.target.closest('[data-act]') : null;
        if (actEl) { e.stopPropagation(); handleAction(actEl); return; }
        var row = e.target.closest ? e.target.closest('.prow') : null; if (!row) return;
        selectItem(row.getAttribute('data-key'));
      });
      rows.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (e.target.closest && e.target.closest('[data-act]')) return;
        var row = e.target.closest ? e.target.closest('.prow') : null; if (!row) return;
        e.preventDefault(); selectItem(row.getAttribute('data-key'));
      });
    }

    var detail = $('detail');
    if (detail) {
      detail.addEventListener('click', function (e) {
        var actEl = e.target.closest ? e.target.closest('[data-act]') : null; if (!actEl) return;
        handleAction(actEl);
      });
      detail.addEventListener('change', function (e) {
        var t = e.target;
        if (!t || !t.getAttribute) return;
        var g = t.getAttribute('data-gen');
        if (g === 'tpl') { state.rfqTpl = t.value; }
        else if (g === 'qty') { var n = parseInt(t.value, 10); if (isFinite(n) && n > 0) state.rfqQty = n; }
      });
    }

    /* ---- v1.2: 2-tab switcher (tabs + hero buttons + nav/footer links carry data-tab) ---- */
    document.addEventListener('click', function (e) {
      var tabEl = e.target.closest ? e.target.closest('[data-tab]') : null;
      if (!tabEl) return;
      e.preventDefault();
      setTab(tabEl.getAttribute('data-tab'), true);
    });
    var tabList = $('radarTabs');
    if (tabList) tabList.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var next = state.tab === 'reverse' ? 'forward' : 'reverse';
      setTab(next, false);
      var nb = document.querySelector('.mtab[data-tab="' + next + '"]');
      if (nb) { try { nb.focus(); } catch (e2) {} }
    });

    /* ---- v1.2: reverse sourcing inputs ---- */
    var rsUrlEl = $('rsUrl'); if (rsUrlEl) rsUrlEl.addEventListener('input', function () { RS.url = rsUrlEl.value; rsRender(); });
    var rsPriceEl = $('rsPrice'); if (rsPriceEl) rsPriceEl.addEventListener('input', function () { RS.price = rsPriceEl.value; rsRender(); });
    var rsProfitEl = $('rsProfit'); if (rsProfitEl) rsProfitEl.addEventListener('input', function () { RS.profit = rsProfitEl.value; rsRender(); });
    var rsWeightEl = $('rsWeight'); if (rsWeightEl) rsWeightEl.addEventListener('input', function () { RS.weight = rsWeightEl.value; rsRender(); });
    var rsPills = $('rsWeightPills');
    if (rsPills) rsPills.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.wpill') : null; if (!b) return;
      var w = parseFloat(b.getAttribute('data-w')); if (!isFinite(w)) return;
      RS.weight = w; if (rsWeightEl) rsWeightEl.value = w; rsRender();
    });
    var rsPhotoEl = $('rsPhoto');
    if (rsPhotoEl) rsPhotoEl.addEventListener('change', function () {
      var f = rsPhotoEl.files && rsPhotoEl.files[0]; if (!f) return;
      if (!/^image\//.test(f.type)) { toast('Please pick an image file'); rsPhotoEl.value = ''; return; }
      if (RS.photoUrl) { try { URL.revokeObjectURL(RS.photoUrl); } catch (e1) {} }
      RS.photoUrl = URL.createObjectURL(f); RS.photoName = String(f.name || 'photo').slice(0, 120);
      var img = $('rsPhotoPreview');
      if (img) { img.src = RS.photoUrl; img.hidden = false; img.alt = 'Your product photo preview — ' + RS.photoName + ' (stays in your browser)'; }
      var clr = $('rsPhotoClear'); if (clr) clr.hidden = false;
      toast('Photo preview only — it stays in your browser and is not uploaded');
    });
    var rsPhotoClear = $('rsPhotoClear');
    if (rsPhotoClear) rsPhotoClear.addEventListener('click', function () {
      if (RS.photoUrl) { try { URL.revokeObjectURL(RS.photoUrl); } catch (e1) {} }
      RS.photoUrl = ''; RS.photoName = '';
      var img = $('rsPhotoPreview'); if (img) { img.hidden = true; img.removeAttribute('src'); }
      if (rsPhotoEl) rsPhotoEl.value = '';
      rsPhotoClear.hidden = true;
    });
    var rsCopy = $('rsCopyMsg');
    if (rsCopy) rsCopy.addEventListener('click', function () {
      doCopy(rsMessageZh(), 'Chinese inquiry message copied — paste it into Alibaba / 1688 chat');
    });
    var rsRequest = $('rsRequest');
    if (rsRequest) rsRequest.addEventListener('click', openReqModal);
    var reqModal = $('reqModal');
    if (reqModal) {
      reqModal.addEventListener('click', function (e) { if (e.target === reqModal) closeReqModal(); });
      var reqClose = $('reqClose'); if (reqClose) reqClose.addEventListener('click', closeReqModal);
      var reqForm = $('reqForm'); if (reqForm) reqForm.addEventListener('submit', submitReq);
      var reqCopyMail = $('reqCopyMail'); if (reqCopyMail) reqCopyMail.addEventListener('click', function () { doCopy(CONTACT_EMAIL, 'Email address copied: ' + CONTACT_EMAIL); });
    }

    document.addEventListener('click', function (e) {
      var planEl = e.target.closest ? e.target.closest('[data-plan]') : null;
      if (planEl) { e.preventDefault(); startPlan(planEl.getAttribute('data-plan')); return; }
    });

    var modal = $('wlModal');
    if (modal) {
      modal.addEventListener('click', function (e) { if (e.target === modal) closeWaitlist(); });
      var closeBtn = $('wlClose'); if (closeBtn) closeBtn.addEventListener('click', closeWaitlist);
      var form = $('wlForm'); if (form) form.addEventListener('submit', submitWaitlist);
      var copyMail = $('wlCopyMail'); if (copyMail) copyMail.addEventListener('click', function () { doCopy(CONTACT_EMAIL, 'Email address copied: ' + CONTACT_EMAIL); });
    }
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeWaitlist(); closeReqModal(); } });
  }

  /* ---------- init ---------- */
  function showLoadError(msg) {
    var host = $('detail');
    if (host) host.innerHTML = '<div class="load-error"><b>Could not load the radar feed.</b><br>' + esc(msg) + '<br>If you opened this file directly from disk (file://), serve it over HTTP instead (e.g. the live site).</div>';
    toast('Radar feed failed to load');
  }

  function fetchJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' → HTTP ' + r.status);
      return r.json();
    });
  }

  function boot() {
    bindEvents();
    var jobs = [fetchJSON(FEED_URL)];
    jobs.push(fetchJSON('vendor/freight_presets_reference.json').catch(function () { return null; }));
    jobs.push(fetchJSON('vendor/mandarin_rfq_templates.json').catch(function () { return null; }));
    jobs.push(fetchJSON('vendor/compliance_rules.json').catch(function () { return null; }));

    Promise.all(jobs).then(function (res) {
      FEED = res[0];
      FEED_ITEMS = (FEED && FEED.cases) || [];
      FX = FEED.fx || 7.2;
      if (FEED.ledger) {
        LEDGER = FEED.ledger;
        PROFIT_FLOOR = LEDGER.profitFloorUsd; RETURN_RESERVE = LEDGER.returnReserveUsd;
        FEE_PCT = LEDGER.feePct; FEE_FIXED = LEDGER.feeFixedUsd;
      }
      if (window.AionC2CEstimator && res[1]) { try { ESTIMATOR = window.AionC2CEstimator.createEstimator(res[1]); } catch (e) { ESTIMATOR = null; } }
      if (window.AionRFQ && res[2]) { try { RFQ_GEN = window.AionRFQ.createGenerator(res[2]); } catch (e) { RFQ_GEN = null; } }
      if (window.AionCompliance && res[3]) { try { COMPLIANCE = window.AionCompliance.createChecker(res[3]); } catch (e) { COMPLIANCE = null; } }
      if (window.AionAdHooks && window.AionAdHooks.generateHooks) { AD_HOOKS = window.AionAdHooks; }

      if (!FEED_ITEMS.length) { showLoadError('Feed has no cases.'); return; }

      var params = new URLSearchParams(location.search);
      var caseParam = params.get('case');
      var valid = null;
      if (caseParam) { for (var i = 0; i < FEED_ITEMS.length; i++) { if (FEED_ITEMS[i].key === caseParam) { valid = FEED_ITEMS[i]; break; } } }
      if (valid) { state.deepLink = true; state.itemKey = valid.key; state.route = valid.defaultRoute && ROUTES[valid.defaultRoute] ? valid.defaultRoute : 'sea'; }
      else { state.itemKey = FEED_ITEMS[0].key; state.route = FEED_ITEMS[0].defaultRoute && ROUTES[FEED_ITEMS[0].defaultRoute] ? FEED_ITEMS[0].defaultRoute : 'sea'; }

      renderHero();
      renderAll();
      rsRender();

      var tabParam = params.get('tab');
      if (tabParam === 'reverse' && !valid) {
        setTab('reverse', false);
        var demoEl = $('demo');
        if (demoEl) { try { setTimeout(function () { demoEl.scrollIntoView({ behavior: 'auto', block: 'start' }); }, 60); } catch (eT) {} }
      }

      if (valid) {
        try { document.title = valid.title + ' — ' + valid.verdict + ' verdict · AION Product Radar'; } catch (e) {}
        var demo = $('demo');
        if (demo) { try { setTimeout(function () { demo.scrollIntoView({ behavior: 'auto', block: 'start' }); }, 60); } catch (e) {} }
        toast('Deep link opened: ' + valid.title + ' — ' + valid.verdict);
      }
      if (document.documentElement.getAttribute('data-state') !== undefined) document.documentElement.setAttribute('data-state', 'ready');
    }).catch(function (err) {
      showLoadError(err && err.message ? err.message : String(err));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
