/**
 * =============================================================================
 *  DYNAMIC MARGIN SHIELD — script.js
 *  Dashboard Logic: fetch JSON → populate KPIs → render chart → inject alerts
 * =============================================================================
 */

"use strict";

// ── Colour palette mirrors CSS variables ──────────────────────────────────────
const COLOR = {
  cyan:         "#00f0ff",
  cyanDim:      "rgba(0, 240, 255, 0.55)",
  cyanFill:     "rgba(0, 240, 255, 0.10)",
  green:        "#00ff88",
  greenFill:    "rgba(0, 255, 136, 0.12)",
  red:          "#ff2d55",
  redFill:      "rgba(255, 45, 85, 0.18)",
  amber:        "#ffaa00",
  muted:        "rgba(120, 160, 200, 0.45)",
  gridLine:     "rgba(0, 240, 255, 0.07)",
  tooltip:      "#0d1526",
};

// ── Formatting helpers ─────────────────────────────────────────────────────────
const fmt = {
  /** Format a number as USD currency, e.g. $1,234.56 */
  usd: (n) => `$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,

  /** Compact USD for large values, e.g. $50.9K */
  usdCompact: (n) => {
    if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1)}K`;
    return fmt.usd(n);
  },

  /** Percentage with sign, e.g. -13.37% */
  pct: (n) => `${n > 0 ? "+" : ""}${n.toFixed(2)}%`,
};

