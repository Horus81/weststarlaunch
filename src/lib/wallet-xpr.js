// XPR Network mode for the West Star Wallet page.
// Pure helpers (account-name checks, balance parsing, pricing, LP positions, activity summaries,
// chart series) plus read-only fetchers against public XPR Network Mainnet endpoints:
// - chain RPC (same endpoint list as the Metal X swap tab): get_account, tables votersxpr / delxpr /
//   refundsxpr (staked XPR), eosio.proton usersinfo (profile + on-chain KYC), proton.swaps accounts
//   (LP tokens in the wallet), yield.farms rewards (LP tokens staked in Metal X farms),
//   token.proton tokens (the on-chain token registry: names, websites, icons).
// - XPR Light API: every token balance of an account.
// - Hyperion history: recent account actions, and proton.swaps pool table deltas (price history).
// Only live public data is used; nothing is estimated without an on-chain pool.

import {
  METALX_CONTRACT, XPR_RPC_ENDPOINTS, XPR_TOKEN_NAMES, fetchMetalXPools, formatUnits, parseAsset, unitsToNumber,
} from "./metalx.js"
import { TOKEN_VERIFICATION_BADGES, VERIFIED_STATUS_LABELS, VERIFIED_WALLETS } from "../../content/kyc.js"
import { linkLabel, safeHttpsUrl } from "./wallet-links.js"
import { liveVerifiedEntry } from "./kyc-gate.js"
import { safeLogoUrl } from "./wallet-logos.js"
import { mergeSeries } from "./price-chart.js"

export const XPR_LIGHT_API_ENDPOINTS = [
  "https://proton.light-api.net/api/balances/proton/",
  "https://lightapi.eosamsterdam.net/api/balances/proton/",
]
export const XPR_HYPERION_ENDPOINTS = [
  "https://proton.eosusa.io",
  "https://proton-api.eosiomadrid.io",
  "https://proton.eu.eosamsterdam.net",
]
export const XPR_EXPLORER = "https://explorer.xprnetwork.org"
export const LP_CONTRACT = METALX_CONTRACT
export const FARM_CONTRACT = "yield.farms"

export function xprExplorerAccountUrl(account) {
  return XPR_EXPLORER + "/account/" + encodeURIComponent(account)
}
export function xprExplorerTxUrl(id) {
  return id ? XPR_EXPLORER + "/transaction/" + encodeURIComponent(id) : ""
}

// ---- account names ------------------------------------------------------------------------------

const XPR_NAME = /^[a-z1-5.]{1,12}$/

export function isValidXprAccountName(name) {
  const text = String(name ?? "")
  if (!XPR_NAME.test(text)) return false
  if (text.startsWith(".") || text.endsWith(".")) return false
  return true
}

// Looks like a private key, seed, or recovery phrase rather than an account name.
export function looksLikeXprSecret(raw) {
  const text = String(raw ?? "").trim()
  if (!text) return false
  const compact = text.replace(/\s+/g, "")
  if (/^PVT_/i.test(compact)) return true
  if (/^5[HJK][1-9A-HJ-NP-Za-km-z]{40,}$/.test(compact)) return true
  if (/^s[1-9A-HJ-NP-Za-km-z]{20,}$/.test(compact)) return true
  if (/^s[A-Za-z0-9]{24,}$/.test(compact)) return true
  if (/^\d{6}(\s+\d{6}){7}$/.test(text)) return true
  if (text.split(/\s+/).length >= 6) return true
  return false
}

/** Parse "@christopherw" or "christopherw". Returns { ok, account } or { ok: false, error, rejectedSecret }. */
export function parseXprAccountInput(raw) {
  const text = String(raw ?? "").trim()
  if (!text) return { ok: false, empty: true, error: "Enter an XPR Network account name, like @christopherw." }
  if (looksLikeXprSecret(text)) {
    return { ok: false, rejectedSecret: true, error: "That looks like a private key or recovery phrase. It was cleared. Never paste your private key or recovery words anywhere." }
  }
  const name = (text.startsWith("@") ? text.slice(1) : text).trim().toLowerCase()
  if (isValidXprAccountName(name)) return { ok: true, account: name }
  if (/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(text)) {
    return { ok: false, error: "That looks like an XRP Ledger address. Switch to XRPL above to view it." }
  }
  return { ok: false, error: "That is not a valid XPR Network account. Use 1–12 characters: lowercase letters a–z, digits 1–5 and dots (for example @christopherw)." }
}

/** Which chain the wallet page should open on, from the URL query. */
export function chainFromSearch(search) {
  const params = new URLSearchParams(String(search || "").replace(/^\?/, ""))
  const chain = String(params.get("chain") || "").toLowerCase()
  if (chain === "xpr" || chain === "xprnetwork" || chain === "xpr-network") return "xpr"
  if (chain === "xrpl") return "xrpl"
  if (!chain && params.get("account") && !params.get("address")) return "xpr"
  return "xrpl"
}

// ---- assets -------------------------------------------------------------------------------------

export function tokenKey(contract, symbol) {
  return String(contract || "") + ":" + String(symbol || "").toUpperCase()
}

/** Parse a Light API balance entry { contract, currency, amount, decimals }. */
export function parseLightBalance(entry) {
  if (!entry || !entry.currency || !entry.contract) return null
  const precision = Number(entry.decimals)
  const amount = Number(entry.amount)
  if (!Number.isFinite(precision) || !Number.isFinite(amount)) return null
  return {
    contract: String(entry.contract),
    symbol: String(entry.currency).toUpperCase(),
    precision,
    amount,
    amountText: String(entry.amount),
  }
}

export function parseLightBalances(payload) {
  const list = Array.isArray(payload?.balances) ? payload.balances : []
  return list.map(parseLightBalance).filter(Boolean)
}

