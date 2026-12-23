import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import {
  allTimeHigh, areaPath, chartScale, entryTime, filterTimeframe, fromAthPercent, linePath, livePointFromAmmInfo,
  mergeSeries, nearestPoint, periodChange, periodHighLow, reservesAfterTx, rippleToUnix, seriesFromAccountTx,
  spanTimeframe, spotPrice, stepPoints,
} from "../src/lib/price-chart.js"

const AMM = "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB"
const WSTAR = { currency: "5753544152000000000000000000000000000000", issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" }
const XRP = { currency: "XRP" }
const NEUTRAL = "rrrrrrrrrrrrrrrrrrrrBZbvji"
// Real Mainnet account_tx entries for the XRP / WSTAR AMM, read Dec 22, 2026 (api_version 2).
const fixture = JSON.parse(readFileSync(new URL("./fixtures/wstar-amm-account-tx.json", import.meta.url), "utf8"))

const DAY = 86400

describe("XRPL AMM account_tx reserve extraction", () => {
  it("reads the pool creation reserves: 5,000,000 WSTAR and 700 XRP, price 0.00014 XRP", () => {
    const create = fixture.find((e) => e.tx_json.TransactionType === "AMMCreate")
    const r = reservesAfterTx(create, AMM, WSTAR, XRP)
    assert.equal(r.a, 5000000)
    assert.equal(r.b, 700)
    assert.equal(spotPrice(r.a, r.b), 0.00014)
  })

  it("reads reserves after later trades from the AMM AccountRoot and the AMM/issuer RippleState", () => {
    const later = fixture.filter((e) => e.tx_json.TransactionType !== "AMMCreate")
    assert.ok(later.length >= 3)
    for (const e of later) {
      const r = reservesAfterTx(e, AMM, WSTAR, XRP)
      assert.ok(r.a > 0 && r.b > 0, "both reserves present")
      assert.ok(spotPrice(r.a, r.b) > 0.0001 && spotPrice(r.a, r.b) < 0.001)
    }
  })

  it("matches a RippleState by its holders, not by Balance.issuer (the neutral account)", () => {
    const entry = {
      meta: {
        TransactionResult: "tesSUCCESS",
        AffectedNodes: [
          { ModifiedNode: { LedgerEntryType: "RippleState", FinalFields: { Balance: { currency: WSTAR.currency, issuer: NEUTRAL, value: "-250" }, HighLimit: { currency: WSTAR.currency, issuer: AMM, value: "0" }, LowLimit: { currency: WSTAR.currency, issuer: WSTAR.issuer, value: "0" } } } },
          { ModifiedNode: { LedgerEntryType: "AccountRoot", FinalFields: { Account: AMM, Balance: "100000000" } } },
        ],
      },
    }
    assert.deepEqual(reservesAfterTx(entry, AMM, WSTAR, XRP), { a: 250, b: 100 })
  })

  it("ignores trust lines to a different issuer with the same currency code", () => {
    const entry = {
      meta: {
        TransactionResult: "tesSUCCESS",
        AffectedNodes: [
          { ModifiedNode: { LedgerEntryType: "RippleState", FinalFields: { Balance: { currency: WSTAR.currency, issuer: NEUTRAL, value: "9" }, HighLimit: { currency: WSTAR.currency, issuer: AMM }, LowLimit: { currency: WSTAR.currency, issuer: "rSomeoneElse111111111111111111111" } } } },
        ],
      },
    }
    assert.deepEqual(reservesAfterTx(entry, AMM, WSTAR, XRP), { a: null, b: null })
  })

  it("skips failed transactions and deleted nodes", () => {
    assert.equal(reservesAfterTx({ meta: { TransactionResult: "tecUNFUNDED_PAYMENT", AffectedNodes: [] } }, AMM, WSTAR, XRP), null)
    const deleted = { meta: { TransactionResult: "tesSUCCESS", AffectedNodes: [{ DeletedNode: { LedgerEntryType: "AccountRoot", FinalFields: { Account: AMM, Balance: "5" } } }] } }
    assert.deepEqual(reservesAfterTx(deleted, AMM, WSTAR, XRP), { a: null, b: null })
  })

  it("reads ledger close time from api_version 2 close_time_iso and from a Ripple-epoch date", () => {
    assert.equal(entryTime({ close_time_iso: "2026-12-23T00:33:10Z" }), Date.parse("2026-12-23T00:33:10Z") / 1000 - 946684800)
    assert.equal(entryTime({ tx_json: { date: 100 } }), 100)
    assert.equal(rippleToUnix(0), 946684800)
  })

  it("builds an oldest-first price series from the real WSTAR history", () => {
    const series = seriesFromAccountTx([...fixture].reverse(), AMM, WSTAR, XRP)
    assert.equal(series.length, fixture.filter((e) => e.meta.TransactionResult === "tesSUCCESS").length)
    for (let i = 1; i < series.length; i += 1) assert.ok(series[i].ledger >= series[i - 1].ledger)
    assert.equal(series[0].price, 0.00014)
    for (const p of series) assert.ok(Math.abs(p.price - p.quote / p.base) < 1e-15)
  })

  it("prices the token in XRP whichever order the assets are given in", () => {
    const a = seriesFromAccountTx(fixture, AMM, WSTAR, XRP)
    const b = seriesFromAccountTx(fixture, AMM, XRP, WSTAR)
    assert.equal(a.length, b.length)
    assert.ok(Math.abs(a[1].price * b[1].price - 1) < 1e-12)
  })

  it("carries a reserve forward when a transaction only touches one side", () => {
    const onlyXrp = { close_time_iso: "2026-12-23T01:00:00Z", ledger_index: 999999999, meta: { TransactionResult: "tesSUCCESS", AffectedNodes: [{ ModifiedNode: { LedgerEntryType: "AccountRoot", FinalFields: { Account: AMM, Balance: "800000000" } } }] } }
    const series = seriesFromAccountTx([...fixture, onlyXrp], AMM, WSTAR, XRP)
    const last = series[series.length - 1]
    assert.equal(last.quote, 800)
    assert.equal(last.price, 800 / last.base)
  })

  it("returns an empty series for no entries", () => {
    assert.deepEqual(seriesFromAccountTx([], AMM, WSTAR, XRP), [])
    assert.deepEqual(seriesFromAccountTx(undefined, AMM, WSTAR, XRP), [])
  })
})

describe("live point and merging", () => {
  it("reads the live price from amm_info in either asset order", () => {
    const info = { amm: { amount: "772061048", amount2: { ...WSTAR, value: "4561115.483749073" } } }
    const p = livePointFromAmmInfo(info, WSTAR, XRP, 1800000000)
    assert.ok(Math.abs(p.price - 772.061048 / 4561115.483749073) < 1e-15)
    const flipped = { amm: { amount: { ...WSTAR, value: "4561115.483749073" }, amount2: "772061048" } }
    assert.ok(Math.abs(livePointFromAmmInfo(flipped, WSTAR, XRP).price - p.price) < 1e-18)
    assert.equal(livePointFromAmmInfo({}, WSTAR, XRP), null)
  })

  it("merges series sorted by time and drops invalid points", () => {
    const merged = mergeSeries([{ t: 3, price: 3 }, { t: 1, price: 1 }], [{ t: 2, price: 2 }, { t: 4, price: NaN }, { t: 5, price: 0 }, null])
    assert.deepEqual(merged.map((p) => p.t), [1, 2, 3])
  })
})

const NOW = 1800000000
const series = [
  { t: NOW - 400 * DAY, price: 5 },
  { t: NOW - 100 * DAY, price: 9 },
  { t: NOW - 20 * DAY, price: 4 },
  { t: NOW - 5 * DAY, price: 6 },
  { t: NOW - 0.5 * DAY, price: 7 },
  { t: NOW - 60, price: 8 },
]

describe("timeframes, change, highs and ATH", () => {
  it("filters 1D, 1W, 1M and 1Y with the carried-in starting price, and ALL keeps everything", () => {
    assert.deepEqual(filterTimeframe(series, "1D", NOW).map((p) => p.price), [6, 7, 8])
    assert.equal(filterTimeframe(series, "1D", NOW)[0].t, NOW - DAY)
    assert.equal(filterTimeframe(series, "1D", NOW)[0].carried, true)
    assert.deepEqual(filterTimeframe(series, "1W", NOW).map((p) => p.price), [4, 6, 7, 8])
    assert.deepEqual(filterTimeframe(series, "1M", NOW).map((p) => p.price), [9, 4, 6, 7, 8])
    assert.deepEqual(filterTimeframe(series, "1Y", NOW).map((p) => p.price), [5, 9, 4, 6, 7, 8])
    assert.deepEqual(filterTimeframe(series, "ALL", NOW).map((p) => p.price), [5, 9, 4, 6, 7, 8])
  })

  it("computes the period % change", () => {
    assert.ok(Math.abs(periodChange(filterTimeframe(series, "1D", NOW)) - ((8 - 6) / 6) * 100) < 1e-12)
    assert.ok(Math.abs(periodChange(series) - 60) < 1e-12)
    assert.ok(periodChange([{ t: 1, price: 10 }, { t: 2, price: 5 }]) === -50)
  })

  it("computes period high and low", () => {
    const { high, low } = periodHighLow(filterTimeframe(series, "1W", NOW))
    assert.equal(high.price, 8)
    assert.equal(low.price, 4)
  })

  it("finds the exact all-time high with its date, keeping the earliest on ties", () => {
    const ath = allTimeHigh(series)
    assert.equal(ath.price, 9)
    assert.equal(ath.t, NOW - 100 * DAY)
    const tie = allTimeHigh([{ t: 1, price: 3 }, { t: 2, price: 3 }])
    assert.equal(tie.t, 1)
    assert.ok(Math.abs(fromAthPercent(8, ath) - (-100 / 9)) < 1e-12)
  })

  it("spans a quiet window from the window start to now without changing the stats", () => {
    const quiet = [{ t: NOW - 3 * DAY, price: 2 }]
    const pts = spanTimeframe(filterTimeframe(quiet, "1D", NOW), quiet, "1D", NOW)
    assert.equal(pts[0].t, NOW - DAY)
    assert.equal(pts[pts.length - 1].t, NOW)
    assert.equal(periodChange(pts), 0)
    assert.deepEqual(spanTimeframe(quiet, quiet, "ALL", NOW), quiet)
  })

  it("handles empty and single-point series without NaN or crashes", () => {
    assert.deepEqual(filterTimeframe([], "1D", NOW), [])
    assert.equal(periodChange([]), null)
    assert.equal(periodChange([{ t: 1, price: 2 }]), null)
    assert.deepEqual(periodHighLow([]), { high: null, low: null })
    assert.equal(allTimeHigh([]), null)
    assert.equal(fromAthPercent(1, null), null)
    assert.equal(spotPrice(0, 5), null)
    const one = [{ t: NOW, price: 0.00014 }]
    const scale = chartScale(one, 640, 260, { l: 80, r: 14, t: 14, b: 30 })
    for (const v of [scale.min, scale.max, scale.x(NOW), scale.y(0.00014)]) assert.ok(Number.isFinite(v))
    assert.ok(!/NaN/.test(linePath(one, scale) + areaPath(one, scale, 230)))
    assert.deepEqual(stepPoints(one), one)
    assert.deepEqual(stepPoints([]), [])
    assert.equal(nearestPoint([], 5), null)
    assert.equal(nearestPoint(one, 5), one[0])
    assert.deepEqual(spanTimeframe([], [], "1D", NOW), [])
  })

  it("draws steps: flat until the next trade, then a jump", () => {
    const pts = [{ t: 1, price: 1 }, { t: 5, price: 2 }, { t: 9, price: 1.5 }]
    const steps = stepPoints(pts)
    assert.deepEqual(steps.map((p) => [p.t, p.price]), [[1, 1], [5, 1], [5, 2], [9, 2], [9, 1.5]])
  })

  it("finds the nearest point for the hover tooltip", () => {
    assert.equal(nearestPoint(series, NOW - 5 * DAY + 100).price, 6)
  })
})
