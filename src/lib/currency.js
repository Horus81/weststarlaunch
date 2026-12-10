import { hexToText, textToHex } from "./hex.js"

const STANDARD_CHARACTERS = /^[A-Za-z0-9?!@#$%^&*<>(){}\[\]|]+$/
const HEX_40 = /^[0-9A-Fa-f]{40}$/
const XRP_CANONICAL = "0000000000000000000000005852500000000000"

export function encodeCurrencyCode(input) {
  const ticker = String(input ?? "").trim()
  if (!ticker) {
    return { ok: false, error: "Enter a ticker." }
  }
  if (/\s/.test(ticker)) {
    return { ok: false, error: "The ticker cannot contain spaces." }
  }
  if (HEX_40.test(ticker)) {
    return fromRawHex(ticker.toUpperCase())
  }
  if (/^xrp$/i.test(ticker)) {
    return {
      ok: false,
      error: "That ticker reads as XRP. XRP is the native currency, so this token needs a different name.",
    }
  }
  if (ticker.length === 3 && STANDARD_CHARACTERS.test(ticker)) {
    return { ok: true, code: ticker, form: "standard", ticker }
  }
  const bytes = new TextEncoder().encode(ticker)
  if (bytes.length > 20) {
    return { ok: false, error: "That ticker is longer than 20 bytes. Shorten it." }
  }
  if (bytes[0] === 0) {
    return { ok: false, error: "That ticker cannot be encoded safely." }
  }
  const code = textToHex(ticker).padEnd(40, "0")
  if (code.length !== 40 || code.startsWith("00")) {
    return { ok: false, error: "Could not encode that ticker." }
  }
  return { ok: true, code, form: "hex", ticker }
}

function fromRawHex(code) {
  if (code === "0".repeat(40) || code === XRP_CANONICAL) {
    return { ok: false, error: "That code is reserved by the ledger." }
  }
  if (code.startsWith("00")) {
    return {
      ok: false,
      error: "A non-standard code should not start with 00. If you wanted a 3-character ticker, type those 3 characters instead.",
    }
  }
  let ticker = code
  try {
    const trimmed = code.replace(/(00)+$/i, "")
    const text = trimmed ? hexToText(trimmed) : ""
    if (text && [...text].every((char) => {
      const point = char.codePointAt(0)
      return point >= 32 && point !== 127
    })) {
      ticker = text
    }
  } catch {
    ticker = code
  }
  if (/^xrp$/i.test(ticker)) {
    return {
      ok: false,
      error: "That ticker reads as XRP. XRP is the native currency, so this token needs a different name.",
    }
  }
  return { ok: true, code, form: "hex", ticker }
}

export function decodeCurrencyCode(code) {
  const value = String(code ?? "")
  if (value.length === 3) return value
  if (!HEX_40.test(value)) return value
  const trimmed = value.replace(/(00)+$/i, "")
  if (!trimmed) return ""
  try {
    const text = hexToText(trimmed)
    if ([...text].every((char) => {
      const point = char.codePointAt(0)
      return point >= 32 && point !== 127
    })) {
      return text
    }
  } catch {
    return value.toUpperCase()
  }
  return value.toUpperCase()
}

export function describeCurrency(result) {
  if (!result?.ok) return result?.error || "Enter a ticker."
  if (result.form === "standard") {
    return `Standard 3-character code: ${result.code}`
  }
  const same = result.ticker === result.code
  return same
    ? `Non-standard 40-character code: ${result.code}`
    : `Non-standard code for “${result.ticker}”: ${result.code}`
}
