import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import {
  compactAmount, formatSharePercent, isLpTokenLine, lpLinesFromAccountLines, myPoolRow, poolRowFromAmmInfo,
  resolveAsset, sortLivePools, sortMyPools,
} from "../src/lib/pool-board.js"

const XRP = { id: "xrp", symbol: "XRP", currency: "XRP", issuer: "", native: true }
const WSTAR = { id: "wstar", symbol: "WSTAR", currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" }
const MCCOY = { id: "mccoy", symbol: "McCoyCoin", currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF" }
const KNOWN = [XRP, WSTAR, MCCOY]

// Real Mainnet amm_info for the XRP / WSTAR pool, read Dec 22, 2026.
const wstarAmm = {
  amm: {
    account: "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB",
    amount: "772061048",
    amount2: { currency: WSTAR.currency, issuer: WSTAR.issuer, value: "4561115.483749073" },
    lp_token: { currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", issuer: "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB", value: "59160797.83099615" },
    trading_fee: 1000,
  },
}

describe("LP token detection", () => {
  it("accepts 03-prefixed 40-hex currencies with a positive balance", () => {
    assert.equal(isLpTokenLine({ currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "59160797.83099615", account: "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB" }), true)
    assert.equal(isLpTokenLine({ currency: "036a1c0ec53811cfb04a55173e3090a6f9f78067", balance: "1" }), true)
  })

  it("ignores zero balances, regular tokens and XRP-like lines", () => {
    assert.equal(isLpTokenLine({ currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "0" }), false)
    assert.equal(isLpTokenLine({ currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "-5" }), false)
    assert.equal(isLpTokenLine({ currency: WSTAR.currency, balance: "2000000" }), false)
    assert.equal(isLpTokenLine({ currency: "RCH", balance: "10" }), false)
    assert.equal(isLpTokenLine({ currency: "036A1C0EC53811CFB04A55173E3090A6F9F7806", balance: "10" }), false)
    assert.equal(isLpTokenLine(null), false)
  })

  it("filters a wallet's account_lines down to LP tokens", () => {
    const lines = [
      { currency: WSTAR.currency, balance: "2000000", account: WSTAR.issuer },
      { currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "59160797.83099615", account: "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB" },
      { currency: "RCH", balance: "37973951614.58001", account: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f" },
      { currency: "03AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", balance: "0", account: "rX" },
    ]
    assert.deepEqual(lpLinesFromAccountLines(lines).map((l) => l.account), ["rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB"])
    assert.deepEqual(lpLinesFromAccountLines(undefined), [])
  })
})

describe("pool rows", () => {
  it("resolves known tokens and decodes custom currency codes", () => {
    assert.equal(resolveAsset("772061048", KNOWN).symbol, "XRP")
    assert.equal(resolveAsset({ currency: WSTAR.currency, issuer: WSTAR.issuer, value: "1" }, KNOWN).id, "wstar")
    const custom = resolveAsset({ currency: "4D59434F494E0000000000000000000000000000", issuer: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", value: "5" }, KNOWN)
    assert.equal(custom.symbol, "MYCOIN")
    assert.equal(custom.known, false)
    assert.equal(custom.id, "custom")
    assert.equal(custom.ready, true)
    const sameCodeOtherIssuer = resolveAsset({ currency: WSTAR.currency, issuer: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", value: "5" }, KNOWN)
    assert.equal(sameCodeOtherIssuer.known, false)
  })

  it("parses amm_info into a row with XRP first, price and fee", () => {
    const flipped = { amm: { ...wstarAmm.amm, amount: wstarAmm.amm.amount2, amount2: wstarAmm.amm.amount } }
    for (const reply of [wstarAmm, flipped]) {
      const row = poolRowFromAmmInfo(reply, KNOWN)
      assert.equal(row.label, "XRP / WSTAR")
      assert.equal(row.reserveA, 772.061048)
      assert.equal(row.reserveB, 4561115.483749073)
      assert.ok(Math.abs(row.priceBinA - 5907.71) < 0.01)
      assert.equal(row.feePercent, 1)
      assert.equal(row.lpSupply, 59160797.83099615)
    }
    assert.equal(poolRowFromAmmInfo({ error: "actNotFound" }, KNOWN), null)
    assert.equal(poolRowFromAmmInfo(undefined, KNOWN), null)
  })

  it("computes My AMM Pools share and underlying amounts", () => {
    const full = myPoolRow({ balance: "59160797.83099615" }, wstarAmm, KNOWN)
    assert.equal(full.sharePercent, 100)
    assert.equal(full.amountA, 772.061048)
    assert.equal(full.amountB, 4561115.483749073)
    const quarter = myPoolRow({ balance: String(59160797.83099615 / 4) }, wstarAmm, KNOWN)
    assert.ok(Math.abs(quarter.sharePercent - 25) < 1e-9)
    assert.ok(Math.abs(quarter.amountA - 193.015262) < 1e-6)
    assert.equal(myPoolRow({ balance: "1" }, { error: "actNotFound" }, KNOWN), null)
  })

  it("labels custom pools with a shortened issuer", () => {
    const custom = poolRowFromAmmInfo({ amm: {
      account: "rAMM", amount: "1000000",
      amount2: { currency: "4D59434F494E0000000000000000000000000000", issuer: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh", value: "50" },
      lp_token: { currency: "03BB", issuer: "rAMM", value: "10" }, trading_fee: 500,
    } }, KNOWN)
    assert.equal(custom.label, "XRP / MYCOIN (rHb9C…tyTh)")
    assert.equal(custom.feePercent, 0.5)
  })

  it("sorts XRP / WSTAR first, then by XRP liquidity", () => {
    const row = (label, aNative, bId, reserveA, bNative = false) => ({
      a: { native: aNative, id: aNative ? "xrp" : "a", symbol: label.split("/")[0] },
      b: { native: bNative, id: bId, symbol: label.split("/")[1] },
      reserveA, reserveB: 1,
    })
    const rows = [
      row("XRP/SLHI", true, "slhi", 171),
      row("RLUSD/USDC", false, "usdc", 25000),
      row("XRP/RLUSD", true, "rlusd", 2103615),
      row("XRP/WSTAR", true, "wstar", 772),
      row("XRP/McCoyCoin", true, "mccoy", 333),
    ]
    const sorted = sortLivePools(rows).map((r) => r.a.symbol + "/" + r.b.symbol)
    assert.deepEqual(sorted, ["XRP/WSTAR", "XRP/RLUSD", "XRP/McCoyCoin", "XRP/SLHI", "RLUSD/USDC"])
    assert.equal(sortMyPools(rows.map((r) => ({ ...r, share: 1 })))[0].b.id, "wstar")
  })

  it("formats compact reserves and shares", () => {
    assert.equal(compactAmount(772.061048), "772.06")
    assert.equal(compactAmount(4561115.48), "4.56M")
    assert.equal(compactAmount(2103615.15), "2.1M")
    assert.equal(compactAmount(544073471), "544.07M")
    assert.equal(compactAmount(152846.87), "152,847")
    assert.equal(formatSharePercent(100), "100%")
    assert.equal(formatSharePercent(12.3456), "12.35%")
    assert.equal(formatSharePercent(0.001), "<0.01%")
  })
})

describe("Pools tab boards on swap.html", () => {
  const swap = readFileSync(new URL("../src/pages/swap.js", import.meta.url), "utf8")
  it("adds My AMM Pools and Live Pools with refresh, Manage and Swap", () => {
    assert.match(swap, /"My AMM Pools"/)
    assert.match(swap, /"Live Pools"/)
    assert.match(swap, /amm_account: line\.account/)
    assert.match(swap, /Promise\.allSettled/)
    assert.match(swap, /"Manage"/)
    assert.match(swap, /Connect Xaman to see all your AMM liquidity positions automatically\./)
    assert.match(swap, /No active AMM positions found for this wallet yet\./)
    assert.match(swap, /if \(scope === "pools"\) refreshPoolsTab\(\)/)
  })

  it("keeps swap.html and verify.html publicly indexable", () => {
    for (const page of ["swap.html", "verify.html"]) {
      assert.doesNotMatch(readFileSync(new URL("../" + page, import.meta.url), "utf8"), /noindex/)
    }
  })
})
