// Price charts inside West Star Wallet token cards.
// Same live pipeline as the charts on swap.html (src/lib/price-chart.js): the AMM pool's own
// account_tx history (pool reserves after each validated transaction) plus the live amm_info
// reserves. Only real on-chain data; nothing is generated or estimated.
// Loaded lazily: nothing here runs until someone taps Chart on a card.

import {
  TIMEFRAMES, allTimeHigh, areaPath, chartScale, filterTimeframe, linePath, livePointFromAmmInfo,
  mergeSeries, nearestPoint, periodChange, periodHighLow, seriesFromAccountTx, spanTimeframe, stepPoints,
} from "./price-chart.js"
import { USD_REFERENCE_POOLS } from "./wallet-dashboard.js"

export { TIMEFRAMES }

export const WALLET_CHART_CACHE_MS = 60000
export const XRP_ASSET = { currency: "XRP", native: true }

export function isXrpAsset(asset) {
  return !asset || asset.native === true || asset.currency === "XRP"
}

export function issueOf(asset) {
  return isXrpAsset(asset) ? { currency: "XRP" } : { currency: asset.currency, issuer: asset.issuer }
}

function stableRef(asset) {
  if (isXrpAsset(asset)) return null
  return USD_REFERENCE_POOLS.find((ref) => ref.issuer === asset.issuer && String(ref.currency).toUpperCase() === String(asset.currency).toUpperCase()) || null
}

// Chart key for a card. XRP uses "XRP"; tokens use the same currency:issuer key as the AMM panels.
export function walletChartKey(currency, issuer, native = false) {
  if (native || currency === "XRP") return "XRP"
  return String(currency || "").toUpperCase() + ":" + String(issuer || "")
}

// Pairs to try, in order. XRP is priced in a USD stablecoin (RLUSD, then USDC). A token is priced in
// XRP; if it has no token/XRP pool, its stablecoin pool is used instead.
export function chartCandidates(target) {
  if (target.native || target.currency === "XRP") {
    return USD_REFERENCE_POOLS.map((ref) => ({
      base: XRP_ASSET, quote: { currency: ref.currency, issuer: ref.issuer }, quoteSymbol: "USD", quoteNote: ref.symbol,
    }))
  }
  const token = { currency: target.currency, issuer: target.issuer }
  const own = stableRef(token)
  const out = [{ base: token, quote: XRP_ASSET, quoteSymbol: "XRP", quoteNote: "" }]
  for (const ref of USD_REFERENCE_POOLS) {
    if (own && own.issuer === ref.issuer) continue
    out.push({ base: token, quote: { currency: ref.currency, issuer: ref.issuer }, quoteSymbol: "USD", quoteNote: ref.symbol })
  }
  return out
}

// Busy pools such as XRP / RLUSD return large account_tx replies, so pages of 50 keep each reply
// small; at most 4 pages (same limits as swap.html).
export async function fetchAmmHistory(request, ammAccount) {
  const entries = []
  let marker
  let truncated = false
  for (let page = 0; page < 4; page += 1) {
    let result
    try {
      result = await request("account_tx", { account: ammAccount, limit: 50, ledger_index_min: -1, ledger_index_max: -1, api_version: 2, ...(marker ? { marker } : {}) })
    } catch (error) {
      if (page === 0) throw error
      truncated = true
      break
    }
    entries.push(...(result.transactions || []))
    marker = result.marker
    if (!marker) break
    if (page === 3 || (page >= 1 && JSON.stringify(result.transactions || []).length > 300000)) { truncated = true; break }
  }
  entries.truncated = truncated
  return entries
}