/** Parse "1.0000 XPR" rows from a token accounts table. */
export function parseBalanceRows(rows, contract) {
  const out = []
  for (const row of Array.isArray(rows) ? rows : []) {
    const asset = parseAsset(row?.balance)
    if (!asset) continue
    out.push({ contract, symbol: asset.symbol, precision: asset.precision, amount: unitsToNumber(asset.units, asset.precision), amountText: formatUnits(asset.units, asset.precision), units: asset.units })
  }
  return out
}

export function isLpBalance(balance) {
  return balance?.contract === LP_CONTRACT
}

// ---- staking and resources ------------------------------------------------------------------------

/** votersxpr.staked is in XPR units of 1/10000. */
export function stakedFromVoterRow(row) {
  if (!row || row.staked == null) return 0
  const n = Number(row.staked)
  return Number.isFinite(n) ? n / 10000 : 0
}

export function sumDelxpr(rows) {
  let total = 0
  for (const row of Array.isArray(rows) ? rows : []) {
    const asset = parseAsset(row?.quantity)
    if (asset) total += unitsToNumber(asset.units, asset.precision)
  }
  return total
}

export function refundFromRows(rows) {
  let total = 0
  let availableAt = ""
  for (const row of Array.isArray(rows) ? rows : []) {
    const asset = parseAsset(row?.quantity)
    if (asset) total += unitsToNumber(asset.units, asset.precision)
    if (row?.request_time && (!availableAt || row.request_time < availableAt)) availableAt = row.request_time
  }
  return { total, requestTime: availableAt }
}

export function resourcesFromAccount(info) {
  const pct = (limit) => {
    const max = Number(limit?.max)
    const used = Number(limit?.used)
    if (!(max > 0) || !Number.isFinite(used)) return null
    return Math.max(0, Math.min(100, (used / max) * 100))
  }
  return {
    ramUsed: Number(info?.ram_usage) || 0,
    ramQuota: Number(info?.ram_quota) || 0,
    cpuUsedUs: Number(info?.cpu_limit?.used) || 0,
    cpuMaxUs: Number(info?.cpu_limit?.max) || 0,
    cpuPercent: pct(info?.cpu_limit),
    netUsedBytes: Number(info?.net_limit?.used) || 0,
    netMaxBytes: Number(info?.net_limit?.max) || 0,
    netPercent: pct(info?.net_limit),
  }
}

// ---- verification ---------------------------------------------------------------------------------

/** Registry badge for an XPR account from content/kyc.js, or null. */
export function xprRegistryBadge(account, registry = VERIFIED_WALLETS) {
  const name = String(account || "").replace(/^@/, "").toLowerCase()
  if (!name) return null
  let entry = (registry || []).find((item) => item.chain === "xpr" && String(item.address || "").replace(/^@/, "").toLowerCase() === name)
  if (!entry && registry === VERIFIED_WALLETS) {
    // Accounts the live Didit bridge confirmed as verified during this visit.
    const live = liveVerifiedEntry("@" + name)
    if (live && live.chain === "xpr") entry = live
  }
  if (!entry) return null
  const base = VERIFIED_STATUS_LABELS[entry.status]
  if (!base) return null
  const short = entry.status === "kyc-verified" ? "KYC" : entry.status === "kyb-verified" ? "KYB" : "Verified"
  return { status: entry.status, label: base + " ✓", short: short + " ✓", note: entry.label ? base + ": " + entry.label + "." : base + "." }
}

// Official XPR Network Mainnet tokens, checked Dec 30, 2026 against token.proton and each
// contract's stat table. Only these exact contract + symbol pairs are official.
const OFFICIAL_XPR_TOKENS = new Map()
function officialToken(contract, symbol, status, short, note) {
  const label = status === "official-ecosystem" ? "Official Ecosystem" : TOKEN_VERIFICATION_BADGES[status].label
  OFFICIAL_XPR_TOKENS.set(contract + ":" + symbol, Object.freeze({
    status, tone: "blue", label: label + " ✓", short: short + " ✓", note,
  }))
}
officialToken("eosio.token", "XPR", "native", "Native Asset", "Native coin of the XPR Network (eosio.token).")
officialToken("xmd.token", "XMD", "official-stablecoin", "Official Stablecoin", "Metal Dollar (XMD), Metallicus's reserve-backed stablecoin, issued on xmd.token on XPR Network.")
for (const symbol of ["XUSDC", "XUSDT", "XPYUSD", "XPAX", "XEUROC"]) {
  officialToken("xtokens", symbol, "official-stablecoin", "Official Stablecoin",
    symbol + " is a wrapped stablecoin issued by Metallicus's official xtokens bridge contract on XPR Network.")
}
const WRAPPED_XPR_TOKENS = [
  "XDC", "XMT", "XADA", "XMDA", "XBNB", "XBTC", "XLTC", "XBCH", "XETH", "XUNI", "XFIL", "XSOL",
  "XXLM", "XXRP", "XEOS", "XDOT", "XTRX", "XPAXG", "XDOGE", "XINCH", "XLINK", "METAL", "XHBAR",
  "XLUNR", "XAVAX", "XTHETA",
]
for (const symbol of WRAPPED_XPR_TOKENS) {
  const note = symbol === "METAL"
    ? "Metal Blockchain token (METAL), issued by Metallicus's official xtokens bridge contract on XPR Network."
    : symbol + " is issued by Metallicus's official xtokens bridge contract on XPR Network."
  officialToken("xtokens", symbol, "official-ecosystem", "Official", note)
}
officialToken("loan.token", "LOAN", "official-ecosystem", "Official", "LOAN, the Metal X Lending protocol token, issued on loan.token on XPR Network.")

