// Payment options, the XRP quote, and the checks that decide whether an XRPL payment counts.
import { siteConfig } from "../../site.config.js"
import { dropsToXrp, issuedAtLeast, normalizeIssuedValue } from "./amount.js"
import { hexToText } from "./hex.js"

export const PRICE_MAX_AGE_MS = 3 * 60 * 1000
const TF_PARTIAL_PAYMENT = 0x00020000
const DROP_STEP = 10000 // round the XRP amount up to the next 0.01 XRP

// A price only counts if it is a real number and is at most three minutes old.
export function priceUsable(quote, now = Date.now()) {
  if (!quote) return false
  const price = Number(quote.price)
  const at = quote.at instanceof Date ? quote.at.getTime() : Number(quote.at)
  if (!Number.isFinite(price) || price <= 0) return false
  if (!Number.isFinite(at)) return false
  return now - at <= PRICE_MAX_AGE_MS && at - now < 60 * 1000
}

// USD fee -> XRP at the given price, plus a small buffer, rounded up to the next 0.01 XRP.
export function xrpQuote({ usd, price, bufferPercent }) {
  const dollars = Number(usd)
  const rate = Number(price)
  const buffer = Number(bufferPercent)
  if (!Number.isFinite(dollars) || dollars <= 0) throw new Error("The fee in dollars is not set.")
  if (!Number.isFinite(rate) || rate <= 0) throw new Error("There is no usable XRP price.")
  if (!Number.isFinite(buffer) || buffer < 0 || buffer > 10) throw new Error("The price buffer must be between 0 and 10 percent.")
  const exactDrops = (dollars / rate) * 1e6 * (1 + buffer / 100)
  const drops = Math.ceil(exactDrops / DROP_STEP - 1e-9) * DROP_STEP
  return {
    drops: String(drops),
    xrp: dropsToXrp(drops),
    price: rate,
    bufferPercent: buffer,
    usd: String(usd),
  }
}

export function formatUsd(value) {
  const number = Number(value)
  return "$" + number.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

export function formatXrpAmount(xrp) {
  const number = Number(xrp)
  return number.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })
}

export function xrplTokenOptions(config = siteConfig) {
  return (config.payment?.xrplTokens || []).map((token) => ({
    ...token,
    id: "xrpl-" + token.id,
    tokenId: token.id,
    kind: "xrpl-token",
    destination: config.feeAddress,
  }))
}

export function memoFor(order, service = "package") {
  return order.id + "-" + service + "-mainnet"
}

// What the payment has to deliver. It is saved with the order when the customer taps pay.
export function xrpIntent({ config = siteConfig, memo, quote, source, at }) {
  return {
    method: "xrp",
    destination: config.feeAddress,
    currency: "XRP",
    minDrops: quote.drops,
    priceUsd: quote.price,
    priceSource: source || "",
    priceAt: at ? new Date(at).toISOString() : "",
    bufferPercent: quote.bufferPercent,
    memo,
    lockedAt: new Date().toISOString(),
  }
}

export function tokenIntent({ config = siteConfig, token, memo }) {
  return {
    method: token.id.startsWith("xrpl-") ? token.id : "xrpl-" + token.id,
    destination: config.feeAddress,
    currency: token.currency,
    issuer: token.issuer,
    symbol: token.symbol,
    minValue: normalizeIssuedValue(config.feeUsd),
    memo,
    lockedAt: new Date().toISOString(),
  }
}

