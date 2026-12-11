export function createOrderId(date = new Date(), random = randomSuffix) {
  const year = date.getUTCFullYear()
  const month = String(date.getUTCMonth() + 1).padStart(2, "0")
  const day = String(date.getUTCDate()).padStart(2, "0")
  return `WSL-${year}${month}${day}-${random(4)}`
}

function randomSuffix(length) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")
}

export function safeMediaSrc(value) {
  const raw = String(value ?? "").trim()
  if (!raw) return ""
  if (/^(javascript|data|vbscript):/i.test(raw)) return ""
  if (/^https:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      return url.protocol === "https:" ? url.toString() : ""
    } catch {
      return ""
    }
  }
  if (/^(\.\/|\/)?[\w./-]+$/.test(raw)) return raw
  return ""
}

export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || "").trim())
}
