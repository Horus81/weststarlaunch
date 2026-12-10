import { isValidClassicAddress, isValidXAddress } from "xrpl"
import { BLACKHOLE_REGULAR_KEY } from "./transactions.js"

export function classifyAddressInput(raw) {
  const value = String(raw ?? "").trim()
  if (!value) return { ok: false, empty: true }
  const compact = value.replace(/\s+/g, "")
  const secretNumbers = /^\d{6}(?:\s+\d{6}){7}$/.test(value)
  const seed = /^s[1-9A-HJ-NP-Za-km-z]{20,}$/.test(compact)
  if (secretNumbers || seed) return { ok: false, rejectedSecret: true }
  if (isValidXAddress(value)) return { ok: false, xAddress: true }
  if (!isValidClassicAddress(value)) return { ok: false, invalid: true }
  if (value === BLACKHOLE_REGULAR_KEY) return { ok: false, blackhole: true }
  return { ok: true, address: value }
}

export function addressError(result) {
  if (result.ok) return ""
  if (result.empty) return "Enter a public address."
  if (result.rejectedSecret) {
    return "That is not a public address. If you pasted secret numbers, they were not saved. Paste only the address that starts with r."
  }
  if (result.xAddress) return "Paste the classic address that starts with r, not an X-address."
  if (result.blackhole) return "That address is the lock address. It cannot be your issuer or your distribution account."
  return "That is not a public XRP address. It should start with r."
}
