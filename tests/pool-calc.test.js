import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  compactWords, computePool, formatCount, formatNumber, formatPercent, formatUsd, formatXrp,
  groupTypedNumber, parseAmount, parseFeePercent,
} from "../src/lib/pool-calc.js"
import { fetchXrpUsd, PRICE_SOURCES } from "../src/lib/price.js"

describe("reading typed numbers", () => {
  it("accepts commas, spaces and decimals", () => {
    assert.deepEqual(parseAmount("1,000,000,000"), { ok: true, value: 1e9 })
    assert.deepEqual(parseAmount(" 12 500.25 "), { ok: true, value: 12500.25 })
    assert.deepEqual(parseAmount(".5"), { ok: true, value: 0.5 })
  })
  it("reports empty and bad input", () => {
    assert.equal(parseAmount("").empty, true)
    assert.equal(parseAmount("1e9").ok, false)
    assert.equal(parseAmount("-5").ok, false)
    assert.equal(parseAmount("abc").ok, false)
    assert.equal(parseAmount("1.2.3").ok, false)
  })
  it("keeps the trading fee between 0 and 1 percent and optional", () => {
    assert.deepEqual(parseFeePercent(""), { ok: true, value: null })
    assert.deepEqual(parseFeePercent("0.5"), { ok: true, value: 0.5 })
    assert.equal(parseFeePercent("1.5").ok, false)
  })
  it("adds commas while typing and keeps the cursor", () => {
    assert.deepEqual(groupTypedNumber("1000000"), { text: "1,000,000", caret: 9 })
    assert.deepEqual(groupTypedNumber("1,0000", 6), { text: "10,000", caret: 6 })
    assert.deepEqual(groupTypedNumber("1,000.50"), { text: "1,000.50", caret: 8 })
    assert.equal(groupTypedNumber("12abc3").text, "123")
  })
})

describe("starting price math", () => {
  it("is XRP in the pool divided by tokens in the pool", () => {
    const out = computePool({ supply: 1e9, poolTokens: 1e8, poolXrp: 100, xrpUsd: 0.8 })
    assert.equal(out.ok, true)
    assert.ok(Math.abs(out.priceXrp - 1e-6) < 1e-18)
    assert.ok(Math.abs(out.priceUsd - 8e-7) < 1e-18)
    assert.equal(out.poolValueXrp, 200)
    assert.ok(Math.abs(out.poolValueUsd - 160) < 1e-9)
    assert.ok(Math.abs(out.supplyValueXrp - 1000) < 1e-9)
    assert.ok(Math.abs(out.supplyValueUsd - 800) < 1e-9)
    assert.ok(Math.abs(out.poolShare - 0.1) < 1e-12)
    assert.ok(Math.abs(out.heldBackShare - 0.9) < 1e-12)
    assert.equal(out.heldBack, 9e8)
  })
  it("leaves dollar figures empty when there is no price", () => {
    const out = computePool({ supply: 1000, poolTokens: 500, poolXrp: 10, xrpUsd: null })
    assert.equal(out.priceXrp, 0.02)
    assert.equal(out.priceUsd, null)
    assert.equal(out.poolValueUsd, null)
    assert.equal(out.supplyValueUsd, null)
    assert.equal(computePool({ supply: 1000, poolTokens: 500, poolXrp: 10, xrpUsd: 0 }).priceUsd, null)
  })
  it("rejects missing amounts and a pool bigger than the supply", () => {
    assert.equal(computePool({ supply: 0, poolTokens: 1, poolXrp: 1 }).ok, false)
    assert.equal(computePool({ supply: 10, poolTokens: 0, poolXrp: 1 }).ok, false)
    assert.equal(computePool({ supply: 10, poolTokens: 1, poolXrp: 0 }).ok, false)
    const over = computePool({ supply: 10, poolTokens: 11, poolXrp: 1 })
    assert.equal(over.ok, false)
    assert.match(over.errors[0], /more tokens than you mint/)
    assert.equal(computePool({ supply: 10, poolTokens: 10, poolXrp: 1 }).ok, true)
  })
})

describe("formatting", () => {
  it("never rounds a tiny price to zero", () => {
    assert.equal(formatNumber(0.000000123), "0.000000123")
    assert.equal(formatNumber(1e-6), "0.000001")
    assert.equal(formatNumber(1.23e-10), "1.23e-10")
    assert.equal(formatNumber(5e-15), "5e-15")
    assert.notEqual(formatUsd(7.8e-7), "$0.00")
    assert.equal(formatUsd(7.8e-7), "$0.00000078")
  })
  it("formats ordinary numbers", () => {
    assert.equal(formatUsd(160), "$160.00")
    assert.equal(formatUsd(1234567.891), "$1,234,567.89")
    assert.equal(formatUsd(0.5), "$0.50")
    assert.equal(formatXrp(0.5), "0.5 XRP")
    assert.equal(formatXrp(1000), "1,000 XRP")
    assert.equal(formatNumber(2.5), "2.5")
    assert.equal(formatNumber(1e16), "1e16")
    assert.equal(formatUsd(155.5692), "$155.57")
    assert.equal(formatUsd(777.846), "$777.85")
    assert.equal(formatNumber(12.345678), "12.345678")
    assert.equal(formatUsd(null), "—")
  })
  it("formats shares and counts", () => {
    assert.equal(formatPercent(0.1), "10%")
    assert.equal(formatPercent(0.9), "90%")
    assert.equal(formatPercent(0.000001), "less than 0.01%")
    assert.equal(formatPercent(0.123456), "12.35%")
    assert.equal(formatCount(900000000), "900,000,000")
    assert.equal(compactWords(2.5e9), "2.5 billion")
    assert.equal(compactWords(999), "")
  })
})

function reply(body, ok = true, status = 200) {
  return async () => ({ ok, status, json: async () => body })
}

describe("live price lookup", () => {
  const at = new Date("2026-12-11T20:00:00Z")
  it("reads CoinGecko first", async () => {
    const fetchFn = async (url) => {
      assert.match(url, /coingecko/)
      return { ok: true, json: async () => ({ ripple: { usd: 0.7775 } }) }
    }
    const got = await fetchXrpUsd({ fetchFn, now: () => at })
    assert.deepEqual(got, { price: 0.7775, source: "CoinGecko", at })
  })
  it("falls back to Bitstamp, then Kraken", async () => {
    const calls = []
    const fetchFn = async (url) => {
      calls.push(url)
      if (/coingecko/.test(url)) return { ok: false, status: 429, json: async () => ({}) }
      if (/bitstamp/.test(url)) return { ok: true, json: async () => ({ last: "abc" }) }
      return { ok: true, json: async () => ({ error: [], result: { XXRPZUSD: { c: ["0.7776", "10"] } } }) }
    }
    const got = await fetchXrpUsd({ fetchFn, now: () => at })
    assert.equal(got.source, "Kraken")
    assert.equal(got.price, 0.7776)
    assert.equal(calls.length, 3)
  })
  it("throws when every source fails, so no fake price is shown", async () => {
    const fetchFn = async () => { throw new Error("network down") }
    await assert.rejects(fetchXrpUsd({ fetchFn }), /No price source answered/)
  })
  it("ignores zero, negative and missing prices", async () => {
    for (const body of [{ ripple: { usd: 0 } }, { ripple: { usd: -1 } }, {}]) {
      await assert.rejects(fetchXrpUsd({ fetchFn: reply(body), sources: [PRICE_SOURCES[0]] }))
    }
  })
})
