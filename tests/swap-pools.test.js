import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { SWAP_TOKENS, WSTAR } from "../content/swap.js"
import {
  TF_LP_TOKEN, TF_SINGLE_ASSET, TF_TWO_ASSET, TF_WITHDRAW_ALL,
  amountForInput, buildAmmCreate, buildAmmDepositSingle, buildAmmDepositTwoAsset, buildAmmWithdrawAll, buildAmmWithdrawPartial,
  feePercentToTradingFee, lpBalanceFromLines, lpForPercent, parseAmmInfo, parsePoolAmount, poolSharePercent, proportionalAmount,
  reserveIncFromServerState, validatePair, withdrawEstimate,
} from "../src/lib/swap-pools.js"

const token = (id) => SWAP_TOKENS.find((item) => item.id === id)
const XRP = token("xrp")
const RCH = token("rch")
const MCCOY = token("mccoy")
const WSTAR_TOKEN = { ...WSTAR, id: "wstar", currency: "WSTAR", native: false }
const ACCOUNT = "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W"
const AMM_ACCOUNT = "rAMMAccountxxxxxxxxxxxxxxxxxxxxxxx"

describe("AMM flag constants", () => {
  it("matches the XRPL transaction reference", () => {
    assert.equal(TF_LP_TOKEN, 0x00010000)
    assert.equal(TF_WITHDRAW_ALL, 0x00020000)
    assert.equal(TF_SINGLE_ASSET, 0x00080000)
    assert.equal(TF_TWO_ASSET, 0x00100000)
  })
})

describe("AMMCreate builder", () => {
  it("builds XRP + 3-character token with XRP in drops and the live reserve as Fee", () => {
    const tx = buildAmmCreate({ account: ACCOUNT, a: XRP, b: RCH, amountA: "25", amountB: "1000000", feePercent: 0.75, reserveIncDrops: "200000" })
    assert.deepEqual(tx, {
      TransactionType: "AMMCreate",
      Account: ACCOUNT,
      Amount: "25000000",
      Amount2: { currency: "RCH", issuer: RCH.issuer, value: "1000000" },
      TradingFee: 750,
      Fee: "200000",
    })
  })

  it("builds XRP + hex-coded token using the 40-character currency code", () => {
    const tx = buildAmmCreate({ account: ACCOUNT, a: XRP, b: MCCOY, amountA: "10.5", amountB: "2,000,000", feePercent: "0.5", reserveIncDrops: 200000 })
    assert.equal(tx.Amount, "10500000")
    assert.equal(tx.Amount2.currency, "4D63436F79436F696E0000000000000000000000")
    assert.equal(tx.Amount2.value, "2000000")
    assert.equal(tx.TradingFee, 500)
  })

  it("supports the WSTAR / XRP pool", () => {
    const tx = buildAmmCreate({ account: ACCOUNT, a: XRP, b: WSTAR_TOKEN, amountA: "100", amountB: "50000000", feePercent: 1, reserveIncDrops: "200000" })
    assert.deepEqual(tx.Amount2, { currency: "WSTAR", issuer: WSTAR.issuer, value: "50000000" })
    assert.equal(tx.TradingFee, 1000)
  })

  it("converts trading fee percents to 0..1000", () => {
    assert.deepEqual(feePercentToTradingFee(0), { ok: true, value: 0 })
    assert.deepEqual(feePercentToTradingFee("0.75"), { ok: true, value: 750 })
    assert.deepEqual(feePercentToTradingFee(1), { ok: true, value: 1000 })
    assert.deepEqual(feePercentToTradingFee("0.001"), { ok: true, value: 1 })
    assert.equal(feePercentToTradingFee(1.01).ok, false)
    assert.equal(feePercentToTradingFee(-0.1).ok, false)
    assert.equal(feePercentToTradingFee("abc").ok, false)
  })

  it("rejects a fee above 1%, missing reserve, zero amounts and no wallet", () => {
    assert.throws(() => buildAmmCreate({ account: ACCOUNT, a: XRP, b: RCH, amountA: "1", amountB: "1", feePercent: 1.5, reserveIncDrops: "200000" }))
    assert.throws(() => buildAmmCreate({ account: ACCOUNT, a: XRP, b: RCH, amountA: "1", amountB: "1", feePercent: 0.75, reserveIncDrops: null }))
    assert.throws(() => buildAmmCreate({ account: ACCOUNT, a: XRP, b: RCH, amountA: "0", amountB: "1", feePercent: 0.75, reserveIncDrops: "200000" }))
    assert.throws(() => buildAmmCreate({ account: ACCOUNT, a: XRP, b: RCH, amountA: "1", amountB: "-4", feePercent: 0.75, reserveIncDrops: "200000" }))
    assert.throws(() => buildAmmCreate({ account: "", a: XRP, b: RCH, amountA: "1", amountB: "1", feePercent: 0.75, reserveIncDrops: "200000" }))
  })

  it("reads reserve_inc from server_state", () => {
    assert.equal(reserveIncFromServerState({ state: { validated_ledger: { reserve_inc: 200000 } } }), "200000")
    assert.equal(reserveIncFromServerState({}), null)
  })
})

