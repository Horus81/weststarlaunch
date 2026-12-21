// Quote math for the swap page: amounts, AMM constant-product swaps, order book walks,
// routed swaps, slippage, and price impact. Pure functions, no network.

export const DROPS = 1e6

export function isXrp(asset) {
  return !asset || asset.currency === "XRP" || asset.native === true
}

export function assetKey(asset) {
  return isXrp(asset) ? "XRP" : String(asset.currency).toUpperCase() + "." + asset.issuer
}

export function sameAsset(a, b) {
  return assetKey(a) === assetKey(b)
}

/** Ledger amount (drops string or issued object) -> number in whole units. */
export function amountToNumber(amount) {
  if (typeof amount === "string") return Number(amount) / DROPS
  return Number(amount?.value)
}

/** Number in whole units -> ledger amount. XRP is rounded to whole drops. */
export function numberToAmount(asset, value) {
  if (isXrp(asset)) return String(Math.max(0, Math.round(value * DROPS)))
  return { currency: asset.currency, issuer: asset.issuer, value: toIssuedString(value) }
}

export function toIssuedString(value) {
  if (!Number.isFinite(value) || value <= 0) return "0"
  let text = value.toPrecision(15)
  if (text.includes("e")) text = value.toFixed(15)
  if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "")
  return text
}

export function parseAmountInput(text) {
  const clean = String(text ?? "").replace(/,/g, "").trim()
  if (!clean) return { ok: false, empty: true }
  if (!/^\d*\.?\d*$/.test(clean) || clean === ".") return { ok: false, error: "Use digits and a decimal point only." }
  const value = Number(clean)
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: "Enter an amount greater than zero." }
  return { ok: true, value }
}

// ---- AMM -------------------------------------------------------------------------------------

/** Fee in ledger units (1000 = 1%) -> fraction kept after the fee. */
export function ammFeeFraction(tradingFee) {
  const fee = Number(tradingFee) || 0
  return 1 - fee / 100000
}

/** Exact input swap through a constant-product pool. */
export function ammOut(reserveIn, reserveOut, amountIn, tradingFee = 0) {
  if (!(reserveIn > 0) || !(reserveOut > 0) || !(amountIn > 0)) return 0
  const inWithFee = amountIn * ammFeeFraction(tradingFee)
  return (reserveOut * inWithFee) / (reserveIn + inWithFee)
}

/** Input needed to get an exact output. Returns Infinity if the output is at or above the reserve. */
export function ammIn(reserveIn, reserveOut, amountOut, tradingFee = 0) {
  if (!(reserveIn > 0) || !(reserveOut > 0) || !(amountOut > 0)) return 0
  if (amountOut >= reserveOut) return Infinity
  return (reserveIn * amountOut) / ((reserveOut - amountOut) * ammFeeFraction(tradingFee))
}

export function ammSpot(reserveIn, reserveOut) {
  return reserveIn > 0 ? reserveOut / reserveIn : 0
}

// ---- Order book ------------------------------------------------------------------------------
// A level is { in: amount of the input asset the offer takes, out: amount of the output asset it gives }.

/** Offers from book_offers for someone selling assetIn to buy assetOut -> levels. */
export function offersToLevels(offers, assetIn, assetOut) {
  const levels = []
  for (const offer of offers || []) {
    const pays = offer.taker_pays ?? offer.TakerPays
    const gets = offer.taker_gets ?? offer.TakerGets
    if (pays === undefined || gets === undefined) continue
    if (!matchesAsset(pays, assetIn) || !matchesAsset(gets, assetOut)) continue
    let input = amountToNumber(pays)
    let output = amountToNumber(gets)
    // A partly filled offer only has its remaining amounts in taker_pays/taker_gets already.
    if (offer.taker_gets_funded !== undefined) output = amountToNumber(offer.taker_gets_funded)
    if (offer.taker_pays_funded !== undefined) input = amountToNumber(offer.taker_pays_funded)
    if (offer.owner_funds !== undefined && !isXrp(assetOut)) {
      const funds = Number(offer.owner_funds)
      if (Number.isFinite(funds) && funds < output) {
        if (output > 0) input = input * (funds / output)
        output = funds
      }
    }
    if (input > 0 && output > 0) levels.push({ in: input, out: output })
  }
  return levels
}

function matchesAsset(amount, asset) {
  if (isXrp(asset)) return typeof amount === "string"
  if (typeof amount === "string") return false
  return String(amount.currency).toUpperCase() === String(asset.currency).toUpperCase() && amount.issuer === asset.issuer
}

/** Walk the book with an exact input. Returns { out, used, filled }. */
export function bookOut(levels, amountIn) {
  let left = amountIn
  let out = 0
  for (const level of levels) {
    if (left <= 0) break
    if (level.in <= left) {
      out += level.out
      left -= level.in
    } else {
      out += level.out * (left / level.in)
      left = 0
    }
  }
  return { out, used: amountIn - left, filled: left <= amountIn * 1e-12 }
}

