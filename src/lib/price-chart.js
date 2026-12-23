// Price history for the token and pool charts on swap.html.
// Built only from real XRPL Mainnet data: the AMM pool's own account_tx history (reserves after each
// validated transaction) plus the live amm_info reserves. No generated or estimated prices.

export const RIPPLE_EPOCH_OFFSET = 946684800
export const TIMEFRAMES = [
  { id: "1D", label: "1D", seconds: 86400 },
  { id: "1W", label: "1W", seconds: 7 * 86400 },
  { id: "1M", label: "1M", seconds: 30 * 86400 },
  { id: "1Y", label: "1Y", seconds: 365 * 86400 },
  { id: "ALL", label: "ALL", seconds: null },
]

export function rippleToUnix(date) {
  return Number(date) + RIPPLE_EPOCH_OFFSET
}

// account_tx (api v2) gives close_time_iso; older replies carry a Ripple-epoch date.
export function entryTime(entry) {
  if (entry?.close_time_iso) {
    const ms = Date.parse(entry.close_time_iso)
    if (Number.isFinite(ms)) return Math.floor(ms / 1000) - RIPPLE_EPOCH_OFFSET
  }
  const date = entry?.tx_json?.date ?? entry?.tx?.date
  return date == null ? null : Number(date)
}

function nodeFields(node) {
  const kind = Object.keys(node || {})[0]
  return kind ? { kind, ...(node[kind] || {}) } : null
}

function sameIssue(amount, asset) {
  if (!amount || typeof amount === "string") return false
  return String(amount.currency).toUpperCase() === String(asset.currency).toUpperCase() && amount.issuer === asset.issuer
}

function isXrpAsset(asset) {
  return !asset || asset.currency === "XRP" || asset.native === true
}

// Reserves of the AMM account after one transaction, read from meta.AffectedNodes.
// XRP reserve: the AMM's AccountRoot Balance (drops). Token reserve: the RippleState between the AMM
// and the token issuer (absolute Balance). Returns null when this transaction did not touch that reserve.
export function reservesAfterTx(entry, ammAccount, assetA, assetB) {
  const meta = entry?.meta
  if (!meta || meta.TransactionResult !== "tesSUCCESS") return null
  const out = { a: null, b: null }
  for (const node of meta.AffectedNodes || []) {
    const f = nodeFields(node)
    if (!f || f.kind === "DeletedNode") continue
    const fields = f.NewFields || f.FinalFields || {}
    if (f.LedgerEntryType === "AccountRoot" && fields.Account === ammAccount && fields.Balance != null) {
      if (isXrpAsset(assetA)) out.a = Number(fields.Balance) / 1e6
      if (isXrpAsset(assetB)) out.b = Number(fields.Balance) / 1e6
    }
    if (f.LedgerEntryType === "RippleState" && fields.Balance) {
      // A trust line's Balance.issuer is the neutral account, so the two holders are in High/LowLimit.
      const high = fields.HighLimit?.issuer
      const low = fields.LowLimit?.issuer
      if (high !== ammAccount && low !== ammAccount) continue
      const counterparty = high === ammAccount ? low : high
      const currency = String(fields.Balance.currency).toUpperCase()
      const balance = Math.abs(Number(fields.Balance.value))
      if (!isXrpAsset(assetA) && currency === String(assetA.currency).toUpperCase() && counterparty === assetA.issuer) out.a = balance
      if (!isXrpAsset(assetB) && currency === String(assetB.currency).toUpperCase() && counterparty === assetB.issuer) out.b = balance
    }
  }
  return out
}

// Price of the base asset quoted in the quote asset: quote reserve / base reserve.
export function spotPrice(baseReserve, quoteReserve) {
  if (!(baseReserve > 0) || !(quoteReserve > 0)) return null
  return quoteReserve / baseReserve
}

// entries: account_tx results for the AMM account (newest first or any order).
// Returns points [{ t: unix seconds, price, base, quote }] oldest first. Missing reserves carry forward.
export function seriesFromAccountTx(entries, ammAccount, base, quote) {
  const rows = (entries || [])
    .map((entry) => ({ entry, ledger: Number(entry.ledger_index ?? entry.tx_json?.ledger_index ?? 0), date: entryTime(entry) }))
    .filter((row) => row.date != null)
    .sort((x, y) => x.ledger - y.ledger)
  const points = []
  let baseReserve = null
  let quoteReserve = null
  for (const row of rows) {
    const r = reservesAfterTx(row.entry, ammAccount, base, quote)
    if (!r) continue
    if (r.a != null) baseReserve = r.a
    if (r.b != null) quoteReserve = r.b
    const price = spotPrice(baseReserve, quoteReserve)
    if (price == null) continue
    points.push({ t: rippleToUnix(row.date), price, base: baseReserve, quote: quoteReserve, ledger: row.ledger })
  }
  return points
}

// Live reserves from amm_info, lined up to base and quote.
export function livePointFromAmmInfo(result, base, quote, nowUnix = Date.now() / 1000) {
  const amm = result?.amm
  if (!amm) return null
  const pick = (asset) => {
    for (const amount of [amm.amount, amm.amount2]) {
      if (isXrpAsset(asset) && typeof amount === "string") return Number(amount) / 1e6
      if (!isXrpAsset(asset) && sameIssue(amount, asset)) return Number(amount.value)
    }
    return null
  }
  const b = pick(base)
  const q = pick(quote)
  const price = spotPrice(b, q)
  return price == null ? null : { t: Math.floor(nowUnix), price, base: b, quote: q, live: true }
}