/**
 * Verified badge for an XPR token, or null. Matches the exact contract and symbol, never the
 * symbol alone. Official assets come first, then Gates of Lera verified issuers (static or live Didit).
 */
export function xprTokenBadge(contract, symbol, registry = VERIFIED_WALLETS) {
  if (typeof contract !== "string" || typeof symbol !== "string") return null
  if (!isValidXprAccountName(contract) || !/^[A-Z0-9]{1,7}$/.test(symbol)) return null
  const official = OFFICIAL_XPR_TOKENS.get(contract + ":" + symbol)
  if (official) return { ...official }
  const issuer = xprRegistryBadge(contract, registry)
  if (!issuer) return null
  if (issuer.status === "platform-admin") {
    return { ...issuer, tone: "green", label: "Platform Admin ✓", short: "Platform Admin ✓" }
  }
  return { ...issuer, tone: "green" }
}

/** On-chain KYC from the eosio.proton usersinfo row. Returns { verified, providers: [{ provider, date }] }. */
export function onChainKyc(row) {
  if (!row) return { verified: false, providers: [], profileName: "" }
  const providers = []
  for (const item of Array.isArray(row.kyc) ? row.kyc : []) {
    const provider = String(item?.kyc_provider || "")
    if (!provider) continue
    const level = String(item?.kyc_level || "")
    // A provider entry with no KYC fields recorded is not a completed verification.
    if (!level) continue
    providers.push({ provider, date: Number(item?.kyc_date) || 0 })
  }
  const flagged = Number(row.verified) === 1
  return { verified: flagged || providers.length > 0, flagged, providers, profileName: String(row.name || "") }
}

// ---- token registry (token.proton) ------------------------------------------------------------------

export function symbolFromRegistry(symbol) {
  const text = String(symbol || "")
  const [precision, code] = text.includes(",") ? text.split(",") : ["", text]
  return { precision: Number(precision), symbol: String(code || "").toUpperCase() }
}

/** Map tokenKey(contract, symbol) -> { name, url, icon, desc, blacklisted, id }. First (lowest id) entry wins. */
export function indexTokenRegistry(rows) {
  const map = new Map()
  const sorted = [...(Array.isArray(rows) ? rows : [])].sort((a, b) => Number(a?.id || 0) - Number(b?.id || 0))
  for (const row of sorted) {
    const { symbol } = symbolFromRegistry(row?.symbol)
    if (!symbol || !row?.tcontract) continue
    const key = tokenKey(row.tcontract, symbol)
    if (map.has(key)) continue
    map.set(key, {
      id: Number(row.id) || 0,
      name: String(row.tname || "").trim(),
      url: safeHttpsUrl(row.url),
      icon: safeLogoUrl(row.iconurl),
      desc: String(row.desc || "").trim(),
      blacklisted: Boolean(Number(row.blisted)),
    })
  }
  return map
}

export const LOCAL_XPR_LOGOS = {
  "eosio.token:XPR": "./logos/xpr.png",
  "xmd.token:XMD": "./logos/xmd.png",
  // Crisp vectors for small Metal X raster icons (64px), so card backgrounds stay sharp.
  "xtokens:XXLM": "./logos/xlm.svg",
  "xtokens:XLUNR": "./logos/xlunr.svg",
  "xtokens:XETH": "./logos/xeth.svg",
  "xtokens:XBTC": "./logos/xbtc.svg",
  "xtokens:XUSDC": "./logos/xusdc.svg",
  "xtokens:XDOGE": "./logos/xdoge.svg",
  "xtokens:XHBAR": "./logos/xhbar.svg",
  "xtokens:XXRP": "./logos/xrp.svg",
  "xtokens:METAL": "./logos/xmetal.svg",
  "xtokens:XLTC": "./logos/xltc.svg",
  "xtokens:XADA": "./logos/xada.svg",
  "xtokens:XEOS": "./logos/xeos.svg",
  "xtokens:XBNB": "./logos/xbnb.svg",
  "xtokens:XUSDT": "./logos/xusdt.svg",
  "loan.token:LOAN": "./logos/loan.svg",
}

export function xprTokenLogo(contract, symbol, registry) {
  const key = tokenKey(contract, symbol)
  if (LOCAL_XPR_LOGOS[key]) return LOCAL_XPR_LOGOS[key]
  const meta = registry?.get?.(key)
  if (meta?.icon && !meta.blacklisted) return meta.icon
  return ""
}

export function xprTokenName(contract, symbol, registry) {
  const meta = registry?.get?.(tokenKey(contract, symbol))
  if (meta?.name && !meta.blacklisted) return meta.name
  return XPR_TOKEN_NAMES[symbol] || ""
}

export function xprTokenLinks(contract, symbol, registry) {
  const meta = registry?.get?.(tokenKey(contract, symbol))
  if (!meta || meta.blacklisted || !meta.url) return []
  return [{ url: meta.url, label: linkLabel(meta.url) }]
}

// ---- pricing ----------------------------------------------------------------------------------------

const USD_STABLES = ["XUSDC", "XMD", "XUSDT"]

function poolSides(pool) {
  return [pool.a, pool.b]
}

function findPool(pools, symA, contractA, symB) {
  return (pools || []).find((p) => {
    if (!p.active || p.amplifier) return false
    const syms = [p.a.symbol, p.b.symbol]
    if (!syms.includes(symA) || !syms.includes(symB) || symA === symB) return false
    if (contractA) {
      const side = p.a.symbol === symA ? p.a : p.b
      if (side.contract !== contractA) return false
    }
    return p.a.units > 0n && p.b.units > 0n
  }) || null
}

function reserve(side) {
  return unitsToNumber(side.units, side.precision)
}

