// Builds live swap quotes from AMM pools and order books on XRPL Mainnet.
import { BRIDGE_TOKEN_IDS, SWAP_TOKENS } from "../../content/swap.js"
import { xrplRequest } from "./swap-net.js"
import {
  ammVenue, assetKey, bestSplit, bookVenue, isXrp, minReceived, offersToLevels, priceImpactPercent, sameAsset,
} from "./swap-math.js"

const spec = (asset) => (isXrp(asset) ? { currency: "XRP" } : { currency: asset.currency, issuer: asset.issuer })

export async function readAmm(a, b) {
  const result = await xrplRequest("amm_info", { asset: spec(a), asset2: spec(b), ledger_index: "validated" })
  if (!result.amm) return null
  const { amount, amount2, trading_fee: fee } = result.amm
  const first = typeof amount === "string" ? { currency: "XRP" } : { currency: amount.currency, issuer: amount.issuer }
  const aIsFirst = sameAsset(first, a)
  const reserveA = Number(aIsFirst ? (typeof amount === "string" ? Number(amount) / 1e6 : amount.value) : (typeof amount2 === "string" ? Number(amount2) / 1e6 : amount2.value))
  const reserveB = Number(aIsFirst ? (typeof amount2 === "string" ? Number(amount2) / 1e6 : amount2.value) : (typeof amount === "string" ? Number(amount) / 1e6 : amount.value))
  return { account: result.amm.account, reserveA, reserveB, fee: Number(fee) || 0, frozen: Boolean(result.amm.asset_frozen || result.amm.asset2_frozen) }
}

export async function readBook(assetIn, assetOut) {
  // Offers where the taker pays assetIn and gets assetOut.
  const offers = []
  let marker
  for (let page = 0; page < 3; page += 1) {
    const params = { taker_pays: spec(assetIn), taker_gets: spec(assetOut), ledger_index: "validated", limit: 400 }
    if (marker) params.marker = marker
    const result = await xrplRequest("book_offers", params)
    offers.push(...(result.offers || []))
    marker = result.marker
    if (!marker) break
  }
  return offersToLevels(offers, assetIn, assetOut)
}

/** Everything needed to price one pair in one direction. */
export async function readPair(assetIn, assetOut) {
  const [amm, levels] = await Promise.all([
    readAmm(assetIn, assetOut).catch((error) => { throw error }),
    readBook(assetIn, assetOut),
  ])
  const venues = []
  if (amm && !amm.frozen && amm.reserveA > 0 && amm.reserveB > 0) venues.push(ammVenue(amm.reserveA, amm.reserveB, amm.fee))
  if (levels.length) venues.push(bookVenue(levels))
  return { assetIn, assetOut, amm, levels, venues }
}

function venuesLabel(parts) {
  const kinds = [...new Set(parts.map((part) => part.venue.kind))]
  return kinds.join(" + ")
}

function spotOf(pair) {
  const spots = pair.venues.map((venue) => venue.spot()).filter((value) => value > 0)
  return spots.length ? Math.max(...spots) : 0
}

function directQuote(pair, amountIn) {
  if (!pair.venues.length) return null
  const split = bestSplit(pair.venues, amountIn)
  if (!(split.out > 0)) return null
  return { out: split.out, source: venuesLabel(split.parts), parts: split.parts, spot: spotOf(pair) }
}

/**
 * Quote an exact-input swap. Looks at the direct pair (AMM and order book, split for the best result)
 * and at two-step routes through XRP, RLUSD or USDC, and returns the best.
 */
export async function quoteSwap({ from, to, amountIn, bridges = null }) {
  if (sameAsset(from, to)) return { ok: false, reason: "same", message: "Pick two different tokens." }
  const candidates = []
  const direct = await readPair(from, to)
  const directBest = directQuote(direct, amountIn)
  if (directBest) candidates.push({ ...directBest, route: [from, to], hops: [{ from, to, source: directBest.source }] })

  const bridgeList = bridges || BRIDGE_TOKEN_IDS.map((id) => SWAP_TOKENS.find((token) => token.id === id)).filter(Boolean)
  for (const mid of bridgeList) {
    if (sameAsset(mid, from) || sameAsset(mid, to)) continue
    const first = await readPair(from, mid)
    const firstBest = directQuote(first, amountIn)
    if (!firstBest) continue
    const second = await readPair(mid, to)
    const secondBest = directQuote(second, firstBest.out)
    if (!secondBest) continue
    const spot = spotOf(first) * spotOf(second)
    candidates.push({
      out: secondBest.out,
      source: firstBest.source + " → " + secondBest.source,
      spot,
      route: [from, mid, to],
      hops: [{ from, to: mid, source: firstBest.source }, { from: mid, to, source: secondBest.source }],
    })
  }

  const checked = { directAmm: Boolean(direct.amm), directBookLevels: direct.levels.length }
  if (!candidates.length) {
    return {
      ok: false,
      reason: "no-liquidity",
      message: "There is no live liquidity on the XRP Ledger right now for this pair, directly or through XRP, RLUSD or USDC.",
      checked,
    }
  }
  candidates.sort((a, b) => b.out - a.out)
  const best = candidates[0]
  return {
    ok: true,
    from,
    to,
    amountIn,
    amountOut: best.out,
    rate: best.out / amountIn,
    source: best.source,
    route: best.route,
    hops: best.hops,
    priceImpact: priceImpactPercent(amountIn, best.out, best.spot),
    alternatives: candidates.slice(1).map((item) => ({ out: item.out, route: item.route, source: item.source })),
    checked,
    at: new Date(),
  }
}

export function minimumFor(quote, slippagePercent) {
  return quote?.ok ? minReceived(quote.amountOut, slippagePercent) : 0
}

export { assetKey }