// Decide, from a validated ledger transaction, whether it pays the fee. Returns { ok, reason, delivered }.
export function checkFeePayment(result, intent, { sender } = {}) {
  const fail = (reason) => ({ ok: false, reason })
  if (!result || !intent) return fail("There is no payment to check.")
  const tx = result.tx_json || result
  const meta = result.meta || result.metaData
  if (result.validated !== true) return fail("The ledger has not validated this transaction yet.")
  if (tx.TransactionType !== "Payment") return fail("That transaction is not a payment.")
  if (meta?.TransactionResult !== "tesSUCCESS") return fail("The payment did not succeed on the ledger (" + (meta?.TransactionResult || "no result") + ").")
  if (tx.Destination !== intent.destination) return fail("The payment went to a different address than " + intent.destination + ".")
  if (sender && tx.Account !== sender) return fail("The payment came from a different account than the one that signed in.")
  const memos = Array.isArray(tx.Memos) ? tx.Memos : []
  const memoOk = memos.some((entry) => {
    try {
      return hexToText(entry?.Memo?.MemoData || "") === intent.memo
    } catch {
      return false
    }
  })
  if (!memoOk) return fail("The payment does not carry this order's memo (" + intent.memo + ").")
  let delivered = meta.delivered_amount ?? meta.DeliveredAmount
  if (delivered === undefined) {
    if ((Number(tx.Flags) & TF_PARTIAL_PAYMENT) !== 0) return fail("The ledger did not report how much was delivered.")
    delivered = tx.Amount
  }
  if (intent.currency === "XRP") {
    if (typeof delivered !== "string" || !/^\d+$/.test(delivered)) return fail("The payment was not in XRP.")
    if (BigInt(delivered) < BigInt(intent.minDrops)) {
      return fail("The payment delivered " + dropsToXrp(delivered) + " XRP, which is less than the " + dropsToXrp(intent.minDrops) + " XRP that was locked.")
    }
    return { ok: true, delivered: dropsToXrp(delivered) + " XRP" }
  }
  if (!delivered || typeof delivered !== "object") return fail("The payment was not in " + (intent.symbol || "the required token") + ".")
  if (String(delivered.currency).toUpperCase() !== String(intent.currency).toUpperCase()) return fail("The payment was in a different currency.")
  if (delivered.issuer !== intent.issuer) return fail("The token came from a different issuer than " + intent.issuer + ", so it does not count.")
  try {
    if (!issuedAtLeast(delivered.value, intent.minValue)) {
      return fail("The payment delivered " + delivered.value + " " + (intent.symbol || "") + ", which is less than " + intent.minValue + ".")
    }
  } catch {
    return fail("The delivered amount could not be read.")
  }
  return { ok: true, delivered: delivered.value + " " + (intent.symbol || delivered.currency) }
}

// Manual options: pull a transaction id out of whatever the customer pasted, such as an explorer link.
export function extractTxId(method, text) {
  const raw = String(text ?? "").trim()
  if (method === "eth-usdc") {
    const match = raw.match(/0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/)
    return match ? match[0] : ""
  }
  const match = raw.match(/(?<![0-9a-fA-F])[0-9a-fA-F]{64}(?![0-9a-fA-F])/)
  return match ? match[0].toLowerCase() : ""
}

// A payment counts for setup if the ledger check passed, or a manual transaction id is waiting on the owner.
export function isOwnerWallet(address, config = siteConfig) {
  const value = String(address ?? "").trim()
  if (!value) return false
  return (config.ownerWallets || []).includes(value)
}

// Owner bypass: the connected wallet is an owner wallet, or both order accounts are owner wallets.
export function isOwnerOrder(order, session, config = siteConfig) {
  if (isOwnerWallet(session?.account, config)) return true
  return Boolean(order?.issuer && order?.distribution)
    && isOwnerWallet(order.issuer, config)
    && isOwnerWallet(order.distribution, config)
}

// A payment counts for setup if the ledger check passed, or a manual transaction id is waiting on the owner.
// Owner wallets (see isOwnerOrder) do not pay the customer fee.
export function isPaid(order, session = null) {
  if (isOwnerOrder(order, session)) return true
  const payment = order?.payment
  if (!payment) return false
  return payment.engineResult === "tesSUCCESS" || payment.status === "awaiting"
}

export function isAwaiting(order) {
  return order?.payment?.status === "awaiting"
}