// ── Main entry point ──────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  // Update the "Last Sync" timestamp in the header
  const syncEl = document.getElementById("last-sync");
  if (syncEl) {
    syncEl.textContent = new Date().toLocaleTimeString("en-US", { hour12: false });
  }

  // Fetch the generated JSON data file
  fetch("margin_data.json")
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} – could not load margin_data.json`);
      return res.json();
    })
    .then((data) => {
      populateKPIs(data.summary, data.products.length);
      renderChart(data.products);
      renderAlertsPanel(data.products);
      renderStatusTable(data.products);
    })
    .catch((err) => {
      console.error("Margin Shield – data load failed:", err);
      document.querySelector(".alerts-list").innerHTML =
        `<li class="alert-placeholder" style="color:#ff2d55;">
           ⚠ Failed to load margin_data.json.<br>
           Run generator.py first, then serve this folder via a local server.
         </li>`;
    });
});

// ═════════════════════════════════════════════════════════════════════════════
//  PHASE 2 — Populate KPI Cards
// ═════════════════════════════════════════════════════════════════════════════
function populateKPIs(summary, totalSkus) {
  const totalSkuCount = totalSkus;

  // ── Revenue card ───────────────────────────────────────────────────────────
  document.getElementById("kpi-revenue").textContent      = fmt.usdCompact(summary.total_daily_revenue);
  document.getElementById("kpi-units-label").textContent  = `${totalSkuCount} SKUs · ${summary.healthy_sku_count} healthy`;

  // ── Profit card ───────────────────────────────────────────────────────────
  document.getElementById("kpi-profit").textContent       = fmt.usdCompact(summary.total_daily_profit);
  document.getElementById("kpi-margin-label").textContent = `${summary.overall_margin_pct}% net margin`;

  // Colour-flip if total profit is somehow negative
  if (summary.total_daily_profit < 0) {
    document.getElementById("kpi-profit").classList.replace("green", "red");
  }

  // ── Bleeding SKUs card ────────────────────────────────────────────────────
  document.getElementById("kpi-bleeding").textContent     = summary.bleeding_sku_count;
  document.getElementById("kpi-bleeding-sub").textContent =
    summary.bleeding_sku_count === 0
      ? "no loss-making SKUs detected"
      : `${summary.bleeding_sku_count} product${summary.bleeding_sku_count > 1 ? "s" : ""} destroying margin`;

  // ── Warning SKUs card ─────────────────────────────────────────────────────
  document.getElementById("kpi-warning").textContent = summary.warning_sku_count;

  // ── Footer SKU count ──────────────────────────────────────────────────────
  document.getElementById("footer-sku-count").textContent = `${totalSkuCount} SKUs monitored`;

  // ── Animate progress bars (percentage of their respective max values) ─────
  animateBar("bar-profit",   (summary.total_daily_profit  / summary.total_daily_revenue) * 100);
  animateBar("bar-bleeding", (summary.bleeding_sku_count  / totalSkuCount)                * 100);
  animateBar("bar-warning",  (summary.warning_sku_count   / totalSkuCount)                * 100);
}

/** Animate a KPI progress bar to `widthPct` (clamped 0–100) */
function animateBar(id, widthPct) {
  const el = document.getElementById(id);
  if (!el) return;
  // Small delay so CSS transition fires after paint
  requestAnimationFrame(() => {
    el.style.width = `${Math.max(0, Math.min(100, widthPct))}%`;
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  PHASE 3 — Render Mixed Chart (Revenue bar + Profit line)
// ═════════════════════════════════════════════════════════════════════════════
function renderChart(products) {
  const ctx = document.getElementById("marginChart");
  if (!ctx) return;

  // Shorten labels so they fit on the x-axis
  const labels        = products.map((p) => truncate(p.Product_Name, 14));
  const revenues      = products.map((p) => p.Total_Daily_Revenue);
  const profits       = products.map((p) => p.Total_Daily_Profit);

  // Per-bar colours: bleeding = red, warning = amber, healthy = cyan
  const barColors = products.map((p) => {
    if (p.SKU_Status === "Bleeding/Loss") return COLOR.redFill;
    if (p.SKU_Status === "Warning")       return COLOR.cyanFill;
    return COLOR.cyanFill;
  });

  const barBorders = products.map((p) => {
    if (p.SKU_Status === "Bleeding/Loss") return COLOR.red;
    if (p.SKU_Status === "Warning")       return COLOR.amber;
    return COLOR.cyanDim;
  });

  // Profit line point colours
  const pointColors = products.map((p) => {
    if (p.SKU_Status === "Bleeding/Loss") return COLOR.red;
    if (p.SKU_Status === "Warning")       return COLOR.amber;
    return COLOR.green;
  });

  new Chart(ctx, {
    data: {
      labels,
      datasets: [
        // ── Dataset 1: Revenue (bar) ────────────────────────────────────────
        {
          type:            "bar",
          label:           "Daily Revenue ($)",
          data:            revenues,
          backgroundColor: barColors,
          borderColor:     barBorders,
          borderWidth:     1,
          borderRadius:    4,
          yAxisID:         "yRevenue",
          order:           2,
        },
        // ── Dataset 2: Net Profit (line) ────────────────────────────────────
        {
          type:            "line",
          label:           "Net Profit ($)",
          data:            profits,
          borderColor:     COLOR.green,
          borderWidth:     2,
          pointBackgroundColor: pointColors,
          pointBorderColor:     pointColors,
          pointRadius:     5,
          pointHoverRadius: 8,
          tension:         0.38,
          fill:            false,
          yAxisID:         "yProfit",
          order:           1,
          // Segments colouring: red where profit is negative
          segment: {
            borderColor: (ctx) =>
              ctx.p1.parsed.y < 0 ? COLOR.red : COLOR.green,
          },
        },
      ],
    },

    options: {
      responsive:          true,
      maintainAspectRatio: false,
      animation: {
        duration: 1000,
        easing:   "easeOutQuart",
      },
      interaction: {
        mode:      "index",
        intersect: false,
      },
      plugins: {
        legend: { display: false }, // we use our own HTML legend

        tooltip: {
          backgroundColor:   COLOR.tooltip,
          titleColor:        COLOR.cyan,
          bodyColor:         "rgba(180,210,240,0.9)",
          borderColor:       "rgba(0,240,255,0.25)",
          borderWidth:       1,
          padding:           12,
          titleFont:         { family: "'IBM Plex Mono'", size: 11, weight: "600" },
          bodyFont:          { family: "'IBM Plex Mono'", size: 11 },
          callbacks: {
            title(items) {
              // Show full product name from original data
              return products[items[0].dataIndex].Product_Name;
            },
            label(item) {
              const sign    = item.raw < 0 ? "  ▼ " : "  ▲ ";
              const prefix  = item.datasetIndex === 0 ? "Revenue" : "Profit ";
              return `${sign}${prefix}: ${fmt.usd(item.raw)}`;
            },
            afterBody(items) {
              const p = products[items[0].dataIndex];
              return [
                `  Margin : ${fmt.pct(p.Margin_Percentage)}`,
                `  Status : ${p.SKU_Status}`,
                `  Units  : ${p.Daily_Units_Sold}/day`,
              ];
            },
          },
        },
      },

      scales: {
        // X-axis
        x: {
          ticks: {
            color:    COLOR.muted,
            font:     { family: "'IBM Plex Mono'", size: 9 },
            maxRotation: 35,
            minRotation: 25,
          },
          grid:  { color: COLOR.gridLine, drawBorder: false },
        },

        // Left Y-axis — Revenue
        yRevenue: {
          type:     "linear",
          position: "left",
          ticks: {
            color:    COLOR.muted,
            font:     { family: "'IBM Plex Mono'", size: 9 },
            callback: (v) => fmt.usdCompact(v),
          },
          grid:  { color: COLOR.gridLine, drawBorder: false },
        },

        // Right Y-axis — Profit (can go negative)
        yProfit: {
          type:     "linear",
          position: "right",
          ticks: {
            color:    COLOR.muted,
            font:     { family: "'IBM Plex Mono'", size: 9 },
            callback: (v) => fmt.usdCompact(v),
          },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

// ═════════════════════════════════════════════════════════════════════════════
//  PHASE 4 — Render Margin Leakage Alerts Panel
// ═════════════════════════════════════════════════════════════════════════════
function renderAlertsPanel(products) {
  const list     = document.getElementById("alerts-list");
  const badge    = document.getElementById("alert-badge");
  const bleeding = products.filter((p) => p.SKU_Status === "Bleeding/Loss");

  // Update badge count
  if (badge) badge.textContent = bleeding.length;

  if (bleeding.length === 0) {
    list.innerHTML =
      `<li class="alert-placeholder" style="color:#00ff88; letter-spacing:.1em;">
         ✓ No loss-making SKUs detected.
       </li>`;
    return;
  }

  // Sort by worst loss first (most negative daily profit → top of list)
  bleeding.sort((a, b) => a.Total_Daily_Profit - b.Total_Daily_Profit);

  list.innerHTML = bleeding
    .map((p, i) => {
      // Leakage % = how much of the selling price is being lost
      const leakagePct = Math.abs(p.Margin_Percentage).toFixed(2);

      return `
        <li class="alert-item" style="--delay: ${i * 0.12}s;">
          <div class="alert-sku-row">
            <span class="alert-sku-id">${p.SKU_ID} · ${p.Category}</span>
            <span class="alert-loss-badge">BLEEDING</span>
          </div>
          <span class="alert-product-name">${p.Product_Name}</span>
          <div class="alert-metrics">
            <div class="alert-metric">
              <span class="alert-metric-label">Daily P&L</span>
              <span class="alert-metric-val">-${fmt.usd(Math.abs(p.Total_Daily_Profit))}</span>
            </div>
            <div class="alert-metric">
              <span class="alert-metric-label">Margin</span>
              <span class="alert-metric-val">-${leakagePct}%</span>
            </div>
            <div class="alert-metric">
              <span class="alert-metric-label">Cost vs Price</span>
              <span class="alert-metric-val neutral">
                ${fmt.usd(p.Total_Cost)} / ${fmt.usd(p.Selling_Price)}
              </span>
            </div>
          </div>
        </li>`;
    })
    .join("");
}

// ═════════════════════════════════════════════════════════════════════════════
//  PHASE 5 — Render SKU Status Overview Table
// ═════════════════════════════════════════════════════════════════════════════
function renderStatusTable(products) {
  const tbody = document.getElementById("status-tbody");
  if (!tbody) return;

  // Sort: Bleeding first, then Warning, then Healthy; within each tier by margin asc
  const sorted = [...products].sort((a, b) => {
    const tier = { "Bleeding/Loss": 0, "Warning": 1, "Healthy": 2 };
    if (tier[a.SKU_Status] !== tier[b.SKU_Status]) return tier[a.SKU_Status] - tier[b.SKU_Status];
    return a.Margin_Percentage - b.Margin_Percentage;
  });

  tbody.innerHTML = sorted
    .map((p) => {
      const profitSign = p.Total_Daily_Profit >= 0;
      const profitClass = profitSign ? "val-green" : "val-red";
      const marginClass = p.Margin_Percentage > 10 ? "val-green"
                        : p.Margin_Percentage > 0  ? "val-amber"
                        : "val-red";

      const pill = p.SKU_Status === "Healthy"       ? "pill-healthy"
                 : p.SKU_Status === "Warning"        ? "pill-warning"
                 : "pill-bleeding";

      return `
        <tr>
          <td class="val-cyan">${p.SKU_ID}</td>
          <td>${truncate(p.Product_Name, 20)}</td>
          <td class="${marginClass}">${fmt.pct(p.Margin_Percentage)}</td>
          <td class="${profitClass}">${profitSign ? "" : "−"}${fmt.usd(Math.abs(p.Total_Daily_Profit))}</td>
          <td><span class="status-pill ${pill}">${p.SKU_Status}</span></td>
        </tr>`;
    })
    .join("");
}

// ── Utility: truncate a string to maxLen characters ────────────────────────
function truncate(str, maxLen) {
  return str.length > maxLen ? str.slice(0, maxLen - 1) + "…" : str;
}