export function bookSpot(levels) {
  if (!levels.length) return 0
  return levels[0].out / levels[0].in
}

// ---- One pool or one book as a "venue" with out(x) and in(y) ------------------------------------

export function ammVenue(reserveIn, reserveOut, fee) {
  return {
    kind: "AMM",
    out: (x) => ammOut(reserveIn, reserveOut, x, fee),
    in: (y) => ammIn(reserveIn, reserveOut, y, fee),
    spot: () => ammSpot(reserveIn, reserveOut),
    maxOut: reserveOut,
  }
}

export function bookVenue(levels) {
  return {
    kind: "Order Book",
    out: (x) => bookOut(levels, x).out,
    in: (y) => bookIn(levels, y),
    spot: () => bookSpot(levels),
    maxOut: levels.reduce((sum, level) => sum + level.out, 0),
  }
}

function bookIn(levels, amountOut) {
  let left = amountOut
  let input = 0
  for (const level of levels) {
    if (left <= 0) break
    if (level.out <= left) {
      input += level.in
      left -= level.out
    } else {
      input += level.in * (left / level.out)
      left = 0
    }
  }
  return left > amountOut * 1e-12 ? Infinity : input
}

/**
 * Best split of an exact input across venues on the same pair.
 * Marginal output falls as more goes to a venue, so giving each small slice to the venue
 * with the best marginal output finds a near-best split.
 */
export function bestSplit(venues, amountIn, slices = 200) {
  const active = venues.filter(Boolean)
  if (!active.length || !(amountIn > 0)) return { out: 0, parts: [] }
  if (active.length === 1) return { out: active[0].out(amountIn), parts: [{ venue: active[0], amountIn, out: active[0].out(amountIn) }] }
  const step = amountIn / slices
  const alloc = active.map(() => 0)
  for (let i = 0; i < slices; i += 1) {
    let best = 0
    let bestGain = -Infinity
    active.forEach((venue, index) => {
      const gain = venue.out(alloc[index] + step) - venue.out(alloc[index])
      if (gain > bestGain) {
        bestGain = gain
        best = index
      }
    })
    alloc[best] += step
  }
  const parts = active.map((venue, index) => ({ venue, amountIn: alloc[index], out: venue.out(alloc[index]) })).filter((part) => part.amountIn > 0)
  return { out: parts.reduce((sum, part) => sum + part.out, 0), parts }
}

// ---- Slippage and impact -----------------------------------------------------------------------

export function minReceived(estimatedOut, slippagePercent) {
  const slip = Number(slippagePercent)
  if (!(estimatedOut > 0)) return 0
  if (!Number.isFinite(slip) || slip < 0 || slip >= 100) throw new Error("Slippage must be between 0 and 100 percent.")
  return estimatedOut * (1 - slip / 100)
}

export function parseSlippage(text) {
  const clean = String(text ?? "").replace("%", "").trim()
  if (!/^\d*\.?\d+$/.test(clean)) return { ok: false, error: "Enter a slippage as a number, such as 0.8." }
  const value = Number(clean)
  if (!(value >= 0.01) || value > 50) return { ok: false, error: "Slippage must be between 0.01% and 50%." }
  return { ok: true, value }
}

/** Price impact in percent: how far the effective rate is below the rate for a tiny trade. */
export function priceImpactPercent(amountIn, amountOut, spotRate) {
  if (!(amountIn > 0) || !(amountOut > 0) || !(spotRate > 0)) return null
  const effective = amountOut / amountIn
  return Math.max(0, (1 - effective / spotRate) * 100)
}

export function formatAmount(value, maxDigits = 6) {
  if (!Number.isFinite(value)) return "–"
  if (value === 0) return "0"
  const abs = Math.abs(value)
  if (abs >= 1e9) return value.toLocaleString("en-US", { maximumFractionDigits: 0 })
  if (abs >= 1) return value.toLocaleString("en-US", { maximumFractionDigits: Math.min(maxDigits, 6) })
  if (abs >= 1e-6) return value.toLocaleString("en-US", { maximumFractionDigits: 8 })
  // Very small values (for example 1 McCoyCoin in XRP) stay in plain decimals, never 3.1e-9.
  const decimals = Math.min(18, -Math.floor(Math.log10(abs)) + 4)
  return value.toFixed(decimals).replace(/0+$/, "").replace(/\.$/, "")
}

export function formatPercent(value) {
  if (value == null || !Number.isFinite(value)) return "–"
  if (value > 0 && value < 0.01) return "<0.01%"
  return value.toFixed(2) + "%"
}