export function mergeSeries(...lists) {
  const all = lists.flat().filter((p) => p && Number.isFinite(p.t) && Number.isFinite(p.price) && p.price > 0)
  all.sort((x, y) => x.t - y.t || (x.live ? 1 : 0) - (y.live ? 1 : 0))
  const out = []
  for (const p of all) {
    const last = out[out.length - 1]
    if (last && last.t === p.t) out[out.length - 1] = p
    else out.push(p)
  }
  return out
}

export function timeframeById(id) {
  return TIMEFRAMES.find((tf) => tf.id === id) || TIMEFRAMES[4]
}

// Points inside the window. The last point before the window is kept as the starting price,
// moved to the window start, so a quiet period still shows the price it carried in.
export function filterTimeframe(series, id, nowUnix = Date.now() / 1000) {
  const tf = timeframeById(id)
  if (!tf.seconds) return [...series]
  const start = nowUnix - tf.seconds
  const inside = series.filter((p) => p.t >= start)
  const before = series.filter((p) => p.t < start).pop()
  if (before) return [{ ...before, t: start, carried: true }, ...inside]
  return inside
}

// Make a windowed series span the whole selected timeframe: start at the window start when the
// pair is older than the window, and hold the last price flat up to "now". Without this a quiet
// day collapses to a single instant and the axis repeats one time.
export function spanTimeframe(points, series, id, nowUnix = Date.now() / 1000) {
  const tf = timeframeById(id)
  if (!tf.seconds || !points.length) return [...points]
  const out = [...points]
  const start = nowUnix - tf.seconds
  const oldest = series && series.length ? series[0].t : out[0].t
  if (oldest < start && out[0].t > start) out.unshift({ ...out[0], t: start, carried: true })
  const last = out[out.length - 1]
  if (last.t < nowUnix - 1) out.push({ ...last, t: Math.floor(nowUnix), held: true })
  return out
}

export function periodChange(points) {
  if (!points || points.length < 2) return null
  const first = points[0].price
  const last = points[points.length - 1].price
  if (!(first > 0)) return null
  return ((last - first) / first) * 100
}

export function periodHighLow(points) {
  if (!points || !points.length) return { high: null, low: null }
  let high = points[0]
  let low = points[0]
  for (const p of points) {
    if (p.price > high.price) high = p
    if (p.price < low.price) low = p
  }
  return { high, low }
}

// Highest price across all available history. Ties keep the earliest date.
export function allTimeHigh(series) {
  if (!series || !series.length) return null
  let best = null
  for (const p of series) {
    if (!best || p.price > best.price) best = p
  }
  return best
}

export function fromAthPercent(current, ath) {
  if (!ath || !(ath.price > 0) || !(current > 0)) return null
  return ((current - ath.price) / ath.price) * 100
}

// Chart coordinates. Returns { x(t), y(price), min, max, t0, t1 }.
export function chartScale(points, width, height, pad = { l: 8, r: 8, t: 10, b: 10 }) {
  const prices = points.map((p) => p.price)
  let min = Math.min(...prices)
  let max = Math.max(...prices)
  if (!Number.isFinite(min) || !Number.isFinite(max)) { min = 0; max = 1 }
  if (min === max) { min = min * 0.98; max = max * 1.02 || 1 }
  const span = max - min
  min -= span * 0.06
  max += span * 0.06
  const t0 = points[0]?.t ?? 0
  const t1 = points[points.length - 1]?.t ?? t0 + 1
  const innerW = width - pad.l - pad.r
  const innerH = height - pad.t - pad.b
  return {
    min, max, t0, t1,
    x: (t) => pad.l + (t1 === t0 ? innerW / 2 : ((t - t0) / (t1 - t0)) * innerW),
    y: (price) => pad.t + innerH - ((price - min) / (max - min)) * innerH,
  }
}

export function linePath(points, scale) {
  return points.map((p, i) => (i ? "L" : "M") + scale.x(p.t).toFixed(2) + " " + scale.y(p.price).toFixed(2)).join(" ")
}

export function areaPath(points, scale, bottom) {
  if (!points.length) return ""
  const line = linePath(points, scale)
  return line + " L" + scale.x(points[points.length - 1].t).toFixed(2) + " " + bottom.toFixed(2) + " L" + scale.x(points[0].t).toFixed(2) + " " + bottom.toFixed(2) + " Z"
}

export function nearestPoint(points, t) {
  if (!points.length) return null
  let best = points[0]
  for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p
  return best
}

// Turn a price series into step points: the price stays flat until the next trade, where it jumps.
// The first point is the price right after the pool was created, so it starts at the left edge.
export function stepPoints(points) {
  if (!points || points.length < 2) return points ? [...points] : []
  const out = [points[0]]
  for (let i = 1; i < points.length; i += 1) {
    out.push({ ...points[i - 1], t: points[i].t, step: true })
    out.push(points[i])
  }
  return out
}