// request(command, params) resolves to the XRPL result or throws.
// Returns { pool, series, quoteSymbol, quoteNote, pairLabel, truncated, source, usdPerXrp }.
export async function loadWalletChart(request, target, symbol) {
  const candidates = chartCandidates(target)
  let chosen = null
  let info = null
  for (const candidate of candidates) {
    let result
    try {
      result = await request("amm_info", { asset: issueOf(candidate.base), asset2: issueOf(candidate.quote), ledger_index: "validated" })
    } catch (error) {
      // The xrpl client throws for "actNotFound": that pair simply has no AMM pool.
      if ((error?.data?.error || error?.message) === "actNotFound") continue
      throw error
    }
    if (result?.amm) { chosen = candidate; info = result; break }
  }
  if (!chosen) return { pool: null, series: [], quoteSymbol: candidates[0].quoteSymbol, quoteNote: "", pairLabel: symbol + " / " + candidates[0].quoteSymbol, truncated: false, source: "", usdPerXrp: null }
  const ammAccount = info.amm.account
  const history = await fetchAmmHistory(request, ammAccount)
  const series = mergeSeries(seriesFromAccountTx(history, ammAccount, chosen.base, chosen.quote), [livePointFromAmmInfo(info, chosen.base, chosen.quote)])
  let usdPerXrp = null
  if (chosen.quoteSymbol === "XRP") {
    for (const ref of USD_REFERENCE_POOLS) {
      try {
        const usd = await request("amm_info", { asset: { currency: "XRP" }, asset2: { currency: ref.currency, issuer: ref.issuer }, ledger_index: "validated" })
        const xrp = typeof usd?.amm?.amount === "string" ? Number(usd.amm.amount) / 1e6 : null
        const stable = Number(usd?.amm?.amount2?.value)
        if (xrp > 0 && stable > 0) { usdPerXrp = stable / xrp; break }
      } catch { /* USD estimate is optional */ }
    }
  } else {
    usdPerXrp = 1
  }
  const quoteLabel = chosen.quoteSymbol === "USD" ? "USD" : "XRP"
  return {
    pool: ammAccount,
    series,
    quoteSymbol: chosen.quoteSymbol,
    quoteNote: chosen.quoteNote,
    pairLabel: symbol + " / " + quoteLabel + (chosen.quoteNote ? " (" + chosen.quoteNote + " pool)" : ""),
    truncated: !!history.truncated,
    source: history.truncated ? "Live XRPL AMM history (most recent transactions)" : "Live XRPL AMM history",
    trades: history.length,
    usdPerXrp,
  }
}

// Everything the panel needs for one timeframe.
export function chartView(data, tf, nowUnix = Date.now() / 1000) {
  if (!data) return { kind: "loading" }
  if (!data.pool) return { kind: "nopool" }
  const series = data.series || []
  if (!series.length) return { kind: "nohistory" }
  const points = spanTimeframe(filterTimeframe(series, tf, nowUnix), series, tf, nowUnix)
  const current = series[series.length - 1].price
  if (!points.length) return { kind: "nowindow", current, series }
  const change = periodChange(points)
  const { high, low } = periodHighLow(points)
  const ath = allTimeHigh(series)
  return {
    kind: "ready",
    points,
    series,
    current,
    change,
    high: high ? high.price : null,
    low: low ? low.price : null,
    ath,
    up: change == null ? true : change >= 0,
    // Only the live pool price and no trades in the fetched history.
    liveOnly: series.length === 1 && !!series[0].live,
  }
}

export function emptyChartMessage(kind, symbol, pairLabel) {
  if (kind === "nopool") return "No AMM pool was found for " + symbol + ", so there is no on-chain price history to chart yet."
  if (kind === "nohistory") return "No on-chain trade history for " + (pairLabel || symbol) + " yet."
  if (kind === "nowindow") return "No trades in this timeframe. Try a longer timeframe."
  return ""
}

export function chartPriceText(value) {
  if (!Number.isFinite(value)) return "–"
  if (value >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: 6 })
  return value.toLocaleString("en-US", { maximumSignificantDigits: 6 })
}

export function chartAxisPrice(value) {
  if (!Number.isFinite(value)) return ""
  if (value === 0) return "0"
  if (value >= 1000) return value.toLocaleString("en-US", { maximumFractionDigits: 0 })
  if (value >= 1) return value.toLocaleString("en-US", { maximumSignificantDigits: 4 })
  const decimals = Math.min(12, Math.max(2, -Math.floor(Math.log10(value)) + 3))
  return value.toFixed(decimals).replace(/(\..*?)0+$/, "$1").replace(/\.$/, "")
}

export function chartPctText(value) {
  if (value == null || !Number.isFinite(value)) return "–"
  const sign = value > 0 ? "+" : ""
  return sign + value.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%"
}

export function chartUsdText(price, quoteSymbol, usdPerXrp) {
  if (!Number.isFinite(price) || !(usdPerXrp > 0)) return ""
  if (quoteSymbol === "USD") return ""
  const usd = price * usdPerXrp
  if (usd >= 1) return "≈ $" + usd.toLocaleString("en-US", { maximumFractionDigits: 4 })
  return "≈ $" + usd.toLocaleString("en-US", { maximumSignificantDigits: 4 })
}

export function chartShortDate(t, tf, spanSeconds = Infinity) {
  const d = new Date(t * 1000)
  if (spanSeconds <= 12 * 3600) return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  if (spanSeconds <= 2 * 86400) return d.toLocaleDateString(undefined, { weekday: "short" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  if (tf === "1W") return d.toLocaleDateString(undefined, { weekday: "short", hour: "numeric" })
  if ((tf === "1Y" || tf === "ALL") && spanSeconds > 300 * 86400) return d.toLocaleDateString(undefined, { month: "short", year: "numeric" })
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export function chartFullDate(t) {
  return new Date(t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })
}

const SVG_NS = "http://www.w3.org/2000/svg"
function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs)) if (value != null) node.setAttribute(key, String(value))
  for (const child of [].concat(children)) if (child != null) node.append(child)
  return node
}

