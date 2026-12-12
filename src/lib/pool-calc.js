// Starting-price math for an XRPL AMM pool, plus number reading and formatting.
// The starting price of a pool is the ratio of the two amounts that go in. Nothing here predicts a price.

const MAX_NUMBER = 1e24

// Reads a number a person typed. Accepts commas, spaces and underscores as separators.
// Returns { ok: true, value } or { ok: false, empty: true } or { ok: false, error }.
export function parseAmount(text) {
  const raw = String(text ?? "").trim()
  if (!raw) return { ok: false, empty: true }
  const cleaned = raw.replace(/[,\s_]/g, "")
  if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
    return { ok: false, error: "Use digits and commas only, for example 1,000,000,000." }
  }
  const value = Number(cleaned)
  if (!Number.isFinite(value) || value > MAX_NUMBER) return { ok: false, error: "That number is too large." }
  return { ok: true, value }
}

// Works out the starting figures. xrpUsd may be null when no price is known; the USD fields are then null.
export function computePool({ supply, poolTokens, poolXrp, xrpUsd = null }) {
  const errors = []
  if (!(supply > 0)) errors.push("Enter the total tokens minted.")
  if (!(poolTokens > 0)) errors.push("Enter how many tokens go into the pool.")
  if (!(poolXrp > 0)) errors.push("Enter how much XRP goes into the pool.")
  if (supply > 0 && poolTokens > supply) errors.push("The pool cannot hold more tokens than you mint.")
  if (errors.length) return { ok: false, errors }
  const priceXrp = poolXrp / poolTokens
  const haveUsd = Number.isFinite(xrpUsd) && xrpUsd > 0
  const heldBack = supply - poolTokens
  return {
    ok: true,
    priceXrp,
    priceUsd: haveUsd ? priceXrp * xrpUsd : null,
    poolValueXrp: poolXrp * 2,
    poolValueUsd: haveUsd ? poolXrp * 2 * xrpUsd : null,
    supplyValueXrp: supply * priceXrp,
    supplyValueUsd: haveUsd ? supply * priceXrp * xrpUsd : null,
    poolShare: poolTokens / supply,
    heldBack,
    heldBackShare: heldBack / supply,
    heldBackValueXrp: heldBack * priceXrp,
  }
}

// Trading fee is optional. Returns { ok, value } with value in percent, 0 to 1.
export function parseFeePercent(text) {
  const parsed = parseAmount(text)
  if (parsed.empty) return { ok: true, value: null }
  if (!parsed.ok) return parsed
  if (parsed.value > 1) return { ok: false, error: "The ledger allows a trading fee from 0 to 1 percent." }
  return { ok: true, value: parsed.value }
}

function trimZeros(text) {
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text
}

function group(intText) {
  return intText.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
}

// Formats a positive or zero number so tiny values never collapse to 0.
// Values from 1e-9 up are written out in full (0.000000123). Smaller ones use scientific notation.
export function formatNumber(value, { minFraction = 0, maxFraction = 6 } = {}) {
  if (!Number.isFinite(value)) return "—"
  if (value === 0) return minFraction ? (0).toFixed(minFraction) : "0"
  const sign = value < 0 ? "-" : ""
  const a = Math.abs(value)
  let out
  if (a >= 1e15) {
    out = trimExp(a.toExponential(3))
  } else if (a >= 1000) {
    const [i, f = ""] = a.toFixed(2).split(".")
    out = trimZeros(group(i) + "." + f)
  } else if (a >= 1e-9) {
    const digits = a >= 1 ? maxFraction : Math.min(20, Math.ceil(-Math.log10(a)) + 3)
    out = trimZeros(a.toFixed(digits))
  } else {
    out = trimExp(a.toExponential(3))
  }
  if (minFraction && !out.includes("e")) {
    const [i, f = ""] = out.split(".")
    if (f.length < minFraction) out = i + "." + f.padEnd(minFraction, "0")
  }
  return sign + out
}

function trimExp(text) {
  const [m, e] = text.split("e")
  return trimZeros(m) + "e" + e.replace("+", "")
}

export function formatUsd(value) {
  if (value == null) return "—"
  return "$" + formatNumber(value, { minFraction: 2, maxFraction: 2 })
}

export function formatXrp(value) {
  if (value == null) return "—"
  return formatNumber(value) + " XRP"
}

export function formatPercent(fraction) {
  if (!Number.isFinite(fraction)) return "—"
  const pct = fraction * 100
  if (pct === 0) return "0%"
  if (pct < 0.01) return "less than 0.01%"
  if (pct >= 99.995 && pct < 100) return "99.99%"
  return trimZeros(pct.toFixed(2)) + "%"
}

// Whole-number style count of tokens, with commas.
export function formatCount(value) {
  if (!Number.isFinite(value)) return "—"
  if (value >= 1e15) return trimExp(value.toExponential(3))
  if (value >= 1000) return group(Math.round(value).toString())
  return trimZeros(value.toFixed(4))
}

// "1.2 million", "3.4 billion". Empty string below one million.
export function compactWords(value) {
  if (!Number.isFinite(value) || Math.abs(value) < 1e6) return ""
  if (Math.abs(value) >= 1e15) return ""
  return new Intl.NumberFormat("en-US", { notation: "compact", compactDisplay: "long", maximumFractionDigits: 2 }).format(value)
}

// Puts commas in what a person is typing and keeps the cursor where it was.
export function groupTypedNumber(text, caret = text.length) {
  const before = String(text).slice(0, caret).replace(/[^\d.]/g, "")
  const keep = before.length
  let clean = String(text).replace(/[^\d.]/g, "")
  const firstDot = clean.indexOf(".")
  if (firstDot !== -1) clean = clean.slice(0, firstDot + 1) + clean.slice(firstDot + 1).replace(/\./g, "")
  const [int, frac] = clean.split(".")
  const grouped = group(int) + (frac !== undefined ? "." + frac : "")
  let seen = 0
  let pos = 0
  while (pos < grouped.length && seen < Math.min(keep, clean.length)) {
    if (grouped[pos] !== ",") seen += 1
    pos += 1
  }
  return { text: grouped, caret: pos }
}