/** Spot price of 1 `baseSymbol` in the other pool token. */
export function poolPrice(pool, baseSymbol, baseContract = "") {
  if (!pool) return null
  const base = pool.a.symbol === baseSymbol && (!baseContract || pool.a.contract === baseContract) ? pool.a : pool.b.symbol === baseSymbol && (!baseContract || pool.b.contract === baseContract) ? pool.b : null
  if (!base) return null
  const quote = base === pool.a ? pool.b : pool.a
  const b = reserve(base)
  const q = reserve(quote)
  if (!(b > 0) || !(q > 0)) return null
  return { price: q / b, quoteSymbol: quote.symbol, quoteContract: quote.contract, poolId: pool.id }
}

export function xprUsdPrice(pools) {
  const pool = findPool(pools, "XPR", "eosio.token", "XUSDC") || findPool(pools, "XPR", "eosio.token", "XMD")
  const p = poolPrice(pool, "XPR", "eosio.token")
  return p ? { rate: p.price, stable: p.quoteSymbol, poolId: p.poolId } : null
}

/**
 * Live price of a token: { xpr, usd, via } or null when no pool route exists.
 * Direct token/XPR pool first, then token/stable pool converted with the XPR/stable pool.
 */
export function xprTokenPrice(pools, symbol, contract, usd = xprUsdPrice(pools)) {
  if (symbol === "XPR" && contract === "eosio.token") {
    return { xpr: 1, usd: usd ? usd.rate : null, via: "XPR" }
  }
  const direct = poolPrice(findPool(pools, symbol, contract, "XPR"), symbol, contract)
  if (direct && direct.quoteSymbol === "XPR") {
    return { xpr: direct.price, usd: usd ? direct.price * usd.rate : null, via: symbol + "/XPR pool" }
  }
  for (const stable of USD_STABLES) {
    const p = poolPrice(findPool(pools, symbol, contract, stable), symbol, contract)
    if (!p || p.quoteSymbol !== stable) continue
    const stableUsd = stable === "XUSDT" ? poolPrice(findPool(pools, "XUSDT", "", "XUSDC"), "XUSDT")?.price ?? 1 : 1
    const usdPrice = p.price * stableUsd
    return { xpr: usd && usd.rate > 0 ? usdPrice / usd.rate : null, usd: usdPrice, via: symbol + "/" + stable + " pool" }
  }
  return null
}

// ---- LP positions -----------------------------------------------------------------------------------

/** LP balances held in the wallet (proton.swaps accounts table). */
export function walletLpBalances(rows) {
  return parseBalanceRows(rows, LP_CONTRACT).filter((b) => b.amount > 0).map((b) => ({ ...b, where: "wallet" }))
}

/** LP balances staked in Metal X farms (yield.farms rewards table). balance is in LP units. */
export function farmLpBalances(rows) {
  const out = []
  for (const row of Array.isArray(rows) ? rows : []) {
    for (const stake of Array.isArray(row?.stakes) ? row.stakes : []) {
      const contract = String(stake?.key?.contract || "")
      if (contract !== LP_CONTRACT) continue
      const { precision, symbol } = symbolFromRegistry(stake?.key?.sym)
      const units = BigInt(String(stake?.value?.balance ?? "0").split(".")[0] || "0")
      if (!(units > 0n)) continue
      out.push({ contract, symbol, precision, units, amount: unitsToNumber(units, precision), amountText: formatUnits(units, precision), where: "farm" })
    }
  }
  return out
}

export function lpSupplyFromStats(stats, symbol) {
  const entry = stats?.[symbol]
  const asset = entry ? parseAsset(entry.supply) : null
  return asset ? unitsToNumber(asset.units, asset.precision) : null
}

/**
 * One LP position: pool share and the underlying amounts it represents.
 * lp: { symbol, amount, where }, pool: parsed pool, supply: LP supply (number).
 */
export function lpPositionFor(lp, pool, supply) {
  if (!pool) return null
  const share = supply > 0 ? lp.amount / supply : null
  const a = reserve(pool.a)
  const b = reserve(pool.b)
  const fee = Number(pool.lpFee)
  return {
    poolId: pool.id,
    lpSymbol: lp.symbol,
    where: lp.where,
    lpAmount: lp.amount,
    lpSupply: supply,
    sharePercent: share == null ? null : share * 100,
    a: { symbol: pool.a.symbol, contract: pool.a.contract, amount: share == null ? null : a * share, poolAmount: a },
    b: { symbol: pool.b.symbol, contract: pool.b.contract, amount: share == null ? null : b * share, poolAmount: b },
    feePercent: Number.isFinite(fee) ? fee / 100 : null,
    active: pool.active,
  }
}

/** Group LP positions by each token side: tokenKey -> [position]. */
export function groupLpByToken(positions) {
  const map = new Map()
  for (const position of positions || []) {
    if (!position) continue
    for (const side of [position.a, position.b]) {
      const key = tokenKey(side.contract, side.symbol)
      if (!map.has(key)) map.set(key, [])
      if (!map.get(key).includes(position)) map.get(key).push(position)
    }
  }
  return map
}

export function ammToggleLabel(count) {
  return "AMM Pool (" + count + ")"
}

// ---- activity ---------------------------------------------------------------------------------------

export function hyperionTimeToUnix(timestamp) {
  const text = String(timestamp || "")
  if (!text) return null
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : text + "Z")
  return Number.isFinite(ms) ? ms / 1000 : null
}

export function centralTimeText(unix) {
  if (!Number.isFinite(unix)) return ""
  return new Date(unix * 1000).toLocaleString("en-US", {
    timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  }) + " CT"
}

function qty(data) {
  return String(data?.quantity || (data?.amount != null && data?.symbol ? data.amount + " " + data.symbol : "")).trim()
}