// Step chart (flat until the next trade), drawn like the swap.html charts, with a touch/hover readout.
export function walletChartSvg(points, tf, up, gradientId, label) {
  const drawn = stepPoints(points)
  const W = 640
  const H = 250
  let scale = chartScale(points, W, H, { l: 0, r: 14, t: 14, b: 30 })
  const yLabels = [0, 1, 2, 3].map((i) => chartAxisPrice(scale.min + ((scale.max - scale.min) * i) / 3))
  const longest = Math.max(...yLabels.map((s) => s.length))
  const pad = { l: Math.max(56, Math.min(170, Math.ceil(longest * 7.4) + 12)), r: 14, t: 14, b: 30 }
  scale = chartScale(points, W, H, pad)
  const color = up ? "#3ddc97" : "#ff6b7d"
  const bottom = H - pad.b
  const svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, class: "chart-svg wallet-chart-svg", role: "img", "aria-label": label || "Price chart" })
  svg.append(svgEl("defs", {}, [svgEl("linearGradient", { id: gradientId, x1: 0, y1: 0, x2: 0, y2: 1 }, [
    svgEl("stop", { offset: "0%", "stop-color": color, "stop-opacity": 0.35 }),
    svgEl("stop", { offset: "100%", "stop-color": color, "stop-opacity": 0 }),
  ])]))
  for (let i = 0; i <= 3; i += 1) {
    const price = scale.min + ((scale.max - scale.min) * i) / 3
    const y = scale.y(price)
    svg.append(svgEl("line", { x1: pad.l, x2: W - pad.r, y1: y, y2: y, class: "chart-grid" }))
    const text = svgEl("text", { x: pad.l - 6, y: y + 4, "text-anchor": "end", class: "chart-axis" })
    text.textContent = yLabels[i]
    svg.append(text)
  }
  const ticks = 4
  for (let i = 0; i < ticks; i += 1) {
    const t = scale.t0 + ((scale.t1 - scale.t0) * i) / (ticks - 1)
    const text = svgEl("text", { x: scale.x(t), y: H - 8, "text-anchor": i === 0 ? "start" : i === ticks - 1 ? "end" : "middle", class: "chart-axis" })
    text.textContent = chartShortDate(t, tf, scale.t1 - scale.t0)
    svg.append(text)
  }
  if (points.length === 1) {
    svg.append(svgEl("circle", { cx: scale.x(points[0].t), cy: scale.y(points[0].price), r: 4, fill: color }))
  } else {
    svg.append(svgEl("path", { d: areaPath(drawn, scale, bottom), fill: "url(#" + gradientId + ")" }))
    svg.append(svgEl("path", { d: linePath(drawn, scale), fill: "none", stroke: color, "stroke-width": 2.2, "stroke-linejoin": "round", "stroke-linecap": "round" }))
    const last = points[points.length - 1]
    svg.append(svgEl("circle", { cx: scale.x(last.t), cy: scale.y(last.price), r: 3.5, fill: color }))
  }
  const cross = svgEl("g", { class: "chart-cross", visibility: "hidden" }, [
    svgEl("line", { y1: pad.t, y2: bottom, class: "chart-cross-line" }),
    svgEl("circle", { r: 4.5, fill: color, stroke: "#0b1022", "stroke-width": 2 }),
  ])
  svg.append(cross)
  const tip = document.createElement("div")
  tip.className = "chart-tip"
  tip.hidden = true
  const showAt = (clientX) => {
    const rect = svg.getBoundingClientRect()
    if (!rect.width) return
    const xView = ((clientX - rect.left) / rect.width) * W
    const t = scale.t1 === scale.t0 ? scale.t0 : scale.t0 + ((xView - pad.l) / (W - pad.l - pad.r)) * (scale.t1 - scale.t0)
    const p = nearestPoint(points, t)
    if (!p) return
    const x = scale.x(p.t)
    cross.setAttribute("visibility", "visible")
    cross.children[0].setAttribute("x1", x)
    cross.children[0].setAttribute("x2", x)
    cross.children[1].setAttribute("cx", x)
    cross.children[1].setAttribute("cy", scale.y(p.price))
    tip.hidden = false
    tip.replaceChildren()
    const price = document.createElement("strong")
    price.textContent = chartPriceText(p.price)
    const when = document.createElement("span")
    when.textContent = chartFullDate(p.t)
    tip.append(price, when)
    tip.style.left = Math.max(12, Math.min(88, (x / W) * 100)) + "%"
  }
  const hide = () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true }
  svg.addEventListener("pointermove", (event) => showAt(event.clientX))
  svg.addEventListener("pointerdown", (event) => showAt(event.clientX))
  svg.addEventListener("pointerleave", hide)
  const plot = document.createElement("div")
  plot.className = "chart-plot"
  plot.append(svg, tip)
  return plot
}
