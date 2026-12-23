import { BLACKHOLE_REGULAR_KEY } from "./transactions.js"

// Xaman does not let third-party websites sign SetRegularKey or AccountSet (Disable Master Key).
// Xaman's Help Center sends people to XRP Tools for these two transactions.
// xrpl.services/tools answers 404 on a direct visit (checked Dec 22, 2026), while the home page
// opens XRPL Tools with "Sign in with Xaman", "Set Regular Key" and "Account Set".
export const XRPL_SERVICES_URL = "https://xrpl.services/"
export { BLACKHOLE_REGULAR_KEY }

export const LOCK_STEP_IDS = ["regularKey", "disableMaster"]

export function isLockStep(id) {
  return LOCK_STEP_IDS.includes(id)
}

// checks.regularKey = { ok: keyOk }, checks.disableMaster = { ok: disabled && keyOk, disabled, keyOk }
export function lockStepState(stepId, checks = {}) {
  const hole = checks.disableMaster || {}
  const keyOk = Boolean(checks.regularKey?.ok || hole.keyOk)
  const disabled = Boolean(hole.disabled)
  if (stepId === "regularKey") {
    if (keyOk) return { done: true, label: "Verified on the ledger", text: "The issuer's regular key is set to " + BLACKHOLE_REGULAR_KEY + "." }
    return { done: false, label: "Not done yet", text: "The ledger does not show the lock address as the issuer's regular key yet." }
  }
  if (stepId === "disableMaster") {
    if (disabled) return { done: true, label: "Verified on the ledger", text: "The issuer's master key is disabled." }
    return { done: false, label: "Not done yet", text: "The ledger does not show the issuer's master key as disabled yet." }
  }
  return { done: false, label: "", text: "" }
}

export function blackholeComplete(checks = {}) {
  const hole = checks.disableMaster || {}
  const keyOk = Boolean(checks.regularKey?.ok || hole.keyOk)
  return keyOk && Boolean(hole.disabled)
}

// Disable Master Key is only safe once the regular key points at the lock address.
export function disableMasterUnlocked(checks = {}) {
  const hole = checks.disableMaster || {}
  return Boolean(checks.regularKey?.ok || hole.keyOk)
}
