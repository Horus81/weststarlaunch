import { afterEach, beforeEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { SWAP_TOKENS, WSTAR } from "../content/swap.js"

const originalFetch = globalThis.fetch
const originalWebSocket = globalThis.WebSocket
let serial = 0
const xrp = SWAP_TOKENS.find((t) => t.id === "xrp")
const wstar = { ...WSTAR, id: "wstar" }
const mccoy = SWAP_TOKENS.find((t) => t.id === "mccoy")

const reply = (result, status = 200) => new Response(JSON.stringify({ result }), { status, headers: { "content-type": "application/json" } })
const same = (a, b) => a?.currency === b?.currency && (a?.issuer || "") === (b?.issuer || "")
const issue = (t) => t.native ? { currency: "XRP" } : { currency: t.currency, issuer: t.issuer }

beforeEach(() => {
  globalThis.WebSocket = class {
    constructor() { throw new Error("WebSocket disabled in test") }
  }
})
afterEach(() => {
  globalThis.fetch = originalFetch
  globalThis.WebSocket = originalWebSocket
})

describe("swap quote reliability", () => {
  for (const mode of ["tooBusy", "HTTP 429"]) {
    it("switches to another XRPL server immediately on " + mode, async () => {
      const net = await import("../src/lib/swap-net.js?case=" + (++serial))
      const calls = []
      globalThis.fetch = async (url) => {
        calls.push(String(url))
        if (String(url).includes("xrplcluster.com")) {
          return mode === "HTTP 429" ? reply({}, 429) : reply({ status: "error", error: "tooBusy" })
        }
        return reply({ status: "success", value: 1 })
      }
      const started = Date.now()
      const first = await net.xrplRequest("amm_info", { asset: { currency: "XRP" } })
      assert.equal(first.server, "xrpl.ws")
      assert.ok(Date.now() - started < 850, "failover should not wait for same-server retries")
      assert.deepEqual(calls.map((u) => new URL(u).hostname), ["xrplcluster.com", "xrpl.ws"])
      await net.xrplRequest("amm_info", { asset: { currency: "XRP" } })
      assert.equal(new URL(calls[2]).hostname, "xrpl.ws")
    })
  }

  it("returns quotes for several tokens in both directions and reuses pool reads", async () => {
    const quotes = await import("../src/lib/swap-quote.js?case=" + (++serial))
    const pools = []
    globalThis.fetch = async (_url, options) => {
      const { method, params } = JSON.parse(options.body)
      const p = params[0]
      if (method === "book_offers") return reply({ status: "success", offers: [] })
      assert.equal(method, "amm_info")
      pools.push([p.asset, p.asset2])
      const token = [wstar, mccoy].find((t) =>
        (same(p.asset, issue(xrp)) && same(p.asset2, issue(t))) ||
        (same(p.asset2, issue(xrp)) && same(p.asset, issue(t))))
      if (!token) return reply({ status: "error", error: "actNotFound" })
      return reply({ status: "success", amm: {
        account: "pool-" + token.id, amount: "1000000000",
        amount2: { ...issue(token), value: "1000000" }, trading_fee: 1000,
      } })
    }
    for (const token of [wstar, mccoy]) {
      const sell = await quotes.quoteSwap({ from: token, to: xrp, amountIn: 1000 })
      assert.equal(sell.ok, true)
      assert.ok(sell.amountOut > 0 && sell.amountOut < 1)
      const before = pools.filter(([a, b]) => [a, b].some((x) => same(x, issue(token))) && [a, b].some((x) => same(x, issue(xrp)))).length
      const buy = await quotes.quoteSwap({ from: xrp, to: token, amountIn: 1 })
      assert.equal(buy.ok, true)
      assert.ok(buy.amountOut > 0 && buy.amountOut < 1000)
      const after = pools.filter(([a, b]) => [a, b].some((x) => same(x, issue(token))) && [a, b].some((x) => same(x, issue(xrp)))).length
      assert.equal(before, 1)
      assert.equal(after, 1)
    }
  })

  it("stops an outdated quote before reading bridge routes", async () => {
    const quotes = await import("../src/lib/swap-quote.js?case=" + (++serial))
    let calls = 0
    globalThis.fetch = async (_url, options) => {
      calls += 1
      const { method } = JSON.parse(options.body)
      return reply(method === "book_offers" ? { status: "success", offers: [] } : { status: "error", error: "actNotFound" })
    }
    await assert.rejects(
      quotes.quoteSwap({ from: wstar, to: xrp, amountIn: 10, isStale: () => true }),
      (error) => error.code === "STALE_QUOTE",
    )
    assert.equal(calls, 2)
  })
})
