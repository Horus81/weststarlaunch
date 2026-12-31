// Verification gate for West Star Launch pages.
// Pure functions: wallet format checks, the verified-wallets registry lookup,
// the Didit hosted link builder, and Token Info badge selection.
import { isValidClassicAddress } from "xrpl"
import { KYC_CONFIG, TOKEN_VERIFICATION_BADGES, VERIFIED_STATUS_LABELS, VERIFIED_WALLETS } from "../../content/kyc.js"

/** Antelope/XPR account names: 1-12 chars of a-z, 1-5 and dots; a short name may end in dots? keep simple. */
const XPR_NAME = /^[a-z1-5.]{1,12}$/

/**
 * Check a wallet typed or connected by the user.
 * Accepts an XRPL classic address (r...) or an XPR account name, with or without a leading @.
 */
export function parseWalletInput(raw) {
  const text = String(raw ?? "").trim()
  if (!text) return { ok: false, empty: true, error: "Enter your XRPL address or XPR account." }
  if (/^s[1-9A-HJ-NP-Za-km-z]{20,}$/.test(text.replace(/\s+/g, "")) || /^\d{6}(\s+\d{6}){7}$/.test(text)) {
    return { ok: false, error: "That looks like a secret key. Never enter your secret key or recovery words anywhere." }
  }
  if (/^r/.test(text)) {
    if (isValidClassicAddress(text)) return { ok: true, chain: "xrpl", wallet: text }
    return { ok: false, error: "That is not a valid XRPL address. It starts with r and is 25–35 characters." }
  }
  const name = (text.startsWith("@") ? text.slice(1) : text).toLowerCase()
  if (XPR_NAME.test(name) && /[a-z1-5]/.test(name) && !name.startsWith(".") && !name.endsWith(".")) {
    return { ok: true, chain: "xpr", wallet: name }
  }
  if (text.startsWith("@") || /^[a-zA-Z1-5.]+$/.test(text)) {
    return { ok: false, error: "That is not a valid XPR account. Use 1–12 lowercase letters a–z, digits 1–5 and dots." }
  }
  return { ok: false, error: "Enter an XRPL address (starts with r) or an XPR account (@name)." }
}

function registryKey(chain, wallet) {
  return chain === "xpr" ? "@" + wallet.toLowerCase() : wallet
}

/**
 * Look up a wallet in the verified registry.
 * Also honours wallets the live Didit bridge confirmed as verified (see fetchWalletVerification),
 * so every page that calls this (or gateAllows) unlocks as soon as the bridge answers.
 */
export function checkWalletVerification(address, registry = VERIFIED_WALLETS) {
  const parsed = parseWalletInput(address)
  if (!parsed.ok) return { ...parsed, verified: false }
  const key = registryKey(parsed.chain, parsed.wallet)
  let entry = (registry || []).find((item) => registryKey(item.chain || "xrpl", String(item.address || "").replace(/^@/, "")) === key
    && (item.chain || "xrpl") === parsed.chain
    && Object.prototype.hasOwnProperty.call(VERIFIED_STATUS_LABELS, item.status))
  let live = false
  if (!entry) {
    const fromBridge = liveVerified.get(liveKey(parsed.chain, parsed.wallet))
    if (fromBridge) {
      entry = fromBridge
      live = true
    }
  }
  return {
    ok: true,
    chain: parsed.chain,
    wallet: parsed.wallet,
    verified: Boolean(entry),
    status: entry ? entry.status : "unverified",
    statusLabel: entry ? VERIFIED_STATUS_LABELS[entry.status] : "Not verified",
    label: entry?.label || "",
    live,
  }
}

// ---- live Didit verification bridge -------------------------------------------------------------
// Wallets the bridge reported as verified during this page visit: "xrpl:r..." / "xpr:name" -> entry.
const liveVerified = new Map()
// Latest individual Didit KYC details, separate from platform access.
const diditStatus = new Map()
// Recent bridge answers (verified or not), so repeated checks within ~30 s do not re-fetch.
const statusCache = new Map()
const inflight = new Map()
export const BRIDGE_CACHE_MS = 30000
const BRIDGE_TIMEOUT_MS = 8000
const VERIFIED_STATUSES = ["kyc-verified", "kyb-verified", "platform-admin"]

function liveKey(chain, wallet) {
  return chain + ":" + (chain === "xpr" ? String(wallet).toLowerCase() : wallet)
}

/** Bridge base URL without a trailing slash, or "" when not configured. */
export function bridgeBaseUrl(config = KYC_CONFIG) {
  const url = String(config?.bridgeApiUrl ?? "").trim().replace(/\/+$/, "")
  return /^https:\/\//i.test(url) ? url : ""
}

