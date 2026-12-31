// Verified badges and token links for the West Star Wallet page.
//
// Verified badges come only from the Gates of Lera verified-wallets registry in content/kyc.js,
// and use the status that registry records (platform-admin, kyc-verified, kyb-verified).
// Token links come from the links already checked for West Star Swap (content/swap.js) first,
// then from XRPLMeta token metadata. Only https:// links are ever shown.

import { VERIFIED_WALLETS, VERIFIED_STATUS_LABELS, TOKEN_VERIFICATION_BADGES } from "../../content/kyc.js"
import { liveVerifiedEntry, tokenVerificationBadge } from "./kyc-gate.js"
import { SWAP_TOKENS, WSTAR } from "../../content/swap.js"

// ---- verified wallets ---------------------------------------------------------------------------

// Registry entry for an XRPL address, or null.
export function verifiedWallet(address) {
  const text = String(address || "").trim()
  if (!text) return null
  const listed = VERIFIED_WALLETS.find((entry) => entry.chain === "xrpl" && entry.address === text)
  if (listed) return listed
  // Wallets the live Didit bridge confirmed as verified during this visit.
  const live = liveVerifiedEntry(text)
  return live && live.chain === "xrpl" ? live : null
}

// Badge for a verified XRPL address: { status, label, short, note } or null.
// label is the full text ("KYC Verified ✓"), short is for token cards ("KYC ✓").
/** Badge shown on a WSTAR token card; the issuer's own account badge remains unchanged. */
export function wstarTokenBadge(address) {
  if (String(address || "").trim() !== WSTAR.issuer) return null
  const badge = tokenVerificationBadge(WSTAR)
  if (badge.key !== "creator-platform-owner" && badge.key !== "creator-kyc-verified") return null
  return {
    status: badge.key,
    tone: badge.tone,
    label: badge.label + " ✓",
    short: badge.label + " ✓",
    note: badge.note,
  }
}

export function verifiedBadge(address) {
  const entry = verifiedWallet(address)
  if (entry) {
    const base = VERIFIED_STATUS_LABELS[entry.status]
    if (!base) return null
    const short = entry.status === "kyc-verified" ? "KYC" : entry.status === "kyb-verified" ? "KYB" : "Verified"
    return {
      status: entry.status,
      label: base + " ✓",
      short: short + " ✓",
      note: entry.label ? base + ": " + entry.label + "." : base + ".",
    }
  }
  const text = String(address || "").trim()
  if (!text) return null
  const verificationOf = (item) => item.creatorWallet ? tokenVerificationBadge(item).key : item.verification
  const token = [WSTAR, ...SWAP_TOKENS].filter(Boolean).find(
    (item) => !item.native && item.issuer === text && (
      verificationOf(item) === "creator-kyc-verified"
      || verificationOf(item) === "kyb-verified"
      || verificationOf(item) === "official-stablecoin"
    )
  )
  if (!token) return null
  const verification = verificationOf(token)
  const meta = TOKEN_VERIFICATION_BADGES[verification]
  if (!meta) return null
  const short = verification === "creator-kyc-verified"
    ? "Creator KYC"
    : verification === "official-stablecoin"
      ? "Official Stablecoin"
      : "KYB"
  return {
    status: verification,
    tone: meta.tone || "green",
    label: meta.label + " ✓",
    short: short + " ✓",
    note: meta.note || meta.label + ".",
  }
}

// ---- token links --------------------------------------------------------------------------------

export const MAX_TOKEN_LINKS = 4

// Only https:// links without credentials.
export function safeHttpsUrl(value) {
  const text = String(value ?? "").trim()
  if (!text || text.length > 2000) return ""
  try {
    const url = new URL(text)
    if (url.protocol !== "https:" || url.username || url.password) return ""
    return url.toString()
  } catch {
    return ""
  }
}

