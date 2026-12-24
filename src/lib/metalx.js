// Metal X AMM (proton.swaps) on XPR Network Mainnet: pool parsing, quotes, memo and swap action.
// Pure helpers (no DOM), so they are unit tested in Node.
//
// Verified on-chain Dec 23, 2026 against the live proton.swaps ABI and real swaps:
// - pools table row: { lt_symbol: "8,XPRUSDC", pool1: { quantity, contract }, pool2: {...},
//   fee: { exchange_fee }, active, amplifier }. The pool key used in memos is the LT symbol name.
// - A swap is a token transfer to proton.swaps with memo "<POOL>[,<POOL>...],<min_out>",
//   where min_out is an integer in the output token's smallest units (e.g. "XPRUSDC,100321229").
// - Fee: the protocol takes exchange_fee_for_protocol (globall, 10 = 0.10%) of the input, then the
//   pool's exchange_fee (20 = 0.20% on most pools) is charged on the rest inside the constant-product
//   curve. Single-hop total is 0.30% before staking discounts. On multi-hop routes the protocol
//   fee is taken from each hop's input, so intermediate outputs pay it too.
//   Accounts with large XPR stakes get fee discounts, so they receive slightly more than quoted.

export const METALX_CONTRACT = "proton.swaps"
export const METALX_FEE_ACCOUNT = "fee.swaps"
export const XPR_CHAIN_ID = "384da888112027f0321850a169f737c33e53b388aad48b5adace4bab97f437e0"
export const XPR_RPC_ENDPOINTS = [
  "https://rpc.api.mainnet.metalx.com",
  "https://proton.greymass.com",
  "https://proton.eosusa.io",
  "https://api.protonnz.com",
]
export const FEE_DENOMINATOR = 10000
export const DEFAULT_PROTOCOL_FEE = 10
export const DEFAULT_EXCHANGE_FEE = 20

/** Names shown for Metal X tokens. */
export const XPR_TOKEN_NAMES = {
  XPR: "XPR Network",
  XUSDC: "USD Coin (Metal X)",
  XUSDT: "Tether USD (Metal X)",
  XMD: "Metal Dollar",
  LOAN: "Loan Protocol",
  METAL: "Metal DAO",
  XBTC: "Bitcoin (Metal X)",
  XETH: "Ethereum (Metal X)",
  XMT: "Metal Token",
  SNIPS: "Snipverse",
  XDOGE: "Dogecoin (Metal X)",
  XLTC: "Litecoin (Metal X)",
  XADA: "Cardano (Metal X)",
  XEOS: "EOS (Metal X)",
  XBNB: "BNB (Metal X)",
  XSENSE: "Sense",
  XLUNR: "Lunar",
}

/** Parse "651190426.3973 XPR" into { text, units: bigint, precision, symbol }. */
export function parseAsset(quantity) {
  const match = /^\s*(-?\d+)(?:\.(\d+))?\s+([A-Z]{1,7})\s*$/.exec(String(quantity ?? ""))
  if (!match) return null
  const frac = match[2] || ""
  const precision = frac.length
  const negative = match[1].startsWith("-")
  const whole = match[1].replace("-", "")
  const units = BigInt(whole + frac) * (negative ? -1n : 1n)
  return { text: String(quantity).trim(), units, precision, symbol: match[3] }
}

/** Format integer units back to "1234.5678 SYM". */
export function formatUnits(units, precision, symbol = "") {
  let value = BigInt(units)
  const negative = value < 0n
  if (negative) value = -value
  const base = 10n ** BigInt(precision)
  const whole = value / base
  const frac = precision ? (value % base).toString().padStart(precision, "0") : ""
  const text = (negative ? "-" : "") + whole.toString() + (precision ? "." + frac : "")
  return symbol ? text + " " + symbol : text
}

/** Number for display math (spot prices). */
export function unitsToNumber(units, precision) {
  return Number(units) / 10 ** precision
}

