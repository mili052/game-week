const $ = (sel) => document.querySelector(sel);

function safeText(el, text) {
  if (!el) return;
  el.textContent = text ?? "—";
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function splitBySemicolonLike(s) {
  return String(s)
    .split(/[；;]\s*/g)
    .map((x) => x.trim())
    .filter(Boolean);
}

function extractGameName(raw) {
  // 优先《xxx》格式
  const m = raw.match(/《([^》]+)》/);
  if (m?.[1]) return m[1].trim();

  // 其次："1. QQ经典农场：xxx" 或 "QQ经典农场：xxx"
  const m2 = raw.match(/^\s*(?:\d+\.)?\s*([^：:]+)[：:]/);
  if (m2?.[1]) return m2[1].trim();

  return raw.trim().slice(0, 20);
}

function extractGenre(raw) {
  // "《xx》：放置RPG，..." 或 "xx：卡牌，..."
  const m = raw.match(/[：:]\s*([^，,。；;]{2,12})[，,]/);
  if (m?.[1]) return m[1].trim();
  return "";
}

function inferChannel(raw) {
  const s = raw;
  const isMini = /微小|小程序|小游戏|微信小游戏/.test(s);
  const isApp = /APK|安卓|iOS|APP端|TapTap/.test(s);

  if (isMini && !isApp) return "国内-小程序";
  if (!isMini && isApp) return "国内-APP";
  if (isMini && isApp) {
    // 两者都有时，为了和截图结构一致，优先记为小程序（更贴“小游戏侧”监控）
    return "国内-小程序";
  }
  return "国内-APP";
}

function inferStatus(raw) {
  const s = raw;
  if (/上线|正式上线|上架/.test(s)) return "上线";
  if (/预约/.test(s)) return "预约";
  if (/删档/.test(s)) return "删档";
  if (/二测|三测|首测|一测|测试|限量/.test(s)) return "测试";
  return "观察";
}

function extractVendors(raw) {
  // 轻量抽取：抓“研发/发行/代理”附近的片段（不保证完美，后续可再增强规则）
  const s = raw.replace(/^\d+\.\s*/, "");
  const parts = [];
  const m1 = s.match(/研发[^，,。；;]{0,30}/);
  if (m1?.[0]) parts.push(m1[0].replace(/：/g, "").trim());
  const m2 = s.match(/发行[^，,。；;]{0,30}/);
  if (m2?.[0]) parts.push(m2[0].replace(/：/g, "").trim());
  const m3 = s.match(/代理[^，,。；;]{0,30}/);
  if (m3?.[0]) parts.push(m3[0].replace(/：/g, "").trim());
  const uniq = [...new Set(parts)].filter(Boolean);
  return uniq.slice(0, 2).join(" / ");
}

function extractTags(raw) {
  const s = raw;
  const tags = [];
  // Like 标签
  const likeMatches = s.match(/([A-Za-z0-9%一-龥《》]+)\s*Like/g) ?? [];
  for (const m of likeMatches) {
    tags.push(m.replace(/\s+/g, ""));
  }
  // 海外/流水等
  if (/海外/.test(s)) tags.push("海外");
  if (/月流水/.test(s)) tags.push("月流水");
  return [...new Set(tags)].slice(0, 3);
}

function inferLevel(raw, inRankSection) {
  const s = raw;
  const ref = /无合作机会|仅做|已否决|提测过已否决/.test(s);
  if (ref) return "参考";

  const head =
    inRankSection ||
    /腾讯|网易|莉莉丝|三七|37|畅销|冲到|冲榜|人气榜|首日新增|月流水|赛季制PVE/.test(s);
  if (head) return "头部";

  return "常规";
}

function parseWeeklyTxt(txt) {
  const lines = txt
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd());

  const titleLine = lines.find((l) => l.trim().length > 0) ?? "";
  const rangeMatch = titleLine.match(/(\d+月\d+日)至(\d+月\d+日)/);
  const range = rangeMatch ? `${rangeMatch[1]}至${rangeMatch[2]}` : "";

  const sections = new Map();
  let cur = null;
  for (const line of lines) {
    const s = line.trim();
    const sec = s.match(/^【(.+?)】$/);
    if (sec) {
      cur = sec[1];
      if (!sections.has(cur)) sections.set(cur, []);
      continue;
    }
    if (!cur) continue;
    sections.get(cur).push(line);
  }

  const rankRaw = (sections.get("新上畅销榜/榜单异动") ?? [])
    .map((l) => l.trim())
    .filter((l) => /^\d+\./.test(l));

  const trendRaw = (sections.get("需关注点") ?? [])
    .map((l) => l.trim())
    .filter((l) => /^\d+\./.test(l));

  const testRaw = (sections.get("近期测试新游") ?? [])
    .map((l) => l.trim())
    .filter((l) => /^\d+\./.test(l));

  const rankItems = rankRaw.map((raw) => ({
    raw,
    name: extractGameName(raw),
    genre: extractGenre(raw),
  }));

  const trendItems = trendRaw.map((raw) => ({
    raw,
    title: raw.replace(/^\d+\.\s*/, "").split("：")[0]?.trim() ?? raw,
    bullets: splitBySemicolonLike(raw.replace(/^\d+\.\s*/, "")),
  }));

  const testItems = testRaw.map((raw) => {
    const inRankSection = false;
    const level = inferLevel(raw, inRankSection);
    return {
      raw,
      name: extractGameName(raw),
      genre: extractGenre(raw),
      channel: inferChannel(raw),
      status: inferStatus(raw),
      vendors: extractVendors(raw),
      tags: extractTags(raw),
      level,
    };
  });

  // 头部焦点：从榜单异动 + 近期测试中挑前4
  const focusCandidates = [];
  for (const r of rankItems) {
    focusCandidates.push({
      source: "rank",
      raw: r.raw,
      name: r.name,
      genre: r.genre,
    });
  }
  for (const t of testItems) {
    focusCandidates.push({
      source: "test",
      raw: t.raw,
      name: t.name,
      genre: t.genre,
    });
  }

  const score = (item) => {
    const s = item.raw;
    let v = 0;
    if (item.source === "rank") v += 4;
    if (/腾讯|网易|莉莉丝|三七|37/.test(s)) v += 3;
    if (/畅销|冲到|冲榜|人气榜/.test(s)) v += 2;
    if (/首日新增|月流水|第一|第\d+/.test(s)) v += 1;
    v += clamp(40 - (s.length ?? 0) / 6, 0, 3);
    return v;
  };

  focusCandidates.sort((a, b) => score(b) - score(a));
  const focus = [];
  const seen = new Set();
  for (const c of focusCandidates) {
    if (seen.has(c.name)) continue;
    seen.add(c.name);
    focus.push(c);
    if (focus.length >= 4) break;
  }

  // KPI 与图表数据
  const total = testItems.length;
  const head = testItems.filter((x) => x.level === "头部").length;
  const ref = testItems.filter((x) => x.level === "参考").length;
  const regular = Math.max(0, total - head - ref);

  const channelCounts = testItems.reduce(
    (acc, x) => {
      acc[x.channel] = (acc[x.channel] ?? 0) + 1;
      return acc;
    },
    { "国内-APP": 0, "国内-小程序": 0 }
  );

  return {
    titleLine,
    range,
    rankItems,
    trendItems,
    testItems,
    focus,
    kpi: { total, head, regular, ref },
    channelCounts,
  };
}

