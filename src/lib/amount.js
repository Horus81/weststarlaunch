export function xrpToDrops(xrp, { allowZero = false } = {}) {
  const value = String(xrp ?? "").trim()
  if (!/^\d+(\.\d+)?$/.test(value)) {
    throw new Error("Enter an XRP amount as a decimal number, such as 25 or 0.5.")
  }
  const [whole, fraction = ""] = value.split(".")
  if (fraction.length > 6) {
    throw new Error("XRP amounts support at most 6 decimal places.")
  }
  const drops = BigInt(whole) * 1_000_000n + BigInt((fraction || "0").padEnd(6, "0"))
  if (drops < 0n || (drops === 0n && !allowZero)) {
    throw new Error("The XRP amount must be greater than zero.")
  }
  return drops.toString()
}

export function dropsToXrp(drops) {
  const value = BigInt(drops)
  if (value < 0n) throw new Error("A drop amount cannot be negative.")
  const whole = value / 1_000_000n
  const fraction = (value % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "")
  return fraction ? `${whole}.${fraction}` : whole.toString()
}

export function addXrp(left, right) {
  const sum = BigInt(xrpToDrops(left, { allowZero: true })) + BigInt(xrpToDrops(right, { allowZero: true }))
  return dropsToXrp(sum)
}

export function normalizeIssuedValue(value) {
  const raw = String(value ?? "").trim()
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    throw new Error("Enter the supply as a positive number, without commas or scientific notation.")
  }
  let [whole, fraction = ""] = raw.split(".")
  whole = whole.replace(/^0+/, "") || "0"
  fraction = fraction.replace(/0+$/, "")
  if (whole === "0" && !fraction) {
    throw new Error("Supply must be greater than zero.")
  }
  const significant = `${whole === "0" ? "" : whole}${fraction}`
  if (significant.length > 16) {
    throw new Error("Supply can have at most 16 significant digits.")
  }
  if (whole.length > 17 || fraction.length > 15) {
    throw new Error("That supply is outside the range the ledger can store.")
  }
  return fraction ? `${whole}.${fraction}` : whole
}

export function sameIssuedValue(left, right) {
  return normalizeIssuedValue(left) === normalizeIssuedValue(right)
}

export function issuedAtLeast(actual, minimum) {
  const left = decimalToParts(normalizeIssuedValue(actual))
  const right = decimalToParts(normalizeIssuedValue(minimum))
  const scale = Math.max(left.scale, right.scale)
  const a = left.digits * 10n ** BigInt(scale - left.scale)
  const b = right.digits * 10n ** BigInt(scale - right.scale)
  return a >= b
}

function decimalToParts(value) {
  const [whole, fraction = ""] = value.split(".")
  return {
    digits: BigInt(`${whole}${fraction}`),
    scale: fraction.length,
  }
}