/** Parse a user amount into integer units at the token precision. Returns null when invalid. */
export function parseAmountToUnits(input, precision) {
  const text = String(input ?? "").trim().replace(/,/g, "")
  if (!/^\d*\.?\d*$/.test(text) || !/\d/.test(text)) return null
  const [whole, frac = ""] = text.split(".")
  if (frac.length > precision) return null
  return BigInt((whole || "0") + frac.padEnd(precision, "0"))
}

/** Format an asset quantity for a transfer: exact precision, e.g. "10.0000 XPR". */
export function assetString(units, precision, symbol) {
  return formatUnits(units, precision, symbol)
}

function symbolName(lt) {
  const text = String(lt ?? "")
  return text.includes(",") ? text.split(",")[1] : text
}

/**
 * Turn raw pools table rows into pool objects. Each pool:
 * { id, active, amplifier, lpFee, a: { symbol, contract, units, precision }, b: {...} }
 */
export function parsePools(rows) {
  const pools = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const p1 = parseAsset(row?.pool1?.quantity)
    const p2 = parseAsset(row?.pool2?.quantity)
    const id = symbolName(row?.lt_symbol)
    if (!p1 || !p2 || !id) continue
    pools.push({
      id,
      active: row.active === undefined ? true : Boolean(Number(row.active)),
      amplifier: Number(row.amplifier || 0),
      lpFee: Number(row.fee?.exchange_fee ?? DEFAULT_EXCHANGE_FEE),
      a: { symbol: p1.symbol, contract: String(row.pool1.contract || ""), units: p1.units, precision: p1.precision },
      b: { symbol: p2.symbol, contract: String(row.pool2.contract || ""), units: p2.units, precision: p2.precision },
    })
  }
  return pools
}

/** Pools that can be swapped with the constant-product formula: active, not amplified, both reserves above zero. */
export function tradablePools(pools) {
  return (pools || []).filter((p) => p.active && !p.amplifier && p.a.units > 0n && p.b.units > 0n)
}

/** Unique tokens across pools, keyed by symbol, with contract and precision. */
export function tokensFromPools(pools) {
  const tokens = new Map()
  for (const pool of pools || []) {
    for (const side of [pool.a, pool.b]) {
      if (!tokens.has(side.symbol)) {
        tokens.set(side.symbol, { symbol: side.symbol, contract: side.contract, precision: side.precision, name: XPR_TOKEN_NAMES[side.symbol] || side.symbol })
      }
    }
  }
  return tokens
}

/** Tokens reachable from a symbol through tradable pools in up to three hops. */
export function reachableTokens(pools, symbol) {
  const live = tradablePools(pools)
  const seen = new Set([symbol])
  let frontier = [symbol]
  for (let depth = 0; depth < 3 && frontier.length; depth++) {
    const next = []
    for (const current of frontier) {
      for (const pool of live) {
        const other = pool.a.symbol === current ? pool.b.symbol : pool.b.symbol === current ? pool.a.symbol : null
        if (other && !seen.has(other)) { seen.add(other); next.push(other) }
      }
    }
    frontier = next
  }
  seen.delete(symbol)
  return [...seen]
}

function poolSide(pool, symbol) {
  if (pool.a.symbol === symbol) return { in: pool.a, out: pool.b }
  if (pool.b.symbol === symbol) return { in: pool.b, out: pool.a }
  return null
}

/** One hop: returns { out (units the trader receives from this pool), grossOut, protocolInFee }. */
export function quoteHop(pool, fromSymbol, amountIn, protocolFee = DEFAULT_PROTOCOL_FEE) {
  const side = poolSide(pool, fromSymbol)
  if (!side) throw new Error("Pool " + pool.id + " does not hold " + fromSymbol)
  const amount = BigInt(amountIn)
  const proto = BigInt(protocolFee)
  const lp = BigInt(pool.lpFee)
  const denom = BigInt(FEE_DENOMINATOR)
  const protocolInFee = (amount * proto) / denom
  const net = amount - protocolInFee
  const lpFee = (net * lp) / denom
  const curveIn = net - lpFee
  const grossOut = (side.out.units * curveIn) / (side.in.units + curveIn)
  return {
    pool: pool.id,
    from: side.in.symbol,
    to: side.out.symbol,
    amountIn: amount,
    out: grossOut,
    grossOut,
    protocolInFee,
    lpFee,
    reserveIn: side.in.units,
    reserveOut: side.out.units,
    inPrecision: side.in.precision,
    outPrecision: side.out.precision,
  }
}

