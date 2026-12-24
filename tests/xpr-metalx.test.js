import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  METALX_CONTRACT, assetString, buildSwapMemo, buildSwapTransfer, fetchMetalXPools, findRoutes, formatUnits,
  parseAmountToUnits, parseAsset, parsePools, parseSwapMemo, poolSummary, quoteHop, quoteMetalXSwap,
  reachableTokens, tokensFromPools, tradablePools,
} from "../src/lib/metalx.js"
import { loadWebAuthAccount, saveWebAuthAccount, transactionIdOf, webAuthAccount, xprExplorerTxUrl, WEBAUTH_ACCOUNT_KEY } from "../src/lib/webauth.js"
import { checkWalletVerification, gateAllows, parseWalletInput, verifyPageUrl } from "../src/lib/kyc-gate.js"
import { VERIFIED_WALLETS, ownerXprAccounts } from "../content/kyc.js"

// Live proton.swaps rows read from XPR Network Mainnet on Dec 23, 2026.
const ROWS = [
  { lt_symbol: "8,XPRUSDC", pool1: { quantity: "650872274.8549 XPR", contract: "eosio.token" }, pool2: { quantity: "907599.675810 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,XPRLOAN", pool1: { quantity: "583534573.6121 XPR", contract: "eosio.token" }, pool2: { quantity: "3712907705.9878 LOAN", contract: "loan.token" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,METAXPR", pool1: { quantity: "7124367.37874307 METAL", contract: "xtokens" }, pool2: { quantity: "378009306.4851 XPR", contract: "eosio.token" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,METAXMD", pool1: { quantity: "5470477.40757703 METAL", contract: "xtokens" }, pool2: { quantity: "404336.066415 XMD", contract: "xmd.token" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,USDTUSD", pool1: { quantity: "204.906139 XUSDT", contract: "xtokens" }, pool2: { quantity: "7433.468945 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 5 }, active: 1, amplifier: 5000 },
  { lt_symbol: "8,MINTXPR", pool1: { quantity: "16191577.9091 MINT", contract: "mint.token" }, pool2: { quantity: "159898.4533 XPR", contract: "eosio.token" }, fee: { exchange_fee: 20 }, active: 0, amplifier: 0 },
  { lt_symbol: "8,BCHUSDC", pool1: { quantity: "0.00000000 XBCH", contract: "xtokens" }, pool2: { quantity: "0.000000 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
]

describe("Metal X pool parsing", () => {
  it("parses asset quantities with precision", () => {
    assert.deepEqual(parseAsset("650872274.8549 XPR"), { text: "650872274.8549 XPR", units: 6508722748549n, precision: 4, symbol: "XPR" })
    assert.equal(parseAsset("7124367.37874307 METAL").precision, 8)
    assert.equal(parseAsset("nonsense"), null)
  })

  it("formats units and parses user input", () => {
    assert.equal(formatUnits(100321229n, 6, "XUSDC"), "100.321229 XUSDC")
    assert.equal(formatUnits(5n, 4), "0.0005")
    assert.equal(assetString(720080000n, 4, "XPR"), "72008.0000 XPR")
    assert.equal(parseAmountToUnits("1,000.5", 4), 10005000n)
    assert.equal(parseAmountToUnits(".25", 6), 250000n)
    assert.equal(parseAmountToUnits("1.23456", 4), null)
    assert.equal(parseAmountToUnits("abc", 4), null)
  })

  it("uses the LT symbol name as the pool id", () => {
    const pools = parsePools(ROWS)
    assert.equal(pools.length, 7)
    assert.equal(pools[0].id, "XPRUSDC")
    assert.equal(pools[0].a.symbol, "XPR")
    assert.equal(pools[0].b.contract, "xtokens")
    assert.equal(pools[0].lpFee, 20)
  })

  it("keeps only active constant-product pools with liquidity", () => {
    const ids = tradablePools(parsePools(ROWS)).map((p) => p.id)
    assert.deepEqual(ids, ["XPRUSDC", "XPRLOAN", "METAXPR", "METAXMD"])
  })

  it("lists tokens and reachable tokens", () => {
    const pools = parsePools(ROWS)
    const tokens = tokensFromPools(tradablePools(pools))
    assert.equal(tokens.get("XMD").contract, "xmd.token")
    assert.equal(tokens.get("LOAN").precision, 4)
    const reach = reachableTokens(pools, "XMD")
    assert.ok(reach.includes("METAL"))
    assert.ok(reach.includes("XPR"))
    assert.ok(reach.includes("LOAN"))
    assert.ok(!reach.includes("XUSDT"))
  })

  it("summarizes a pool for the pools view", () => {
    const s = poolSummary(parsePools(ROWS)[0])
    assert.equal(s.pair, "XPR / XUSDC")
    assert.ok(Math.abs(s.priceBperA - 907599.67581 / 650872274.8549) < 1e-15)
    assert.ok(Math.abs(s.feePercent - 0.3) < 1e-9)
  })
})

describe("Metal X swap quotes", () => {
  // Pool state BEFORE d3rozzrlaacp swapped 72008 XPR -> 100.421651 XUSDC (tx 7ad16baa24be...), a 100%-discount account.
  // The swaplog shows the reserves after the swap: 650872274.8549 XPR / 907599.675810 XUSDC.
  const after = parsePools([
    { lt_symbol: "8,XPRUSDC", pool1: { quantity: "650800266.8549 XPR", contract: "eosio.token" }, pool2: { quantity: "907700.097461 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  ])[0]

  it("matches the constant-product output of a real on-chain swap when fees are zero", () => {
    const pool = { ...after, lpFee: 0 }
    const hop = quoteHop(pool, "XPR", 720080000n, 0)
    assert.equal(hop.out, 100421651n)
  })

  it("charges the 0.10% protocol fee and the 0.20% pool fee", () => {
    const hop = quoteHop(after, "XPR", 720080000n, 10)
    assert.equal(hop.protocolInFee, 720080n)
    // About 0.30% below the feeless output of 100.421651.
    const ratio = Number(hop.out) / 100421651
    assert.ok(ratio > 0.9969 && ratio < 0.9971, "ratio " + ratio)
  })

  it("quotes in the reverse direction", () => {
    const hop = quoteHop(after, "XUSDC", 100000000n, 10)
    assert.equal(hop.to, "XPR")
    assert.ok(hop.out > 0n)
  })

  it("computes min received from slippage and reports impact and fee", () => {
    const pools = parsePools(ROWS)
    const q = quoteMetalXSwap(pools, "XPR", "XUSDC", 720080000n, 1)
    assert.deepEqual(q.pools, ["XPRUSDC"])
    assert.equal(q.minOut, (q.amountOut * 9900n) / 10000n)
    assert.ok(Math.abs(q.feePercent - 0.3) < 1e-9)
    assert.ok(q.priceImpact > 0.3 && q.priceImpact < 0.4)
    assert.ok(q.executionPrice < q.spotPrice)
  })

  it("finds the best multi-hop route", () => {
    const pools = parsePools(ROWS)
    const routes = findRoutes(pools, "LOAN", "XMD").map((r) => r.map((p) => p.id).join(">"))
    assert.ok(routes.includes("XPRLOAN>METAXPR>METAXMD"))
    const q = quoteMetalXSwap(pools, "XMD", "LOAN", 100000000n, 0.5)
    assert.deepEqual(q.pools, ["METAXMD", "METAXPR", "XPRLOAN"])
    assert.ok(q.amountOut > 0n)
    assert.ok(Math.abs(q.feePercent - 0.9) < 1e-9)
  })

  it("returns null when there is no route or the amount is zero", () => {
    const pools = parsePools(ROWS)
    assert.equal(quoteMetalXSwap(pools, "XPR", "XUSDT", 10000n, 1), null)
    assert.equal(quoteMetalXSwap(pools, "XPR", "XUSDC", 0n, 1), null)
    assert.equal(quoteMetalXSwap(pools, "XPR", "XPR", 10000n, 1), null)
  })
})

describe("Metal X swap memo and action", () => {
  it("formats single and multi-hop memos", () => {
    assert.equal(buildSwapMemo(["XPRUSDC"], 100321229n), "XPRUSDC,100321229")
    assert.equal(buildSwapMemo(["XPRLOAN", "XPRUSDC", "USDTUSD"], 21061579n), "XPRLOAN>XPRUSDC>USDTUSD,21061579")
    assert.equal(buildSwapMemo("METAXPR", 1n), "METAXPR,1")
  })

  it("rejects bad pool names", () => {
    assert.throws(() => buildSwapMemo(["bad pool"], 1n))
    assert.throws(() => buildSwapMemo([], 1n))
  })

  it("parses real memos", () => {
    assert.deepEqual(parseSwapMemo("XPRUSDC,100321229"), { pools: ["XPRUSDC"], minOut: 100321229n })
    assert.deepEqual(parseSwapMemo("METAXPR>METAXMD,1"), { pools: ["METAXPR", "METAXMD"], minOut: 1n })
    assert.equal(parseSwapMemo("deposit,1"), null)
  })

  it("builds the transfer to proton.swaps", () => {
    const action = buildSwapTransfer({
      account: "christopherw", permission: "active",
      token: { symbol: "XPR", contract: "eosio.token", precision: 4 },
      amountUnits: 720080000n, pools: ["XPRUSDC"], minOut: 100321229n,
    })
    assert.deepEqual(action, {
      account: "eosio.token",
      name: "transfer",
      authorization: [{ actor: "christopherw", permission: "active" }],
      data: { from: "christopherw", to: METALX_CONTRACT, quantity: "72008.0000 XPR", memo: "XPRUSDC,100321229" },
    })
    assert.throws(() => buildSwapTransfer({ account: "", token: { symbol: "XPR", contract: "eosio.token", precision: 4 }, amountUnits: 1n, pools: ["XPRUSDC"], minOut: 1n }))
  })

  it("reads live pools from Mainnet through injected fetch", async () => {
    const calls = []
    const fake = async (url, init) => {
      calls.push(url)
      if (url.startsWith("https://rpc.api.mainnet.metalx.com")) throw new Error("down")
      return { ok: true, json: async () => ({ rows: ROWS }) }
    }
    const pools = await fetchMetalXPools({ fetch: fake })
    assert.equal(pools.length, 7)
    assert.equal(calls.length, 2)
    assert.match(calls[1], /proton\.greymass\.com\/v1\/chain\/get_table_rows$/)
  })
})

describe("WebAuth session helpers", () => {
  function memoryStorage() {
    const m = new Map()
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }
  }

  it("remembers and clears the connected account", () => {
    const s = memoryStorage()
    assert.equal(loadWebAuthAccount(s), "")
    saveWebAuthAccount("christopherw", s)
    assert.equal(s.m.get(WEBAUTH_ACCOUNT_KEY), "christopherw")
    assert.equal(loadWebAuthAccount(s), "christopherw")
    saveWebAuthAccount("", s)
    assert.equal(loadWebAuthAccount(s), "")
    s.setItem(WEBAUTH_ACCOUNT_KEY, "<script>")
    assert.equal(loadWebAuthAccount(s), "")
  })

  it("reads transaction ids from WebAuth results", () => {
    assert.equal(transactionIdOf({ processed: { id: "abc" } }), "abc")
    assert.equal(transactionIdOf({ transaction_id: "def" }), "def")
    assert.equal(transactionIdOf(null), "")
    assert.equal(xprExplorerTxUrl("abc"), "https://explorer.xprnetwork.org/transaction/abc")
    assert.equal(xprExplorerTxUrl(""), "")
  })

  it("reports no account before connecting", () => {
    assert.equal(webAuthAccount(), null)
  })
})

describe("KYC gate for XPR accounts", () => {
  it("pre-approves the owner account christopherw", () => {
    assert.ok(ownerXprAccounts.includes("christopherw"))
    assert.ok(VERIFIED_WALLETS.some((w) => w.chain === "xpr" && w.address === "christopherw"))
    for (const input of ["christopherw", "@christopherw", "@ChristopherW"]) {
      const check = checkWalletVerification(input)
      assert.equal(check.chain, "xpr")
      assert.equal(check.verified, true, input)
      assert.equal(gateAllows(input).allowed, true, input)
    }
  })

  it("blocks unverified XPR accounts", () => {
    for (const input of ["someuser1", "@someuser1", "@xrptotal"]) {
      assert.equal(checkWalletVerification(input).verified, false, input)
      assert.equal(gateAllows(input).allowed, false, input)
    }
    assert.equal(gateAllows("").allowed, false)
  })

  it("does not confuse an XPR name with an XRPL registry entry", () => {
    assert.equal(parseWalletInput("@christopherw").chain, "xpr")
    assert.equal(checkWalletVerification("christopherw", [{ address: "christopherw", chain: "xrpl", status: "platform-admin" }]).verified, false)
  })

  it("links to verification with the XPR account prefilled", () => {
    assert.equal(verifyPageUrl("@christopherw"), "./verify.html?wallet=%40christopherw")
  })
})

describe("XPR tab wiring", () => {
  const page = readFileSync(new URL("../src/pages/swap.js", import.meta.url), "utf8")
  const ui = readFileSync(new URL("../src/pages/swap-xpr.js", import.meta.url), "utf8")

  it("adds the XPR Network tab and keeps XRPL as default", () => {
    assert.match(page, /tab\("xpr", "XPR Network", "Live · Metal X"\)/)
    assert.match(page, /tab: "xrpl"/)
    assert.match(page, /xprTabNodes\(main\)/)
  })

  it("wires WebAuth connect, disconnect and switch account", () => {
    assert.match(ui, /id: "xpr-connect"/)
    assert.match(ui, /id: "xpr-disconnect"/)
    assert.match(ui, /id: "xpr-switch"/)
    assert.match(ui, /transactWebAuth\(\[action\]\)/)
    assert.match(ui, /restoreWebAuth\("mainnet"\)/)
  })
})