const ACTION_LABELS = {
  setusername: "Profile name updated",
  setavatar: "Profile avatar updated",
  updateauth: "Permission changed",
  deleteauth: "Permission removed",
  linkauth: "Permission linked",
  unlinkauth: "Permission unlinked",
  newaccount: "Account created",
  buyram: "RAM purchased",
  buyrambytes: "RAM purchased",
  sellram: "RAM sold",
  stake: "Staked XPR",
  stakexpr: "Staked XPR",
  unstake: "Unstaked XPR",
  unstakexpr: "Unstaked XPR",
  voteproducer: "Voted for block producers",
  refund: "Stake refund claimed",
  refundxpr: "Stake refund claimed",
  deposit: "Metal X deposit",
  withdraw: "Withdraw",
  claim: "Rewards claimed",
  wrapstart: "Bridge started",
  wrapstart2: "Bridge started",
  wrapfinish: "Bridge completed",
  wrapfinish2: "Bridge completed",
  logtransfer: "Metal X transfer",
  swaplog: "Metal X swap",
  addliquidity: "Added liquidity",
  remliquidity: "Removed liquidity",
  placeorder: "Order placed",
  cancelorder: "Order cancelled",
  process: "Order processed",
}

/** Group Hyperion actions by transaction, newest first, at most `limit` transactions. */
export function summarizeXprActivity(actions, account, limit = 15) {
  const groups = []
  const byTx = new Map()
  for (const action of Array.isArray(actions) ? actions : []) {
    const id = action?.trx_id || String(action?.global_sequence || Math.random())
    if (!byTx.has(id)) {
      const group = { trxId: action?.trx_id || "", timestamp: action?.timestamp || action?.["@timestamp"] || "", actions: [] }
      byTx.set(id, group)
      groups.push(group)
    }
    byTx.get(id).actions.push(action)
  }
  return groups.slice(0, limit).map((group) => summarizeGroup(group, account))
}

function summarizeGroup(group, account) {
  const acts = group.actions.map((a) => ({ contract: a?.act?.account || "", name: a?.act?.name || "", data: a?.act?.data || {} }))
  const unix = hyperionTimeToUnix(group.timestamp)
  const transfers = acts.filter((a) => a.name === "transfer" && a.data && (a.data.from === account || a.data.to === account))
  const swapsTouch = acts.some((a) => a.contract === LP_CONTRACT) || transfers.some((t) => t.data.from === LP_CONTRACT || t.data.to === LP_CONTRACT)
  let type = "Account action"
  let summary = ""
  if (swapsTouch && transfers.length) {
    const sent = transfers.find((t) => t.data.from === account && t.data.to === LP_CONTRACT)
    const received = transfers.find((t) => t.data.to === account && t.data.from === LP_CONTRACT)
    const lpMoves = transfers.filter((t) => t.contract === LP_CONTRACT)
    if (sent && received) {
      type = "Metal X swap"
      summary = "Swapped " + qty(sent.data) + " for " + qty(received.data) + " on Metal X."
    } else if (lpMoves.length) {
      const lp = lpMoves[0]
      type = lp.data.to === account ? "Added liquidity" : "Removed liquidity"
      summary = (lp.data.to === account ? "Received " : "Returned ") + qty(lp.data) + " LP tokens."
    }
  }
  if (!summary && transfers.length) {
    const incoming = transfers.filter((t) => t.data.to === account && t.data.from !== account)
    const outgoing = transfers.filter((t) => t.data.from === account && t.data.to !== account)
    const parts = []
    for (const t of outgoing) {
      const wrap = t.data.to === "proton.wrap"
      parts.push("Sent " + qty(t.data) + " to " + (wrap ? "the Metal X bridge (proton.wrap)" : t.data.to))
    }
    for (const t of incoming) {
      const wrap = t.data.from === "proton.wrap"
      parts.push("Received " + qty(t.data) + " from " + (wrap ? "the Metal X bridge (proton.wrap)" : t.data.from))
    }
    if (!parts.length) parts.push("Moved " + qty(transfers[0].data) + " within " + account)
    const memo = transfers.map((t) => String(t.data.memo || "")).find((m) => m && m !== "Cross-chain Wrap")
    summary = parts.join(". ") + "." + (memo ? " Memo: " + memo : "")
    type = outgoing.length && !incoming.length ? (outgoing[0].data.to === "proton.wrap" ? "Bridge transfer" : "Sent tokens")
      : incoming.length && !outgoing.length ? (incoming[0].data.from === "proton.wrap" ? "Bridge transfer" : "Received tokens")
      : "Token transfer"
  }
  if (!summary) {
    const main = acts.find((a) => a.name !== "transfer") || acts[0] || { contract: "", name: "", data: {} }
    type = ACTION_LABELS[main.name] || (main.name ? main.name : "Account action")
    const d = main.data || {}
    if ((main.name === "setusername") && d.name) summary = "Set the profile name to " + d.name + "."
    else if (d.quantity) summary = type + ": " + qty(d) + "."
    else summary = type + " (" + main.contract + " · " + main.name + ")."
  }
  return { trxId: group.trxId, type, summary, unix, dateText: centralTimeText(unix), explorer: xprExplorerTxUrl(group.trxId) }
}

// ---- charts -----------------------------------------------------------------------------------------