async function loadImageMap() {
  try {
    const res = await fetch("./data/image-map.json", { cache: "no-store" });
    if (!res.ok) return {};
    const json = await res.json();
    // 去掉说明字段
    if (json && typeof json === "object") {
      delete json["_说明"];
    }
    return json ?? {};
  } catch {
    return {};
  }
}

function levelBadge(level) {
  if (level === "头部")
    return `<span class="text-[11px] px-2 py-1 rounded-xl bg-red/10 text-red border border-line font-semibold">头部</span>`;
  if (level === "参考")
    return `<span class="text-[11px] px-2 py-1 rounded-xl bg-blue/10 text-blue border border-line font-semibold">参考</span>`;
  return `<span class="text-[11px] px-2 py-1 rounded-xl bg-amber/10 text-amber border border-line font-semibold">常规</span>`;
}

function renderProductTables(data, imageMap) {
  const appTbody = $("#appTable");
  const miniTbody = $("#miniTable");
  if (!appTbody || !miniTbody) return;

  const appItems = data.testItems.filter((x) => x.channel === "国内-APP");
  const miniItems = data.testItems.filter((x) => x.channel === "国内-小程序");

  const countLevels = (items) => ({
    head: items.filter((x) => x.level === "头部").length,
    ref: items.filter((x) => x.level === "参考").length,
    regular: Math.max(0, items.length - items.filter((x) => x.level === "头部").length - items.filter((x) => x.level === "参考").length),
  });

  const appLv = countLevels(appItems);
  const miniLv = countLevels(miniItems);

  safeText($("#appCount"), `${appItems.length} 款`);
  safeText($("#miniCount"), `${miniItems.length} 款`);
  safeText($("#appHead"), String(appLv.head));
  safeText($("#appRegular"), String(appLv.regular));
  safeText($("#appRef"), String(appLv.ref));
  safeText($("#miniHead"), String(miniLv.head));
  safeText($("#miniRegular"), String(miniLv.regular));
  safeText($("#miniRef"), String(miniLv.ref));

  const renderRows = (tbody, items) => {
    tbody.innerHTML = "";
    for (const it of items) {
      const img = (imageMap?.[it.name] ?? "").trim();
      const cover = img
        ? `<img src="${escapeHtml(img)}" alt="" class="h-10 w-10 rounded-xl object-cover border border-line bg-black/5" />`
        : `<div class="h-10 w-10 rounded-xl border border-line bg-gradient-to-br from-slate-100 to-slate-50"></div>`;

      const tags = (it.tags ?? [])
        .map(
          (t) =>
            `<span class="text-[11px] px-2 py-0.5 rounded-full bg-black/5 border border-line text-subtext">${escapeHtml(
              t
            )}</span>`
        )
        .join("");

      const reason = it.raw
        .replace(/^\d+\.\s*/, "")
        .trim()
        .slice(0, 120);

      const tr = document.createElement("tr");
      tr.className = "border-b border-line align-top";
      tr.innerHTML = `
        <td class="py-3 pr-3">${levelBadge(it.level)}</td>
        <td class="py-3 pr-3">
          <div class="flex items-start gap-3">
            ${cover}
            <div class="min-w-0">
              <div class="font-semibold truncate">${escapeHtml(it.name)}</div>
              <div class="mt-1 flex flex-wrap gap-2">${tags || ""}</div>
            </div>
          </div>
        </td>
        <td class="py-3 pr-3">
          <span class="text-[11px] px-2 py-1 rounded-xl bg-brand/10 text-brand border border-line font-semibold">${escapeHtml(
            it.status
          )}</span>
        </td>
        <td class="py-3 pr-3 text-subtext">
          <div>类型：${escapeHtml(it.genre || "—")}</div>
          <div class="mt-1">渠道：${escapeHtml(it.channel)}</div>
        </td>
        <td class="py-3 pr-3 text-subtext">${escapeHtml(it.vendors || "—")}</td>
        <td class="py-3 pr-3 text-subtext">${escapeHtml(reason)}${it.raw.length > 120 ? "…" : ""}</td>
      `;
      tbody.appendChild(tr);
    }
  };

  renderRows(appTbody, appItems);
  renderRows(miniTbody, miniItems);
}