/** Candidate routes up to three pools: direct, then via one or two intermediate tokens. */
export function findRoutes(pools, fromSymbol, toSymbol, maxHops = 3) {
  const live = tradablePools(pools)
  const routes = []
  const walk = (symbol, path, seen) => {
    for (const pool of live) {
      if (path.includes(pool)) continue
      const side = poolSide(pool, symbol)
      if (!side) continue
      const next = side.out.symbol
      if (next === toSymbol) { routes.push([...path, pool]); continue }
      if (path.length + 1 >= maxHops || seen.has(next) || next === fromSymbol) continue
      walk(next, [...path, pool], new Set([...seen, next]))
    }
  }
  if (fromSymbol !== toSymbol) walk(fromSymbol, [], new Set([fromSymbol]))
  return routes
}

/**
 * Best quote for amountIn (units of fromSymbol). Returns null when no route exists.
 * slippagePercent e.g. 1 = 1%.
 */
export function quoteMetalXSwap(pools, fromSymbol, toSymbol, amountIn, slippagePercent = 1, protocolFee = DEFAULT_PROTOCOL_FEE) {
  const amount = BigInt(amountIn)
  if (amount <= 0n || fromSymbol === toSymbol) return null
  let best = null
  for (const route of findRoutes(pools, fromSymbol, toSymbol)) {
    const hops = []
    let current = amount
    let symbol = fromSymbol
    for (const pool of route) {
      const hop = quoteHop(pool, symbol, current, protocolFee)
      hops.push(hop)
      current = hop.out
      symbol = hop.to
    }
    if (!best || current > best.amountOut) best = { route, hops, amountOut: current }
  }
  if (!best) return null
  const last = best.hops[best.hops.length - 1]
  const first = best.hops[0]
  const outPrecision = last.outPrecision
  const inPrecision = first.inPrecision
  const slipBps = BigInt(Math.round(Math.max(0, Number(slippagePercent) || 0) * 100))
  const minOut = (best.amountOut * (10000n - (slipBps > 10000n ? 10000n : slipBps))) / 10000n

  // Spot price along the route (reserves before the trade), in whole tokens.
  let spot = 1
  for (const hop of best.hops) spot *= unitsToNumber(hop.reserveOut, hop.outPrecision) / unitsToNumber(hop.reserveIn, hop.inPrecision)
  const inWhole = unitsToNumber(amount, inPrecision)
  const outWhole = unitsToNumber(best.amountOut, outPrecision)
  const execution = inWhole > 0 ? outWhole / inWhole : 0
  const priceImpact = spot > 0 ? Math.max(0, (1 - execution / spot) * 100) : 0
  const feePercent = best.route.reduce((sum, pool) => sum + (Number(protocolFee) + pool.lpFee) / 100, 0)

  return {
    from: fromSymbol,
    to: toSymbol,
    amountIn: amount,
    amountOut: best.amountOut,
    minOut,
    pools: best.route.map((pool) => pool.id),
    hops: best.hops,
    spotPrice: spot,
    executionPrice: execution,
    priceImpact,
    feePercent,
    slippagePercent: Number(slippagePercent) || 0,
    outPrecision,
    inPrecision,
  }
}

/** Memo for a Metal X swap: "XPRUSDC,100321229" or "XPRLOAN>XPRUSDC,123". */
export function buildSwapMemo(poolIds, minOut) {
  const ids = (Array.isArray(poolIds) ? poolIds : [poolIds]).map((id) => String(id || "").trim().toUpperCase())
  if (!ids.length || ids.some((id) => !/^[A-Z]{1,7}$/.test(id))) throw new Error("A Metal X swap memo needs valid pool names.")
  const min = BigInt(minOut)
  if (min < 0n) throw new Error("Minimum received cannot be negative.")
  return ids.join(">") + "," + min.toString()
}

