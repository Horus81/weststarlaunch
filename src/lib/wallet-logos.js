// Token logos for the West Star Wallet page.
// 1. Known tokens reuse the logos already shipped with the site (public/logos, also used by West Star Swap
//    and the site xrp-ledger.toml), matched on currency AND issuer.
// 2. Any other XRPL token asks XRPLMeta (v2 token endpoint) for its icon, HTTPS only.
// 3. With no logo, the card shows a circular monogram of the ticker.

export const KNOWN_LOGOS = [
  { symbol: "XRP", currency: "XRP", issuer: "", logo: "./logos/xrp.svg", native: true },
  { symbol: "WSTAR", currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw", logo: "./logos/wstar.png" },
  { symbol: "RLUSD", currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", logo: "./logos/rlusd.png" },
  { symbol: "USDC", currency: "5553444300000000000000000000000000000000", issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE", logo: "./logos/usdc.svg" },
  { symbol: "RCH", currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f", logo: "./logos/rch.jpg" },
  // Active McCoyCoin issuer only, never the retired issuer.
  { symbol: "McCoyCoin", currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF", logo: "./logos/mccoy.png" },
  { symbol: "SLHI", currency: "534C484900000000000000000000000000000000", issuer: "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4", logo: "./logos/slhi.jpg" },
  { symbol: "MCH", currency: "MCH", issuer: "rsX7fQMqFQqGb4HWbXK99ZgxUgSAzX73b6", logo: "./logos/mch.jpg" },
]

export const XRPLMETA_BASE = "https://s1.xrplmeta.org/v2/token/"

function sameCurrency(a, b) {
  return String(a || "").toUpperCase() === String(b || "").toUpperCase()
}

// Local logo for a known token, or "" when the token is not one of ours.
export function knownLogo(currency, issuer, native = false) {
  if (native || currency === "XRP") return KNOWN_LOGOS.find((item) => item.native)?.logo || ""
  const found = KNOWN_LOGOS.find((item) => !item.native && item.issuer === issuer && sameCurrency(item.currency, currency))
  return found ? found.logo : ""
}

// Only https:// image URLs (or the site's own ./logos/ files) are allowed.
export function safeLogoUrl(value) {
  const text = String(value ?? "").trim()
  if (!text || text.length > 2000) return ""
  if (/^\.\/logos\/[A-Za-z0-9._-]+$/.test(text)) return text
  try {
    const url = new URL(text)
    if (url.username || url.password) return ""
    if (url.protocol === "https:") return url.toString()
    // Plain http is only allowed for the site's own logo files on a local preview.
    if (url.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(url.hostname) && url.pathname.includes("/logos/")) return url.toString()
    return ""
  } catch {
    return ""
  }
}

export function xrplMetaUrl(currency, issuer) {
  if (!currency || !issuer || currency === "XRP") return ""
  return XRPLMETA_BASE + encodeURIComponent(String(currency).toUpperCase()) + ":" + encodeURIComponent(issuer)
}

// Icon from an XRPLMeta token reply: token icon first, then issuer icon.
export function logoFromXrplMeta(payload) {
  const token = safeLogoUrl(payload?.meta?.token?.icon)
  if (token) return token
  return safeLogoUrl(payload?.meta?.issuer?.icon)
}

// First 2-3 letters/digits of the ticker for the monogram fallback.
export function monogramText(symbol) {
  const clean = String(symbol || "").replace(/[^A-Za-z0-9]/g, "")
  if (!clean) return "?"
  if (clean.length <= 3) return clean.toUpperCase()
  return clean.slice(0, 2).toUpperCase()
}

export function logoKey(currency, issuer) {
  return String(currency || "").toUpperCase() + ":" + String(issuer || "")
}

// Cache of remote lookups: key -> url ("" means none). Shared across refreshes.
const remoteCache = new Map()

export function cachedRemoteLogo(currency, issuer) {
  return remoteCache.get(logoKey(currency, issuer))
}

export async function fetchRemoteLogo(currency, issuer, { fetchFn = globalThis.fetch, timeoutMs = 7000 } = {}) {
  const key = logoKey(currency, issuer)
  if (remoteCache.has(key)) return remoteCache.get(key)
  const url = xrplMetaUrl(currency, issuer)
  if (!url) return ""
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  let logo = ""
  try {
    const response = await fetchFn(url, { signal: controller?.signal, headers: { accept: "application/json" } })
    if (response.ok) logo = logoFromXrplMeta(await response.json())
  } catch {
    logo = ""
  } finally {
    if (timer) clearTimeout(timer)
  }
  remoteCache.set(key, logo)
  return logo
}

// CSS url() value for a validated logo, safe to put in a custom property.
export function cssLogoUrl(url) {
  const safe = safeLogoUrl(url)
  if (!safe) return ""
  return 'url("' + safe.replace(/["\\]/g, "") + '")'
}
