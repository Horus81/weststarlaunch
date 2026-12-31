// Shared, read-only parsing for trust.html?token=WSTAR and wallet.html?trustline=WSTAR.
// Only tokens already listed on West Star Launch can be selected; query parameters cannot supply an issuer.
import { isIssuedXrplToken, tokenSymbolOf, trustlineKey } from "./trustline.js"

export function isTrustPage(pathname) {
  return /(?:^|\/)trust(?:\.html)?\/?$/.test(String(pathname || ""))
}

export function listedTrustTokens(...groups) {
  const seen = new Set()
  return groups.flat().filter((token) => {
    if (!isIssuedXrplToken(token)) return false
    const key = trustlineKey(token.currency, token.issuer)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function trustlinePath(token) {
  return "./trust.html?token=" + encodeURIComponent(tokenSymbolOf(token))
}

/** Returns null on the normal Wallet page. */
export function parseTrustlineLink(search, pathname, tokens) {
  const dedicated = isTrustPage(pathname)
  const params = new URLSearchParams(String(search || ""))
  if (!dedicated && !params.has("trustline")) return null
  const name = dedicated && params.has("token") ? "token" : params.has("trustline") ? "trustline" : "token"
  if (!params.has(name)) return { status: "none", token: null }
  const values = params.getAll(name)
  const value = String(values[0] || "").trim().toLowerCase()
  if (!value || values.length !== 1) return { status: "unknown", token: null }
  const matches = listedTrustTokens(tokens).filter((token) => tokenSymbolOf(token).toLowerCase() === value)
  if (matches.length !== 1) return { status: "unknown", token: null }
  return { status: "found", token: matches[0] }
}
