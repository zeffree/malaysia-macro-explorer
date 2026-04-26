/* Malaysia Macro Explorer
 * Loads dataset.json (DOSM open data), aligns series on a monthly timeline,
 * and powers the dual-axis chart, scatter, correlation matrix and breakdowns.
 */

const CPI_DIVISIONS = {
  "01": "Food & Non-Alcoholic Beverages",
  "02": "Alcoholic Beverages & Tobacco",
  "03": "Clothing & Footwear",
  "04": "Housing, Water, Electricity, Gas & Other Fuels",
  "05": "Furnishings & Household Equipment",
  "06": "Health",
  "07": "Transport",
  "08": "Communication",
  "09": "Recreation & Culture",
  "10": "Education",
  "11": "Restaurants & Hotels",
  "12": "Miscellaneous Goods & Services",
  "13": "Information & Communication",
};

// DOSM GDP "production" method codes (see gdp_lookup): p0 = overall, p1..p5 are
// the five main sectors, p6 = import duties. We only expose top-level codes.
const GDP_SECTORS = {
  "p0": "Overall GDP",
  "p1": "Agriculture",
  "p2": "Mining & Quarrying",
  "p3": "Manufacturing",
  "p4": "Construction",
  "p5": "Services",
  "p6": "Import Duties",
};

const PALETTE = [
  "#6ea8ff","#ff7eb6","#4ade80","#fbbf24","#a78bfa",
  "#22d3ee","#f87171","#fb923c","#34d399","#e879f9",
  "#60a5fa","#facc15","#94a3b8",
];

let DATA = null;
let SERIES = {};   // id -> {label, group, points: [{date,value}]}
let MONTHLY = {};  // id -> Map(YYYY-MM -> value), for correlation
let CHARTS = { dual: null, scatter: null, cpi: null, gdp: null };

// ---------- helpers ----------
const fmt = new Intl.NumberFormat("en-MY", { maximumFractionDigits: 2 });
const fmtPct = (v) => v == null ? "—" : `${v >= 0 ? "+" : ""}${fmt.format(v)}%`;
const monthKey = (d) => d.slice(0, 7);

function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  let sx=0, sy=0, sxx=0, syy=0, sxy=0;
  for (let i=0; i<n; i++) { sx+=xs[i]; sy+=ys[i]; sxx+=xs[i]*xs[i]; syy+=ys[i]*ys[i]; sxy+=xs[i]*ys[i]; }
  const num = n*sxy - sx*sy;
  const den = Math.sqrt((n*sxx - sx*sx) * (n*syy - sy*sy));
  return den === 0 ? null : num / den;
}

function linreg(xs, ys) {
  const n = xs.length;
  let sx=0, sy=0, sxx=0, sxy=0;
  for (let i=0; i<n; i++) { sx+=xs[i]; sy+=ys[i]; sxx+=xs[i]*xs[i]; sxy+=xs[i]*ys[i]; }
  const m = (n*sxy - sx*sy) / (n*sxx - sx*sx);
  const b = (sy - m*sx) / n;
  return { m, b };
}

function corrStrength(r) {
  const a = Math.abs(r);
  if (a >= 0.85) return "Very strong";
  if (a >= 0.65) return "Strong";
  if (a >= 0.4)  return "Moderate";
  if (a >= 0.2)  return "Weak";
  return "Negligible";
}

function corrColor(r) {
  if (r == null || isNaN(r)) return "#3a3f55";
  // -1 (blue) -> 0 (neutral) -> +1 (pink)
  const t = (r + 1) / 2;
  const lerp = (a, b, t) => Math.round(a + (b - a) * t);
  let r1, g1, b1;
  if (t < 0.5) {
    const k = t / 0.5;
    r1 = lerp(31, 80, k);  g1 = lerp(111, 90, k); b1 = lerp(235, 120, k);
  } else {
    const k = (t - 0.5) / 0.5;
    r1 = lerp(80, 255, k); g1 = lerp(90, 93, k);  b1 = lerp(120, 143, k);
  }
  return `rgb(${r1},${g1},${b1})`;
}

