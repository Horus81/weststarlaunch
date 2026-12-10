export function bytesToHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("").toUpperCase()
}

export function hexToBytes(hex) {
  const clean = String(hex).trim()
  if (!/^[0-9A-Fa-f]*$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error("Invalid hexadecimal.")
  }
  const bytes = new Uint8Array(clean.length / 2)
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

export function textToHex(text) {
  return bytesToHex(new TextEncoder().encode(String(text)))
}

export function hexToText(hex) {
  return new TextDecoder("utf-8", { fatal: true }).decode(hexToBytes(hex))
}
