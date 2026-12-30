// Live Gates of Lera checks for XPR token issuers that are not official Metallicus contracts.
import { fetchWalletVerification } from "../lib/kyc-gate.js"
import { isValidXprAccountName, xprRegistryBadge } from "../lib/wallet-xpr.js"

const MAX_ISSUERS = 60
const MAX_CONCURRENT = 4
const checks = new Map()
const queue = []
let running = 0

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const contract = queue.shift()
    const check = checks.get(contract)
    running += 1
    fetchWalletVerification("@" + contract)
      .then((result) => {
        check.pending = false
        if (result?.verified) {
          for (const callback of check.callbacks) callback()
        }
      })
      .catch(() => {})
      .finally(() => {
        check.pending = false
        check.callbacks.clear()
        running -= 1
        pump()
      })
  }
}

/** Check an issuer once per visit. Returns true while a check is pending. */
export function whenXprIssuerVerified(contract, callback) {
  if (typeof contract !== "string" || !isValidXprAccountName(contract)) return false
  if (xprRegistryBadge(contract)) return false
  let check = checks.get(contract)
  if (!check) {
    if (checks.size >= MAX_ISSUERS) return false
    check = { pending: true, callbacks: new Set() }
    checks.set(contract, check)
    queue.push(contract)
  }
  if (!check.pending) return false
  check.callbacks.add(callback)
  // Start after the caller has registered its callback.
  queueMicrotask(pump)
  return true
}
