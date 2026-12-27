// West Star Wallet: pure helpers that turn live XRP Ledger replies into the wallet dashboard.
// Everything here is read-only math and formatting. No keys, no signing.
import { decodeCurrencyCode } from "./currency.js"
import { classifyAddressInput, addressError } from "./address.js"
import { LP_CURRENCY_RE } from "./pool-board.js"
import { RIPPLE_EPOCH_OFFSET } from "./escrow.js"
import { BLACKHOLE_REGULAR_KEY } from "./transactions.js"

export const FALLBACK_RESERVES = { baseXrp: 1, ownerXrp: 0.2, source: "fallback" }

// West Star Launch ecosystem tokens. Match on issuer AND currency so a copycat ticker is never highlighted.
// McCoyCoin is only the active issuer r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF, never the retired issuer.
export const ECOSYSTEM_TOKENS = [
  { symbol: "WSTAR", name: "West Star Launch", currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" },
  { symbol: "RCH", name: "The Real ChristoSophia", currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f" },
  { symbol: "McCoyCoin", name: "Real McCoy Body Works", currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF" },
  { symbol: "SLHI", name: "Sleepy Hollow Investments", currency: "534C484900000000000000000000000000000000", issuer: "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4" },
]

// Dollar stablecoins whose XRP pool gives a live on-chain XRP/USD estimate (treated as about $1 each).
export const USD_REFERENCE_POOLS = [
  { symbol: "RLUSD", currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" },
  { symbol: "USDC", currency: "5553444300000000000000000000000000000000", issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE" },
]

export const ACCOUNT_FLAGS = {
  defaultRipple: 0x00800000,
  depositAuth: 0x01000000,
  disableMaster: 0x00100000,
  disallowXRP: 0x00080000,
  globalFreeze: 0x00400000,
  noFreeze: 0x00200000,
  requireAuth: 0x00040000,
  requireDestTag: 0x00020000,
  clawback: 0x80000000,
  allowTrustLineLocking: 0x40000000,
}

export function shortAddress(address) {
  const value = String(address || "")
  return value.length > 14 ? value.slice(0, 6) + "…" + value.slice(-5) : value
}

export function explorerAccountUrl(address, networkId) {
  const host = networkId === "testnet" ? "https://testnet.xrpl.org" : "https://livenet.xrpl.org"
  return host + "/accounts/" + encodeURIComponent(address)
}

export function explorerTxUrl(hash, networkId) {
  const host = networkId === "testnet" ? "https://testnet.xrpl.org" : "https://livenet.xrpl.org"
  return host + "/transactions/" + encodeURIComponent(hash)
}

// ---- view-only address input -------------------------------------------------------------------
// Accepts a public classic r-address only. Secret seeds, secret numbers and private keys are refused
// and never stored.
export function parseViewAddress(raw) {
  const value = String(raw ?? "").trim()
  if (!value) return { ok: false, empty: true, error: "Enter a public address that starts with r." }
  const compact = value.replace(/\s+/g, "")
  if (/^(?:0x)?[0-9a-fA-F]{64}$/.test(compact) || /^[0-9a-fA-F]{66}$/.test(compact)) {
    return { ok: false, rejectedSecret: true, error: "That looks like a private key. It was not saved. Paste only the public address that starts with r." }
  }
  const result = classifyAddressInput(value)
  if (result.ok) return { ok: true, address: result.address }
  if (result.blackhole) return { ok: true, address: value }
  if (result.rejectedSecret) {
    return { ok: false, rejectedSecret: true, error: "That is not a public address. If you pasted a secret seed or secret numbers, they were not saved. Paste only the address that starts with r." }
  }
  return { ok: false, error: addressError(result) }
}

// ---- currency ----------------------------------------------------------------------------------
export function currencyLabel(code) {
  const value = String(code || "")
  if (!value) return ""
  if (value === "XRP") return "XRP"
  if (LP_CURRENCY_RE.test(value)) return "LP " + value.slice(0, 6).toUpperCase() + "…"
  const decoded = decodeCurrencyCode(value)
  return decoded || value
}

export function sameCurrency(a, b) {
  return String(a || "").toUpperCase() === String(b || "").toUpperCase()
}

export function ecosystemToken(currency, issuer) {
  return ECOSYSTEM_TOKENS.find((token) => token.issuer === issuer && sameCurrency(token.currency, currency)) || null
}

export function isLpLine(line) {
  return Boolean(line) && LP_CURRENCY_RE.test(String(line.currency || ""))
}

// LP positions: LP currency code and a positive balance.
export function lpPositionLines(lines) {
  return (lines || []).filter((line) => isLpLine(line) && Number(line.balance) > 0)
}

// Token holdings: every non-LP trust line (including zero-balance lines, which still hold a reserve).
export function tokenLines(lines) {
  return (lines || []).filter((line) => !isLpLine(line))
}

// ---- amounts -----------------------------------------------------------------------------------
export function isNativeAmount(amount) {
  return typeof amount === "string" || typeof amount === "number"
}

// Ledger amount -> { native, currency, issuer, value, mpt }
export function readAmount(amount) {
  if (amount == null) return null
  if (isNativeAmount(amount)) return { native: true, currency: "XRP", issuer: "", value: Number(amount) / 1e6, text: dropsText(amount) }
  if (amount.mpt_issuance_id) return { native: false, mpt: true, currency: "MPT", issuer: amount.mpt_issuance_id, value: Number(amount.value), text: String(amount.value ?? "") }
  return { native: false, currency: String(amount.currency || ""), issuer: String(amount.issuer || ""), value: Number(amount.value), text: String(amount.value ?? "") }
}

function dropsText(drops) {
  try {
    const value = BigInt(String(drops))
    const negative = value < 0n
    const abs = negative ? -value : value
    const whole = abs / 1000000n
    const fraction = (abs % 1000000n).toString().padStart(6, "0").replace(/0+$/, "")
    return (negative ? "-" : "") + whole.toString() + (fraction ? "." + fraction : "")
  } catch {
    return String(Number(drops) / 1e6)
  }
}

export function formatNumber(value, maxDecimals = 6) {
  const n = Number(value)
  if (!Number.isFinite(n)) return "—"
  const abs = Math.abs(n)
  if (abs > 0 && abs < 10 ** -maxDecimals) return n.toExponential(3)
  return n.toLocaleString("en-US", { maximumFractionDigits: maxDecimals })
}

export function formatLedgerAmount(amount) {
  const parsed = readAmount(amount)
  if (!parsed) return "—"
  if (parsed.native) return formatNumber(parsed.value) + " XRP"
  if (parsed.mpt) return formatNumber(parsed.value) + " MPT (" + shortAddress(parsed.issuer) + ")"
  return formatNumber(parsed.value) + " " + currencyLabel(parsed.currency)
}

export function amountSymbol(parsed) {
  if (!parsed) return ""
  if (parsed.native) return "XRP"
  if (parsed.mpt) return "MPT"
  return currencyLabel(parsed.currency)
}

// ---- reserves ----------------------------------------------------------------------------------
export function reservesFromServerInfo(result) {
  const ledger = result?.info?.validated_ledger || result?.result?.info?.validated_ledger
  if (!ledger) return { ...FALLBACK_RESERVES }
  let base = null
  let owner = null
  if (ledger.reserve_base_xrp != null) base = Number(ledger.reserve_base_xrp)
  else if (ledger.reserve_base != null) base = Number(ledger.reserve_base) / 1e6
  if (ledger.reserve_inc_xrp != null) owner = Number(ledger.reserve_inc_xrp)
  else if (ledger.reserve_inc != null) owner = Number(ledger.reserve_inc) / 1e6
  if (!(base >= 0) || !(owner >= 0) || base == null || owner == null) return { ...FALLBACK_RESERVES }
  return { baseXrp: base, ownerXrp: owner, source: "ledger" }
}

// balanceDrops: account_data.Balance. Returns XRP numbers.
export function reserveBreakdown(balanceDrops, ownerCount, reserves = FALLBACK_RESERVES) {
  const total = Number(balanceDrops) / 1e6
  const owners = Math.max(0, Number(ownerCount) || 0)
  const base = Number(reserves.baseXrp)
  const perObject = Number(reserves.ownerXrp)
  const ownerReserve = perObject * owners
  const locked = base + ownerReserve
  const spendable = Math.max(0, total - locked)
  return {
    totalXrp: total,
    baseXrp: base,
    ownerXrp: perObject,
    ownerCount: owners,
    ownerReserveXrp: ownerReserve,
    lockedXrp: locked,
    spendableXrp: spendable,
    source: reserves.source || "fallback",
  }
}

// ---- account flags -----------------------------------------------------------------------------
export function accountBadges(accountData = {}, accountFlags = null) {
  const flags = Number(accountData.Flags || 0) >>> 0
  const has = (name, key) => (accountFlags && typeof accountFlags[key] === "boolean")
    ? accountFlags[key]
    : ((flags & ACCOUNT_FLAGS[name]) >>> 0) !== 0
  const disableMaster = has("disableMaster", "disableMasterKey")
  const regularKey = accountData.RegularKey || ""
  const badges = []
  if (disableMaster && (!regularKey || regularKey === BLACKHOLE_REGULAR_KEY)) {
    badges.push({ id: "blackholed", label: "Blackholed", tone: "lock", note: "Master key disabled and the regular key is the lock address. No one can ever sign for this account again." })
  } else if (disableMaster) {
    badges.push({ id: "master-disabled", label: "Master Key Disabled", tone: "warn", note: "The master key is disabled, but a regular key is set, so that regular key can still sign." })
  }
  if (has("clawback", "allowTrustLineClawback")) badges.push({ id: "clawback", label: "Clawback Enabled", tone: "warn", note: "This issuer can claw back its own tokens from holders." })
  if (has("defaultRipple", "defaultRipple")) badges.push({ id: "default-ripple", label: "DefaultRipple", tone: "info", note: "Tokens from this issuer can move between holders." })
  if (has("allowTrustLineLocking", "allowTrustLineLocking")) badges.push({ id: "locking", label: "AllowTrustLineLocking", tone: "info", note: "This issuer allows token escrows." })
  if (has("noFreeze", "noFreeze")) badges.push({ id: "no-freeze", label: "NoFreeze", tone: "info", note: "This issuer gave up the ability to freeze its tokens." })
  if (has("globalFreeze", "globalFreeze")) badges.push({ id: "global-freeze", label: "Global Freeze", tone: "warn", note: "This issuer has frozen all of its tokens." })
  if (has("requireAuth", "requireAuthorization")) badges.push({ id: "require-auth", label: "Require Auth", tone: "info", note: "Holders need this issuer's approval to hold its tokens." })
  if (has("depositAuth", "depositAuth")) badges.push({ id: "deposit-auth", label: "Deposit Auth", tone: "info", note: "This account only accepts payments it sends itself." })
  if (has("requireDestTag", "requireDestinationTag")) badges.push({ id: "dest-tag", label: "Require Destination Tag", tone: "info", note: "Payments to this account must include a destination tag." })
  if (regularKey && regularKey !== BLACKHOLE_REGULAR_KEY) badges.push({ id: "regular-key", label: "Regular Key Set", tone: "info", note: "A regular key " + shortAddress(regularKey) + " can sign for this account." })
  return badges
}

// ---- AMM ---------------------------------------------------------------------------------------
export function feePercentText(tradingFee) {
  const units = Number(tradingFee || 0)
  return (units / 1000).toFixed(2) + "%"
}

// User's LP position from the LP trust line and the pool's amm_info reply.
export function lpPosition(line, ammInfoResult) {
  const amm = ammInfoResult?.amm
  if (!amm || amm.amount == null || amm.amount2 == null) return null
  const a = readAmount(amm.amount)
  const b = readAmount(amm.amount2)
  const lpSupply = Number(amm.lp_token?.value || 0)
  const lpBalance = Math.max(0, Number(line?.balance) || 0)
  const share = lpSupply > 0 ? Math.min(1, lpBalance / lpSupply) : 0
  return {
    poolAccount: amm.account || line?.account || "",
    a,
    b,
    lpBalance,
    lpSupply,
    share,
    sharePercent: share * 100,
    amountA: share * a.value,
    amountB: share * b.value,
    tradingFee: Number(amm.trading_fee || 0),
    feeText: feePercentText(amm.trading_fee),
  }
}

export function formatShare(percent) {
  const n = Number(percent)
  if (!Number.isFinite(n)) return "—"
  if (n > 0 && n < 0.0001) return "<0.0001%"
  if (n > 0 && n < 0.01) return n.toFixed(4) + "%"
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%"
}

// Spot price of the token in XRP from a token/XRP amm_info reply. Null when there is no usable pool.
export function tokenXrpPriceFromAmm(ammInfoResult, currency, issuer) {
  const amm = ammInfoResult?.amm
  if (!amm || amm.amount == null || amm.amount2 == null) return null
  const a = readAmount(amm.amount)
  const b = readAmount(amm.amount2)
  let xrp = null
  let token = null
  if (a.native && !b.native) { xrp = a; token = b } else if (b.native && !a.native) { xrp = b; token = a }
  if (!xrp || !token) return null
  if (currency && !sameCurrency(token.currency, currency)) return null
  if (issuer && token.issuer !== issuer) return null
  if (!(xrp.value > 0) || !(token.value > 0)) return null
  return { priceXrp: xrp.value / token.value, poolAccount: amm.account || "", xrpReserve: xrp.value, tokenReserve: token.value }
}

// XRP price in USD from a stablecoin/XRP pool.
export function xrpUsdFromStablePool(ammInfoResult) {
  const amm = ammInfoResult?.amm
  if (!amm || amm.amount == null || amm.amount2 == null) return null
  const a = readAmount(amm.amount)
  const b = readAmount(amm.amount2)
  let xrp = null
  let stable = null
  if (a.native && !b.native) { xrp = a; stable = b } else if (b.native && !a.native) { xrp = b; stable = a }
  if (!xrp || !stable || !(xrp.value > 0) || !(stable.value > 0)) return null
  return stable.value / xrp.value
}

// ---- escrows -----------------------------------------------------------------------------------
export function rippleToDate(rippleSeconds) {
  return new Date((Number(rippleSeconds) + RIPPLE_EPOCH_OFFSET) * 1000)
}

export function formatDateTime(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "—"
  return date.toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })
}

export function escrowSummary(object, account, nowSeconds = Date.now() / 1000) {
  if (!object || object.LedgerEntryType !== "Escrow") return null
  const amount = readAmount(object.Amount)
  const finishAfter = object.FinishAfter ?? null
  const cancelAfter = object.CancelAfter ?? null
  const nowRipple = Math.floor(nowSeconds) - RIPPLE_EPOCH_OFFSET
  const finishDate = finishAfter == null ? null : rippleToDate(finishAfter)
  const cancelDate = cancelAfter == null ? null : rippleToDate(cancelAfter)
  const timeReady = finishAfter == null ? !object.Condition : nowRipple >= finishAfter
  const expired = cancelAfter != null && nowRipple >= cancelAfter
  let status
  if (expired) status = "Expired: past CancelAfter, can only be cancelled"
  else if (timeReady) status = object.Condition && finishAfter == null ? "Needs its crypto-condition to finish" : "Ready for EscrowFinish"
  else status = "Locked until the unlock time"
  return {
    owner: object.Account,
    destination: object.Destination,
    selfEscrow: object.Destination === account,
    incoming: object.Account !== account,
    amount,
    amountText: formatLedgerAmount(object.Amount),
    symbol: amountSymbol(amount),
    issuer: amount && !amount.native ? amount.issuer : "",
    sequence: object.Sequence ?? null,
    finishAfter,
    finishDate,
    finishText: finishDate ? formatDateTime(finishDate) : (object.Condition ? "No time lock (condition only)" : "No unlock time"),
    cancelAfter,
    cancelText: cancelDate ? formatDateTime(cancelDate) : "",
    condition: Boolean(object.Condition),
    ready: timeReady && !expired,
    expired,
    status,
    index: object.index || "",
  }
}

// ---- offers ------------------------------------------------------------------------------------
export function offerSummary(object, account) {
  if (!object || object.LedgerEntryType !== "Offer") return null
  const gets = readAmount(object.TakerGets)
  const pays = readAmount(object.TakerPays)
  let price = null
  if (gets && pays && gets.value > 0) price = pays.value / gets.value
  return {
    owner: object.Account,
    own: !account || object.Account === account,
    gets,
    pays,
    getsText: formatLedgerAmount(object.TakerGets),
    paysText: formatLedgerAmount(object.TakerPays),
    price,
    priceText: price == null ? "—" : formatNumber(price, 8) + " " + amountSymbol(pays) + " per " + amountSymbol(gets),
    sequence: object.Sequence ?? null,
    expiration: object.Expiration ?? null,
    expirationText: object.Expiration != null ? formatDateTime(rippleToDate(object.Expiration)) : "",
  }
}

// ---- activity ----------------------------------------------------------------------------------
export function txBody(entry) {
  return entry?.tx_json || entry?.tx || entry || {}
}

export function txMeta(entry) {
  return entry?.meta || entry?.metaData || {}
}

function other(address, account) {
  return address === account ? "itself" : shortAddress(address)
}

export function summarizeTransaction(entry, account) {
  const tx = txBody(entry)
  const meta = txMeta(entry)
  const type = tx.TransactionType || "Transaction"
  const fromSelf = tx.Account === account
  const who = fromSelf ? "" : " (by " + shortAddress(tx.Account) + ")"
  let summary = ""
  switch (type) {
    case "Payment": {
      const delivered = meta.delivered_amount ?? meta.DeliveredAmount ?? tx.DeliveredAmount ?? tx.Amount
      const amount = formatLedgerAmount(delivered)
      if (fromSelf && tx.Destination === account) summary = "Paid " + amount + " to itself"
      else if (fromSelf) summary = "Sent " + amount + " to " + shortAddress(tx.Destination)
      else if (tx.Destination === account) summary = "Received " + amount + " from " + shortAddress(tx.Account)
      else summary = "Payment of " + amount + " from " + shortAddress(tx.Account) + " to " + shortAddress(tx.Destination)
      break
    }
    case "TrustSet": {
      const limit = tx.LimitAmount
      const token = limit ? currencyLabel(limit.currency) : "token"
      summary = fromSelf
        ? "Set a trust line for " + token + " from " + shortAddress(limit?.issuer) + (limit?.value != null ? " (limit " + formatNumber(limit.value) + ")" : "")
        : "Trust line changed" + who
      break
    }
    case "OfferCreate":
      summary = "Placed a DEX offer: sells " + formatLedgerAmount(tx.TakerGets) + " for " + formatLedgerAmount(tx.TakerPays) + who
      break
    case "OfferCancel":
      summary = "Cancelled DEX offer #" + (tx.OfferSequence ?? "?") + who
      break
    case "AMMCreate":
      summary = "Created an AMM pool with " + formatLedgerAmount(tx.Amount) + " and " + formatLedgerAmount(tx.Amount2) + who
      break
    case "AMMDeposit":
      summary = "Deposited into an AMM pool" + (tx.Amount ? " (" + formatLedgerAmount(tx.Amount) + (tx.Amount2 ? " + " + formatLedgerAmount(tx.Amount2) : "") + ")" : "") + who
      break
    case "AMMWithdraw":
      summary = "Withdrew from an AMM pool" + (tx.Amount ? " (" + formatLedgerAmount(tx.Amount) + (tx.Amount2 ? " + " + formatLedgerAmount(tx.Amount2) : "") + ")" : "") + who
      break
    case "AMMVote":
      summary = "Voted on an AMM pool trading fee" + who
      break
    case "AMMBid":
      summary = "Bid for an AMM auction slot" + who
      break
    case "AMMDelete":
      summary = "Deleted an empty AMM pool" + who
      break
    case "EscrowCreate":
      summary = "Created an escrow of " + formatLedgerAmount(tx.Amount) + " for " + (tx.Destination === tx.Account ? "itself" : other(tx.Destination, account)) +
        (tx.FinishAfter != null ? ", unlocking " + formatDateTime(rippleToDate(tx.FinishAfter)) : "") + who
      break
    case "EscrowFinish":
      summary = "Finished escrow #" + (tx.OfferSequence ?? "?") + " from " + other(tx.Owner, account) + who
      break
    case "EscrowCancel":
      summary = "Cancelled escrow #" + (tx.OfferSequence ?? "?") + " from " + other(tx.Owner, account) + who
      break
    case "AccountSet":
      summary = "Changed account settings" + (tx.SetFlag != null ? " (set flag " + tx.SetFlag + ")" : "") + (tx.ClearFlag != null ? " (cleared flag " + tx.ClearFlag + ")" : "") + who
      break
    case "SetRegularKey":
      summary = (tx.RegularKey ? "Set regular key to " + shortAddress(tx.RegularKey) : "Removed the regular key") + who
      break
    case "AccountDelete":
      summary = "Deleted account, sending the rest to " + shortAddress(tx.Destination) + who
      break
    default:
      summary = type + (fromSelf ? "" : " involving this account" + who)
  }
  const result = meta.TransactionResult || ""
  const date = tx.date != null ? rippleToDate(tx.date) : (entry?.close_time_iso ? new Date(entry.close_time_iso) : null)
  return {
    type,
    summary,
    result,
    success: result === "tesSUCCESS",
    hash: tx.hash || entry?.hash || "",
    date,
    dateText: date ? formatDateTime(date) : "—",
    ledgerIndex: tx.ledger_index ?? entry?.ledger_index ?? null,
  }
}

// ---- AMM positions grouped onto token cards ---------------------------------------------------
export function tokenKey(currency, issuer) {
  return String(currency || "").toUpperCase() + ":" + String(issuer || "")
}

// Which token cards an AMM position belongs to.
// token/XRP pool: the token. token/token pool: both tokens, unless exactly one side is a dollar
// stablecoin (RLUSD or USDC), in which case it attaches to the other token (e.g. McCoyCoin/RLUSD -> McCoyCoin).
export function positionTokenTargets(position) {
  if (!position) return []
  const sides = [position.a, position.b].filter((asset) => asset && !asset.native && !asset.mpt)
  if (sides.length <= 1) return sides.map((asset) => ({ currency: asset.currency, issuer: asset.issuer }))
  const isStable = (asset) => USD_REFERENCE_POOLS.some((ref) => ref.issuer === asset.issuer && String(ref.currency).toUpperCase() === String(asset.currency).toUpperCase())
  const nonStable = sides.filter((asset) => !isStable(asset))
  const chosen = nonStable.length === 1 ? nonStable : sides
  return chosen.map((asset) => ({ currency: asset.currency, issuer: asset.issuer }))
}

// positions: [{ line, position }]. Returns { byToken: Map(key -> entries), unplaced: entries }.
export function groupPositionsByToken(positions) {
  const byToken = new Map()
  const unplaced = []
  for (const entry of positions || []) {
    const targets = positionTokenTargets(entry.position)
    if (!targets.length) {
      unplaced.push(entry)
      continue
    }
    for (const target of targets) {
      const key = tokenKey(target.currency, target.issuer)
      if (!byToken.has(key)) byToken.set(key, [])
      byToken.get(key).push(entry)
    }
  }
  return { byToken, unplaced }
}

export function ammToggleLabel(count) {
  const n = Number(count) || 0
  return (n === 1 ? "AMM Pool (1)" : "AMM Pools (" + n + ")")
}
