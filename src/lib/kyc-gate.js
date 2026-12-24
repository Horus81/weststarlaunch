// Verification gate for the unlisted West Star Launch preview.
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

/** Look up a wallet in the verified registry. */
export function checkWalletVerification(address, registry = VERIFIED_WALLETS) {
  const parsed = parseWalletInput(address)
  if (!parsed.ok) return { ...parsed, verified: false }
  const key = registryKey(parsed.chain, parsed.wallet)
  const entry = (registry || []).find((item) => registryKey(item.chain || "xrpl", String(item.address || "").replace(/^@/, "")) === key
    && (item.chain || "xrpl") === parsed.chain
    && Object.prototype.hasOwnProperty.call(VERIFIED_STATUS_LABELS, item.status))
  return {
    ok: true,
    chain: parsed.chain,
    wallet: parsed.wallet,
    verified: Boolean(entry),
    status: entry ? entry.status : "unverified",
    statusLabel: entry ? VERIFIED_STATUS_LABELS[entry.status] : "Not verified",
    label: entry?.label || "",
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
  const key = token.verification && TOKEN_VERIFICATION_BADGES[token.verification] ? token.verification : "community-unverified"
  return { key, ...TOKEN_VERIFICATION_BADGES[key] }
}
