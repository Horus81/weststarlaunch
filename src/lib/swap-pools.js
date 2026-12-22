// Liquidity pool (AMM) helpers for the swap page's Pools tab.
// Builds AMMCreate, AMMDeposit and AMMWithdraw transactions and does the pool math.
// Pure functions, no network. Flag values follow the XRPL transaction reference:
//   AMMDeposit / AMMWithdraw: tfLPToken 0x00010000, tfSingleAsset 0x00080000, tfTwoAsset 0x00100000
//   AMMWithdraw: tfWithdrawAll 0x00020000
import { isXrp, sameAsset } from "./swap-math.js"
import { xrpToDrops, dropsToXrp, normalizeIssuedValue } from "./amount.js"

export const TF_LP_TOKEN = 0x00010000
export const TF_WITHDRAW_ALL = 0x00020000
export const TF_SINGLE_ASSET = 0x00080000
export const TF_TWO_ASSET = 0x00100000

export const MAX_TRADING_FEE = 1000
export const FEE_PRESETS = [0.5, 0.75, 1]
export const DEFAULT_FEE_PERCENT = 0.75
export const WITHDRAW_PRESETS = [25, 50, 75, 100]

/** Issue object for Asset / Asset2 fields. */
export function issueOf(token) {
  return isXrp(token) ? { currency: "XRP" } : { currency: token.currency, issuer: token.issuer }
}

/** Trading fee in percent (0 to 1) -> ledger TradingFee integer (0 to 1000, units of 0.001%). */
export function feePercentToTradingFee(percent) {
  const text = String(percent ?? "").replace("%", "").trim()
  if (!/^\d*\.?\d+$/.test(text)) return { ok: false, error: "Enter the trading fee as a percent, for example 0.75." }
  const value = Number(text)
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: "The trading fee cannot be negative." }
  if (value > 1) return { ok: false, error: "The trading fee can be at most 1%." }
  const units = Math.round(value * 1000)
  if (Math.abs(value * 1000 - units) > 1e-6) return { ok: false, error: "The trading fee can step by 0.001%." }
  return { ok: true, value: units }
}

export function tradingFeeToPercent(units) {
  return Number(units || 0) / 1000
}

/** Parse a typed amount for a token. Returns the ledger amount plus a numeric value. */
export function parsePoolAmount(token, text) {
  const clean = String(text ?? "").replace(/,/g, "").trim()
  if (!clean) return { ok: false, empty: true, error: "Enter an amount." }
  if (!/^\d*\.?\d*$/.test(clean) || clean === ".") return { ok: false, error: "Use digits and a decimal point only." }
  try {
    if (isXrp(token)) {
      const drops = xrpToDrops(clean)
      return { ok: true, amount: drops, value: Number(drops) / 1e6, text: dropsToXrp(drops) }
    }
    const value = normalizeIssuedValue(clean)
    return { ok: true, amount: { currency: token.currency, issuer: token.issuer, value }, value: Number(value), text: value }
  } catch (error) {
    return { ok: false, error: error?.message || "Enter a valid amount." }
  }
}

/** A pair is valid when both assets are ready and different. */
export function validatePair(a, b) {
  if (!a || !b) return { ok: false, error: "Pick both assets." }
  if ((a.id === "custom" && !a.ready) || (b.id === "custom" && !b.ready)) return { ok: false, error: "Fill in the custom token's currency and issuer." }
  if (!isXrp(a) && (!a.currency || !a.issuer)) return { ok: false, error: "This token's currency code is not known yet." }
  if (!isXrp(b) && (!b.currency || !b.issuer)) return { ok: false, error: "This token's currency code is not known yet." }
  if (sameAsset(a, b)) return { ok: false, error: "Pick two different assets." }
  return { ok: true }
}

function requireAccount(account) {
  if (!account) throw new Error("Connect Xaman first.")
}

