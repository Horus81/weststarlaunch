// Holder trust lines for XRPL issued tokens ("Set Trustline" on token cards).
// Pure helpers plus read-only ledger lookups. Signing happens in the user's own wallet (see ui/trustline-ui.js).
import { decodeCurrencyCode, encodeCurrencyCode } from "./currency.js"
import { LP_CURRENCY_RE } from "./pool-board.js"

// tfSetNoRipple: the holder's side of the line does not allow rippling. Standard for holders.
export const TF_SET_NO_RIPPLE = 0x00020000
// Used when a token's total supply is not known.
export const DEFAULT_TRUST_LIMIT = "1000000000000"

// Known fixed supplies, matched on issuer AND currency.
export const KNOWN_SUPPLIES = [
  { symbol: "WSTAR", currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw", supply: "10000000" },
  { symbol: "McCoyCoin", currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF", supply: "1000000000" },
]

/** Canonical currency code: 3-character codes stay, longer tickers become 40-character hex. */
export function canonicalCurrency(currency) {
  const value = String(currency || "").trim()
  if (!value) return ""
  if (value.length === 3) return value.toUpperCase()
  if (/^[0-9A-Fa-f]{40}$/.test(value)) return value.toUpperCase()
  const encoded = encodeCurrencyCode(value)
  return encoded.ok ? String(encoded.code).toUpperCase() : value.toUpperCase()
}

export function sameTrustCurrency(a, b) {
  return canonicalCurrency(a) === canonicalCurrency(b)
}

export function isLpCurrency(currency) {
  return LP_CURRENCY_RE.test(String(currency || ""))
}

/** True for an XRPL issued token (not native XRP, not an AMM LP token). */
export function isIssuedXrplToken(token) {
  if (!token || token.native) return false
  const currency = String(token.currency || "")
  const issuer = String(token.issuer || "")
  if (!currency || !issuer) return false
  if (currency.toUpperCase() === "XRP") return false
  if (isLpCurrency(currency)) return false
  if (token.chain === "xpr" || token.network === "xpr") return false
  return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)
}

export function trustlineKey(currency, issuer) {
  return canonicalCurrency(currency) + ":" + String(issuer || "")
}

export function trustLimitFor(token) {
  if (token?.supply && Number(token.supply) > 0) return String(token.supply)
  const known = KNOWN_SUPPLIES.find((item) => item.issuer === token?.issuer && sameTrustCurrency(item.currency, token?.currency))
  return known ? known.supply : DEFAULT_TRUST_LIMIT
}

/** TrustSet for a holder. LimitAmount uses the token's fixed supply when known. */
export function buildHolderTrustSet({ account, currency, issuer, limit }) {
  if (!account) throw new Error("Connect a wallet first.")
  if (!isIssuedXrplToken({ currency, issuer })) throw new Error("This asset does not use a trust line.")
  if (account === issuer) throw new Error("This wallet is the issuer of this token, so it does not need a trust line for it.")
  const value = String(limit || trustLimitFor({ currency, issuer }))
  if (!(Number(value) > 0)) throw new Error("The trust line limit must be more than zero.")
  return {
    TransactionType: "TrustSet",
    Account: account,
    LimitAmount: { currency: canonicalCurrency(currency), issuer, value },
    Flags: TF_SET_NO_RIPPLE,
  }
}

/**
 * Find this account's trust line for a token in account_lines output.
 * Returns { has, balance, limit, line } . A line whose limit is 0 and balance is 0 counts as not set.
 */
export function trustLineState(lines, currency, issuer) {
  const line = (lines || []).find((item) => item && item.account === issuer && sameTrustCurrency(item.currency, currency))
  if (!line) return { has: false, balance: 0, limit: 0, line: null }
  const limit = Number(line.limit)
  const balance = Number(line.balance)
  return { has: limit > 0 || balance !== 0, balance, limit, line }
}

/** Read every trust line of an account (follows markers). request(command, params) returns the result. */
export async function readAccountLines(request, account) {
  const lines = []
  let marker
  for (let page = 0; page < 20; page += 1) {
    const params = { account, ledger_index: "validated", limit: 400 }
    if (marker) params.marker = marker
    const result = await request("account_lines", params)
    if (result?.error) {
      if (result.error === "actNotFound") return []
      throw new Error("Could not read trust lines: " + result.error)
    }
    lines.push(...(result?.lines || []))
    marker = result?.marker
    if (!marker) break
  }
  return lines
}

/** Fallback link for people who are not connected: XRP Tools on xrpl.services opens a trust line form. */
export function trustlineFallbackUrl(token) {
  const params = new URLSearchParams({
    issuer: String(token.issuer || ""),
    currency: canonicalCurrency(token.currency),
    limit: trustLimitFor(token),
  })
  return "https://xrpl.services/?" + params.toString()
}

export function tokenSymbolOf(token) {
  return token?.symbol || decodeCurrencyCode(token?.currency) || String(token?.currency || "token")
}