/** Chart pool choice for a token. XPR charts in USD (XUSDC pool); tokens chart in XPR, else USD. */
export function xprChartChoice(pools, symbol, contract) {
  if (symbol === "XPR" && (!contract || contract === "eosio.token")) {
    const pool = findPool(pools, "XPR", "eosio.token", "XUSDC") || findPool(pools, "XPR", "eosio.token", "XMD")
    return pool ? { pool, baseSymbol: "XPR", baseContract: "eosio.token", quoteSymbol: "USD", quoteNote: pool.a.symbol === "XUSDC" || pool.b.symbol === "XUSDC" ? "XUSDC" : "XMD" } : null
  }
  const direct = findPool(pools, symbol, contract, "XPR")
  if (direct) return { pool: direct, baseSymbol: symbol, baseContract: contract, quoteSymbol: "XPR", quoteNote: "" }
  for (const stable of USD_STABLES) {
    const pool = findPool(pools, symbol, contract, stable)
    if (pool) return { pool, baseSymbol: symbol, baseContract: contract, quoteSymbol: "USD", quoteNote: stable }
  }
  return null
}

/** Price point from a proton.swaps pools row (live row or Hyperion delta data). */
export function priceFromPoolRow(row, baseSymbol, baseContract = "") {
  const p1 = parseAsset(row?.pool1?.quantity)
  const p2 = parseAsset(row?.pool2?.quantity)
  if (!p1 || !p2) return null
  const c1 = String(row?.pool1?.contract || "")
  const c2 = String(row?.pool2?.contract || "")
  let base = null
  let quote = null
  if (p1.symbol === baseSymbol && (!baseContract || c1 === baseContract)) { base = p1; quote = p2 }
  else if (p2.symbol === baseSymbol && (!baseContract || c2 === baseContract)) { base = p2; quote = p1 }
  if (!base) return null
  const b = unitsToNumber(base.units, base.precision)
  const q = unitsToNumber(quote.units, quote.precision)
  if (!(b > 0) || !(q > 0)) return null
  return q / b
}

export function seriesFromDeltas(deltas, baseSymbol, baseContract = "") {
  const out = []
  for (const delta of Array.isArray(deltas) ? deltas : []) {
    if (delta?.present !== undefined && !Number(delta.present)) continue
    const price = priceFromPoolRow(delta?.data, baseSymbol, baseContract)
    const t = hyperionTimeToUnix(delta?.timestamp)
    if (price && t) out.push({ t, price })
  }
  return out
}

export function ltSymbolOf(pool) {
  return pool?.id || ""
}

// ---- network ------------------------------------------------------------------------------------------

async function fetchJson(url, options = {}, timeoutMs = 15000) {
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetch(url, { ...options, signal: controller?.signal })
    if (!response.ok) {
      const error = new Error("HTTP " + response.status)
      error.status = response.status
      try { error.body = await response.json() } catch { /* ignore */ }
      throw error
    }
    return await response.json()
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function xprRpc(path, body, { allowAccountMissing = false } = {}) {
  let lastError = null
  for (const endpoint of XPR_RPC_ENDPOINTS) {
    try {
      return await fetchJson(endpoint + path, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify(body),
      })
    } catch (error) {
      if (allowAccountMissing && error?.body?.error?.name === "account_query_exception") return { __notFound: true }
      lastError = error
    }
  }
  throw lastError || new Error("No XPR Network server answered.")
}

async function tableRows(code, scope, table, extra = {}) {
  const data = await xprRpc("/v1/chain/get_table_rows", { code, scope, table, json: true, limit: 100, ...extra })
  return Array.isArray(data?.rows) ? data.rows : []
}

async function tableRowsOrEmpty(code, scope, table, extra = {}) {
  try {
    return await tableRows(code, scope, table, extra)
  } catch {
    return null
  }
}

