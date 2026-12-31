// Builds live swap quotes from AMM pools and order books on XRPL Mainnet.
import { BRIDGE_TOKEN_IDS, SWAP_TOKENS } from "../../content/swap.js"
import { xrplRequest as rawXrplRequest } from "./swap-net.js"

// XRPL public servers rate-limit bursts (tooBusy / slowDown). One quote used to fire 20+ requests,
// so identical reads are shared for a few seconds and only a few requests run at once.
const CACHE_MS = 8000
const MAX_PARALLEL = 3
const cache = new Map()
let active = 0
const queue = []

function acquire() {
  if (active < MAX_PARALLEL) { active += 1; return Promise.resolve() }
  return new Promise((resolve) => queue.push(resolve))
}

function release() {
  const next = queue.shift()
  if (next) next() // Hand this slot directly to the next waiting request.
  else active -= 1
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function xrplRequest(command, params) {
  let cacheParams = params
  if (command === "amm_info" && params.asset && params.asset2) {
    const pair = [params.asset, params.asset2]
    const ids = pair.map((asset) => String(asset.currency || "") + ":" + String(asset.issuer || ""))
    if (ids[0] > ids[1]) cacheParams = { ...params, asset: pair[1], asset2: pair[0] }
  }
  const key = command + " " + JSON.stringify(cacheParams)
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise
  const promise = (async () => {
    await acquire()
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          return await rawXrplRequest(command, params)
        } catch (error) {
          if (attempt === 2) throw error
          await sleep(600 * (attempt + 1))
        }
      }
    } finally {
      release()
    }
  })()
  cache.set(key, { at: Date.now(), promise })
  promise.catch(() => cache.delete(key))
  if (cache.size > 200) for (const [k, v] of cache) if (Date.now() - v.at > CACHE_MS) cache.delete(k)
  return promise
}

export function clearQuoteCache() {
  cache.clear()
}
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
function staleQuote() {
  const error = new Error("A newer quote replaced this one.")
  error.code = "STALE_QUOTE"
  return error
}

export async function quoteSwap({ from, to, amountIn, bridges = null, isStale = () => false }) {
  if (sameAsset(from, to)) return { ok: false, reason: "same", message: "Pick two different tokens." }
  const candidates = []
  const direct = await readPair(from, to)
  if (isStale()) throw staleQuote()
  const directBest = directQuote(direct, amountIn)
  if (directBest) candidates.push({ ...directBest, route: [from, to], hops: [{ from, to, source: directBest.source }] })

  const bridgeList = bridges || BRIDGE_TOKEN_IDS.map((id) => SWAP_TOKENS.find((token) => token.id === id)).filter(Boolean)
  const bridgeCandidates = await Promise.all(bridgeList.map(async (mid) => {
    if (sameAsset(mid, from) || sameAsset(mid, to)) return null
    if (isStale()) throw staleQuote()
    const first = await readPair(from, mid)
    const firstBest = directQuote(first, amountIn)
    if (!firstBest) return null
    if (isStale()) throw staleQuote()
    const second = await readPair(mid, to)
    const secondBest = directQuote(second, firstBest.out)
    if (!secondBest) return null
    const spot = spotOf(first) * spotOf(second)
    return {
      out: secondBest.out,
      source: firstBest.source + " → " + secondBest.source,
      spot,
      route: [from, mid, to],
      hops: [{ from, to: mid, source: firstBest.source }, { from: mid, to: secondBest.source }],
    }
  }))
  if (isStale()) throw staleQuote()
  for (const candidate of bridgeCandidates) if (candidate) candidates.push(candidate)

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