// Pill label from the link's host (and XRPLMeta's type/title when present).
export function linkLabel(url, hint = "") {
  let host = ""
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
  } catch {
    return "Website"
  }
  const is = (domain) => host === domain || host.endsWith("." + domain)
  if (is("x.com") || is("twitter.com")) return "X"
  if (is("t.me") || is("telegram.me") || is("telegram.org")) return "Telegram"
  if (is("discord.gg") || is("discord.com")) return "Discord"
  if (is("facebook.com") || is("fb.com")) return "Facebook"
  if (is("instagram.com")) return "Instagram"
  if (is("youtube.com") || is("youtu.be")) return "YouTube"
  if (is("tiktok.com")) return "TikTok"
  if (is("reddit.com")) return "Reddit"
  if (is("linkedin.com")) return "LinkedIn"
  if (is("github.com") || is("github.io")) return "GitHub"
  if (/website|site|homepage/i.test(String(hint))) return "Website"
  return "Website"
}

function sameCurrency(a, b) {
  return String(a || "").toUpperCase() === String(b || "").toUpperCase()
}

// Links already checked for West Star Swap, for a known token (matched on currency AND issuer).
export function knownTokenLinks(currency, issuer, native = false) {
  if (native || currency === "XRP") {
    const xrp = SWAP_TOKENS.find((token) => token.native)
    return xrp ? linksFromInfo(xrp.info) : []
  }
  const all = [WSTAR, ...SWAP_TOKENS].filter(Boolean)
  const token = all.find((item) => !item.native && item.issuer === issuer && sameCurrency(item.currency, currency))
  return token ? linksFromInfo(token.info) : []
}

function linksFromInfo(info) {
  if (!info) return []
  return [info.website, info.githubSite, info.xUrl].map(safeHttpsUrl).filter(Boolean).map((url) => ({ url, label: linkLabel(url) }))
}

// Links from an XRPLMeta v2 token reply (meta.token.urls, plus meta.issuer.urls if present).
export function linksFromXrplMeta(payload) {
  const lists = [payload?.meta?.token?.urls, payload?.meta?.issuer?.urls]
  const out = []
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    for (const item of list) {
      const raw = typeof item === "string" ? item : item?.url
      const url = safeHttpsUrl(raw)
      if (url) out.push({ url, label: linkLabel(url, (item && (item.title || item.type)) || "") })
    }
  }
  return out
}

function dedupeKey(url) {
  try {
    const u = new URL(url)
    return (u.hostname.toLowerCase().replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + u.search).toLowerCase()
  } catch {
    return url
  }
}

// Known links first, then XRPLMeta links, https only, no duplicates, at most MAX_TOKEN_LINKS.
export function mergeTokenLinks(...lists) {
  const seen = new Set()
  const out = []
  for (const list of lists) {
    for (const link of list || []) {
      const url = safeHttpsUrl(link?.url)
      if (!url) continue
      const key = dedupeKey(url)
      if (seen.has(key)) continue
      const label = link.label || linkLabel(url)
      // One website pill per site: skip a second "Website" link on a host already shown.
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "")
      if (label === "Website" && out.some((item) => item.label === "Website" && new URL(item.url).hostname.toLowerCase().replace(/^www\./, "") === host)) continue
      seen.add(key)
      out.push({ url, label })
      if (out.length >= MAX_TOKEN_LINKS) return out
    }
  }
  return out
}

// XRPLMeta replies cached per token, shared with nothing else: key -> payload (null = none).
const metaCache = new Map()
const metaKey = (currency, issuer) => String(currency || "").toUpperCase() + ":" + String(issuer || "")

export function cachedTokenMeta(currency, issuer) {
  return metaCache.get(metaKey(currency, issuer))
}

export async function fetchTokenMeta(currency, issuer, { fetchFn = globalThis.fetch, timeoutMs = 7000 } = {}) {
  const key = metaKey(currency, issuer)
  if (metaCache.has(key)) return metaCache.get(key)
  if (!currency || !issuer || currency === "XRP") return null
  const url = "https://s1.xrplmeta.org/v2/token/" + encodeURIComponent(String(currency).toUpperCase()) + ":" + encodeURIComponent(issuer)
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  let payload = null
  try {
    const response = await fetchFn(url, { signal: controller?.signal, headers: { accept: "application/json" } })
    if (response.ok) payload = await response.json()
  } catch {
    payload = null
  } finally {
    if (timer) clearTimeout(timer)
  }
  metaCache.set(key, payload)
  return payload
}