export async function fetchLightBalances(account) {
  let lastError = null
  for (const base of XPR_LIGHT_API_ENDPOINTS) {
    try {
      const payload = await fetchJson(base + encodeURIComponent(account))
      if (Array.isArray(payload?.balances)) return parseLightBalances(payload)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error("The XPR balance service did not answer.")
}

// Fallback when the Light API is down: read the common token contracts directly.
const FALLBACK_CONTRACTS = ["eosio.token", "xtokens", "xmd.token", "loan.token", "locked.token", "proton.swaps", "snipcoins"]
export async function fetchBalancesFromRpc(account) {
  const lists = await Promise.all(FALLBACK_CONTRACTS.map(async (contract) => {
    const rows = await tableRowsOrEmpty(contract, account, "accounts", { limit: 200 })
    return parseBalanceRows(rows || [], contract)
  }))
  return lists.flat()
}

const REGISTRY_CACHE_KEY = "wsl.xpr.tokenRegistry.v1"
const REGISTRY_CACHE_MS = 24 * 3600 * 1000

function readRegistryCache() {
  try {
    const raw = globalThis.localStorage?.getItem(REGISTRY_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !(Date.now() - parsed.at < REGISTRY_CACHE_MS) || !Array.isArray(parsed.rows)) return null
    return indexTokenRegistry(parsed.rows)
  } catch {
    return null
  }
}

function writeRegistryCache(rows) {
  try {
    const slim = rows.map((r) => ({ id: r.id, tcontract: r.tcontract, tname: r.tname, url: r.url, iconurl: r.iconurl, symbol: r.symbol, blisted: r.blisted }))
    globalThis.localStorage?.setItem(REGISTRY_CACHE_KEY, JSON.stringify({ at: Date.now(), rows: slim }))
  } catch {}
}

let registryPromise = null
// The token.proton table has a few corrupt rows that make large reads fail with HTTP 500, so read
// small pages by id and, when a page fails, step forward one id at a time past the bad row.
async function registryPage(lower, limit) {
  const extra = { limit }
  if (lower != null) extra.lower_bound = String(lower)
  const data = await xprRpc("/v1/chain/get_table_rows", { code: "token.proton", scope: "token.proton", table: "tokens", json: true, ...extra })
  return data
}

/** The on-chain token.proton registry, loaded once per page view. */
export function loadTokenRegistry() {
  if (registryPromise) return registryPromise
  registryPromise = (async () => {
    const cached = readRegistryCache()
    if (cached) return cached
    const rows = []
    let lower = null
    let failures = 0
    let smallPages = 0
    for (let page = 0; page < 400; page += 1) {
      let data = null
      // Large pages first (fast); after a failure use small pages until past the bad rows.
      const sizes = smallPages > 0 ? [25] : [1000, 25]
      for (const size of sizes) {
        try {
          data = await registryPage(lower, size)
          if (size === 25 && smallPages === 0) smallPages = 8
          break
        } catch {
          data = null
        }
      }
      if (smallPages > 0) smallPages -= 1
      if (!data) {
        if (lower == null) throw new Error("The XPR Network token registry did not answer.")
        // Skip the unreadable row.
        failures += 1
        if (failures > 60) break
        let stepped = false
        for (let step = 1; step <= 3 && !stepped; step += 1) {
          try {
            const one = await registryPage(lower + step, 1)
            const batch = Array.isArray(one?.rows) ? one.rows : []
            rows.push(...batch)
            if (!one?.more || !batch.length) { lower = null; stepped = true; page = 1000; break }
            lower = Number(batch[batch.length - 1]?.id) + 1
            stepped = true
          } catch { /* try the next id */ }
        }
        if (!stepped) lower += 4
        continue
      }
      const batch = Array.isArray(data?.rows) ? data.rows : []
      rows.push(...batch)
      if (!data?.more || !batch.length) break
      const lastId = Number(batch[batch.length - 1]?.id)
      if (!Number.isFinite(lastId)) break
      lower = lastId + 1
    }
    const map = indexTokenRegistry(rows)
    writeRegistryCache(rows)
    return map
  })().catch((error) => {
    registryPromise = null
    throw error
  })
  return registryPromise
}

async function hyperion(path) {
  let lastError = null
  for (const endpoint of XPR_HYPERION_ENDPOINTS) {
    try {
      return await fetchJson(endpoint + path, { headers: { accept: "application/json" } }, 20000)
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error("The XPR Network history service did not answer.")
}

export async function fetchXprActivity(account) {
  const data = await hyperion("/v2/history/get_actions?account=" + encodeURIComponent(account) + "&limit=80&sort=desc")
  return summarizeXprActivity(data?.actions || [], account, 15)
}

/** Load everything the XPR wallet view shows for one account. */
export async function loadXprWallet(account, options = {}) {
  const info = await xprRpc("/v1/chain/get_account", { account_name: account }, { allowAccountMissing: true })
  if (info?.__notFound) return { account, notFound: true }
  const bound = { lower_bound: account, upper_bound: account, limit: 1 }
  const [voterRows, delRows, refundRows, userRows, lpRows, farmRows, pools, balances, registry] = await Promise.all([
    tableRowsOrEmpty("eosio", "eosio", "votersxpr", bound),
    tableRowsOrEmpty("eosio", account, "delxpr"),
    tableRowsOrEmpty("eosio", account, "refundsxpr"),
    tableRowsOrEmpty("eosio.proton", "eosio.proton", "usersinfo", bound),
    tableRowsOrEmpty(LP_CONTRACT, account, "accounts", { limit: 200 }),
    tableRowsOrEmpty(FARM_CONTRACT, FARM_CONTRACT, "rewards", bound),
    fetchMetalXPools().catch(() => null),
    fetchLightBalances(account).catch(() => fetchBalancesFromRpc(account).catch(() => null)),
  ])
  // The token registry (names, icons, links) can take a while on first load, so give it a short
  // window and otherwise let the page fill logos in when it arrives.
  const registryData = await Promise.race([
    loadTokenRegistry().catch(() => null),
    new Promise((resolve) => setTimeout(() => resolve(null), options.registryWaitMs ?? 6000)),
  ])
  let activity = null
  let activityError = ""
  try {
    activity = await fetchXprActivity(account)
  } catch (error) {
    activityError = "Recent activity could not be loaded from the XPR Network history service right now. Tap Refresh in a moment."
  }

  const voter = (voterRows || []).find((row) => row.owner === account) || null
  const stakedVoted = stakedFromVoterRow(voter)
  const stakedDelegated = sumDelxpr(delRows || [])
  const staked = Math.max(stakedVoted, stakedDelegated)
  const refund = refundFromRows(refundRows || [])
  const profile = (userRows || []).find((row) => row.acc === account) || null

  const all = balances || []
  const liquidRow = all.find((b) => b.contract === "eosio.token" && b.symbol === "XPR")
  const liquid = liquidRow ? liquidRow.amount : 0
  const lpBalances = [
    ...(lpRows ? walletLpBalances(lpRows) : all.filter((b) => isLpBalance(b) && b.amount > 0).map((b) => ({ ...b, where: "wallet" }))),
    ...farmLpBalances(farmRows || []),
  ]
  const positions = []
  for (const lp of lpBalances) {
    const pool = (pools || []).find((p) => p.id === lp.symbol)
    if (!pool) { positions.push({ poolId: lp.symbol, lpSymbol: lp.symbol, where: lp.where, lpAmount: lp.amount, unmatched: true }); continue }
    let supply = null
    try {
      const stats = await xprRpc("/v1/chain/get_currency_stats", { code: LP_CONTRACT, symbol: lp.symbol })
      supply = lpSupplyFromStats(stats, lp.symbol)
    } catch { supply = null }
    positions.push(lpPositionFor(lp, pool, supply))
  }

  const tokens = all.filter((b) => !isLpBalance(b) && !(b.contract === "eosio.token" && b.symbol === "XPR") && b.amount > 0)
  const usd = pools ? xprUsdPrice(pools) : null

  return {
    account,
    info,
    liquid,
    staked,
    refund,
    resources: resourcesFromAccount(info),
    profile,
    kyc: onChainKyc(profile),
    registryBadge: xprRegistryBadge(account),
    balancesKnown: balances != null,
    tokens,
    pools: pools || [],
    poolsKnown: pools != null,
    usd,
    positions: positions.filter(Boolean),
    lpByToken: groupLpByToken(positions.filter((p) => p && !p.unmatched)),
    unmatchedLp: positions.filter((p) => p && p.unmatched),
    registry: registryData,
    activity,
    activityError,
    loadedAt: new Date(),
  }
}

// Pool primary keys in Hyperion deltas, discovered from recent pool changes.
const poolKeyCache = new Map()
async function findPoolPrimaryKey(poolId) {
  if (poolKeyCache.has(poolId)) return poolKeyCache.get(poolId)
  let before = ""
  for (let page = 0; page < 6; page += 1) {
    const data = await hyperion("/v2/history/get_deltas?code=proton.swaps&table=pools&scope=proton.swaps&limit=1000&sort=desc" + (before ? "&before=" + encodeURIComponent(before) : ""))
    const deltas = data?.deltas || []
    for (const delta of deltas) {
      const id = String(delta?.data?.lt_symbol || "").split(",")[1]
      if (id && delta.primary_key && !poolKeyCache.has(id)) poolKeyCache.set(id, String(delta.primary_key))
    }
    if (poolKeyCache.has(poolId)) return poolKeyCache.get(poolId)
    if (deltas.length < 1000) break
    before = deltas[deltas.length - 1].timestamp + "Z"
  }
  return ""
}

async function poolDeltas(primaryKey, extra = "") {
  const data = await hyperion("/v2/history/get_deltas?code=proton.swaps&table=pools&scope=proton.swaps&limit=1000&sort=desc&primary_key=" + encodeURIComponent(primaryKey) + extra)
  return data?.deltas || []
}

function isoBefore(unix) {
  return new Date(unix * 1000).toISOString().replace(/\.\d{3}Z$/, "Z")
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return out
}

/**
 * Price history for one token card. Returns the same shape the XRPL wallet chart panel uses:
 * { pool, series, quoteSymbol, quoteNote, pairLabel, truncated, source, usdPerXrp }.
 */
export async function loadXprChart(pools, symbol, contract, usd) {
  const choice = xprChartChoice(pools, symbol, contract)
  const pairFallback = symbol + " / XPR"
  if (!choice) return { pool: null, series: [], quoteSymbol: "XPR", quoteNote: "", pairLabel: pairFallback, truncated: false, source: "", usdPerXrp: null }
  const { pool, baseSymbol, baseContract, quoteSymbol, quoteNote } = choice
  const pairLabel = symbol + " / " + (quoteSymbol === "USD" ? "USD" : "XPR") + (quoteNote ? " (" + quoteNote + " pool)" : "")
  const livePrice = priceFromPoolRow({ pool1: { quantity: formatUnits(pool.a.units, pool.a.precision, pool.a.symbol), contract: pool.a.contract }, pool2: { quantity: formatUnits(pool.b.units, pool.b.precision, pool.b.symbol), contract: pool.b.contract } }, baseSymbol, baseContract)
  const now = Math.floor(Date.now() / 1000)
  let series = []
  let sampled = false
  let historyError = false
  try {
    const key = await findPoolPrimaryKey(pool.id)
    if (key) {
      const recent = await poolDeltas(key)
      series = seriesFromDeltas(recent, baseSymbol, baseContract)
      // Older history: real pool snapshots taken at evenly spaced times back to about two years ago.
      const oldestRecent = series.length ? Math.min(...series.map((p) => p.t)) : now
      const horizon = now - 730 * 86400
      if (recent.length >= 1000 && oldestRecent > horizon) {
        sampled = true
        const samples = []
        // Fixed recent offsets so 1D / 1W / 1M windows are covered densely.
        for (const hours of [1, 2, 3, 4, 6, 8, 10, 12, 15, 18, 21, 24, 30, 36, 42, 48, 60, 72, 96, 120, 144, 168, 240, 336, 504, 720]) {
          const t = now - hours * 3600
          if (t < oldestRecent) samples.push(t)
        }
        const steps = 24
        const monthAgo = now - 720 * 3600
        for (let i = 1; i <= steps; i += 1) {
          const frac = i / steps
          const t = Math.floor(monthAgo - frac * (monthAgo - horizon))
          if (t < oldestRecent) samples.push(t)
        }
        const older = await mapLimit(samples, 6, async (t) => {
          try {
            const deltas = await hyperion("/v2/history/get_deltas?code=proton.swaps&table=pools&scope=proton.swaps&limit=1&sort=desc&primary_key=" + encodeURIComponent(key) + "&before=" + encodeURIComponent(isoBefore(t)))
            return seriesFromDeltas(deltas?.deltas || [], baseSymbol, baseContract)
          } catch {
            return []
          }
        })
        series = mergeSeries(series, older.flat())
      }
    }
  } catch {
    historyError = true
  }
  if (livePrice) series = mergeSeries(series, [{ t: now, price: livePrice, live: true }])
  const usdPerXrp = quoteSymbol === "XPR" ? (usd ? usd.rate : null) : 1
  return {
    pool: pool.id,
    series,
    quoteSymbol,
    quoteNote,
    pairLabel,
    truncated: sampled,
    sampled,
    historyError,
    source: sampled ? "Live Metal X pool history on XPR Network (recent changes plus sampled snapshots)" : "Live Metal X pool history on XPR Network",
    usdPerXrp,
  }
}