/** Wallet text sent to the bridge: XRPL address as-is, XPR account as @name. */
function bridgeWalletText(parsed) {
  return parsed.chain === "xpr" ? "@" + parsed.wallet : parsed.wallet
}

/** The live bridge record for a wallet confirmed verified, or null. Used by wallet badge helpers. */
export function liveVerifiedEntry(address) {
  const parsed = parseWalletInput(address)
  if (!parsed.ok) return null
  return liveVerified.get(liveKey(parsed.chain, parsed.wallet)) || null
}

/** Individual Didit KYC approval, or null. Platform-admin access and KYB alone do not count. */
export function diditKycVerification(address) {
  const parsed = parseWalletInput(address)
  if (!parsed.ok) return null
  const key = liveKey(parsed.chain, parsed.wallet)
  if (diditStatus.has(key)) return diditStatus.get(key)
  const listed = VERIFIED_WALLETS.find((item) => (item.chain || "xrpl") === parsed.chain
    && registryKey(item.chain || "xrpl", String(item.address || "").replace(/^@/, "")) === registryKey(parsed.chain, parsed.wallet))
  return listed?.status === "kyc-verified" ? { verifiedAt: listed.verifiedAt || null } : null
}

/** Forget cached bridge answers (tests). */
export function clearBridgeCache() {
  liveVerified.clear()
  diditStatus.clear()
  statusCache.clear()
  inflight.clear()
}

async function fetchJsonWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(url, controller ? { ...init, signal: controller.signal } : init)
    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }
    return { response, data }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Ask the live Didit bridge whether a wallet is verified.
 * Returns the same shape as checkWalletVerification plus { source: "bridge" | "local" | "cache", bridgeOk }.
 * Falls back to the built-in registry (content/kyc.js) when the bridge is not configured, offline,
 * slow, or returns an error, so the 5 owner wallets always stay verified.
 * options: { fetchImpl, force, now, cacheMs, timeoutMs, config, registry }
 */
export async function fetchWalletVerification(wallet, options = {}) {
  const local = () => ({ ...checkWalletVerification(wallet, options.registry), source: "local", bridgeOk: false })
  const parsed = parseWalletInput(wallet)
  if (!parsed.ok) return local()
  const base = bridgeBaseUrl(options.config || KYC_CONFIG)
  const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch : null)
  if (!base || !fetchImpl) return local()

  const key = liveKey(parsed.chain, parsed.wallet)
  const now = options.now ?? Date.now()
  const cacheMs = options.cacheMs ?? BRIDGE_CACHE_MS
  const cached = statusCache.get(key)
  if (!options.force && cached && now - cached.at < cacheMs) {
    return { ...checkWalletVerification(wallet, options.registry), source: "cache", bridgeOk: true, bridge: cached.data }
  }
  if (!options.force && inflight.has(key)) return inflight.get(key)

  const task = (async () => {
    try {
      const { response, data } = await fetchJsonWithTimeout(
        fetchImpl,
        base + "/api/status?wallet=" + encodeURIComponent(bridgeWalletText(parsed)),
        { method: "GET", headers: { Accept: "application/json" }, cache: "no-store" },
        options.timeoutMs ?? BRIDGE_TIMEOUT_MS,
      )
      if (!response.ok || !data || typeof data !== "object") return local()
      const status = String(data.status || "")
      const matches = (!data.wallet || data.wallet === parsed.wallet || data.wallet === bridgeWalletText(parsed))
        && (!data.chain || data.chain === parsed.chain)
      let kyc = null
      if (matches && data.verified === true) {
        if (Object.prototype.hasOwnProperty.call(data, "kycVerified")) {
          if (data.kycVerified === true && typeof data.kycVerifiedAt === "string" && Number.isFinite(Date.parse(data.kycVerifiedAt))) {
            kyc = { verifiedAt: data.kycVerifiedAt }
          }
        } else if (status === "kyc-verified") {
          // Compatibility with older bridge responses for ordinary wallets.
          kyc = { verifiedAt: data.verifiedAt || null }
        }
      }
      diditStatus.set(key, kyc)
      if (data.verified === true && VERIFIED_STATUSES.includes(status)) {
        liveVerified.set(key, {
          address: parsed.wallet,
          chain: parsed.chain,
          status,
          label: "Verified through Didit",
        })
      }
      statusCache.set(key, { at: options.now ?? Date.now(), data })
      return { ...checkWalletVerification(wallet, options.registry), source: "bridge", bridgeOk: true, bridge: data }
    } catch {
      return local()
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, task)
  return task
}

/**
 * Create a Didit verification session bound to a wallet through the bridge.
 * type is "kyc" (individual) or "kyb" (small business).
 * Returns { ok: true, url, session_id } or { ok: false, error }.
 */
export async function createVerificationSession(wallet, type = "kyc", options = {}) {
  const parsed = parseWalletInput(wallet)
  if (!parsed.ok) return { ok: false, error: parsed.error || "Enter your XRPL address or XPR account." }
  const kind = type === "kyb" ? "kyb" : "kyc"
  const base = bridgeBaseUrl(options.config || KYC_CONFIG)
  const fetchImpl = options.fetchImpl || (typeof fetch === "function" ? fetch : null)
  if (!base || !fetchImpl) return { ok: false, error: "The verification bridge is not configured." }
  try {
    const { response, data } = await fetchJsonWithTimeout(
      fetchImpl,
      base + "/api/session",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ wallet: bridgeWalletText(parsed), type: kind }),
      },
      options.timeoutMs ?? 15000,
    )
    if (!response.ok || !data || typeof data.url !== "string") {
      return { ok: false, error: (data && typeof data.error === "string" && data.error) || "Could not start the Didit verification." }
    }
    let target
    try {
      target = new URL(data.url)
    } catch {
      return { ok: false, error: "Didit returned an unexpected link." }
    }
    if (target.protocol !== "https:") return { ok: false, error: "Didit returned an unexpected link." }
    return { ok: true, url: target.toString(), session_id: typeof data.session_id === "string" ? data.session_id : "" }
  } catch {
    return { ok: false, error: "Could not reach the verification bridge. Please try again." }
  }
}