function ledgerAmount(token, text) {
  const parsed = parsePoolAmount(token, text)
  if (!parsed.ok) throw new Error(parsed.error)
  return parsed.amount
}

export function buildAmmCreate({ account, a, b, amountA, amountB, feePercent, reserveIncDrops }) {
  requireAccount(account)
  const pair = validatePair(a, b)
  if (!pair.ok) throw new Error(pair.error)
  const fee = feePercentToTradingFee(feePercent)
  if (!fee.ok) throw new Error(fee.error)
  const reserve = String(reserveIncDrops ?? "").trim()
  if (!/^\d+$/.test(reserve) || BigInt(reserve) <= 0n) throw new Error("Could not read the live XRPL reserve for the pool creation fee.")
  return {
    TransactionType: "AMMCreate",
    Account: account,
    Amount: ledgerAmount(a, amountA),
    Amount2: ledgerAmount(b, amountB),
    TradingFee: fee.value,
    // AMMCreate must burn at least the incremental owner reserve (currently 0.2 XRP on Mainnet).
    Fee: reserve,
  }
}

export function buildAmmDepositTwoAsset({ account, a, b, amountA, amountB }) {
  requireAccount(account)
  const pair = validatePair(a, b)
  if (!pair.ok) throw new Error(pair.error)
  return {
    TransactionType: "AMMDeposit",
    Account: account,
    Asset: issueOf(a),
    Asset2: issueOf(b),
    Amount: ledgerAmount(a, amountA),
    Amount2: ledgerAmount(b, amountB),
    Flags: TF_TWO_ASSET,
  }
}

export function buildAmmDepositSingle({ account, a, b, token, amount }) {
  requireAccount(account)
  const pair = validatePair(a, b)
  if (!pair.ok) throw new Error(pair.error)
  if (!sameAsset(token, a) && !sameAsset(token, b)) throw new Error("Pick one of the pool's two assets.")
  return {
    TransactionType: "AMMDeposit",
    Account: account,
    Asset: issueOf(a),
    Asset2: issueOf(b),
    Amount: ledgerAmount(token, amount),
    Flags: TF_SINGLE_ASSET,
  }
}

function lpAmount(pool, value) {
  const text = String(value ?? "").trim()
  if (!pool?.lpCurrency || !pool?.lpIssuer) throw new Error("The pool's LP token is not known.")
  const parsed = parsePoolAmount({ currency: pool.lpCurrency, issuer: pool.lpIssuer }, text)
  if (!parsed.ok) throw new Error(parsed.error)
  return { currency: pool.lpCurrency, issuer: pool.lpIssuer, value: parsed.text }
}

export function buildAmmWithdrawPartial({ account, a, b, pool, lpAmount: lp }) {
  requireAccount(account)
  return {
    TransactionType: "AMMWithdraw",
    Account: account,
    Asset: issueOf(a),
    Asset2: issueOf(b),
    LPTokenIn: lpAmount(pool, lp),
    Flags: TF_LP_TOKEN,
  }
}

export function buildAmmWithdrawAll({ account, a, b }) {
  requireAccount(account)
  return {
    TransactionType: "AMMWithdraw",
    Account: account,
    Asset: issueOf(a),
    Asset2: issueOf(b),
    Flags: TF_WITHDRAW_ALL,
  }
}

function matchesIssue(amount, token) {
  if (isXrp(token)) return typeof amount === "string"
  return typeof amount === "object" && amount && String(amount.currency).toUpperCase() === String(token.currency).toUpperCase() && amount.issuer === token.issuer
}

function ledgerToNumber(amount) {
  return typeof amount === "string" ? Number(amount) / 1e6 : Number(amount?.value)
}

/**
 * Read an amm_info result for pair (a, b).
 * Returns { exists: false } for actNotFound, or the pool with reserves lined up to a and b.
 */