function renderFocus(focus) {
  const grid = $("#focusGrid");
  if (!grid) return;
  grid.innerHTML = "";

  for (const item of focus) {
    const name = item.name ?? "—";
    const genre = item.genre ?? "";
    const summary = item.raw
      .replace(/^\d+\.\s*/, "")
      .replace(/《[^》]+》/g, "")
      .trim();

    const card = document.createElement("div");
    card.className =
      "rounded-2xl border border-line bg-white p-4 shadow-sm hover:shadow-soft transition-shadow";

    const badge =
      item.source === "rank"
        ? `<span class="text-[11px] rounded-full bg-brand/10 text-brand px-2 py-0.5">榜单</span>`
        : `<span class="text-[11px] rounded-full bg-red/10 text-red px-2 py-0.5">头部候选</span>`;

    card.innerHTML = `
      <div class="flex items-start gap-3">
        <div class="h-12 w-12 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-50 border border-line flex-shrink-0"></div>
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <div class="font-bold truncate">${escapeHtml(name)}</div>
            ${badge}
          </div>
          <div class="mt-1 text-xs text-subtext">${escapeHtml(genre || "—")}</div>
          <div class="mt-2 text-sm text-subtext line-clamp-3">${escapeHtml(summary)}</div>
        </div>
      </div>
    `;
    grid.appendChild(card);
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderWindList(mode, data) {
  const list = $("#windList");
  if (!list) return;
  list.innerHTML = "";

  if (mode === "rank") {
    for (const item of data.rankItems) {
      const raw = item.raw.replace(/^\d+\.\s*/, "");
      const parts = splitBySemicolonLike(raw);
      const card = document.createElement("div");
      card.className = "rounded-2xl border border-line bg-white p-3 shadow-sm";
      card.innerHTML = `
        <div class="flex items-center gap-2">
          <div class="h-8 w-8 rounded-xl bg-brand/10 flex items-center justify-center">
            <div class="h-3 w-3 rounded bg-brand"></div>
          </div>
          <div class="min-w-0">
            <div class="text-sm font-semibold truncate">${escapeHtml(item.name)}</div>
            <div class="text-xs text-subtext truncate">${escapeHtml(item.genre || "—")}</div>
          </div>
        </div>
        <div class="mt-2 space-y-1 text-sm text-subtext">
          ${parts
            .slice(0, 3)
            .map((p) => `<div class="flex gap-2"><span class="text-brand">•</span><span>${escapeHtml(p)}</span></div>`)
            .join("")}
        </div>
      `;
      list.appendChild(card);
    }
    return;
  }

  // trend
  for (const item of data.trendItems) {
    const card = document.createElement("div");
    card.className = "rounded-2xl border border-line bg-white p-3 shadow-sm";
    card.innerHTML = `
      <div class="flex items-center gap-2">
        <div class="h-8 w-8 rounded-xl bg-amber/10 flex items-center justify-center">
          <div class="h-3 w-3 rounded bg-amber"></div>
        </div>
        <div class="min-w-0">
          <div class="text-sm font-semibold truncate">${escapeHtml(item.title)}</div>
          <div class="text-xs text-subtext">趋势观察</div>
        </div>
      </div>
      <div class="mt-2 space-y-1 text-sm text-subtext">
        ${item.bullets
          .slice(0, 4)
          .map((p) => `<div class="flex gap-2"><span class="text-amber">•</span><span>${escapeHtml(p)}</span></div>`)
          .join("")}
      </div>
    `;
    list.appendChild(card);
  }
}

function renderCharts(data) {
  const donutEl = $("#chartDonut");
  const barEl = $("#chartBar");
  if (!donutEl || !barEl || !window.echarts) return;

  const donut = window.echarts.init(donutEl);
  const bar = window.echarts.init(barEl);

  donut.setOption({
    tooltip: { trigger: "item" },
    legend: { bottom: 0, icon: "circle" },
    series: [
      {
        type: "pie",
        radius: ["55%", "80%"],
        avoidLabelOverlap: true,
        label: { show: false },
        emphasis: { label: { show: true, fontSize: 14, fontWeight: "bold" } },
        labelLine: { show: false },
        data: [
          { value: data.kpi.head, name: "头部", itemStyle: { color: "#EF4444" } },
          { value: data.kpi.regular, name: "常规", itemStyle: { color: "#F59E0B" } },
          { value: data.kpi.ref, name: "参考", itemStyle: { color: "#3B82F6" } },
        ],
      },
    ],
  });

  const app = data.channelCounts["国内-APP"] ?? 0;
  const mini = data.channelCounts["国内-小程序"] ?? 0;

  bar.setOption({
    grid: { left: 24, right: 10, top: 20, bottom: 24, containLabel: true },
    xAxis: { type: "category", data: ["国内-APP", "国内-小程序"], axisTick: { show: false } },
    yAxis: { type: "value", splitLine: { lineStyle: { color: "rgba(15,23,42,0.08)" } } },
    series: [
      {
        type: "bar",
        data: [app, mini],
        barWidth: 42,
        itemStyle: {
          borderRadius: [12, 12, 0, 0],
          color: (params) => (params.dataIndex === 0 ? "#4F46E5" : "#7C3AED"),
        },
      },
    ],
    tooltip: { trigger: "axis" },
  });

  window.addEventListener("resize", () => {
    donut.resize();
    bar.resize();
  });
}

async function loadWeeksIndex() {
  const res = await fetch("./data/weeks.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`加载 weeks.json 失败：${res.status}`);
  return await res.json();
}

async function loadTxt(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`加载周报文本失败：${res.status}`);
  return await res.text();
}

function wireTabs(data) {
  const tabRank = $("#tabRank");
  const tabTrend = $("#tabTrend");

  let mode = "rank";
  const apply = () => {
    if (!tabRank || !tabTrend) return;
    if (mode === "rank") {
      tabRank.className =
        "flex-1 h-10 rounded-xl text-sm font-semibold border border-line bg-brand text-white shadow-sm";
      tabTrend.className =
        "flex-1 h-10 rounded-xl text-sm font-semibold border border-line bg-white text-text shadow-sm";
    } else {
      tabTrend.className =
        "flex-1 h-10 rounded-xl text-sm font-semibold border border-line bg-brand text-white shadow-sm";
      tabRank.className =
        "flex-1 h-10 rounded-xl text-sm font-semibold border border-line bg-white text-text shadow-sm";
    }
    renderWindList(mode, data);
  };

  tabRank?.addEventListener("click", () => {
    mode = "rank";
    apply();
  });
  tabTrend?.addEventListener("click", () => {
    mode = "trend";
    apply();
  });

  apply();
}

async function renderWeek(weekMeta) {
  const txt = await loadTxt(`./${weekMeta.txt}`);
  const data = parseWeeklyTxt(txt);
  const imageMap = await loadImageMap();

  safeText($("#pageTitle"), weekMeta.label || data.range || "周报");
  safeText($("#windHint"), data.range || weekMeta.range || "—");

  safeText($("#kpiTotal"), String(data.kpi.total));
  safeText($("#kpiHead"), String(data.kpi.head));
  safeText($("#kpiRegular"), String(data.kpi.regular));
  safeText($("#kpiRef"), String(data.kpi.ref));

  renderCharts(data);
  renderFocus(data.focus);
  wireTabs(data);
  renderProductTables(data, imageMap);
}

async function main() {
  const select = $("#weekSelect");
  const index = await loadWeeksIndex();
  const weeks = index.weeks ?? [];
  if (!weeks.length) throw new Error("weeks.json 里没有任何周报，请先放入 data/*.txt");

  if (select) {
    select.innerHTML = "";
    for (const w of weeks) {
      const opt = document.createElement("option");
      opt.value = w.id;
      opt.textContent = w.label || w.id;
      select.appendChild(opt);
    }

    const initial = weeks[0];
    select.value = initial.id;
    await renderWeek(initial);

    select.addEventListener("change", async () => {
      const w = weeks.find((x) => x.id === select.value) ?? weeks[0];
      await renderWeek(w);
    });
  } else {
    await renderWeek(weeks[0]);
  }
}

main().catch((err) => {
  console.error(err);
  alert(String(err?.message ?? err));
});

