import { parseWalletInput } from "./kyc-gate.js"
import { classifyAddressInput } from "./address.js"
import { looksLikeXprSecret } from "./wallet-xpr.js"

export const WALLET_SECRET_MESSAGE = "That looks like a private key or recovery phrase. It was cleared and not saved. Never paste your private key or recovery words anywhere."
export const CUSTODY_PROMISE = "Your funds will be held by the licensed card issuer or stay in your own wallet — West Star Launch will never hold your money."

export function hasCardSecret(raw) {
  const text = String(raw ?? "").trim()
  if (!text) return false
  if (looksLikeXprSecret(text) || classifyAddressInput(text).rejectedSecret) return true
  const compact = text.replace(/\s+/g, "")
  return /^(0x)?[0-9a-fA-F]{64}$/.test(compact) ||
    (/^pw/i.test(compact) && compact.length > 40) ||
    /-----BEGIN .*PRIVATE KEY-----/i.test(text) ||
    /\d{6}(?:[\s,;-]+\d{6}){7}/.test(text) ||
    text.split(/[\s,;]+/).filter(Boolean).length >= 6
}

export function checkCardWallet(raw, networks = []) {
  const text = String(raw ?? "").trim()
  if (!text) return { ok: true, wallet: "" }
  if (hasCardSecret(text)) return { ok: false, rejectedSecret: true, error: WALLET_SECRET_MESSAGE }
  if (/^0x[0-9a-fA-F]{40}$/.test(text) && networks.includes("other")) return { ok: true, wallet: text }
  const parsed = parseWalletInput(text)
  if (!parsed.ok) {
    if (/secret key|recovery/i.test(parsed.error)) return { ok: false, rejectedSecret: true, error: WALLET_SECRET_MESSAGE }
    return { ok: false, error: parsed.error }
  }
  if (text.startsWith("r")) {
    const classified = classifyAddressInput(text)
    if (!classified.ok && !classified.blackhole) return { ok: false, error: "Enter your public XRP Ledger address." }
  }
  return { ok: true, wallet: parsed.chain === "xpr" ? "@" + parsed.wallet : parsed.wallet }
}

export function unsafePersonalText(raw, isEmail = false) {
  const text = String(raw ?? "").trim()
  if (!text) return false
  const local = isEmail ? text.split("@")[0] : text
  return hasCardSecret(text) || hasCardSecret(local) ||
    /\b\d{3}[- ]\d{2}[- ]\d{4}\b/.test(text) || /(?:\d[ -]?){13,19}/.test(text)
}
