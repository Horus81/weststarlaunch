import { textToHex } from "./hex.js"

export const BLACKHOLE_REGULAR_KEY = "rrrrrrrrrrrrrrrrrrrrBZbvji"
export const ASF_DEFAULT_RIPPLE = 8
export const ASF_DISABLE_MASTER = 4
export const ASF_ALLOW_TRUST_LINE_CLAWBACK = 16
export const ASF_ALLOW_TRUST_LINE_LOCKING = 17
export const LSF_DEFAULT_RIPPLE = 0x00800000
export const LSF_DISABLE_MASTER = 0x00100000
export const LSF_ALLOW_TRUST_LINE_CLAWBACK = 0x80000000
export const LSF_ALLOW_TRUST_LINE_LOCKING = 0x40000000
export const TF_TWO_ASSET = 0x00100000

export function encodeDomain(domain) {
  let value = String(domain ?? "").trim().toLowerCase()
  value = value.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "")
  if (!value) throw new Error("Enter a domain, or leave it blank.")
  if (value.length > 256) throw new Error("That domain is too long.")
  if (!/^[a-z0-9.-]+$/.test(value) || !value.includes(".") || value.startsWith(".") || value.endsWith(".")) {
    throw new Error("Use a plain domain such as example.com, without https:// or a path.")
  }
  return textToHex(value)
}

export function hasLedgerFlag(flags, flag) {
  return (BigInt(flags || 0) & BigInt(flag)) === BigInt(flag)
}

export function buildAccountFlagSet({ account, flag }) {
  return {
    TransactionType: "AccountSet",
    Account: account,
    SetFlag: flag,
  }
}

export function buildIssuerAccountSet({ account, domain = "" }) {
  const tx = {
    TransactionType: "AccountSet",
    Account: account,
    SetFlag: ASF_DEFAULT_RIPPLE,
  }
  if (String(domain).trim()) tx.Domain = encodeDomain(domain)
  return tx
}

export function buildTrustSet({ account, issuer, currency, supply }) {
  return {
    TransactionType: "TrustSet",
    Account: account,
    LimitAmount: {
      currency,
      issuer,
      value: supply,
    },
  }
}

export function buildSupplyPayment({ issuer, distribution, currency, supply }) {
  return {
    TransactionType: "Payment",
    Account: issuer,
    Destination: distribution,
    Amount: {
      currency,
      issuer,
      value: supply,
    },
  }
}

export function buildFeePayment({ account, destination, drops, memo }) {
  return {
    TransactionType: "Payment",
    Account: account,
    Destination: destination,
    Amount: String(drops),
    Memos: [
      {
        Memo: {
          MemoType: textToHex("order"),
          MemoData: textToHex(memo),
          MemoFormat: textToHex("text/plain"),
        },
      },
    ],
  }
}

// A fee payment in an issued token such as USDC or RLUSD. The memo carries the order id.
export function buildTokenFeePayment({ account, destination, currency, issuer, value, memo }) {
  return {
    TransactionType: "Payment",
    Account: account,
    Destination: destination,
    Amount: { currency, issuer, value: String(value) },
    Memos: [
      {
        Memo: {
          MemoType: textToHex("order"),
          MemoData: textToHex(memo),
          MemoFormat: textToHex("text/plain"),
        },
      },
    ],
  }
}

export function buildSetRegularKey({ account }) {
  return {
    TransactionType: "SetRegularKey",
    Account: account,
    RegularKey: BLACKHOLE_REGULAR_KEY,
  }
}

export function buildDisableMaster({ account }) {
  return {
    TransactionType: "AccountSet",
    Account: account,
    SetFlag: ASF_DISABLE_MASTER,
  }
}

export function tradingFeeFromPercent(percent) {
  const value = Number(percent)
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error("The trading fee must be between 0 and 1 percent.")
  }
  const units = Math.round(value * 1000)
  if (units > 1000) throw new Error("The trading fee cannot exceed 1 percent.")
  return units
}

export function buildAmmCreate({ account, currency, issuer, tokenValue, xrpDrops, tradingFee }) {
  return {
    TransactionType: "AMMCreate",
    Account: account,
    Amount: { currency, issuer, value: tokenValue },
    Amount2: String(xrpDrops),
    TradingFee: tradingFee,
  }
}

export function buildAmmDeposit({ account, currency, issuer, tokenValue, xrpDrops }) {
  return {
    TransactionType: "AMMDeposit",
    Account: account,
    Asset: { currency, issuer },
    Asset2: { currency: "XRP" },
    Amount: { currency, issuer, value: tokenValue },
    Amount2: String(xrpDrops),
    Flags: TF_TWO_ASSET,
  }
}

export function buildAmmWithdraw({ account, currency, issuer, tokenValue, xrpDrops }) {
  return {
    TransactionType: "AMMWithdraw",
    Account: account,
    Asset: { currency, issuer },
    Asset2: { currency: "XRP" },
    Amount: { currency, issuer, value: tokenValue },
    Amount2: String(xrpDrops),
    Flags: TF_TWO_ASSET,
  }
}

export function feeMemo(orderId, networkId) {
  return `${orderId}-${networkId}`
}
