const NETWORK_KEY = "wgd.network"
const ORDER_KEY = "wgd.order"
const DRAFT_KEY = "wgd.draft"
const WALLET_KEY = "wgd.wallet"
const PENDING_KEY = "wgd.pending"
const RESULT_KEY = "wgd.signResult"

// Mainnet is the default. Testnet is used only when the visitor picked it with the toggle.
export function getNetworkId() {
  try {
    return localStorage.getItem(NETWORK_KEY) === "testnet" ? "testnet" : "mainnet"
  } catch {
    return "mainnet"
  }
}

export function setNetworkId(id) {
  localStorage.setItem(NETWORK_KEY, id === "mainnet" ? "mainnet" : "testnet")
}

export function loadOrder() {
  return readJson(ORDER_KEY)
}

export function saveOrder(order) {
  writeJson(ORDER_KEY, order)
}

export function clearOrder() {
  localStorage.removeItem(ORDER_KEY)
}

export function loadDraft() {
  return readJson(DRAFT_KEY)
}

export function saveDraft(draft) {
  writeJson(DRAFT_KEY, draft)
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY)
}

export function loadWallet() {
  return readJson(WALLET_KEY)
}

export function saveWallet(wallet) {
  writeJson(WALLET_KEY, {
    provider: wallet.provider,
    account: wallet.account,
    networkId: wallet.networkId || null,
  })
}

export function clearWallet() {
  localStorage.removeItem(WALLET_KEY)
}

export function loadPending() {
  const pending = readJson(PENDING_KEY)
  if (!pending?.uuid) return null
  if (Date.now() - Number(pending.createdAt || 0) > 15 * 60 * 1000) {
    clearPending()
    return null
  }
  return pending
}

export function savePending(pending) {
  writeJson(PENDING_KEY, { ...pending, createdAt: pending.createdAt || Date.now() })
}

// A waiting Xaman request older than this can no longer be signed (Xaman requests expire after 10 minutes).
export const PENDING_STALE_MS = 12 * 60 * 1000

export function pendingIsStale(pending, now = Date.now()) {
  if (!pending) return false
  const created = Number(pending.createdAt || 0)
  if (!created) return true
  return now - created > PENDING_STALE_MS
}

// The typed lock word, ignoring spaces a phone keyboard may add and letter case.
export function lockWordMatches(word) {
  return String(word ?? "").trim().toUpperCase() === "BLACKHOLE"
}

export function clearPending() {
  localStorage.removeItem(PENDING_KEY)
}

export function loadSignResult() {
  return readJson(RESULT_KEY)
}

export function saveSignResult(result) {
  writeJson(RESULT_KEY, result)
}

export function clearSignResult() {
  localStorage.removeItem(RESULT_KEY)
}

function readJson(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value))
}