export function parseAmmInfo(result, a, b) {
  if (!result) return { ok: false, error: "No reply from the XRP Ledger." }
  if (result.error === "actNotFound") return { ok: true, exists: false }
  if (result.error) return { ok: false, error: result.error_message || String(result.error) }
  const amm = result.amm
  if (!amm) return { ok: false, error: "The XRP Ledger did not return pool details." }
  let reserveA
  let reserveB
  if (matchesIssue(amm.amount, a) && matchesIssue(amm.amount2, b)) {
    reserveA = amm.amount
    reserveB = amm.amount2
  } else if (matchesIssue(amm.amount, b) && matchesIssue(amm.amount2, a)) {
    reserveA = amm.amount2
    reserveB = amm.amount
  } else {
    return { ok: false, error: "The pool returned by the ledger does not match this pair." }
  }
  const ra = ledgerToNumber(reserveA)
  const rb = ledgerToNumber(reserveB)
  const lp = amm.lp_token || {}
  return {
    ok: true,
    exists: true,
    account: amm.account,
    reserveA: ra,
    reserveB: rb,
    priceBinA: ra > 0 ? rb / ra : null, // units of B per 1 A
    priceAinB: rb > 0 ? ra / rb : null, // units of A per 1 B
    tradingFee: Number(amm.trading_fee || 0),
    lpCurrency: lp.currency,
    lpIssuer: lp.issuer,
    lpSupply: Number(lp.value || 0),
    empty: !(ra > 0 && rb > 0),
  }
}

/** Find the wallet's LP token balance in its account_lines. */
export function lpBalanceFromLines(lines, pool) {
  if (!pool?.lpIssuer) return 0
  const line = (lines || []).find((item) => item.account === pool.lpIssuer && String(item.currency).toUpperCase() === String(pool.lpCurrency).toUpperCase())
  return line ? Math.max(0, Number(line.balance) || 0) : 0
}

/** Matching amount of the other asset for a proportional two-asset deposit. */
export function proportionalAmount(typedValue, typedReserve, otherReserve) {
  if (!(typedReserve > 0) || !(otherReserve > 0) || !(typedValue > 0)) return 0
  return typedValue * (otherReserve / typedReserve)
}

/** Share of the pool an LP balance represents, as a percent. */
export function poolSharePercent(lpBalance, lpSupply) {
  if (!(lpSupply > 0) || !(lpBalance > 0)) return 0
  return Math.min(100, (lpBalance / lpSupply) * 100)
}

/** Assets returned for redeeming lpIn LP tokens. */
export function withdrawEstimate(pool, lpIn) {
  if (!pool?.exists || !(pool.lpSupply > 0) || !(lpIn > 0)) return { a: 0, b: 0 }
  const share = Math.min(1, lpIn / pool.lpSupply)
  return { a: pool.reserveA * share, b: pool.reserveB * share }
}

/** LP tokens for a percentage of a balance, trimmed to ledger precision. */
export function lpForPercent(balance, percent) {
  if (!(balance > 0)) return "0"
  if (percent >= 100) return trimLp(balance)
  return trimLp(balance * (percent / 100))
}

export function trimLp(value) {
  if (!Number.isFinite(value) || value <= 0) return "0"
  let text = value.toPrecision(15)
  if (text.includes("e")) text = value.toFixed(16)
  if (text.includes(".")) text = text.replace(/0+$/, "").replace(/\.$/, "")
  return text
}

/** Format a computed token amount for an input field. */
export function amountForInput(token, value) {
  if (!Number.isFinite(value) || value <= 0) return ""
  if (isXrp(token)) return trimLp(Math.round(value * 1e6) / 1e6)
  return trimLp(value)
}

/** reserve_inc (drops) from a server_state result. */
export function reserveIncFromServerState(result) {
  const ledger = result?.state?.validated_ledger || {}
  const value = ledger.reserve_inc ?? result?.state?.reserve_inc
  if (value == null) return null
  return String(value)
}
