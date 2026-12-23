// Live Pools board and My AMM Pools scanner for the Pools tab on swap.html.
import { decodeCurrencyCode } from "./currency.js"
import { tradingFeeToPercent } from "./swap-pools.js"

export const LP_CURRENCY_RE = /^03[0-9A-F]{38}$/i

export function isLpTokenLine(line) {
  if (!line) return false
  const balance = Number(line.balance)
  return LP_CURRENCY_RE.test(String(line.currency || "")) && Number.isFinite(balance) && balance > 0
}

export function lpLinesFromAccountLines(lines) {
  return (lines || []).filter(isLpTokenLine)
}

function shortIssuer(issuer) {
  return issuer ? issuer.slice(0, 5) + "…" + issuer.slice(-4) : ""
}

// Turn one ledger asset (amm.amount / amm.amount2) into a token descriptor with logo/symbol when known.
export function resolveAsset(amount, knownTokens = []) {
  if (typeof amount === "string" || (amount && amount.currency === "XRP" && !amount.issuer)) {
    const xrp = knownTokens.find((t) => t.native || t.currency === "XRP")
    return { ...(xrp || {}), id: xrp?.id || "xrp", symbol: "XRP", currency: "XRP", issuer: "", native: true, known: true, value: Number(amount?.value ?? amount) / 1e6 }
  }
  const currency = String(amount?.currency || "")
  const issuer = String(amount?.issuer || "")
  const known = knownTokens.find((t) => !t.native && t.issuer === issuer && String(t.currency).toUpperCase() === currency.toUpperCase())
  if (known) return { ...known, native: false, known: true, value: Number(amount.value) }
  const decoded = decodeCurrencyCode(currency) || currency
  return {
    id: "custom",
    symbol: decoded,
    name: decoded + " (" + shortIssuer(issuer) + ")",
    currency: currency.toUpperCase(),
    issuer,
    input: decoded,
    native: false,
    ready: true,
    known: false,
    accent: "#d6def5",
    glyph: "?",
    value: Number(amount?.value),
    shortIssuer: shortIssuer(issuer),
  }
}

export function assetLabel(token) {
  if (!token) return ""
  return token.known === false && token.shortIssuer ? token.symbol + " (" + token.shortIssuer + ")" : token.symbol
}

export function pairLabel(a, b) {
  return assetLabel(a) + " / " + assetLabel(b)
}

// Put XRP first in a pair so labels read "XRP / WSTAR".
function orderPair(a, b) {
  if (b.native && !a.native) return [b, a]
  return [a, b]
}

export function isXrpWstar(row) {
  return [row.a, row.b].some((t) => t.native) && [row.a, row.b].some((t) => t.id === "wstar")
}

export function xrpLiquidity(row) {
  if (row.a.native) return row.reserveA
  if (row.b.native) return row.reserveB
  return -1
}

// XRP / WSTAR first, then pools with XRP by XRP reserve (largest first), then token-token pools.
export function sortLivePools(rows) {
  return [...rows].sort((x, y) => {
    const fx = isXrpWstar(x) ? 1 : 0
    const fy = isXrpWstar(y) ? 1 : 0
    if (fx !== fy) return fy - fx
    const lx = xrpLiquidity(x)
    const ly = xrpLiquidity(y)
    if (lx !== ly) return ly - lx
    return pairLabel(x.a, x.b).localeCompare(pairLabel(y.a, y.b))
  })
}

// Read an amm_info reply into a pool row. Returns null when the pool does not exist or the reply failed.
export function poolRowFromAmmInfo(result, knownTokens = []) {
  const amm = result?.amm
  if (!amm || !amm.amount || !amm.amount2) return null
  let a = resolveAsset(amm.amount, knownTokens)
  let b = resolveAsset(amm.amount2, knownTokens)
  ;[a, b] = orderPair(a, b)
  const reserveA = a.value
  const reserveB = b.value
  const lp = amm.lp_token || {}
  return {
    account: amm.account,
    a,
    b,
    reserveA,
    reserveB,
    priceBinA: reserveA > 0 ? reserveB / reserveA : null,
    priceAinB: reserveB > 0 ? reserveA / reserveB : null,
    tradingFee: Number(amm.trading_fee || 0),
    feePercent: tradingFeeToPercent(Number(amm.trading_fee || 0)),
    lpCurrency: lp.currency || "",
    lpSupply: Number(lp.value || 0),
    label: pairLabel(a, b),
  }
}

// Build a My AMM Pools row from the wallet's LP line and the pool's amm_info reply.
export function myPoolRow(line, ammResult, knownTokens = []) {
  const pool = poolRowFromAmmInfo(ammResult, knownTokens)
  if (!pool) return null
  const lpBalance = Math.max(0, Number(line?.balance) || 0)
  const share = pool.lpSupply > 0 ? Math.min(1, lpBalance / pool.lpSupply) : 0
  return {
    ...pool,
    lpBalance,
    share,
    sharePercent: share * 100,
    amountA: share * pool.reserveA,
    amountB: share * pool.reserveB,
  }
}

export function sortMyPools(rows) {
  return [...rows].sort((x, y) => {
    const fx = isXrpWstar(x) ? 1 : 0
    const fy = isXrpWstar(y) ? 1 : 0
    if (fx !== fy) return fy - fx
    return (y.share * (xrpLiquidity(y) > 0 ? xrpLiquidity(y) : 0)) - (x.share * (xrpLiquidity(x) > 0 ? xrpLiquidity(x) : 0))
  })
}

// Compact reserve text: 772.06 XRP, 4.56M WSTAR, 1.23B RCH.
export function compactAmount(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return "–"
  const abs = Math.abs(n)
  const trim = (x) => x.toFixed(2).replace(/\.?0+$/, "")
  if (abs >= 1e9) return trim(n / 1e9) + "B"
  if (abs >= 1e6) return trim(n / 1e6) + "M"
  if (abs >= 1e4) return n.toLocaleString("en-US", { maximumFractionDigits: 0 })
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 2 })
  if (abs === 0) return "0"
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 })
}

export function formatSharePercent(percent) {
  const n = Number(percent)
  if (!Number.isFinite(n)) return "–"
  if (n > 0 && n < 0.01) return "<0.01%"
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%"
}
