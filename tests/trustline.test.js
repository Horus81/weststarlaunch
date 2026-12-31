import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  DEFAULT_TRUST_LIMIT, TF_SET_NO_RIPPLE, buildHolderTrustSet, canonicalCurrency, isIssuedXrplToken,
  readAccountLines, trustLimitFor, trustLineState, trustlineFallbackUrl,
} from "../src/lib/trustline.js"

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const WSTAR = { currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" }
const MCCOY = { currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF" }
const HOLDER = "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"

describe("holder TrustSet", () => {
  it("builds a TrustSet with tfSetNoRipple and the fixed supply as the limit", () => {
    assert.equal(TF_SET_NO_RIPPLE, 131072)
    assert.deepEqual(buildHolderTrustSet({ account: HOLDER, ...WSTAR }), {
      TransactionType: "TrustSet",
      Account: HOLDER,
      LimitAmount: { currency: WSTAR.currency, issuer: WSTAR.issuer, value: "10000000" },
      Flags: 131072,
    })
    assert.equal(buildHolderTrustSet({ account: HOLDER, ...MCCOY }).LimitAmount.value, "1000000000")
  })

  it("uses a large default limit for tokens without a known supply", () => {
    const tx = buildHolderTrustSet({ account: HOLDER, currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f" })
    assert.equal(tx.LimitAmount.value, DEFAULT_TRUST_LIMIT)
    assert.equal(tx.LimitAmount.currency, "RCH")
  })

  it("turns a long ticker into its 40-character hex code", () => {
    assert.equal(canonicalCurrency("WSTAR"), WSTAR.currency)
    assert.equal(buildHolderTrustSet({ account: HOLDER, currency: "WSTAR", issuer: WSTAR.issuer }).LimitAmount.value, "10000000")
  })

  it("refuses XRP, LP tokens, missing wallets and the issuer itself", () => {
    assert.throws(() => buildHolderTrustSet({ account: "", ...WSTAR }), /Connect/)
    assert.throws(() => buildHolderTrustSet({ account: HOLDER, currency: "XRP", issuer: WSTAR.issuer }), /does not use/)
    assert.throws(() => buildHolderTrustSet({ account: HOLDER, currency: "03" + "AB".repeat(19), issuer: WSTAR.issuer }), /does not use/)
    assert.throws(() => buildHolderTrustSet({ account: WSTAR.issuer, ...WSTAR }), /issuer/)
  })

  it("only treats XRPL issued tokens as trust line tokens", () => {
    assert.equal(isIssuedXrplToken(WSTAR), true)
    assert.equal(isIssuedXrplToken({ currency: "XRP", native: true }), false)
    assert.equal(isIssuedXrplToken({ currency: "XRP", issuer: "" }), false)
    assert.equal(isIssuedXrplToken({ symbol: "XPR", contract: "eosio.token" }), false)
    assert.equal(isIssuedXrplToken({ currency: "03" + "AB".repeat(19), issuer: WSTAR.issuer }), false)
    assert.equal(trustLimitFor(MCCOY), "1000000000")
  })
})

describe("trust line state from account_lines", () => {
  it("detects an existing line, matching hex and ticker forms", () => {
    const lines = [{ account: WSTAR.issuer, currency: WSTAR.currency, balance: "5", limit: "10000000" }]
    assert.equal(trustLineState(lines, WSTAR.currency, WSTAR.issuer).has, true)
    assert.equal(trustLineState(lines, "WSTAR", WSTAR.issuer).has, true)
    assert.equal(trustLineState(lines, WSTAR.currency, MCCOY.issuer).has, false)
    assert.equal(trustLineState([], WSTAR.currency, WSTAR.issuer).has, false)
  })

  it("treats a zero-limit, zero-balance line as not set", () => {
    const lines = [{ account: MCCOY.issuer, currency: MCCOY.currency, balance: "0", limit: "0" }]
    assert.equal(trustLineState(lines, MCCOY.currency, MCCOY.issuer).has, false)
  })

  it("follows account_lines markers and handles unfunded accounts", async () => {
    const calls = []
    const request = async (command, params) => {
      calls.push(params)
      if (!params.marker) return { lines: [{ account: WSTAR.issuer, currency: WSTAR.currency, limit: "1", balance: "0" }], marker: "m1" }
      return { lines: [{ account: MCCOY.issuer, currency: MCCOY.currency, limit: "1", balance: "0" }] }
    }
    const lines = await readAccountLines(request, HOLDER)
    assert.equal(lines.length, 2)
    assert.equal(calls.length, 2)
    assert.deepEqual(await readAccountLines(async () => ({ error: "actNotFound" }), HOLDER), [])
  })

  it("builds the xrpl.services fallback link", () => {
    const url = new URL(trustlineFallbackUrl(WSTAR))
    assert.equal(url.origin, "https://xrpl.services")
    assert.equal(url.searchParams.get("issuer"), WSTAR.issuer)
    assert.equal(url.searchParams.get("currency"), WSTAR.currency)
    assert.equal(url.searchParams.get("limit"), "10000000")
  })
})

describe("Set Trustline on the pages", () => {
  it("adds the control to Wallet token cards and the listed XRPL tokens", () => {
    const wallet = read("src/pages/wallet.js")
    assert.match(wallet, /trustlines\.control\(\{ currency: line\.currency, issuer: line\.issuerAddress, symbol \}\)/)
    assert.match(wallet, /trustlines\.control\(\{ currency, issuer, symbol \}\)/)
    assert.match(wallet, /id: "wallet-trustlines"/)
    assert.match(wallet, /issuedByThisAccount \? null : trustlines\.control/)
  })

  it("adds the control to Swap token cards", () => {
    const swap = read("src/pages/swap.js")
    assert.match(swap, /trustlines\.control\(\{ \.\.\.WSTAR/)
    assert.match(swap, /trustlines\.control\(\{ currency: token\.currency, issuer: token\.issuer, symbol: tokenLabel\(token\) \}\)/)
    assert.match(swap, /compact: true/)
  })

  it("labels the button Set Trustline and shows Trustline set when the line exists", () => {
    const ui = read("src/ui/trustline-ui.js")
    assert.match(ui, /"Set Trustline"/)
    assert.match(ui, /"Trustline set ✓"/)
    assert.match(ui, /isIssuedXrplToken\(token\)\) return null/)
    assert.match(ui, /declined/)
  })

  it("does not add the control to XPR Network wallet or swap code", () => {
    for (const file of ["src/pages/wallet-xpr.js", "src/pages/swap-xpr.js", "src/lib/wallet-xpr.js"]) {
      assert.doesNotMatch(read(file), /trustline/i, file)
    }
  })

  it("bumps the service worker cache to v10", () => {
    assert.match(read("public/sw.js"), /const VERSION = "v10"/)
  })
})
