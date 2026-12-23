// Timed escrows (EscrowCreate / EscrowFinish) for XRP and issued tokens on XRPL Mainnet.
// The EscrowCreate shape matches Serapis's RCH token escrows on Mainnet, for example
// tx 66024DED714C0D1760AD6BCB4E4DC220849681C51B8BFD117C4BF4195851D066 (OfferSequence 91028304):
// { TransactionType: "EscrowCreate", Account, Destination, Amount: { currency, issuer, value }, FinishAfter }
// with no CancelAfter.

export const RIPPLE_EPOCH_OFFSET = 946684800
export const LSF_ALLOW_TRUST_LINE_LOCKING = 0x40000000
export const WSTAR_DISTRIBUTION = "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"
export const WSTAR_ISSUER = "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw"
export const WSTAR_CURRENCY = "5753544152000000000000000000000000000000"

export function unixToRippleTime(unixSeconds) {
  return Math.floor(unixSeconds) - RIPPLE_EPOCH_OFFSET
}

export function rippleTimeToUnix(rippleSeconds) {
  return Number(rippleSeconds) + RIPPLE_EPOCH_OFFSET
}

export function rippleTimeToDate(rippleSeconds) {
  return new Date(rippleTimeToUnix(rippleSeconds) * 1000)
}

export function dateToRippleTime(date) {
  return unixToRippleTime(Math.floor(date.getTime() / 1000))
}

// Serapis's approved 3,000,000 WSTAR lockup, four tranches of 750,000 WSTAR, each unlocking at 12:00 PM Central.
export const WSTAR_TRANCHES = [
  { n: 1, amount: "750000", unlockIso: "2027-06-22T17:00:00Z", label: "June 22, 2027 at 12:00 PM CDT" },
  { n: 2, amount: "750000", unlockIso: "2027-12-22T18:00:00Z", label: "December 22, 2027 at 12:00 PM CST" },
  { n: 3, amount: "750000", unlockIso: "2028-06-22T17:00:00Z", label: "June 22, 2028 at 12:00 PM CDT" },
  { n: 4, amount: "750000", unlockIso: "2028-12-22T18:00:00Z", label: "December 22, 2028 at 12:00 PM CST" },
].map((tranche) => ({ ...tranche, finishAfter: dateToRippleTime(new Date(tranche.unlockIso)) }))

export function issuerAllowsLocking(accountInfoResult) {
  const flags = accountInfoResult?.account_flags
  if (flags && typeof flags.allowTrustLineLocking === "boolean") return flags.allowTrustLineLocking
  const raw = Number(accountInfoResult?.account_data?.Flags || 0)
  return (raw & LSF_ALLOW_TRUST_LINE_LOCKING) !== 0
}

function isXrpToken(token) {
  return !token || token.native === true || token.currency === "XRP"
}

// Plain decimal string, no exponent, trimmed. Returns "" when invalid or not positive.
export function cleanAmount(value) {
  const text = String(value ?? "").trim().replace(/,/g, "")
  if (!/^\d*\.?\d*$/.test(text) || text === "" || text === ".") return ""
  const number = Number(text)
  if (!Number.isFinite(number) || number <= 0) return ""
  return text.replace(/^0+(?=\d)/, "")
}

export function xrpToDrops(value) {
  const text = cleanAmount(value)
  if (!text) return ""
  const [whole, fraction = ""] = text.split(".")
  if (fraction.length > 6) return ""
  const drops = BigInt(whole || "0") * 1000000n + BigInt((fraction + "000000").slice(0, 6))
  return drops > 0n ? drops.toString() : ""
}

export function buildEscrowCreateTx({ account, destination, token, amount, finishAfter }) {
  if (!account) throw new Error("Connect a wallet first.")
  const dest = destination || account
  const tx = { TransactionType: "EscrowCreate", Account: account, Destination: dest }
  if (isXrpToken(token)) {
    const drops = xrpToDrops(amount)
    if (!drops) throw new Error("Enter an XRP amount greater than zero, with at most 6 decimals.")
    tx.Amount = drops
  } else {
    const value = cleanAmount(amount)
    if (!value) throw new Error("Enter an amount greater than zero.")
    if (!token.currency || !token.issuer) throw new Error("Choose a token with a currency and issuer.")
    tx.Amount = { currency: String(token.currency).toUpperCase(), issuer: token.issuer, value }
  }
  const finish = Number(finishAfter)
  if (!Number.isInteger(finish) || finish <= 0) throw new Error("Choose an unlock date and time.")
  tx.FinishAfter = finish
  return tx
}