// ---------- build series catalogue ----------
function buildSeries() {
  SERIES = {};

  const add = (id, label, group, pts) => {
    SERIES[id] = { id, label, group, points: pts.filter(p => p.value != null) };
  };

  // CPI
  add("cpi_overall_idx", "CPI · Overall index (2010=100)", "Inflation",
    DATA.cpi_overall.map(r => ({ date: r.date, value: r.index })));
  add("cpi_inflation_yoy", "CPI · Headline inflation YoY (%)", "Inflation",
    DATA.cpi_overall.map(r => ({ date: r.date, value: r.inflation_yoy })));

  for (const [code, name] of Object.entries(CPI_DIVISIONS)) {
    const col = `cpi_${code}`;
    if (DATA.cpi_divisions.length && col in DATA.cpi_divisions[0]) {
      add(`cpi_div_${code}`, `CPI · ${name}`, "Inflation",
        DATA.cpi_divisions.map(r => ({ date: r.date, value: r[col] })));
    }
  }

  // LFS
  add("lfs_u_rate",   "Unemployment rate (%)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.u_rate })));
  add("lfs_p_rate",   "Labour participation rate (%)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.p_rate })));
  add("lfs_ep_ratio", "Employment-to-population ratio (%)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.ep_ratio })));
  add("lfs_employed", "Employed persons ('000)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.lf_employed })));
  add("lfs_unemployed", "Unemployed persons ('000)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.lf_unemployed })));
  add("lfs_lf",       "Labour force size ('000)", "Labour", DATA.lfs.map(r => ({ date: r.date, value: r.lf })));

  // GDP (quarterly)
  for (const [code, name] of Object.entries(GDP_SECTORS)) {
    const colA = `gdp_abs_${code}`;
    const colG = `gdp_growth_${code}`;
    if (DATA.gdp_abs.length && colA in DATA.gdp_abs[0]) {
      add(`gdp_abs_${code}`, `GDP · ${name} (RM mn, real)`, "Growth",
        DATA.gdp_abs.map(r => ({ date: r.date, value: r[colA] })));
    }
    if (DATA.gdp_growth.length && colG in DATA.gdp_growth[0]) {
      add(`gdp_growth_${code}`, `GDP · ${name} growth YoY (%)`, "Growth",
        DATA.gdp_growth.map(r => ({ date: r.date, value: r[colG] })));
    }
  }

  // Population (annual)
  add("population", "Population ('000)", "Demography",
    DATA.population.map(r => ({ date: r.date, value: r.population })));

  // Build monthly aligned maps (for correlation): for non-monthly series we
  // forward-fill values within the period (quarter / year).
  MONTHLY = {};
  for (const id of Object.keys(SERIES)) {
    const s = SERIES[id];
    const pts = [...s.points].sort((a,b) => a.date.localeCompare(b.date));
    const map = new Map();
    if (pts.length === 0) { MONTHLY[id] = map; continue; }
    // Determine cadence: monthly / quarterly / annual based on column
    const isAnnual = id === "population";
    const isQuarterly = id.startsWith("gdp_");
    for (let i = 0; i < pts.length; i++) {
      const startD = new Date(pts[i].date);
      let endD;
      if (i + 1 < pts.length) endD = new Date(pts[i+1].date);
      else if (isAnnual)      endD = new Date(startD.getFullYear()+1, 0, 1);
      else if (isQuarterly)   endD = new Date(startD.getFullYear(), startD.getMonth()+3, 1);
      else                    endD = new Date(startD.getFullYear(), startD.getMonth()+1, 1);
      const cur = new Date(startD);
      while (cur < endD) {
        const k = `${cur.getFullYear()}-${String(cur.getMonth()+1).padStart(2,"0")}`;
        map.set(k, pts[i].value);
        cur.setMonth(cur.getMonth()+1);
      }
    }
    MONTHLY[id] = map;
  }
}

function alignedPairs(idA, idB, fromKey, toKey) {
  const a = MONTHLY[idA], b = MONTHLY[idB];
  const xs = [], ys = [], keys = [];
  for (const [k, va] of a.entries()) {
    if (fromKey && k < fromKey) continue;
    if (toKey && k > toKey) continue;
    const vb = b.get(k);
    if (va != null && vb != null && !isNaN(va) && !isNaN(vb)) {
      xs.push(va); ys.push(vb); keys.push(k);
    }
  }
  return { xs, ys, keys };
}

// ---------- KPIs ----------
function renderKPIs() {
  const last = (arr, key) => {
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i][key] != null) return arr[i];
    return null;
  };
  const cpi = last(DATA.cpi_overall, "inflation_yoy");
  const lfs = last(DATA.lfs, "u_rate");
  const gdp = last(DATA.gdp_growth, "gdp_growth_p0");
  const pop = last(DATA.population, "population");

  const items = [
    { label: "Headline inflation (YoY)", value: fmtPct(cpi?.inflation_yoy), sub: `as of ${cpi?.date ?? "—"}`, cls: cpi?.inflation_yoy > 0 ? "neg" : "pos" },
    { label: "Unemployment rate",       value: lfs ? `${fmt.format(lfs.u_rate)}%` : "—", sub: `as of ${lfs?.date ?? "—"}`, cls: "" },
    { label: "Real GDP growth (YoY)",   value: fmtPct(gdp?.gdp_growth_p0),         sub: `as of ${gdp?.date ?? "—"}`, cls: gdp?.gdp_growth_p0 >= 0 ? "pos" : "neg" },
    { label: "Population",              value: pop ? `${fmt.format(pop.population/1000)} M` : "—", sub: `as of ${pop?.date ?? "—"}`, cls: "" },
  ];
  document.getElementById("kpis").innerHTML = items.map(i => `
    <div class="kpi">
      <div class="label">${i.label}</div>
      <div class="value">${i.value}</div>
      <div class="delta ${i.cls}">${i.sub}</div>
    </div>`).join("");
}

// ---------- dropdowns ----------
function fillSelect(sel, defaultId) {
  const groups = {};
  for (const s of Object.values(SERIES)) (groups[s.group] ||= []).push(s);
  sel.innerHTML = "";
  for (const g of Object.keys(groups)) {
    const og = document.createElement("optgroup");
    og.label = g;
    for (const s of groups[g]) {
      const o = document.createElement("option");
      o.value = s.id; o.textContent = s.label;
      if (s.id === defaultId) o.selected = true;
      og.appendChild(o);
    }
    sel.appendChild(og);
  }
}

// ---------- dual-axis chart ----------
function renderDual() {
  const leftId  = document.getElementById("leftSeries").value;
  const rightId = document.getElementById("rightSeries").value;
  const fromV = document.getElementById("dateFrom").value;
  const toV   = document.getElementById("dateTo").value;
  const inRange = (d) => (!fromV || d >= fromV + "-01") && (!toV || d <= toV + "-31");

  const ds = (id, axis, color) => {
    const s = SERIES[id];
    return {
      label: s.label,
      yAxisID: axis,
      data: s.points.filter(p => inRange(p.date)).map(p => ({ x: p.date, y: p.value })),
      borderColor: color, backgroundColor: color + "33",
      pointRadius: 0, borderWidth: 2, tension: .25, spanGaps: true,
    };
  };

  const cfg = {
    type: "line",
    data: { datasets: [ ds(leftId, "yL", "#6ea8ff"), ds(rightId, "yR", "#ff7eb6") ] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { type: "time", time: { unit: "year" }, grid: { color: "rgba(255,255,255,.05)" }, ticks: { color: getCss("--muted") } },
        yL: { position: "left",  grid: { color: "rgba(255,255,255,.05)" }, ticks: { color: "#6ea8ff" }, title: { display: true, text: SERIES[leftId].label, color: "#6ea8ff" } },
        yR: { position: "right", grid: { drawOnChartArea: false }, ticks: { color: "#ff7eb6" }, title: { display: true, text: SERIES[rightId].label, color: "#ff7eb6" } },
      },
      plugins: {
        legend: { labels: { color: getCss("--text") } },
        zoom: {
          pan: { enabled: true, mode: "x" },
          zoom: { wheel: { enabled: true }, pinch: { enabled: true }, mode: "x" },
        },
      },
    },
  };

  if (CHARTS.dual) CHARTS.dual.destroy();
  CHARTS.dual = new Chart(document.getElementById("dualChart"), cfg);

  const fromKey = fromV || null;
  const toKey   = toV   || null;
  const { xs, ys, keys } = alignedPairs(leftId, rightId, fromKey, toKey);
  const r = pearson(xs, ys);
  document.getElementById("dualMeta").textContent =
    `${keys.length} aligned monthly observations` +
    (r != null ? ` · Pearson r = ${r.toFixed(3)} (${corrStrength(r)})` : " · not enough overlap to compute correlation");

  renderScatter(leftId, rightId);
}

// ---------- scatter + correlation panel ----------
function renderScatter(idA, idB) {
  const fromV = document.getElementById("dateFrom").value;
  const toV   = document.getElementById("dateTo").value;
  const { xs, ys, keys } = alignedPairs(idA, idB, fromV || null, toV || null);
  const r = pearson(xs, ys);
  const reg = xs.length >= 3 ? linreg(xs, ys) : null;

  const points = xs.map((x, i) => ({ x, y: ys[i], label: keys[i] }));
  let line = [];
  if (reg && xs.length) {
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    line = [{ x: minX, y: reg.m * minX + reg.b }, { x: maxX, y: reg.m * maxX + reg.b }];
  }

  const cfg = {
    type: "scatter",
    data: {
      datasets: [
        { label: "Observations", data: points, backgroundColor: "rgba(110,168,255,.55)",
          borderColor: "#6ea8ff", pointRadius: 4, pointHoverRadius: 6 },
        { label: "Best fit", type: "line", data: line, borderColor: "#ff7eb6", borderWidth: 2,
          borderDash: [6,4], pointRadius: 0, fill: false },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      scales: {
        x: { title: { display: true, text: SERIES[idA].label, color: getCss("--muted") },
             grid: { color: "rgba(255,255,255,.05)" }, ticks: { color: getCss("--muted") } },
        y: { title: { display: true, text: SERIES[idB].label, color: getCss("--muted") },
             grid: { color: "rgba(255,255,255,.05)" }, ticks: { color: getCss("--muted") } },
      },
      plugins: {
        legend: { labels: { color: getCss("--text") } },
        tooltip: { callbacks: { label: (ctx) => {
          const p = ctx.raw;
          return p.label
            ? `${p.label}: (${fmt.format(p.x)}, ${fmt.format(p.y)})`
            : `(${fmt.format(p.x)}, ${fmt.format(p.y)})`;
        }}},
      },
    },
  };

  if (CHARTS.scatter) CHARTS.scatter.destroy();
  CHARTS.scatter = new Chart(document.getElementById("scatterChart"), cfg);

  const panel = document.getElementById("corrPanel");
  panel.innerHTML = `
    <div class="corr-strength">Pearson correlation</div>
    <div class="corr-big">${r == null ? "—" : (r >= 0 ? "+" : "") + r.toFixed(3)}</div>
    <div class="corr-strength">${r == null ? "" : corrStrength(r) + (r < 0 ? " · inverse" : " · positive")}</div>
    <div class="corr-row"><span>Observations (months)</span><span>${keys.length}</span></div>
    <div class="corr-row"><span>Range</span><span>${keys[0] ?? "—"} → ${keys[keys.length-1] ?? "—"}</span></div>
    <div class="corr-row"><span>X · ${SERIES[idA].label}</span><span>${xs.length ? fmt.format(Math.min(...xs)) + " – " + fmt.format(Math.max(...xs)) : "—"}</span></div>
    <div class="corr-row"><span>Y · ${SERIES[idB].label}</span><span>${ys.length ? fmt.format(Math.min(...ys)) + " – " + fmt.format(Math.max(...ys)) : "—"}</span></div>
    <div class="corr-row" style="border-top:none;color:var(--muted);font-size:11px;">
      Correlation is not causation — these series may co-move because of shared underlying factors.
    </div>`;
}

// ---------- correlation matrix ----------
function renderMatrix() {
  // Curated set so the grid stays readable
  const ids = [
    "cpi_inflation_yoy",
    "cpi_div_01", "cpi_div_04", "cpi_div_07",
    "lfs_u_rate", "lfs_p_rate", "lfs_employed",
    "gdp_growth_p0", "gdp_growth_p5", "gdp_growth_p3",
    "population",
  ].filter(id => SERIES[id]);

  const shortLabel = (id) => ({
    cpi_inflation_yoy: "Inflation",
    cpi_div_01: "CPI Food",
    cpi_div_04: "CPI Housing",
    cpi_div_07: "CPI Transport",
    lfs_u_rate: "Unempl. rate",
    lfs_p_rate: "Particip. rate",
    lfs_employed: "Employed",
    gdp_growth_p0: "GDP growth",
    gdp_growth_p5: "GDP services",
    gdp_growth_p3: "GDP mfg",
    population: "Population",
  })[id] || id;

  const wrap = document.getElementById("matrix");
  wrap.style.gridTemplateColumns = `160px repeat(${ids.length}, 1fr)`;
  let html = `<div class="cell label"></div>` +
    ids.map(id => `<div class="cell label">${shortLabel(id)}</div>`).join("");

  for (const a of ids) {
    html += `<div class="cell label" style="text-align:right;padding-right:10px;">${shortLabel(a)}</div>`;
    for (const b of ids) {
      const { xs, ys } = alignedPairs(a, b);
      const r = pearson(xs, ys);
      const txt = r == null ? "—" : r.toFixed(2);
      const tip = `${SERIES[a].label}\n  vs\n${SERIES[b].label}\nr = ${txt} · n = ${xs.length}`;
      html += `<div class="cell" style="background:${corrColor(r)};color:#0b1020;font-weight:600"
                    title="${tip}" data-a="${a}" data-b="${b}">${txt}</div>`;
    }
  }
  wrap.innerHTML = html;
  wrap.querySelectorAll(".cell[data-a]").forEach(el => el.addEventListener("click", () => {
    document.getElementById("leftSeries").value  = el.dataset.a;
    document.getElementById("rightSeries").value = el.dataset.b;
    renderDual();
    document.querySelector("#dualChart").scrollIntoView({ behavior: "smooth", block: "center" });
  }));
}

// ---------- CPI breakdown ----------
function renderCpiBreakdown() {
  const datasets = Object.entries(CPI_DIVISIONS).map(([code, name], i) => {
    const id = `cpi_div_${code}`;
    if (!SERIES[id]) return null;
    const col = PALETTE[i % PALETTE.length];
    return {
      label: name, borderColor: col, backgroundColor: col + "22",
      data: SERIES[id].points.map(p => ({ x: p.date, y: p.value })),
      pointRadius: 0, borderWidth: 1.6, tension: .25,
    };
  }).filter(Boolean);

  if (CHARTS.cpi) CHARTS.cpi.destroy();
  CHARTS.cpi = new Chart(document.getElementById("cpiBreakdown"), {
    type: "line", data: { datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "nearest", intersect: false },
      scales: {
        x: { type: "time", time: { unit: "year" }, ticks: { color: getCss("--muted") }, grid: { color: "rgba(255,255,255,.05)" } },
        y: { title: { display: true, text: "CPI index (2010 = 100)", color: getCss("--muted") },
             ticks: { color: getCss("--muted") }, grid: { color: "rgba(255,255,255,.05)" } },
      },
      plugins: { legend: { position: "bottom", labels: { color: getCss("--text"), boxWidth: 12 } } },
    },
  });
}

// ---------- GDP chart ----------
function renderGdp() {
  const ordered = ["p1","p2","p3","p4","p5","p0"];
  const datasets = ordered.map((code, i) => {
    const id = `gdp_growth_${code}`;
    if (!SERIES[id]) return null;
    const col = PALETTE[i % PALETTE.length];
    const isOverall = code === "p0";
    return {
      label: GDP_SECTORS[code],
      borderColor: isOverall ? "#fff" : col,
      backgroundColor: col + "33",
      borderWidth: isOverall ? 2.5 : 1.6,
      borderDash: isOverall ? [] : [],
      data: SERIES[id].points.map(p => ({ x: p.date, y: p.value })),
      pointRadius: 0, tension: .25,
    };
  }).filter(Boolean);

  if (CHARTS.gdp) CHARTS.gdp.destroy();
  CHARTS.gdp = new Chart(document.getElementById("gdpChart"), {
    type: "line", data: { datasets },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        x: { type: "time", time: { unit: "year" }, ticks: { color: getCss("--muted") }, grid: { color: "rgba(255,255,255,.05)" } },
        y: { title: { display: true, text: "Real GDP growth, YoY (%)", color: getCss("--muted") },
             ticks: { color: getCss("--muted") }, grid: { color: "rgba(255,255,255,.05)" } },
      },
      plugins: { legend: { position: "bottom", labels: { color: getCss("--text"), boxWidth: 12 } } },
    },
  });
}