/**
 * May this wallet use a platform action (swap, create pool, add/withdraw liquidity, create token)?
 * options.requireKycGate defaults to KYC_CONFIG.requireKycGate.
 */
export function gateAllows(address, options = {}) {
  const required = options.requireKycGate ?? KYC_CONFIG.requireKycGate
  if (!required) return { allowed: true, enforced: false, check: address ? checkWalletVerification(address, options.registry) : null }
  if (!address) return { allowed: false, enforced: true, check: null, reason: "Connect or enter a wallet first." }
  const check = checkWalletVerification(address, options.registry)
  return { allowed: Boolean(check.ok && check.verified), enforced: true, check, reason: check.ok && check.verified ? "" : "KYC or KYB verification is required." }
}

/** Link to the verification page, with the wallet pre-filled when known. */
export function verifyPageUrl(wallet, config = KYC_CONFIG) {
  const base = config.verifyPage || "./verify.html"
  const parsed = wallet ? parseWalletInput(wallet) : null
  if (!parsed?.ok) return base
  const value = parsed.chain === "xpr" ? "@" + parsed.wallet : parsed.wallet
  return base + "?wallet=" + encodeURIComponent(value)
}

/** Is a Didit hosted link configured and safe (https)? */
export function diditLinkReady(url) {
  const text = String(url ?? "").trim()
  if (!text) return false
  try {
    return new URL(text).protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Build the Didit hosted verification link for a wallet.
 * Returns { ready: false } while no link is configured, so the page shows the preview state.
 */
export function buildDiditUrl(kind, wallet, config = KYC_CONFIG) {
  const base = String((kind === "kyb" ? config.kybVerificationUrl : config.kycVerificationUrl) ?? "").trim()
  if (!diditLinkReady(base)) return { ready: false, url: "" }
  const url = new URL(base)
  const parsed = wallet && config.attachVendorData ? parseWalletInput(wallet) : null
  if (parsed?.ok) {
    const value = parsed.chain === "xpr" ? "@" + parsed.wallet : parsed.wallet
    url.searchParams.set(config.diditVendorParam || "vendor_data", value)
  }
  return { ready: true, url: url.toString(), bound: Boolean(parsed?.ok) }
}

/** Token Info badge for a token, from its "verification" field. Unknown or missing -> Not Verified. */
export function tokenVerificationBadge(token) {
  if (!token || token.id === "custom") {
    return { key: "community-unverified", ...TOKEN_VERIFICATION_BADGES["community-unverified"] }
  }
  let key = token.verification && TOKEN_VERIFICATION_BADGES[token.verification] ? token.verification : "community-unverified"
  if (token.creatorWallet && key === "platform-verified") {
    const creator = checkWalletVerification(token.creatorWallet)
    if (diditKycVerification(token.creatorWallet)) key = "creator-kyc-verified"
    else if (creator.verified && creator.status === "platform-admin") key = "creator-platform-owner"
  }
  if (token.creatorWallet && (key === "kyb-pending" || key === "community-unverified")) {
    const creator = liveVerifiedEntry(token.creatorWallet)
    if (creator?.status === "kyc-verified") key = "creator-kyc-verified"
    else if (creator?.status === "kyb-verified") key = "kyb-verified"
  }
  return { key, ...TOKEN_VERIFICATION_BADGES[key] }
}
