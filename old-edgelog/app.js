/* ==========================================================================
   EdgeLog Trading Journal — Application Logic
   Zero dependencies, works offline via file:// or any static host.
   ========================================================================== */

(() => {
  "use strict";

  const STORAGE_KEY = "edgelog_data_v1";
  const MARKETS = ["Stocks", "Forex", "Crypto", "Futures/Options"];

  const VIEW_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Performance overview across your closed trades"
    },
    trades: {
      title: "Trade Log",
      subtitle: "Search, filter, sort, and review every position"
    },
    calendar: {
      title: "P&L Calendar",
      subtitle: "Daily and weekly realized performance"
    },
    psychology: {
      title: "Setups & Psychology",
      subtitle: "Find which strategies make money and which habits cost you"
    },
    backup: {
      title: "Import / Export",
      subtitle: "Back up your journal to JSON or sync with Excel / Google Sheets via CSV"
    }
  };

  const state = {
    trades: [],
    settings: {
      startingCapital: 10000,
      currency: "$",
      theme: "dark"
    },
    isDemo: false,
    activeView: "dashboard",
    globalMarket: "all",
    sort: { key: "date", dir: "desc" },
    calendarDate: new Date(),
    selectedDetailId: null,
    pendingScreenshotDataUrl: ""
  };

  // ---------- Utilities ----------

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid() {
    return "tr_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }

  function formatMoney(val, showSign = false) {
    const num = Number(val) || 0;
    const abs = Math.abs(num).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    const cur = state.settings.currency || "$";
    if (num < 0) return `-${cur}${abs}`;
    if (num > 0 && showSign) return `+${cur}${abs}`;
    return `${cur}${abs}`;
  }

  function formatPrice(val) {
    const num = Number(val);
    if (!Number.isFinite(num)) return "—";
    if (Math.abs(num) >= 100) return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
    if (Math.abs(num) >= 1) return num.toLocaleString("en-US", { maximumFractionDigits: 4 });
    return num.toLocaleString("en-US", { maximumFractionDigits: 6 });
  }

  function formatDateDisplay(isoStr) {
    if (!isoStr) return "—";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }

  function toDateKey(isoStr) {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function toLocalDatetimeInputValue(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
      `T${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
  }

  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("hidden"), 3000);
  }

  // ---------- Trade Math ----------

  function computeNetPnl(trade) {
    if (trade.manualPnl !== null && trade.manualPnl !== undefined && trade.manualPnl !== "") {
      return Number(trade.manualPnl) || 0;
    }
    const entry = Number(trade.entry) || 0;
    const exit = Number(trade.exit) || 0;
    const size = Number(trade.size) || 0;
    const mult = Number(trade.multiplier) || 1;
    const fees = Number(trade.fees) || 0;
    const dir = trade.side === "Short" ? -1 : 1;
    return (exit - entry) * size * mult * dir - fees;
  }

  function enrichTrade(raw) {
    const netPnl = computeNetPnl(raw);
    const risk = Number(raw.risk) || 0;
    const rMultiple = risk > 0 ? netPnl / risk : null;
    const outcome = netPnl > 0.0001 ? "Win" : netPnl < -0.0001 ? "Loss" : "Breakeven";
    return {
      ...raw,
      netPnl,
      rMultiple,
      outcome
    };
  }

  // ---------- Persistence & Sample Data ----------

  function buildSampleTrades() {
    const now = new Date();
    const daysAgo = (d, hour = 10, min = 30) => {
      const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, hour, min);
      return toLocalDatetimeInputValue(dt);
    };

    const samples = [
      {
        id: uid(),
        date: daysAgo(18, 9, 45),
        market: "Stocks",
        symbol: "NVDA",
        side: "Long",
        entry: 124.5,
        exit: 129.8,
        size: 60,
        multiplier: 1,
        fees: 2.4,
        risk: 150,
        manualPnl: null,
        setup: "ORB (Opening Range)",
        emotion: "Disciplined",
        mistakes: [],
        notes: "Clean break above 15m opening range with strong sector volume. Scaled out at 2R.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(16, 14, 15),
        market: "Forex",
        symbol: "EURUSD",
        side: "Short",
        entry: 1.0865,
        exit: 1.0890,
        size: 1,
        multiplier: 100000,
        fees: 7,
        risk: 250,
        manualPnl: -257,
        setup: "Liquidity Sweep",
        emotion: "FOMO",
        mistakes: ["Chased Entry"],
        notes: "Entered late after London spike instead of waiting for confirmation candle.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(14, 11, 10),
        market: "Crypto",
        symbol: "BTCUSDT",
        side: "Long",
        entry: 88200,
        exit: 91400,
        size: 0.15,
        multiplier: 1,
        fees: 12,
        risk: 220,
        manualPnl: null,
        setup: "Pullback",
        emotion: "Disciplined",
        mistakes: [],
        notes: "Bought retest of daily breakout zone. Held calmly to target.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(11, 10, 5),
        market: "Futures/Options",
        symbol: "MES",
        side: "Long",
        entry: 5940.25,
        exit: 5962.75,
        size: 2,
        multiplier: 5,
        fees: 3.2,
        risk: 100,
        manualPnl: null,
        setup: "Trend Following",
        emotion: "Confident",
        mistakes: [],
        notes: "VWAP bounce during morning trend. Followed plan strictly.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(9, 15, 20),
        market: "Stocks",
        symbol: "TSLA",
        side: "Short",
        entry: 252.0,
        exit: 255.1,
        size: 40,
        multiplier: 1,
        fees: 1.8,
        risk: 120,
        manualPnl: null,
        setup: "Mean Reversion",
        emotion: "Revenge",
        mistakes: ["Moved Stop Loss", "Ignored Plan"],
        notes: "Tried to fade a strong trend right after a small scratch. Need to respect stop.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(6, 8, 50),
        market: "Forex",
        symbol: "GBPUSD",
        side: "Long",
        entry: 1.2640,
        exit: 1.2715,
        size: 0.5,
        multiplier: 100000,
        fees: 4,
        risk: 180,
        manualPnl: 371,
        setup: "Breakout",
        emotion: "Disciplined",
        mistakes: [],
        notes: "Clean Asian range breakout into NY open.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(3, 19, 30),
        market: "Crypto",
        symbol: "SOLUSDT",
        side: "Long",
        entry: 178.4,
        exit: 186.9,
        size: 35,
        multiplier: 1,
        fees: 8.5,
        risk: 150,
        manualPnl: null,
        setup: "Pullback",
        emotion: "Disciplined",
        mistakes: [],
        notes: "4H EMA20 bounce with RSI reset. Great risk/reward.",
        chartUrl: "",
        screenshot: ""
      },
      {
        id: uid(),
        date: daysAgo(1, 10, 40),
        market: "Futures/Options",
        symbol: "SPY 595C",
        side: "Long",
        entry: 2.35,
        exit: 3.15,
        size: 3,
        multiplier: 100,
        fees: 3.9,
        risk: 120,
        manualPnl: null,
        setup: "Breakout",
        emotion: "Confident",
        mistakes: ["Exited Early"],
        notes: "Good win, though left some meat on the bone by closing before resistance.",
        chartUrl: "",
        screenshot: ""
      }
    ];
    return samples.map(enrichTrade);
  }

  function saveState() {
    const payload = {
      trades: state.trades.map(({ netPnl, rMultiple, outcome, ...raw }) => raw),
      settings: state.settings,
      isDemo: state.isDemo
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      showToast("Storage limit reached — try removing large screenshots.");
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        state.trades = buildSampleTrades();
        state.isDemo = true;
        saveState();
        return;
      }
      const parsed = JSON.parse(raw);
      state.settings = {
        startingCapital: Number(parsed?.settings?.startingCapital) || 10000,
        currency: parsed?.settings?.currency || "$",
        theme: parsed?.settings?.theme === "light" ? "light" : "dark"
      };
      state.isDemo = Boolean(parsed?.isDemo);
      state.trades = Array.isArray(parsed?.trades) ? parsed.trades.map(enrichTrade) : [];
    } catch (err) {
      state.trades = [];
    }
  }

  // ---------- Filtering & Metrics ----------

  function getMarketScopedTrades() {
    if (state.globalMarket === "all") return state.trades;
    return state.trades.filter((t) => t.market === state.globalMarket);
  }

  function calculateMetrics(trades) {
    const sortedAsc = [...trades].sort((a, b) => new Date(a.date) - new Date(b.date));
    let netPnl = 0;
    let grossWin = 0;
    let grossLoss = 0;
    let wins = 0;
    let losses = 0;
    let bes = 0;
    let rSum = 0;
    let rCount = 0;

    let equity = state.settings.startingCapital;
    let peak = equity;
    let maxDrawdown = 0;

    const curve = [
      {
        index: 0,
        label: "Start",
        date: "",
        tradePnl: 0,
        equity
      }
    ];

    sortedAsc.forEach((t, idx) => {
      netPnl += t.netPnl;
      equity += t.netPnl;
      if (equity > peak) peak = equity;
      const dd = peak - equity;
      if (dd > maxDrawdown) maxDrawdown = dd;

      if (t.outcome === "Win") {
        wins++;
        grossWin += t.netPnl;
      } else if (t.outcome === "Loss") {
        losses++;
        grossLoss += Math.abs(t.netPnl);
      } else {
        bes++;
      }

      if (t.rMultiple !== null) {
        rSum += t.rMultiple;
        rCount++;
      }

      curve.push({
        index: idx + 1,
        label: t.symbol,
        date: formatDateDisplay(t.date),
        tradePnl: t.netPnl,
        equity
      });
    });

    const decided = wins + losses;
    const winRate = decided > 0 ? (wins / decided) * 100 : 0;
    const avgWin = wins > 0 ? grossWin / wins : 0;
    const avgLoss = losses > 0 ? grossLoss / losses : 0;
    const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
    const expectancy =
      decided > 0 ? (wins / decided) * avgWin - (losses / decided) * avgLoss : 0;
    const avgR = rCount > 0 ? rSum / rCount : null;

    // Current streak (from latest decided trades)
    let streakText = "—";
    const revDecided = [...sortedAsc].reverse().filter((t) => t.outcome !== "Breakeven");
    if (revDecided.length > 0) {
      const firstOutcome = revDecided[0].outcome;
      let count = 0;
      for (const t of revDecided) {
        if (t.outcome === firstOutcome) count++;
        else break;
      }
      streakText = `${count}${firstOutcome === "Win" ? "W" : "L"}`;
    }

    const roi =
      state.settings.startingCapital > 0
        ? (netPnl / state.settings.startingCapital) * 100
        : 0;

    return {
      total: trades.length,
      netPnl,
      roi,
      wins,
      losses,
      bes,
      winRate,
      profitFactor,
      expectancy,
      avgWin,
      avgLoss,
      avgR,
      maxDrawdown,
      streakText,
      currentBalance: state.settings.startingCapital + netPnl,
      curve
    };
  }

  // ---------- Rendering ----------

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.settings.theme);
    $("theme-toggle-label").textContent =
      state.settings.theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode";
  }

  function renderAll() {
    applyTheme();
    const scopedTrades = getMarketScopedTrades();
    const allMetrics = calculateMetrics(state.trades);
    const scopedMetrics = calculateMetrics(scopedTrades);

    $("sidebar-balance").textContent = formatMoney(allMetrics.currentBalance);
    $("nav-trade-count").textContent = String(state.trades.length);
    $("demo-banner").classList.toggle("hidden", !state.isDemo || state.trades.length === 0);

    renderDashboard(scopedTrades, scopedMetrics);
    renderTradeLog(scopedTrades);
    renderCalendar(scopedTrades);
    renderPsychology(scopedTrades);
  }

  function renderDashboard(trades, m) {
    const netEl = $("kpi-net-pnl");
    netEl.textContent = formatMoney(m.netPnl, true);
    netEl.className = `kpi-value tabular ${m.netPnl >= 0 ? "pos" : "neg"}`;
    $("kpi-roi").textContent = `${m.roi >= 0 ? "+" : ""}${m.roi.toFixed(2)}% on starting capital`;

    $("kpi-win-rate").textContent = `${m.winRate.toFixed(1)}%`;
    $("kpi-wl-record").textContent = `${m.wins}W / ${m.losses}L / ${m.bes}BE`;

    $("kpi-profit-factor").textContent =
      m.profitFactor === Infinity ? "∞" : m.profitFactor.toFixed(2);
    $("kpi-expectancy").textContent = `Expectancy: ${formatMoney(m.expectancy, true)}`;

    $("kpi-avg-wl").textContent = `${formatMoney(m.avgWin)} / ${formatMoney(m.avgLoss)}`;
    $("kpi-avg-r").textContent = m.avgR !== null ? `Avg R: ${m.avgR.toFixed(2)}R` : "Avg R: —";

    $("kpi-drawdown").textContent = formatMoney(-m.maxDrawdown);
    $("kpi-streak").textContent = `Current Streak: ${m.streakText}`;

    renderEquityChart(m.curve);
    renderBreakdownList("market-breakdown", groupBy(trades, (t) => [t.market]), MARKETS);
    renderRecentTrades(trades);
  }

  function renderEquityChart(curve) {
    const svg = $("equity-chart");
    const tooltip = $("chart-tooltip");
    tooltip.classList.add("hidden");

    const W = 760;
    const H = 270;
    const pad = { top: 18, right: 18, bottom: 28, left: 66 };

    if (curve.length <= 1) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="var(--text-muted)" font-size="14">Log your first trade to see your equity curve</text>`;
      return;
    }

    const values = curve.map((p) => p.equity);
    let minVal = Math.min(...values);
    let maxVal = Math.max(...values);
    if (minVal === maxVal) {
      minVal -= 100;
      maxVal += 100;
    } else {
      const margin = (maxVal - minVal) * 0.12;
      minVal -= margin;
      maxVal += margin;
    }

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const xAt = (i) => pad.left + (i / (curve.length - 1)) * plotW;
    const yAt = (v) => pad.top + ((maxVal - v) / (maxVal - minVal)) * plotH;

    const gridLines = 4;
    let gridHtml = "";
    for (let i = 0; i <= gridLines; i++) {
      const val = minVal + ((maxVal - minVal) * i) / gridLines;
      const y = yAt(val);
      gridHtml += `
        <line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-dim)" font-size="11">${escapeHtml(formatMoney(val))}</text>
      `;
    }

    const points = curve.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.equity).toFixed(1)}`);
    const linePath = "M " + points.join(" L ");
    const areaPath = `${linePath} L ${xAt(curve.length - 1).toFixed(1)},${(H - pad.bottom).toFixed(1)} L ${xAt(0).toFixed(1)},${(H - pad.bottom).toFixed(1)} Z`;

    const isPositive = curve[curve.length - 1].equity >= curve[0].equity;
    const strokeColor = isPositive ? "var(--win)" : "var(--loss)";
    const fillColor = isPositive ? "rgba(16, 185, 129, 0.16)" : "rgba(239, 68, 68, 0.16)";

    const dotsHtml = curve
      .map((p, i) => {
        const cx = xAt(i).toFixed(1);
        const cy = yAt(p.equity).toFixed(1);
        return `<circle class="chart-dot" data-idx="${i}" cx="${cx}" cy="${cy}" r="4.5" fill="${strokeColor}" stroke="var(--bg-card)" stroke-width="1.5" style="cursor:pointer" />`;
      })
      .join("");

    svg.innerHTML = `
      ${gridHtml}
      <path d="${areaPath}" fill="${fillColor}" />
      <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
      ${dotsHtml}
    `;

    svg.querySelectorAll(".chart-dot").forEach((dot) => {
      dot.addEventListener("mouseenter", (e) => {
        const idx = Number(e.target.getAttribute("data-idx"));
        const pt = curve[idx];
        tooltip.innerHTML = `
          <div><strong>${escapeHtml(pt.label)}</strong> ${pt.date ? `<span class="muted">(${escapeHtml(pt.date)})</span>` : ""}</div>
          <div>Equity: <strong>${escapeHtml(formatMoney(pt.equity))}</strong></div>
          ${idx > 0 ? `<div class="${pt.tradePnl >= 0 ? "pos" : "neg"}">Trade: ${escapeHtml(formatMoney(pt.tradePnl, true))}</div>` : ""}
        `;
        tooltip.classList.remove("hidden");
        const rect = $("equity-chart-wrap").getBoundingClientRect();
        const dotRect = e.target.getBoundingClientRect();
        const left = Math.min(rect.width - 170, Math.max(8, dotRect.left - rect.left - 40));
        const top = Math.max(6, dotRect.top - rect.top - 58);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
      });
      dot.addEventListener("mouseleave", () => tooltip.classList.add("hidden"));
    });
  }

  function renderRecentTrades(trades) {
    const tbody = $("recent-trades-body");
    const recent = [...trades]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 6);

    if (recent.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No trades logged yet. Click "+ Log Trade" to get started.</td></tr>`;
      return;
    }

    tbody.innerHTML = recent
      .map(
        (t) => `
      <tr data-trade-id="${escapeHtml(t.id)}">
        <td class="tabular">${escapeHtml(formatDateDisplay(t.date))}</td>
        <td><strong>${escapeHtml(t.symbol)}</strong></td>
        <td><span class="pill pill-market">${escapeHtml(t.market)}</span></td>
        <td><span class="pill ${t.side === "Long" ? "pill-long" : "pill-short"}">${escapeHtml(t.side)}</span></td>
        <td>${escapeHtml(t.setup || "—")}</td>
        <td class="tabular">${t.rMultiple !== null ? t.rMultiple.toFixed(2) + "R" : "—"}</td>
        <td class="text-right tabular ${t.netPnl >= 0 ? "pos" : "neg"}"><strong>${escapeHtml(formatMoney(t.netPnl, true))}</strong></td>
      </tr>
    `
      )
      .join("");

    tbody.querySelectorAll("tr[data-trade-id]").forEach((row) => {
      row.addEventListener("click", () => openDetailModal(row.dataset.tradeId));
    });
  }

  // ---------- Trade Log View ----------

  function populateSetupFilter(trades) {
    const select = $("filter-setup");
    const current = select.value;
    const setups = Array.from(new Set(trades.map((t) => t.setup).filter(Boolean))).sort();
    select.innerHTML =
      `<option value="all">All Setups</option>` +
      setups.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if (setups.includes(current)) select.value = current;
  }

  function renderTradeLog(scopedTrades) {
    populateSetupFilter(scopedTrades);

    const search = $("filter-search").value.trim().toLowerCase();
    const side = $("filter-side").value;
    const outcome = $("filter-outcome").value;
    const setup = $("filter-setup").value;
    const dateFrom = $("filter-date-from").value;
    const dateTo = $("filter-date-to").value;

    const filtered = scopedTrades.filter((t) => {
      if (side !== "all" && t.side !== side) return false;
      if (outcome !== "all" && t.outcome !== outcome) return false;
      if (setup !== "all" && t.setup !== setup) return false;
      const dKey = toDateKey(t.date);
      if (dateFrom && dKey < dateFrom) return false;
      if (dateTo && dKey > dateTo) return false;
      if (search) {
        const hay = `${t.symbol} ${t.market} ${t.setup} ${t.emotion} ${t.notes}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const { key, dir } = state.sort;
    filtered.sort((a, b) => {
      let cmp = 0;
      if (key === "date") cmp = new Date(a.date) - new Date(b.date);
      else if (key === "netPnl") cmp = a.netPnl - b.netPnl;
      else if (key === "rMultiple") cmp = (a.rMultiple ?? -9999) - (b.rMultiple ?? -9999);
      else cmp = String(a[key] || "").localeCompare(String(b[key] || ""));
      return dir === "asc" ? cmp : -cmp;
    });

    const totalFilteredPnl = filtered.reduce((acc, t) => acc + t.netPnl, 0);
    $("table-summary").innerHTML = `Showing <strong>${filtered.length}</strong> of ${scopedTrades.length} trades &middot; Filtered Net P&amp;L: <strong class="${totalFilteredPnl >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(totalFilteredPnl, true))}</strong>`;

    const tbody = $("trades-body");
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="empty-state">No matching trades found.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (t) => `
      <tr data-trade-id="${escapeHtml(t.id)}">
        <td class="tabular">${escapeHtml(formatDateDisplay(t.date))}</td>
        <td><strong>${escapeHtml(t.symbol)}</strong></td>
        <td><span class="pill pill-market">${escapeHtml(t.market)}</span></td>
        <td><span class="pill ${t.side === "Long" ? "pill-long" : "pill-short"}">${escapeHtml(t.side)}</span></td>
        <td class="tabular">${escapeHtml(formatPrice(t.entry))} &rarr; ${escapeHtml(formatPrice(t.exit))}</td>
        <td class="tabular">${escapeHtml(t.size)}</td>
        <td>
          <div>${escapeHtml(t.setup || "—")}</div>
          <div class="muted" style="font-size:11px">${escapeHtml(t.emotion || "")}</div>
        </td>
        <td class="tabular">${t.rMultiple !== null ? t.rMultiple.toFixed(2) + "R" : "—"}</td>
        <td class="text-right tabular ${t.netPnl >= 0 ? "pos" : "neg"}"><strong>${escapeHtml(formatMoney(t.netPnl, true))}</strong></td>
        <td class="text-right">
          <div class="row-actions">
            <button class="btn btn-ghost btn-sm js-edit-row" data-id="${escapeHtml(t.id)}" type="button">Edit</button>
            <button class="btn btn-danger btn-sm js-del-row" data-id="${escapeHtml(t.id)}" type="button">Del</button>
          </div>
        </td>
      </tr>
    `
      )
      .join("");

    tbody.querySelectorAll("tr[data-trade-id]").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest("button")) return;
        openDetailModal(row.dataset.tradeId);
      });
    });

    tbody.querySelectorAll(".js-edit-row").forEach((btn) => {
      btn.addEventListener("click", () => openTradeModal(btn.dataset.id));
    });

    tbody.querySelectorAll(".js-del-row").forEach((btn) => {
      btn.addEventListener("click", () => deleteTrade(btn.dataset.id));
    });
  }

  // ---------- Calendar View ----------

  function renderCalendar(trades) {
    const ref = state.calendarDate;
    const year = ref.getFullYear();
    const month = ref.getMonth();

    $("cal-month-label").textContent = new Date(year, month, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric"
    });

    const dailyMap = new Map();
    trades.forEach((t) => {
      const k = toDateKey(t.date);
      if (!k) return;
      if (!dailyMap.has(k)) dailyMap.set(k, []);
      dailyMap.get(k).push(t);
    });

    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const gridStart = new Date(year, month, 1 - startWeekday);
    const todayKey = toDateKey(new Date().toISOString());

    let monthPnl = 0;
    let greenDays = 0;
    let redDays = 0;

    let rowsHtml = "";
    const cursor = new Date(gridStart);

    for (let week = 0; week < 6; week++) {
      let cellsHtml = "";
      let weekPnl = 0;
      let weekTrades = 0;

      for (let d = 0; d < 7; d++) {
        const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
        const inMonth = cursor.getMonth() === month;
        const dayTrades = dailyMap.get(key) || [];
        const dayPnl = dayTrades.reduce((s, t) => s + t.netPnl, 0);

        if (inMonth && dayTrades.length > 0) {
          monthPnl += dayPnl;
          if (dayPnl > 0) greenDays++;
          else if (dayPnl < 0) redDays++;
        }
        weekPnl += dayPnl;
        weekTrades += dayTrades.length;

        const classes = ["cal-cell"];
        if (!inMonth) classes.push("is-outside");
        if (key === todayKey) classes.push("is-today");
        if (dayTrades.length > 0) {
          classes.push("is-clickable");
          if (dayPnl > 0) classes.push("is-win");
          else if (dayPnl < 0) classes.push("is-loss");
        }

        cellsHtml += `
          <div class="${classes.join(" ")}" ${dayTrades.length > 0 ? `data-date-key="${key}"` : ""}>
            <div class="cal-day-num">${cursor.getDate()}</div>
            ${
              dayTrades.length > 0
                ? `<div class="cal-pnl tabular ${dayPnl >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(dayPnl, true))}</div>
                   <div class="cal-trades-count">${dayTrades.length} trade${dayTrades.length > 1 ? "s" : ""}</div>`
                : `<div class="cal-trades-count"></div>`
            }
          </div>
        `;
        cursor.setDate(cursor.getDate() + 1);
      }

      const weekCellHtml = `
        <div class="cal-week-cell">
          <div style="font-size:11px" class="muted">Wk ${week + 1}</div>
          <div class="tabular ${weekTrades === 0 ? "muted" : weekPnl >= 0 ? "pos" : "neg"}" style="font-weight:700;font-size:13px">
            ${weekTrades > 0 ? escapeHtml(formatMoney(weekPnl, true)) : "—"}
          </div>
          <div class="muted" style="font-size:11px">${weekTrades} tr</div>
        </div>
      `;

      rowsHtml += `<div class="calendar-week-row">${cellsHtml}${weekCellHtml}</div>`;
      if (cursor.getMonth() > month && cursor.getFullYear() >= year && week >= 4) break;
    }

    $("calendar-body").innerHTML = rowsHtml;
    $("cal-month-stats").innerHTML = `
      <span>Monthly P&amp;L: <strong class="tabular ${monthPnl >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(monthPnl, true))}</strong></span>
      <span>Green Days: <strong class="pos">${greenDays}</strong></span>
      <span>Red Days: <strong class="neg">${redDays}</strong></span>
    `;

    $("calendar-body").querySelectorAll(".cal-cell[data-date-key]").forEach((cell) => {
      cell.addEventListener("click", () => {
        const key = cell.dataset.dateKey;
        const list = dailyMap.get(key) || [];
        openCalendarDayDetail(key, list);
      });
    });
  }

  function openCalendarDayDetail(dateKey, list) {
    const box = $("calendar-day-detail");
    const total = list.reduce((s, t) => s + t.netPnl, 0);
    $("cal-detail-title").textContent = `Trades on ${dateKey}`;
    $("cal-detail-sub").innerHTML = `${list.length} trade(s) &middot; Daily P&amp;L: <strong class="${total >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(total, true))}</strong>`;

    $("cal-detail-body").innerHTML = list
      .map(
        (t) => `
      <tr data-trade-id="${escapeHtml(t.id)}">
        <td><strong>${escapeHtml(t.symbol)}</strong></td>
        <td><span class="pill pill-market">${escapeHtml(t.market)}</span></td>
        <td><span class="pill ${t.side === "Long" ? "pill-long" : "pill-short"}">${escapeHtml(t.side)}</span></td>
        <td>${escapeHtml(t.setup || "—")}</td>
        <td>${escapeHtml(t.emotion || "—")}</td>
        <td class="text-right tabular ${t.netPnl >= 0 ? "pos" : "neg"}"><strong>${escapeHtml(formatMoney(t.netPnl, true))}</strong></td>
      </tr>
    `
      )
      .join("");

    $("cal-detail-body")
      .querySelectorAll("tr[data-trade-id]")
      .forEach((row) => row.addEventListener("click", () => openDetailModal(row.dataset.tradeId)));

    box.classList.remove("hidden");
  }

  // ---------- Setups & Psychology View ----------

  function groupBy(trades, getKeys) {
    const map = new Map();
    trades.forEach((t) => {
      const keys = getKeys(t);
      keys.forEach((k) => {
        if (!k) return;
        if (!map.has(k)) map.set(k, { name: k, trades: 0, wins: 0, losses: 0, pnl: 0 });
        const item = map.get(k);
        item.trades++;
        if (t.outcome === "Win") item.wins++;
        else if (t.outcome === "Loss") item.losses++;
        item.pnl += t.netPnl;
      });
    });
    return map;
  }

  function renderBreakdownList(containerId, map, fixedOrder = null) {
    const el = $(containerId);
    let items = fixedOrder
      ? fixedOrder.map((name) => map.get(name) || { name, trades: 0, wins: 0, losses: 0, pnl: 0 })
      : Array.from(map.values()).sort((a, b) => b.pnl - a.pnl);

    if (items.length === 0) {
      el.innerHTML = `<div class="empty-state">No data yet for this category.</div>`;
      return;
    }

    const maxAbsPnl = Math.max(1, ...items.map((i) => Math.abs(i.pnl)));

    el.innerHTML = items
      .map((item) => {
        const decided = item.wins + item.losses;
        const wr = decided > 0 ? ((item.wins / decided) * 100).toFixed(0) : "0";
        const widthPct = Math.min(100, (Math.abs(item.pnl) / maxAbsPnl) * 100);
        const barClass = item.pnl >= 0 ? "win" : "loss";
        return `
        <div class="breakdown-item">
          <div class="breakdown-top">
            <span class="breakdown-name">${escapeHtml(item.name)}</span>
            <span class="breakdown-stats">
              <span>${item.trades} tr &middot; ${wr}% WR</span>
              <strong class="tabular ${item.pnl >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(item.pnl, true))}</strong>
            </span>
          </div>
          <div class="bar-track">
            <div class="bar-fill ${barClass}" style="width: ${item.trades > 0 ? Math.max(4, widthPct) : 0}%"></div>
          </div>
        </div>
      `;
      })
      .join("");
  }

  function renderPsychology(trades) {
    renderBreakdownList("setup-breakdown", groupBy(trades, (t) => [t.setup || "Untagged"]));
    renderBreakdownList("emotion-breakdown", groupBy(trades, (t) => [t.emotion || "Unspecified"]));
    renderBreakdownList(
      "mistake-breakdown",
      groupBy(trades, (t) => (Array.isArray(t.mistakes) && t.mistakes.length > 0 ? t.mistakes : []))
    );
  }

  // ---------- Modals: Add/Edit, Detail, Settings ----------

  function updateModalPnlPreview() {
    const manualChecked = $("trade-manual-pnl-toggle").checked;
    const manualInput = $("trade-manual-pnl");
    manualInput.classList.toggle("hidden", !manualChecked);

    const preview = computeNetPnl({
      side: $("trade-side").value,
      entry: $("trade-entry").value,
      exit: $("trade-exit").value,
      size: $("trade-size").value,
      multiplier: $("trade-multiplier").value,
      fees: $("trade-fees").value,
      manualPnl: manualChecked ? manualInput.value : null
    });

    const pill = $("trade-pnl-preview");
    pill.textContent = `Net P&L: ${formatMoney(preview, true)}`;
    pill.className = `calculated-pill tabular ${preview >= 0 ? "pos" : "neg"}`;
  }

  function openTradeModal(tradeId = null) {
    const form = $("trade-form");
    form.reset();
    state.pendingScreenshotDataUrl = "";
    $("screenshot-preview-wrap").classList.add("hidden");
    $("trade-manual-pnl-toggle").checked = false;
    $("trade-manual-pnl").classList.add("hidden");

    if (tradeId) {
      const t = state.trades.find((x) => x.id === tradeId);
      if (!t) return;
      $("trade-modal-title").textContent = `Edit Trade — ${t.symbol}`;
      $("trade-id").value = t.id;
      $("trade-date").value = t.date;
      $("trade-market").value = t.market;
      $("trade-symbol").value = t.symbol;
      $("trade-side").value = t.side;
      $("trade-entry").value = t.entry;
      $("trade-exit").value = t.exit;
      $("trade-size").value = t.size;
      $("trade-multiplier").value = t.multiplier ?? 1;
      $("trade-fees").value = t.fees ?? 0;
      $("trade-risk").value = t.risk ?? "";
      $("trade-setup").value = t.setup || "";
      $("trade-emotion").value = t.emotion || "Disciplined";
      $("trade-notes").value = t.notes || "";
      $("trade-chart-url").value = t.chartUrl || "";

      if (t.manualPnl !== null && t.manualPnl !== undefined && t.manualPnl !== "") {
        $("trade-manual-pnl-toggle").checked = true;
        $("trade-manual-pnl").value = t.manualPnl;
      }

      const mistakes = new Set(t.mistakes || []);
      $("mistake-chips")
        .querySelectorAll('input[type="checkbox"]')
        .forEach((cb) => (cb.checked = mistakes.has(cb.value)));

      if (t.screenshot) {
        state.pendingScreenshotDataUrl = t.screenshot;
        $("screenshot-preview-img").src = t.screenshot;
        $("screenshot-preview-wrap").classList.remove("hidden");
      }
    } else {
      $("trade-modal-title").textContent = "Log Trade";
      $("trade-id").value = "";
      $("trade-date").value = toLocalDatetimeInputValue();
      $("trade-multiplier").value = "1";
      $("trade-fees").value = "0";
    }

    updateModalPnlPreview();
    $("trade-modal-backdrop").classList.remove("hidden");
  }

  function closeTradeModal() {
    $("trade-modal-backdrop").classList.add("hidden");
  }

  function handleSaveTrade(e) {
    e.preventDefault();
    const id = $("trade-id").value || uid();
    const manualChecked = $("trade-manual-pnl-toggle").checked;
    const manualVal = manualChecked ? Number($("trade-manual-pnl").value) : null;

    const mistakes = [];
    $("mistake-chips")
      .querySelectorAll('input[type="checkbox"]:checked')
      .forEach((cb) => mistakes.push(cb.value));

    const record = enrichTrade({
      id,
      date: $("trade-date").value,
      market: $("trade-market").value,
      symbol: $("trade-symbol").value.trim().toUpperCase(),
      side: $("trade-side").value,
      entry: Number($("trade-entry").value) || 0,
      exit: Number($("trade-exit").value) || 0,
      size: Number($("trade-size").value) || 0,
      multiplier: Number($("trade-multiplier").value) || 1,
      fees: Number($("trade-fees").value) || 0,
      risk: $("trade-risk").value ? Number($("trade-risk").value) : "",
      manualPnl: manualChecked && Number.isFinite(manualVal) ? manualVal : null,
      setup: $("trade-setup").value.trim(),
      emotion: $("trade-emotion").value,
      mistakes,
      notes: $("trade-notes").value.trim(),
      chartUrl: $("trade-chart-url").value.trim(),
      screenshot: state.pendingScreenshotDataUrl || ""
    });

    const idx = state.trades.findIndex((t) => t.id === id);
    if (idx >= 0) {
      state.trades[idx] = record;
      showToast("Trade updated");
    } else {
      state.trades.push(record);
      showToast("Trade logged");
    }

    saveState();
    closeTradeModal();
    renderAll();
  }

  function deleteTrade(tradeId) {
    const target = state.trades.find((t) => t.id === tradeId);
    if (!target) return;
    if (!confirm(`Delete ${target.symbol} trade from ${formatDateDisplay(target.date)}?`)) return;
    state.trades = state.trades.filter((t) => t.id !== tradeId);
    saveState();
    $("detail-modal-backdrop").classList.add("hidden");
    renderAll();
    showToast("Trade deleted");
  }

  function openDetailModal(tradeId) {
    const t = state.trades.find((x) => x.id === tradeId);
    if (!t) return;
    state.selectedDetailId = tradeId;

    $("detail-modal-title").textContent = `${t.symbol} — ${t.side} (${t.market})`;
    const mistakesHtml =
      t.mistakes && t.mistakes.length > 0
        ? t.mistakes.map((m) => `<span class="pill pill-short">${escapeHtml(m)}</span>`).join(" ")
        : `<span class="muted">None logged</span>`;

    const chartLinkHtml = t.chartUrl
      ? `<a href="${escapeHtml(t.chartUrl)}" target="_blank" rel="noopener noreferrer" class="link-btn">Open external chart link &nearr;</a>`
      : "";

    const imgHtml = t.screenshot
      ? `<img src="${t.screenshot}" alt="Trade chart screenshot" style="width:100%;border-radius:8px;border:1px solid var(--border)" />`
      : "";

    $("detail-modal-body").innerHTML = `
      <div class="detail-grid">
        <div class="detail-stat">
          <div class="detail-stat-label">Net P&amp;L</div>
          <div class="detail-stat-val tabular ${t.netPnl >= 0 ? "pos" : "neg"}">${escapeHtml(formatMoney(t.netPnl, true))}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">R-Multiple</div>
          <div class="detail-stat-val tabular">${t.rMultiple !== null ? t.rMultiple.toFixed(2) + "R" : "—"}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Entry &rarr; Exit</div>
          <div class="detail-stat-val tabular">${escapeHtml(formatPrice(t.entry))} &rarr; ${escapeHtml(formatPrice(t.exit))}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Size &amp; Fees</div>
          <div class="detail-stat-val tabular">${escapeHtml(t.size)} (Fees: ${escapeHtml(formatMoney(t.fees))})</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Setup</div>
          <div class="detail-stat-val">${escapeHtml(t.setup || "—")}</div>
        </div>
        <div class="detail-stat">
          <div class="detail-stat-label">Emotional State</div>
          <div class="detail-stat-val">${escapeHtml(t.emotion || "—")}</div>
        </div>
      </div>
      <div>
        <div class="detail-stat-label" style="margin-bottom:6px">Mistakes</div>
        <div>${mistakesHtml}</div>
      </div>
      <div>
        <div class="detail-stat-label" style="margin-bottom:6px">Notes &amp; Lessons</div>
        <div class="detail-notes-box">${escapeHtml(t.notes || "No notes added.")}</div>
      </div>
      ${chartLinkHtml}
      ${imgHtml}
    `;

    $("detail-modal-backdrop").classList.remove("hidden");
  }

  // ---------- Image Compression Helper ----------

  function handleScreenshotUpload(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1000;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/jpeg", 0.75);
        state.pendingScreenshotDataUrl = compressed;
        $("screenshot-preview-img").src = compressed;
        $("screenshot-preview-wrap").classList.remove("hidden");
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  // ---------- JSON & CSV Import / Export ----------

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings: state.settings,
      trades: state.trades.map(({ netPnl, rMultiple, outcome, ...raw }) => raw)
    };
    downloadFile(`edgelog-backup-${toDateKey(new Date().toISOString())}.json`, JSON.stringify(payload, null, 2), "application/json");
    showToast("JSON backup downloaded");
  }

  function importJson(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const incoming = Array.isArray(parsed) ? parsed : parsed.trades;
        if (!Array.isArray(incoming)) throw new Error("Invalid backup format");

        const replace = confirm(
          `Found ${incoming.length} trades in backup.\n\nClick OK to REPLACE your current journal, or Cancel to MERGE with existing trades.`
        );

        const normalized = incoming.map((t) =>
          enrichTrade({
            ...t,
            id: t.id || uid()
          })
        );

        if (replace) {
          state.trades = normalized;
          if (parsed.settings) {
            state.settings = { ...state.settings, ...parsed.settings };
          }
        } else {
          const existingIds = new Set(state.trades.map((t) => t.id));
          normalized.forEach((t) => {
            if (existingIds.has(t.id)) t.id = uid();
            state.trades.push(t);
          });
        }

        state.isDemo = false;
        saveState();
        renderAll();
        showToast(`Imported ${normalized.length} trades`);
      } catch (err) {
        alert("Could not import JSON file. Make sure it is a valid EdgeLog JSON backup.");
      }
    };
    reader.readAsText(file);
  }

  const CSV_HEADERS = [
    "date",
    "market",
    "symbol",
    "side",
    "entry",
    "exit",
    "size",
    "multiplier",
    "fees",
    "risk",
    "manualPnl",
    "setup",
    "emotion",
    "mistakes",
    "notes",
    "chartUrl"
  ];

  function csvEscape(val) {
    const s = String(val ?? "");
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function exportCsv() {
    const rows = [CSV_HEADERS.join(",")];
    state.trades.forEach((t) => {
      const line = [
        t.date,
        t.market,
        t.symbol,
        t.side,
        t.entry,
        t.exit,
        t.size,
        t.multiplier ?? 1,
        t.fees ?? 0,
        t.risk ?? "",
        t.manualPnl ?? "",
        t.setup || "",
        t.emotion || "",
        (t.mistakes || []).join("; "),
        t.notes || "",
        t.chartUrl || ""
      ].map(csvEscape);
      rows.push(line.join(","));
    });
    downloadFile(`edgelog-trades-${toDateKey(new Date().toISOString())}.csv`, rows.join("\r\n"), "text/csv;charset=utf-8;");
    showToast("CSV exported");
  }

  function downloadCsvTemplate() {
    const sampleRow = [
      toLocalDatetimeInputValue(),
      "Stocks",
      "AAPL",
      "Long",
      "215.50",
      "220.00",
      "50",
      "1",
      "1.50",
      "100",
      "",
      "Breakout",
      "Disciplined",
      "",
      "Clean breakout above resistance",
      ""
    ].map(csvEscape);
    const content = [CSV_HEADERS.join(","), sampleRow.join(",")].join("\r\n");
    downloadFile("edgelog-template.csv", content, "text/csv;charset=utf-8;");
  }

  function parseCsvText(text) {
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\r" && next === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        i++;
      } else if (ch === "\n" || ch === "\r") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += ch;
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
  }

  function importCsv(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rows = parseCsvText(reader.result);
      if (rows.length < 2) {
        alert("CSV file appears empty or missing data rows.");
        return;
      }
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const getCol = (r, name) => {
        const idx = headers.indexOf(name.toLowerCase());
        return idx >= 0 ? (r[idx] ?? "").trim() : "";
      };

      const imported = [];
      for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const symbol = getCol(r, "symbol").toUpperCase();
        if (!symbol) continue;

        const rawMarket = getCol(r, "market");
        const market = MARKETS.includes(rawMarket) ? rawMarket : "Stocks";
        const side = getCol(r, "side").toLowerCase() === "short" ? "Short" : "Long";
        const manualStr = getCol(r, "manualPnl");
        const mistakesStr = getCol(r, "mistakes");

        imported.push(
          enrichTrade({
            id: uid(),
            date: getCol(r, "date") || toLocalDatetimeInputValue(),
            market,
            symbol,
            side,
            entry: Number(getCol(r, "entry")) || 0,
            exit: Number(getCol(r, "exit")) || 0,
            size: Number(getCol(r, "size")) || 1,
            multiplier: Number(getCol(r, "multiplier")) || 1,
            fees: Number(getCol(r, "fees")) || 0,
            risk: getCol(r, "risk") ? Number(getCol(r, "risk")) : "",
            manualPnl: manualStr !== "" ? Number(manualStr) : null,
            setup: getCol(r, "setup"),
            emotion: getCol(r, "emotion") || "Disciplined",
            mistakes: mistakesStr
              ? mistakesStr
                  .split(/[;|]/)
                  .map((s) => s.trim())
                  .filter(Boolean)
              : [],
            notes: getCol(r, "notes"),
            chartUrl: getCol(r, "chartUrl"),
            screenshot: ""
          })
        );
      }

      if (imported.length === 0) {
        alert("No valid trade rows found. Make sure your CSV has a 'symbol' column (try downloading the blank CSV template).");
        return;
      }

      state.trades.push(...imported);
      state.isDemo = false;
      saveState();
      renderAll();
      showToast(`Imported ${imported.length} trades from CSV`);
    };
    reader.readAsText(file);
  }

  // ---------- Navigation & Events ----------

  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
    $(`view-${viewName}`).classList.add("active");
    document.querySelector(`.nav-item[data-view="${viewName}"]`).classList.add("active");

    const meta = VIEW_META[viewName];
    $("page-title").textContent = meta.title;
    $("page-subtitle").textContent = meta.subtitle;
    $("sidebar").classList.remove("open");
  }

  function bindEvents() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    $("mobile-menu-btn").addEventListener("click", () => {
      $("sidebar").classList.toggle("open");
    });

    $("view-all-trades-btn").addEventListener("click", () => switchView("trades"));

    $("global-market-filter").addEventListener("change", (e) => {
      state.globalMarket = e.target.value;
      renderAll();
    });

    $("theme-toggle-btn").addEventListener("click", () => {
      state.settings.theme = state.settings.theme === "dark" ? "light" : "dark";
      saveState();
      applyTheme();
    });

    // Trade Modal
    $("new-trade-btn").addEventListener("click", () => openTradeModal());
    $("close-trade-modal").addEventListener("click", closeTradeModal);
    $("cancel-trade-modal").addEventListener("click", closeTradeModal);
    $("trade-form").addEventListener("submit", handleSaveTrade);

    [
      "trade-side",
      "trade-entry",
      "trade-exit",
      "trade-size",
      "trade-multiplier",
      "trade-fees",
      "trade-manual-pnl",
      "trade-manual-pnl-toggle"
    ].forEach((id) => {
      $(id).addEventListener("input", updateModalPnlPreview);
      $(id).addEventListener("change", updateModalPnlPreview);
    });

    $("trade-image-upload").addEventListener("change", (e) => {
      handleScreenshotUpload(e.target.files[0]);
    });

    $("remove-screenshot-btn").addEventListener("click", () => {
      state.pendingScreenshotDataUrl = "";
      $("trade-image-upload").value = "";
      $("screenshot-preview-wrap").classList.add("hidden");
    });

    // Detail Modal
    $("close-detail-modal").addEventListener("click", () =>
      $("detail-modal-backdrop").classList.add("hidden")
    );
    $("detail-edit-btn").addEventListener("click", () => {
      $("detail-modal-backdrop").classList.add("hidden");
      openTradeModal(state.selectedDetailId);
    });
    $("detail-delete-btn").addEventListener("click", () => {
      deleteTrade(state.selectedDetailId);
    });

    // Settings Modal
    $("open-settings-btn").addEventListener("click", () => {
      $("setting-capital").value = state.settings.startingCapital;
      $("setting-currency").value = state.settings.currency;
      $("settings-modal-backdrop").classList.remove("hidden");
    });
    $("close-settings-modal").addEventListener("click", () =>
      $("settings-modal-backdrop").classList.add("hidden")
    );
    $("cancel-settings-modal").addEventListener("click", () =>
      $("settings-modal-backdrop").classList.add("hidden")
    );
    $("settings-form").addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.startingCapital = Number($("setting-capital").value) || 0;
      state.settings.currency = $("setting-currency").value || "$";
      saveState();
      $("settings-modal-backdrop").classList.add("hidden");
      renderAll();
      showToast("Settings saved");
    });

    // Trade Log Filters & Sorting
    [
      "filter-search",
      "filter-side",
      "filter-outcome",
      "filter-setup",
      "filter-date-from",
      "filter-date-to"
    ].forEach((id) => {
      $(id).addEventListener("input", () => renderTradeLog(getMarketScopedTrades()));
      $(id).addEventListener("change", () => renderTradeLog(getMarketScopedTrades()));
    });

    $("reset-filters-btn").addEventListener("click", () => {
      $("filter-search").value = "";
      $("filter-side").value = "all";
      $("filter-outcome").value = "all";
      $("filter-setup").value = "all";
      $("filter-date-from").value = "";
      $("filter-date-to").value = "";
      renderTradeLog(getMarketScopedTrades());
    });

    document.querySelectorAll("#trades-table th[data-sort]").forEach((th) => {
      th.addEventListener("click", () => {
        const key = th.dataset.sort;
        if (state.sort.key === key) {
          state.sort.dir = state.sort.dir === "asc" ? "desc" : "asc";
        } else {
          state.sort.key = key;
          state.sort.dir = "desc";
        }
        renderTradeLog(getMarketScopedTrades());
      });
    });

    // Calendar Controls
    $("cal-prev-btn").addEventListener("click", () => {
      state.calendarDate = new Date(
        state.calendarDate.getFullYear(),
        state.calendarDate.getMonth() - 1,
        1
      );
      $("calendar-day-detail").classList.add("hidden");
      renderCalendar(getMarketScopedTrades());
    });
    $("cal-next-btn").addEventListener("click", () => {
      state.calendarDate = new Date(
        state.calendarDate.getFullYear(),
        state.calendarDate.getMonth() + 1,
        1
      );
      $("calendar-day-detail").classList.add("hidden");
      renderCalendar(getMarketScopedTrades());
    });
    $("cal-today-btn").addEventListener("click", () => {
      state.calendarDate = new Date();
      $("calendar-day-detail").classList.add("hidden");
      renderCalendar(getMarketScopedTrades());
    });
    $("close-cal-detail-btn").addEventListener("click", () => {
      $("calendar-day-detail").classList.add("hidden");
    });

    // Backup & Demo Controls
    $("export-json-btn").addEventListener("click", exportJson);
    $("import-json-input").addEventListener("change", (e) => {
      importJson(e.target.files[0]);
      e.target.value = "";
    });
    $("export-csv-btn").addEventListener("click", exportCsv);
    $("download-csv-template-btn").addEventListener("click", downloadCsvTemplate);
    $("import-csv-input").addEventListener("change", (e) => {
      importCsv(e.target.files[0]);
      e.target.value = "";
    });

    $("clear-demo-btn").addEventListener("click", () => {
      state.trades = [];
      state.isDemo = false;
      saveState();
      renderAll();
      showToast("Demo data cleared — ready for your first trade!");
    });

    $("load-sample-btn").addEventListener("click", () => {
      if (
        state.trades.length > 0 &&
        !confirm("Replace current trades with sample demo trades?")
      ) {
        return;
      }
      state.trades = buildSampleTrades();
      state.isDemo = true;
      saveState();
      renderAll();
      showToast("Sample trades loaded");
    });

    $("wipe-data-btn").addEventListener("click", () => {
      if (!confirm("Delete ALL trades permanently? Consider exporting a JSON backup first.")) return;
      state.trades = [];
      state.isDemo = false;
      saveState();
      renderAll();
      showToast("All trades deleted");
    });

    // Close modals on backdrop click or Escape key
    document.querySelectorAll(".modal-backdrop").forEach((bd) => {
      bd.addEventListener("click", (e) => {
        if (e.target === bd) bd.classList.add("hidden");
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop").forEach((bd) => bd.classList.add("hidden"));
      }
    });
  }

  // ---------- Boot ----------

  function init() {
    loadState();
    bindEvents();
    renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