describe("AMMDeposit builder", () => {
  it("builds a two-asset deposit with tfTwoAsset", () => {
    const tx = buildAmmDepositTwoAsset({ account: ACCOUNT, a: XRP, b: MCCOY, amountA: "5", amountB: "7844046.6" })
    assert.equal(tx.TransactionType, "AMMDeposit")
    assert.deepEqual(tx.Asset, { currency: "XRP" })
    assert.deepEqual(tx.Asset2, { currency: MCCOY.currency, issuer: MCCOY.issuer })
    assert.equal(tx.Amount, "5000000")
    assert.deepEqual(tx.Amount2, { currency: MCCOY.currency, issuer: MCCOY.issuer, value: "7844046.6" })
    assert.equal(tx.Flags, 1048576)
  })

  it("calculates the matching proportional amount from live reserves", () => {
    assert.equal(proportionalAmount(10, 263.7, 263700000), 10 * (263700000 / 263.7))
    assert.equal(proportionalAmount(0, 10, 10), 0)
    assert.equal(amountForInput(XRP, 1.23456789), "1.234568")
  })

  it("builds a single-asset deposit with tfSingleAsset for either asset", () => {
    const tx = buildAmmDepositSingle({ account: ACCOUNT, a: XRP, b: RCH, token: RCH, amount: "5000" })
    assert.equal(tx.Flags, 524288)
    assert.deepEqual(tx.Amount, { currency: "RCH", issuer: RCH.issuer, value: "5000" })
    assert.equal(tx.Amount2, undefined)
    const xrp = buildAmmDepositSingle({ account: ACCOUNT, a: XRP, b: RCH, token: XRP, amount: "2" })
    assert.equal(xrp.Amount, "2000000")
    assert.throws(() => buildAmmDepositSingle({ account: ACCOUNT, a: XRP, b: RCH, token: MCCOY, amount: "2" }))
  })
})

describe("AMMWithdraw builder", () => {
  const pool = { exists: true, lpCurrency: "03AABBCCDDEEFF00112233445566778899AABBCC", lpIssuer: AMM_ACCOUNT, lpSupply: 1000, reserveA: 200, reserveB: 400000 }

  it("builds a partial withdrawal with tfLPToken and LPTokenIn", () => {
    const tx = buildAmmWithdrawPartial({ account: ACCOUNT, a: XRP, b: MCCOY, pool, lpAmount: "250" })
    assert.equal(tx.TransactionType, "AMMWithdraw")
    assert.equal(tx.Flags, 65536)
    assert.deepEqual(tx.LPTokenIn, { currency: pool.lpCurrency, issuer: AMM_ACCOUNT, value: "250" })
    assert.equal(tx.Amount, undefined)
  })

  it("builds a 100% withdrawal with tfWithdrawAll and no LPTokenIn", () => {
    const tx = buildAmmWithdrawAll({ account: ACCOUNT, a: XRP, b: MCCOY })
    assert.equal(tx.Flags, 131072)
    assert.equal(tx.LPTokenIn, undefined)
    assert.deepEqual(tx.Asset, { currency: "XRP" })
  })

  it("computes LP amounts for percentage presets and estimated returns", () => {
    assert.equal(lpForPercent(400, 25), "100")
    assert.equal(lpForPercent(400, 100), "400")
    assert.deepEqual(withdrawEstimate(pool, 250), { a: 50, b: 100000 })
    assert.equal(poolSharePercent(250, 1000), 25)
    assert.equal(lpBalanceFromLines([{ account: AMM_ACCOUNT, currency: pool.lpCurrency, balance: "12.5" }], pool), 12.5)
    assert.equal(lpBalanceFromLines([], pool), 0)
  })
})

describe("pool status parsing and validation", () => {
  it("parses an existing pool and lines reserves up with the chosen assets", () => {
    const result = {
      status: "success",
      amm: {
        account: AMM_ACCOUNT,
        amount: { currency: MCCOY.currency, issuer: MCCOY.issuer, value: "15688093.25" },
        amount2: "263700000",
        lp_token: { currency: "03AA", issuer: AMM_ACCOUNT, value: "64350.5" },
        trading_fee: 750,
      },
    }
    const pool = parseAmmInfo(result, XRP, MCCOY)
    assert.equal(pool.ok, true)
    assert.equal(pool.exists, true)
    assert.equal(pool.reserveA, 263.7)
    assert.equal(pool.reserveB, 15688093.25)
    assert.equal(pool.tradingFee, 750)
    assert.equal(pool.lpIssuer, AMM_ACCOUNT)
    const flipped = parseAmmInfo(result, MCCOY, XRP)
    assert.equal(flipped.reserveA, 15688093.25)
    assert.equal(flipped.reserveB, 263.7)
  })

  it("reports actNotFound as no pool, and other errors as errors", () => {
    assert.deepEqual(parseAmmInfo({ error: "actNotFound" }, XRP, WSTAR_TOKEN), { ok: true, exists: false })
    assert.equal(parseAmmInfo({ error: "invalidParams" }, XRP, RCH).ok, false)
  })

  it("rejects the same asset twice, unready custom tokens and unknown currency codes", () => {
    assert.equal(validatePair(XRP, XRP).ok, false)
    assert.equal(validatePair(RCH, { ...RCH }).ok, false)
    assert.equal(validatePair(XRP, { id: "custom", ready: false }).ok, false)
    assert.equal(validatePair(XRP, { ...WSTAR, id: "wstar", currency: "" }).ok, false)
    assert.equal(validatePair(XRP, WSTAR_TOKEN).ok, true)
  })

  it("rejects zero, negative and malformed amounts", () => {
    assert.equal(parsePoolAmount(XRP, "0").ok, false)
    assert.equal(parsePoolAmount(RCH, "-1").ok, false)
    assert.equal(parsePoolAmount(XRP, "1.1234567").ok, false)
    assert.equal(parsePoolAmount(XRP, "abc").ok, false)
    assert.equal(parsePoolAmount(XRP, "").empty, true)
    assert.equal(parsePoolAmount(XRP, "0.2").amount, "200000")
  })
})
