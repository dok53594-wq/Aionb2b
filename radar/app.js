/* AION Product Radar unified — lightweight static UI (vanilla JS, no framework) */
(function () {
  "use strict";

  var I18N = {
    ko: {
      heading: "오늘의 소싱 후보", category: "카테고리", allCategory: "전체 카테고리",
      search: "상품 검색", searchPlaceholder: "상품명·키워드 검색", source: "출처", allSource: "전체 출처",
      sort: "정렬", all: "전체", popular50: "인기 50%", new50: "신상품 50%", allVerdict: "전체 판정",
      recommend: "추천", hold: "보류", pass: "패스", loading: "불러오는 중…",
      total: "총", items: "건", prev: "이전", next: "다음", page: "페이지",
      score: "판매 적합", margin: "순마진", recPrice: "권장가", median: "해외 중위가",
      cost: "중국 원가", sales: "판매량", weight: "무게", noEvidence: "해외 근거 없음",
      openSource: "원본 페이지 열기", launchBtn: "🚀 랜딩·영상·SNS 준비",
      launchTitle: "🚀 런칭 흐름", landingPreview: "고객 랜딩 미리보기 (영문)",
      dubbing: "🎙 영어 더빙 대본 + 자막", snsQueue: "📣 SNS 게시 큐",
      connectionRequired: "연결 필요", queued: "게시 큐 대기", close: "닫기",
      noItems: "조건에 맞는 상품이 없습니다.", sortRank: "추천순 (GO 우선)",
      sortScore: "판매 적합 점수순", sortMargin: "순마진순", sortNewest: "최신 업데이트순", sortSales: "판매량순",
      linkInBio: "LINK IN BIO", footnote: "순마진 최소 $30 + 해외 시세 근거 필수 · 판매 적합 100점 · 인기 50% / 신상품 50%"
    },
    zh: {
      heading: "今日选品候选", category: "类目", allCategory: "全部类目",
      search: "商品搜索", searchPlaceholder: "搜索商品名或关键词", source: "来源", allSource: "全部来源",
      sort: "排序", all: "全部", popular50: "热销 50%", new50: "新品 50%", allVerdict: "全部判定",
      recommend: "推荐", hold: "保留", pass: "跳过", loading: "加载中…",
      total: "共", items: "件", prev: "上一页", next: "下一页", page: "页",
      score: "销售适配", margin: "净利润", recPrice: "建议售价", median: "海外中位价",
      cost: "中国成本", sales: "销量", weight: "重量", noEvidence: "无海外价格依据",
      openSource: "打开原链接", launchBtn: "🚀 落地页·视频·SNS 准备",
      launchTitle: "🚀 上线流程", landingPreview: "英文落地页预览",
      dubbing: "🎙 英文配音脚本 + 字幕", snsQueue: "📣 SNS 发布队列",
      connectionRequired: "需要连接", queued: "排队发布", close: "关闭",
      noItems: "没有符合条件的商品。", sortRank: "推荐排序（GO 优先）",
      sortScore: "销售适配分", sortMargin: "净利润排序", sortNewest: "最新更新", sortSales: "销量排序",
      linkInBio: "LINK IN BIO", footnote: "净利润至少 $30 + 必须有海外价格依据 · 销售适配 100分 · 热销 50% / 新品 50%"
    },
    en: {
      heading: "Today's Sourcing Picks", category: "Category", allCategory: "All categories",
      search: "Search", searchPlaceholder: "Search title or keyword", source: "Source", allSource: "All sources",
      sort: "Sort", all: "All", popular50: "Popular 50%", new50: "New 50%", allVerdict: "All verdicts",
      recommend: "GO", hold: "HOLD", pass: "PASS", loading: "Loading…",
      total: "Total", items: "items", prev: "Prev", next: "Next", page: "Page",
      score: "Sell score", margin: "Net margin", recPrice: "Recommended", median: "Overseas median",
      cost: "China cost", sales: "Sales", weight: "Weight", noEvidence: "No overseas evidence",
      openSource: "Open source page", launchBtn: "🚀 Landing·Video·SNS prep",
      launchTitle: "🚀 Launch flow", landingPreview: "Customer landing preview (EN)",
      dubbing: "🎙 English dubbing script + subtitles", snsQueue: "📣 SNS posting queue",
      connectionRequired: "Connection required", queued: "Queued", close: "Close",
      noItems: "No products match these filters.", sortRank: "Recommended (GO first)",
      sortScore: "Sell score", sortMargin: "Net margin", sortNewest: "Newest updated", sortSales: "Sales",
      linkInBio: "LINK IN BIO", footnote: "Net margin >= $30 + overseas evidence required · 100pt sell score · Popular 50% / New 50%"
    }
  };

  var state = {
    lang: (function () { var l = new URLSearchParams(location.search).get("lang"); return (l === "zh" || l === "en" || l === "ko") ? l : "ko"; })(), category_group: "", feed_bucket: "", source: "", verdict: "", q: "",
    sort: "rank", page: 1, page_size: 24, facets: null, items: [], total: 0,
    total_pages: 1, staticMode: false, staticItems: null, usingFallback: false
  };
  var searchTimer = null;

  function $(id) { return document.getElementById(id); }
  function t(key) { return (I18N[state.lang] || I18N.ko)[key] || key; }
  function esc(x) {
    return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function fmtUsd(v) { return (v === null || v === undefined || v === "") ? "—" : "$" + Number(v).toFixed(2); }
  function labelOf(obj, lang) {
    if (!obj) return "";
    if (lang === "zh") return obj.label_zh || obj.label || obj.id || "";
    if (lang === "en") return obj.label_en || obj.label || obj.id || "";
    return obj.label || obj.label_en || obj.id || "";
  }
  function titleFor(p, lang) {
    if (!p) return "";
    if (lang === "zh") return p.title || p.title_ko || p.title_en || "";
    if (lang === "en") return p.title_en || p.title_ko || p.title || "";
    return p.title_ko || p.title || p.title_en || "";
  }
  function keyOf(p) {
    return String(p.source || "") + ":" + String(p.source_item_id || p.url || "");
  }

  // ---- i18n static chrome ------------------------------------------------
  function applyChrome() {
    document.documentElement.lang = state.lang === "zh" ? "zh-CN" : state.lang;
    document.title = state.lang === "zh" ? "AION 选品雷达 — 跨境电商选品看板" : (state.lang === "en" ? "AION Product Radar — unified v1" : "AION Product Radar — 통합 v1 (24/7 · 50:50 · 초고속)");
    var kk = $("kicker");
    if (kk) kk.textContent = state.lang === "zh" ? "AION 选品雷达 · 统一 v1" : "AION PRODUCT RADAR · UNIFIED v1";
    var fb = $("footBrand");
    if (fb) fb.textContent = state.lang === "zh" ? "AION 选品雷达 统一 v1 · 静态轻量界面 + JSON API" : (state.lang === "en" ? "AION Product Radar unified v1 · lightweight static UI + JSON API" : "AION Product Radar unified v1 · 정적 경량 UI + JSON API");
    var fs = $("footSrc");
    if (fs) fs.textContent = state.lang === "zh" ? "采集来源：淘宝 · 1688（不含小红书） · LINK IN BIO 原则" : (state.lang === "en" ? "Sources: Taobao · 1688 (no Xiaohongshu) · LINK IN BIO rule" : "수집 출처: 타오바오·1688 (샤오홍슈 제외) · LINK IN BIO 원칙");
    var h1 = document.querySelector(".topbar h1"); if (h1) h1.textContent = t("heading");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (k === "category") el.textContent = t("category");
      else if (k === "search") el.textContent = t("search");
      else if (k === "source") el.textContent = t("source");
      else if (k === "sort") el.textContent = t("sort");
    });
    var si = $("searchInput"); if (si) si.placeholder = t("searchPlaceholder");
    document.querySelectorAll("[data-lang]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-lang") === state.lang);
    });
    var foot = document.querySelector(".summary-bar .muted");
    if (foot) foot.textContent = t("footnote");
    renderSegButtons();
    renderSelectStaticLabels();
    if (state.facets) renderFacets();
  }
  function renderSegButtons() {
    var map = [["", t("all")], ["popular", "🔥 " + t("popular50")], ["new", "🆕 " + t("new50")]];
    document.querySelectorAll("[data-bucket]").forEach(function (b) {
      var id = b.getAttribute("data-bucket");
      var hit = map.find(function (m) { return m[0] === id; });
      if (hit) b.textContent = hit[1];
      b.classList.toggle("active", state.feed_bucket === id);
    });
    document.querySelectorAll("[data-verdict]").forEach(function (b) {
      var id = b.getAttribute("data-verdict");
      b.textContent = id === "" ? t("allVerdict") : id + " " + t(id === "GO" ? "recommend" : (id === "HOLD" ? "hold" : "pass"));
      b.classList.toggle("active", state.verdict === id);
    });
  }
  function renderSelectStaticLabels() {
    var ss = $("sourceSelect");
    if (ss) {
      ss.options[0].textContent = t("allSource");
      ss.options[1].textContent = state.lang === "zh" ? "淘宝" : (state.lang === "en" ? "Taobao" : "타오바오");
      ss.options[2].textContent = "1688";
      ss.value = state.source;
    }
    var so = $("sortSelect");
    if (so) {
      var labels = [t("sortRank"), t("sortScore"), t("sortMargin"), t("sortNewest"), t("sortSales")];
      for (var i = 0; i < so.options.length && i < labels.length; i++) so.options[i].textContent = labels[i];
      so.value = state.sort;
    }
  }

  // ---- network -----------------------------------------------------------
  function buildParams() {
    var p = new URLSearchParams();
    if (state.category_group) p.set("category_group", state.category_group);
    if (state.feed_bucket) p.set("feed_bucket", state.feed_bucket);
    if (state.source) p.set("source", state.source);
    if (state.verdict) p.set("verdict", state.verdict);
    if (state.q) p.set("q", state.q);
    p.set("sort", state.sort);
    p.set("page", String(state.page));
    p.set("page_size", String(state.page_size));
    return p.toString();
  }
  async function fetchFacets() {
    var res = await fetch("/api/facets", { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("facets HTTP " + res.status);
    return await res.json();
  }
  async function fetchProducts() {
    if (state.usingFallback) return staticQuery();
    var res = await fetch("/api/products?" + buildParams(), { headers: { "Accept": "application/json" } });
    if (!res.ok) throw new Error("products HTTP " + res.status);
    return await res.json();
  }
  async function loadAll() {
    try {
      state.usingFallback = false;
      state.facets = await fetchFacets();
      renderFacets();
      await refreshProducts();
    } catch (e) {
      await loadStaticFallback();
    }
  }
  async function loadStaticFallback() {
    try {
      var res = await fetch("catalog.json");
      if (!res.ok) throw new Error("catalog HTTP " + res.status);
      var data = await res.json();
      state.staticItems = Array.isArray(data) ? data : (data.items || []);
      state.usingFallback = true;
      state.facets = buildStaticFacets(state.staticItems);
      renderFacets();
      await refreshProducts();
      $("summary").textContent = t("total") + " " + state.total + t("items") + " · static catalog.json";
    } catch (e2) {
      $("grid").innerHTML = '<div class="empty">서버 API 또는 catalog.json을 불러오지 못했습니다.</div>';
      $("summary").textContent = "오프라인";
    }
  }
  function buildStaticFacets(items) {
    var total = items.length;
    var cats = {}, buckets = { popular: 0, new: 0 }, sources = { taobao: 0, "1688": 0 }, verdicts = { GO: 0, HOLD: 0, PASS: 0 };
    items.forEach(function (it) {
      var g = it.category_group || "other";
      if (!cats[g]) cats[g] = { id: g, label: it.category_group_label || g,
        label_zh: (it.category_group_labels && it.category_group_labels.zh) || g,
        label_en: (it.category_group_labels && it.category_group_labels.en) || g, count: 0 };
      cats[g].count++;
      if (buckets[it.feed_bucket] === undefined) buckets[it.feed_bucket] = 0;
      buckets[it.feed_bucket]++;
      if (sources[it.source] === undefined) sources[it.source] = 0;
      sources[it.source]++;
      if (verdicts[it.verdict] === undefined) verdicts[it.verdict] = 0;
      verdicts[it.verdict]++;
    });
    return {
      total: total,
      categories: [{ id: "all", label: "전체", label_zh: "全部", label_en: "All", count: total }].concat(Object.keys(cats).map(function (k) { return cats[k]; })),
      feed_buckets: [
        { id: "all", label: "전체", label_zh: "全部", label_en: "All", count: total },
        { id: "popular", label: "인기 50%", label_zh: "热销 50%", label_en: "Popular 50%", count: buckets.popular || 0 },
        { id: "new", label: "신상품 50%", label_zh: "新品 50%", label_en: "New 50%", count: buckets.new || 0 }
      ],
      sources: [
        { id: "all", label: "전체", label_zh: "全部", label_en: "All", count: total },
        { id: "taobao", label: "타오바오", label_zh: "淘宝", label_en: "Taobao", count: sources.taobao || 0 },
        { id: "1688", label: "1688", label_zh: "1688", label_en: "1688", count: sources["1688"] || 0 }
      ],
      verdicts: [
        { id: "all", label: "전체", label_zh: "全部", label_en: "All", count: total },
        { id: "GO", label: "추천", label_zh: "推荐", label_en: "GO", count: verdicts.GO || 0 },
        { id: "HOLD", label: "보류", label_zh: "保留", label_en: "HOLD", count: verdicts.HOLD || 0 },
        { id: "PASS", label: "패스", label_zh: "跳过", label_en: "PASS", count: verdicts.PASS || 0 }
      ],
      updated_at: ""
    };
  }
  function staticQuery() {
    var arr = (state.staticItems || []).filter(function (it) {
      if (state.category_group && it.category_group !== state.category_group) return false;
      if (state.feed_bucket && it.feed_bucket !== state.feed_bucket) return false;
      if (state.source && it.source !== state.source) return false;
      if (state.verdict && it.verdict !== state.verdict) return false;
      if (state.q) {
        var hay = ((it.title || "") + " " + (it.title_ko || "") + " " + (it.title_en || "") + " " + (it.category || "")).toLowerCase();
        if (hay.indexOf(state.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
    var rank = { GO: 0, HOLD: 1, PASS: 2 };
    arr.sort(function (a, b) {
      if (state.sort === "margin") return (Number(b.net_margin_usd) || -999) - (Number(a.net_margin_usd) || -999);
      if (state.sort === "newest") return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
      if (state.sort === "sales") return (Number(b.sales) || 0) - (Number(a.sales) || 0);
      if (state.sort === "score") return (Number(b.sales_score) || 0) - (Number(a.sales_score) || 0);
      return (rank[a.verdict] - rank[b.verdict]) || ((Number(b.sales_score) || 0) - (Number(a.sales_score) || 0));
    });
    var total = arr.length, start = (state.page - 1) * state.page_size;
    return { items: arr.slice(start, start + state.page_size), total: total, page: state.page,
      page_size: state.page_size, total_pages: Math.max(1, Math.ceil(total / state.page_size)) };
  }
  async function refreshProducts() {
    var data;
    try {
      data = await fetchProducts();
    } catch (e) {
      if (!state.usingFallback) { await loadStaticFallback(); return; }
      throw e;
    }
    state.items = data.items || [];
    state.total = data.total || 0;
    state.page = data.page || state.page;
    state.total_pages = data.total_pages || 1;
    renderProducts();
    renderPagination();
  }

  // ---- rendering ---------------------------------------------------------
  function renderFacets() {
    var f = state.facets; if (!f) return;
    var sel = $("categoryGroup");
    if (sel) {
      var html = "";
      (f.categories || []).forEach(function (c) {
        var id = c.id === "all" ? "" : c.id;
        var label = c.id === "all" ? t("allCategory") : labelOf(c, state.lang);
        html += '<option value="' + esc(id) + '">' + esc(label) + " (" + Number(c.count || 0) + ")</option>";
      });
      sel.innerHTML = html;
      sel.value = state.category_group;
    }
    var ss = $("sourceSelect");
    if (ss) {
      var sh = "";
      (f.sources || []).forEach(function (s) {
        var id = s.id === "all" ? "" : s.id;
        var label = s.id === "all" ? t("allSource") : labelOf(s, state.lang);
        sh += '<option value="' + esc(id) + '">' + esc(label) + " (" + Number(s.count || 0) + ")</option>";
      });
      ss.innerHTML = sh; ss.value = state.source;
    }
    // bucket buttons with counts
    var buckets = {};
    (f.feed_buckets || []).forEach(function (b) { buckets[b.id] = b; });
    document.querySelectorAll("[data-bucket]").forEach(function (b) {
      var id = b.getAttribute("data-bucket");
      var obj = buckets[id === "" ? "all" : id];
      var base = id === "" ? t("all") : (id === "popular" ? "🔥 " + t("popular50") : "🆕 " + t("new50"));
      if (obj) base += " (" + Number(obj.count || 0) + ")";
      b.textContent = base;
      b.classList.toggle("active", state.feed_bucket === id);
    });
    var verdicts = {};
    (f.verdicts || []).forEach(function (v) { verdicts[v.id] = v; });
    document.querySelectorAll("[data-verdict]").forEach(function (b) {
      var id = b.getAttribute("data-verdict");
      var obj = verdicts[id === "" ? "all" : id];
      var base = id === "" ? t("allVerdict") : id + " " + t(id === "GO" ? "recommend" : (id === "HOLD" ? "hold" : "pass"));
      if (obj) base += " (" + Number(obj.count || 0) + ")";
      b.textContent = base;
      b.classList.toggle("active", state.verdict === id);
    });
    var sum = $("summary");
    if (sum) {
      var updated = f.updated_at ? " · " + f.updated_at : "";
      sum.textContent = t("total") + " " + Number(f.total || 0) + t("items") + updated;
    }
  }

  function metric(label, value) {
    return '<div class="metric"><span>' + esc(label) + "</span><b>" + esc(value) + "</b></div>";
  }

  function renderProducts() {
    var grid = $("grid");
    grid.innerHTML = "";
    if (!state.items.length) {
      grid.innerHTML = '<div class="empty">' + esc(t("noItems")) + "</div>";
      return;
    }
    var tpl = $("cardTpl");
    state.items.forEach(function (p) {
      var node = tpl.content.firstElementChild.cloneNode(true);
      var img = node.querySelector(".thumb");
      if (p.image_url) { img.src = p.image_url; img.alt = titleFor(p, state.lang); img.referrerPolicy = "no-referrer"; }
      else { img.style.display = "none"; }
      var badges = node.querySelector(".badges");
      var bucket = p.feed_bucket === "new" ? "new" : "popular";
      badges.innerHTML =
        '<span class="badge bucket-' + bucket + '">' + esc(bucket === "new" ? "🆕 " + t("new50") : "🔥 " + t("popular50")) + "</span>" +
        '<span class="badge verdict-' + esc(p.verdict) + '">' + esc(p.verdict) + " " + esc(t(p.verdict === "GO" ? "recommend" : (p.verdict === "HOLD" ? "hold" : "pass"))) + "</span>";
      if (p.sort_fallback) badges.innerHTML += '<span class="badge" title="' + esc(p.sort_note || "") + '">new=fallback</span>';
      var meta = node.querySelector(".meta-line");
      var catLabel = (p.category_group_labels && p.category_group_labels[state.lang]) || p.category_group_label || p.category_group || "";
      meta.textContent = [catLabel, p.source === "1688" ? "1688" : (state.lang === "zh" ? "淘宝" : (state.lang === "en" ? "Taobao" : "타오바오")), p.category || ""].filter(Boolean).join(" · ");
      var title = node.querySelector(".title");
      title.textContent = titleFor(p, state.lang);
      var zh = node.querySelector(".title-zh");
      var other = state.lang === "ko" ? (p.title || "") : (p.title_ko || "");
      zh.textContent = (other && other !== title.textContent) ? other : "";
      var metrics = node.querySelector(".metrics");
      var marginTxt = (p.net_margin_usd === null || p.net_margin_usd === undefined) ? t("noEvidence") : fmtUsd(p.net_margin_usd);
      metrics.innerHTML =
        metric(t("score"), (p.sales_score != null ? Number(p.sales_score).toFixed(1) : "-") + " (" + (p.sales_grade || "-") + ")") +
        metric(t("margin"), marginTxt) +
        metric(t("recPrice"), fmtUsd(p.recommended_price_usd)) +
        metric(t("median"), fmtUsd(p.overseas_median_usd || p.overseas_price_usd)) +
        metric(t("cost"), "¥" + Number(p.price_cny || 0).toFixed(1)) +
        metric(t("sales"), Number(p.sales || 0).toLocaleString()) +
        metric(t("weight"), (p.weight_g ? Number(p.weight_g).toFixed(0) + "g" : "—"));
      var reasons = node.querySelector(".reasons");
      var rs = [].concat(p.engine_reasons || [], p.reasons || []).filter(Boolean).slice(0, 3);
      reasons.innerHTML = rs.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("");
      var actions = node.querySelector(".actions");
      if (p.url) {
        var a = document.createElement("a");
        a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer";
        a.textContent = t("openSource"); actions.appendChild(a);
      }
      var btn = document.createElement("button");
      btn.type = "button"; btn.className = "primary"; btn.textContent = t("launchBtn");
      btn.addEventListener("click", function () { openLaunch(p); });
      actions.appendChild(btn);
      grid.appendChild(node);
    });
  }

  function renderPagination() {
    var nav = $("pagination");
    if (!nav) return;
    nav.innerHTML = "";
    if (state.total_pages <= 1) return;
    var prev = document.createElement("button");
    prev.type = "button"; prev.textContent = t("prev"); prev.disabled = state.page <= 1;
    prev.addEventListener("click", function () { if (state.page > 1) { state.page--; refreshProducts(); window.scrollTo({ top: 0, behavior: "smooth" }); } });
    var info = document.createElement("span");
    info.textContent = t("page") + " " + state.page + " / " + state.total_pages + " (" + state.total + t("items") + ")";
    var next = document.createElement("button");
    next.type = "button"; next.textContent = t("next"); next.disabled = state.page >= state.total_pages;
    next.addEventListener("click", function () { if (state.page < state.total_pages) { state.page++; refreshProducts(); window.scrollTo({ top: 0, behavior: "smooth" }); } });
    nav.appendChild(prev); nav.appendChild(info); nav.appendChild(next);
  }

  // ---- launch flow -------------------------------------------------------
  async function openLaunch(p) {
    var panel = $("launchPanel");
    panel.hidden = false;
    panel.innerHTML = '<div class="muted">' + esc(t("loading")) + "</div>";
    try {
      var res = await fetch("/api/launch/" + encodeURIComponent(keyOf(p)));
      if (!res.ok) throw new Error("HTTP " + res.status);
      var job = await res.json();
      renderLaunchPanel(job);
    } catch (e) {
      renderLaunchPanelLocal(p);
    }
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderLaunchPanel(job) {
    var panel = $("launchPanel");
    var title = job.product || "Product";
    var stages = (job.stages || []).map(function (s) {
      return "<li><b>" + esc(s.label) + "</b> — " + esc(s.status) + " · " + esc(s.detail) + "</li>";
    }).join("");
    var script = (job.dubbing_script || []).map(function (l) {
      return "<li>[" + esc(l.start_s) + "s–" + esc(l.end_s) + "s] " + esc(l.subtitle_en || l.voice_en) + "</li>";
    }).join("");
    var sns = (job.sns_queue || []).map(function (q) {
      return '<li>' + esc(q.label) + ' — <span class="status-' + esc(q.status) + '">' + esc(q.status_label || (q.status === "queued" ? t("queued") : t("connectionRequired"))) + "</span>" +
        ' · <span class="muted">' + esc(q.caption_en || "") + "</span></li>";
    }).join("");
    panel.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px">' +
      "<h3>" + esc(t("launchTitle")) + ": " + esc(title) + "</h3>" +
      '<button type="button" class="seg-btn" id="closeLaunch">' + esc(t("close")) + "</button></div>" +
      '<div class="launch-grid"><div class="launch-preview"><div class="muted">' + esc(t("landingPreview")) + "</div>" +
      '<iframe id="landingFrame" sandbox="allow-same-origin" title="landing preview"></iframe></div>' +
      '<div class="launch-script"><h4>단계</h4><ol>' + stages + "</ol>" +
      "<h4>" + esc(t("dubbing")) + "</h4><ol>" + script + "</ol>" +
      "<h4>" + esc(t("snsQueue")) + "</h4><ul class=\"sns-queue\">" + sns + "</ul>" +
      "<p class=\"muted\">" + esc(t("linkInBio")) + " — 실제 게시는 계정 연결 후에만 진행됩니다.</p></div></div>";
    var frame = $("landingFrame");
    if (frame) frame.srcdoc = job.landing_html || "";
    var close = $("closeLaunch");
    if (close) close.addEventListener("click", function () { panel.hidden = true; panel.innerHTML = ""; });
  }

  function renderLaunchPanelLocal(p) {
    var panel = $("launchPanel");
    var title = p.title_en || p.title_ko || p.title || "Product";
    panel.innerHTML = "<h3>" + esc(t("launchTitle")) + ": " + esc(title) + "</h3>" +
      '<p class="muted">API 서버가 없어 로컬 미리보기만 표시합니다. ' + esc(t("linkInBio")) + "</p>" +
      '<button type="button" class="seg-btn" id="closeLaunch">' + esc(t("close")) + "</button>";
    var close = $("closeLaunch");
    if (close) close.addEventListener("click", function () { panel.hidden = true; panel.innerHTML = ""; });
  }

  // ---- events ------------------------------------------------------------
  function bind() {
    document.querySelectorAll("[data-lang]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.lang = b.getAttribute("data-lang");
        applyChrome();
        renderProducts();
        renderPagination();
        renderFacets();
        $("launchPanel").hidden = true;
      });
    });
    var cat = $("categoryGroup");
    if (cat) cat.addEventListener("change", function () {
      state.category_group = cat.value; state.page = 1; refreshProducts();
    });
    var src = $("sourceSelect");
    if (src) src.addEventListener("change", function () {
      state.source = src.value; state.page = 1; refreshProducts();
    });
    var sort = $("sortSelect");
    if (sort) sort.addEventListener("change", function () {
      state.sort = sort.value; state.page = 1; refreshProducts();
    });
    var search = $("searchInput");
    if (search) search.addEventListener("input", function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        state.q = search.value.trim(); state.page = 1; refreshProducts();
      }, 200);
    });
    document.querySelectorAll("[data-bucket]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.feed_bucket = b.getAttribute("data-bucket"); state.page = 1;
        renderSegButtons(); refreshProducts();
      });
    });
    document.querySelectorAll("[data-verdict]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.verdict = b.getAttribute("data-verdict"); state.page = 1;
        renderSegButtons(); refreshProducts();
      });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bind();
    applyChrome();
    loadAll();
  });
})();