function getCss(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// ---------- bootstrap ----------
async function init() {
  const res = await fetch("data/dataset.json");
  DATA = await res.json();
  document.getElementById("genAt").textContent = DATA.meta.generated_at;
  buildSeries();
  renderKPIs();

  fillSelect(document.getElementById("leftSeries"),  "cpi_inflation_yoy");
  fillSelect(document.getElementById("rightSeries"), "lfs_u_rate");

  // default range: last 15 years
  const allDates = SERIES["cpi_inflation_yoy"].points.map(p => p.date).filter(d => SERIES["cpi_inflation_yoy"].points.find(x => x.date === d).value != null);
  const lastDate = allDates[allDates.length-1] || "2025-12-01";
  const fromDate = `${parseInt(lastDate.slice(0,4)) - 15}-01`;
  document.getElementById("dateFrom").value = fromDate;
  document.getElementById("dateTo").value   = lastDate.slice(0,7);

  ["leftSeries","rightSeries","dateFrom","dateTo"].forEach(id =>
    document.getElementById(id).addEventListener("change", renderDual));

  document.getElementById("resetZoom").addEventListener("click", () => {
    if (CHARTS.dual && CHARTS.dual.resetZoom) CHARTS.dual.resetZoom();
  });

  document.getElementById("themeToggle").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    document.documentElement.setAttribute("data-theme", cur === "light" ? "" : "light");
    renderDual(); renderCpiBreakdown(); renderGdp();
  });

  renderDual();
  renderMatrix();
  renderCpiBreakdown();
  renderGdp();
}

init().catch(err => {
  document.body.innerHTML = `<pre style="padding:24px;color:#f87171">Failed to load: ${err.message}</pre>`;
  console.error(err);
});
