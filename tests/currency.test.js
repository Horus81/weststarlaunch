import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { decodeCurrencyCode, encodeCurrencyCode } from "../src/lib/currency.js"

describe("currency codes", () => {
  it("keeps a standard 3-character code, including lowercase", () => {
    assert.deepEqual(encodeCurrencyCode("USD"), { ok: true, code: "USD", form: "standard", ticker: "USD" })
    assert.equal(encodeCurrencyCode("usd").code, "usd")
    assert.equal(encodeCurrencyCode("US$").form, "standard")
  })

  it("encodes longer tickers as 40 hex characters that do not start with 00", () => {
    const west = encodeCurrencyCode("WEST")
    assert.equal(west.ok, true)
    assert.equal(west.form, "hex")
    assert.equal(west.code, "5745535400000000000000000000000000000000")
    assert.equal(encodeCurrencyCode("RLUSD").code, "524C555344000000000000000000000000000000")
    assert.equal(encodeCurrencyCode("DOLLARDOO").code, "444F4C4C4152444F4F0000000000000000000000")
    assert.equal(encodeCurrencyCode("DOLLARYDOO").code, "444F4C4C415259444F4F00000000000000000000")
    assert.equal(encodeCurrencyCode("SOLO").code.length, 40)
    assert.equal(encodeCurrencyCode("SOLO").code.startsWith("00"), false)
  })

  it("encodes a 3-character ticker that is not in the standard set", () => {
    assert.equal(encodeCurrencyCode("A-B").code, "412D420000000000000000000000000000000000")
  })

  it("round-trips readable tickers", () => {
    for (const ticker of ["USD", "WEST", "RLUSD", "DOLLARDOO", "WGD"]) {
      const encoded = encodeCurrencyCode(ticker)
      assert.equal(encoded.ok, true)
      assert.equal(decodeCurrencyCode(encoded.code), ticker)
    }
  })

  it("accepts an existing 40-hex code and rejects reserved or 00-prefixed ones", () => {
    const code = encodeCurrencyCode("WEST").code
    assert.equal(encodeCurrencyCode(code).code, code)
    assert.equal(encodeCurrencyCode("0".repeat(40)).ok, false)
    assert.equal(encodeCurrencyCode(`00${"11".repeat(19)}`).ok, false)
    assert.equal(encodeCurrencyCode("0000000000000000000000005852500000000000").ok, false)
  })

  it("rejects XRP and lookalikes", () => {
    for (const ticker of ["XRP", "xrp", "Xrp"]) {
      assert.equal(encodeCurrencyCode(ticker).ok, false)
    }
    const lookalike = encodeCurrencyCode("xrp")
    assert.match(lookalike.error, /XRP/)
  })

  it("rejects empty, spaced, and over-long tickers", () => {
    assert.equal(encodeCurrencyCode("  ").ok, false)
    assert.equal(encodeCurrencyCode("AB C").ok, false)
    assert.equal(encodeCurrencyCode("A".repeat(21)).ok, false)
    assert.equal(encodeCurrencyCode("A".repeat(20)).ok, true)
  })
})