/** Parse a swap memo back into pools and min_out. Returns null when it is not a swap memo. */
export function parseSwapMemo(memo) {
  const match = /^([A-Z]{1,7}(?:>[A-Z]{1,7})*),(\d+)$/.exec(String(memo ?? "").trim())
  if (!match) return null
  return { pools: match[1].split(">"), minOut: BigInt(match[2]) }
}

/** The token transfer action that performs a Metal X swap. */
export function buildSwapTransfer({ account, permission = "active", token, amountUnits, pools, minOut }) {
  if (!account) throw new Error("Connect WebAuth first.")
  if (!token?.contract || !token?.symbol) throw new Error("Unknown input token.")
  if (BigInt(amountUnits) <= 0n) throw new Error("Enter an amount greater than zero.")
  return {
    account: token.contract,
    name: "transfer",
    authorization: [{ actor: account, permission }],
    data: {
      from: account,
      to: METALX_CONTRACT,
      quantity: assetString(amountUnits, token.precision, token.symbol),
      memo: buildSwapMemo(pools, minOut),
    },
  }
}

/** Spot price of side b per side a, and the fee percent, for the pools view. */
export function poolSummary(pool, protocolFee = DEFAULT_PROTOCOL_FEE) {
  const a = unitsToNumber(pool.a.units, pool.a.precision)
  const b = unitsToNumber(pool.b.units, pool.b.precision)
  return {
    id: pool.id,
    pair: pool.a.symbol + " / " + pool.b.symbol,
    reserveA: a,
    reserveB: b,
    priceBperA: a > 0 ? b / a : 0,
    priceAperB: b > 0 ? a / b : 0,
    feePercent: (Number(protocolFee) + pool.lpFee) / 100,
    active: pool.active,
    amplifier: pool.amplifier,
  }
}

async function rpcPost(path, body, endpoints, fetchImpl) {
  let lastError = null
  for (const endpoint of endpoints) {
    try {
      const response = await fetchImpl(endpoint + path, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(body),
      })
      if (!response.ok) throw new Error("RPC " + response.status)
      return await response.json()
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error("No XPR Network RPC answered.")
}

/** Read every proton.swaps pool from Mainnet. */
export async function fetchMetalXPools(options = {}) {
  const endpoints = options.endpoints || XPR_RPC_ENDPOINTS
  const fetchImpl = options.fetch || fetch
  const data = await rpcPost("/v1/chain/get_table_rows", {
    code: METALX_CONTRACT, scope: METALX_CONTRACT, table: "pools", limit: 200, json: true,
  }, endpoints, fetchImpl)
  return parsePools(data.rows)
}

/** Read the protocol fee share from the globall table. */
export async function fetchProtocolFee(options = {}) {
  const endpoints = options.endpoints || XPR_RPC_ENDPOINTS
  const fetchImpl = options.fetch || fetch
  try {
    const data = await rpcPost("/v1/chain/get_table_rows", {
      code: METALX_CONTRACT, scope: METALX_CONTRACT, table: "globall", json: true,
    }, endpoints, fetchImpl)
    const value = Number(data.rows?.[0]?.exchange_fee_for_protocol)
    return Number.isFinite(value) ? value : DEFAULT_PROTOCOL_FEE
  } catch {
    return DEFAULT_PROTOCOL_FEE
  }
}

/** Balances of an XPR account for the given tokens: [{ symbol, contract, quantity, units }]. */
export async function fetchXprBalances(account, tokens, options = {}) {
  const endpoints = options.endpoints || XPR_RPC_ENDPOINTS
  const fetchImpl = options.fetch || fetch
  const list = [...tokens]
  return Promise.all(list.map(async (token) => {
    try {
      const data = await rpcPost("/v1/chain/get_currency_balance", { code: token.contract, account, symbol: token.symbol }, endpoints, fetchImpl)
      const parsed = Array.isArray(data) && data.length ? parseAsset(data[0]) : null
      return { symbol: token.symbol, contract: token.contract, precision: token.precision, quantity: parsed ? formatUnits(parsed.units, parsed.precision) : formatUnits(0n, token.precision), units: parsed ? parsed.units : 0n }
    } catch {
      return { symbol: token.symbol, contract: token.contract, precision: token.precision, quantity: null, units: 0n }
    }
  }))
}