export function buildEscrowFinishTx({ account, owner, offerSequence }) {
  if (offerSequence == null || offerSequence === "") throw new Error("The escrow sequence is missing.")
  const seq = Number(offerSequence)
  if (!account) throw new Error("Connect a wallet first.")
  if (!owner) throw new Error("The escrow owner is missing.")
  if (!Number.isInteger(seq) || seq < 0) throw new Error("The escrow sequence is missing.")
  return { TransactionType: "EscrowFinish", Account: account, Owner: owner, OfferSequence: seq }
}

function sameCurrency(a, b) {
  return String(a || "").toUpperCase() === String(b || "").toUpperCase()
}

function amountsEqual(a, b) {
  const x = Number(a)
  const y = Number(b)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  return Math.abs(x - y) <= Math.max(1e-9, Math.abs(y) * 1e-12)
}

// Turn an account_objects escrow entry into a flat record. OfferSequence is the escrow's Sequence,
// which equals the Sequence of the EscrowCreate that made it.
export function parseEscrowObject(object, { symbolFor } = {}) {
  if (!object || object.LedgerEntryType !== "Escrow") return null
  const amount = object.Amount
  const native = typeof amount === "string"
  const currency = native ? "XRP" : amount?.currency || ""
  const issuer = native ? "" : amount?.issuer || ""
  const value = native ? Number(amount) / 1e6 : Number(amount?.value)
  const symbol = native ? "XRP" : (symbolFor ? symbolFor(currency, issuer) : "") || currency
  return {
    owner: object.Account,
    destination: object.Destination,
    native,
    currency,
    issuer,
    value,
    amountText: native ? amount : String(amount?.value ?? ""),
    symbol,
    finishAfter: object.FinishAfter ?? null,
    cancelAfter: object.CancelAfter ?? null,
    condition: object.Condition || "",
    sequence: object.Sequence ?? null,
    previousTxnId: object.PreviousTxnID || "",
    index: object.index || "",
  }
}

export function escrowReady(escrow, nowRipple = unixToRippleTime(Date.now() / 1000)) {
  if (!escrow) return false
  if (escrow.finishAfter == null) return !escrow.condition
  return nowRipple > escrow.finishAfter
}

// Which tranche an on-chain escrow belongs to: WSTAR, same amount, same FinishAfter, created by Distribution.
export function matchTranche(escrow, tranches = WSTAR_TRANCHES) {
  if (!escrow || escrow.native) return null
  if (!sameCurrency(escrow.currency, WSTAR_CURRENCY) && String(escrow.currency).toUpperCase() !== "WSTAR") return null
  if (escrow.issuer !== WSTAR_ISSUER) return null
  return tranches.find((tranche) => amountsEqual(escrow.value, tranche.amount) && Number(escrow.finishAfter) === tranche.finishAfter) || null
}

export function trancheStatus(escrows, tranches = WSTAR_TRANCHES) {
  const used = new Set()
  return tranches.map((tranche) => {
    const found = (escrows || []).find((escrow) => !used.has(escrow.index || escrow.sequence) && matchTranche(escrow, [tranche]))
    if (found) used.add(found.index || found.sequence)
    return { ...tranche, locked: Boolean(found), escrow: found || null }
  })
}

// Percent of a balance, rounded down so it never exceeds the balance. Leaves the XRP reserve alone for XRP.
export function percentOfBalance(balance, percent, decimals = 6) {
  const b = Number(balance)
  if (!Number.isFinite(b) || b <= 0) return ""
  const factor = 10 ** decimals
  // Trim float noise (e.g. 18986975807.29000499) before rounding down.
  const raw = Number((b * percent / 100).toPrecision(15))
  const value = Math.floor(raw * factor + 1e-9) / factor
  return value > 0 ? value.toFixed(decimals).replace(/\.?0+$/, "") : ""
}

// datetime-local value (local time) -> Date
export function localInputToDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function dateToLocalInput(date) {
  const pad = (n) => String(n).padStart(2, "0")
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes())
}
