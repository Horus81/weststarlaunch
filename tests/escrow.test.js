import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import {
  WSTAR_CURRENCY, WSTAR_DISTRIBUTION, WSTAR_ISSUER, WSTAR_TRANCHES, buildEscrowCreateTx, buildEscrowFinishTx,
  dateToRippleTime, escrowReady, issuerAllowsLocking, matchTranche, parseEscrowObject, percentOfBalance, rippleTimeToDate,
  trancheStatus, xrpToDrops,
} from "../src/lib/escrow.js"

const WSTAR = { currency: WSTAR_CURRENCY, issuer: WSTAR_ISSUER }
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8")

describe("WSTAR tranche schedule", () => {
  it("converts all four unlock times to the right Ripple epoch, across DST", () => {
    assert.deepEqual(WSTAR_TRANCHES.map((t) => t.unlockIso), [
      "2027-06-22T17:00:00Z", "2027-12-22T18:00:00Z", "2028-06-22T17:00:00Z", "2028-12-22T18:00:00Z",
    ])
    assert.deepEqual(WSTAR_TRANCHES.map((t) => t.finishAfter), [866998800, 882813600, 898621200, 914436000])
    assert.deepEqual(WSTAR_TRANCHES.map((t) => t.amount), ["750000", "750000", "750000", "750000"])
    for (const t of WSTAR_TRANCHES) assert.equal(rippleTimeToDate(t.finishAfter).toISOString(), t.unlockIso.replace("Z", ".000Z"))
  })

  it("matches the proven Mainnet RCH escrow FinishAfter values", () => {
    assert.equal(dateToRippleTime(new Date("2027-05-07T17:00:00Z")), 863024400)
    assert.equal(dateToRippleTime(new Date("2027-11-07T18:00:00Z")), 878925600)
  })
})

describe("EscrowCreate", () => {
  it("builds the Mainnet-proven IOU shape for WSTAR with no CancelAfter", () => {
    const tx = buildEscrowCreateTx({ account: WSTAR_DISTRIBUTION, destination: WSTAR_DISTRIBUTION, token: WSTAR, amount: "750000", finishAfter: 866998800 })
    assert.deepEqual(tx, {
      TransactionType: "EscrowCreate",
      Account: WSTAR_DISTRIBUTION,
      Destination: WSTAR_DISTRIBUTION,
      Amount: { currency: WSTAR_CURRENCY, issuer: WSTAR_ISSUER, value: "750000" },
      FinishAfter: 866998800,
    })
    assert.equal("CancelAfter" in tx, false)
  })

  it("defaults the destination to the sender and keeps 3-letter codes as they are", () => {
    const tx = buildEscrowCreateTx({ account: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W", token: { currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f" }, amount: "9712500000", finishAfter: 863024400 })
    assert.equal(tx.Destination, "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W")
    assert.deepEqual(tx.Amount, { currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f", value: "9712500000" })
  })

  it("builds native XRP escrows in drops", () => {
    const tx = buildEscrowCreateTx({ account: WSTAR_DISTRIBUTION, token: { currency: "XRP", native: true }, amount: "2.5", finishAfter: 866998800 })
    assert.equal(tx.Amount, "2500000")
    assert.equal(xrpToDrops("700"), "700000000")
    assert.equal(xrpToDrops("0.000001"), "1")
    assert.equal(xrpToDrops("1.0000001"), "")
  })

  it("rejects zero amounts, missing unlock times and missing wallets", () => {
    assert.throws(() => buildEscrowCreateTx({ account: WSTAR_DISTRIBUTION, token: WSTAR, amount: "0", finishAfter: 1 }))
    assert.throws(() => buildEscrowCreateTx({ account: WSTAR_DISTRIBUTION, token: WSTAR, amount: "abc", finishAfter: 1 }))
    assert.throws(() => buildEscrowCreateTx({ account: WSTAR_DISTRIBUTION, token: WSTAR, amount: "5", finishAfter: null }))
    assert.throws(() => buildEscrowCreateTx({ account: "", token: WSTAR, amount: "5", finishAfter: 1 }))
  })
})

describe("EscrowFinish", () => {
  it("uses Owner and OfferSequence", () => {
    assert.deepEqual(buildEscrowFinishTx({ account: WSTAR_DISTRIBUTION, owner: WSTAR_DISTRIBUTION, offerSequence: 91028304 }), {
      TransactionType: "EscrowFinish", Account: WSTAR_DISTRIBUTION, Owner: WSTAR_DISTRIBUTION, OfferSequence: 91028304,
    })
    assert.throws(() => buildEscrowFinishTx({ account: WSTAR_DISTRIBUTION, owner: WSTAR_DISTRIBUTION, offerSequence: null }))
  })
})

describe("on-ledger escrows", () => {
  const rch = {
    Account: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W",
    Amount: { currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f", value: "9712500000" },
    Destination: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W", FinishAfter: 863024400, LedgerEntryType: "Escrow",
    PreviousTxnID: "66024DED714C0D1760AD6BCB4E4DC220849681C51B8BFD117C4BF4195851D066", Sequence: 91028304, index: "6407",
  }
  const wstarEscrow = (n, extra = {}) => ({
    Account: WSTAR_DISTRIBUTION, Destination: WSTAR_DISTRIBUTION,
    Amount: { currency: WSTAR_CURRENCY, issuer: WSTAR_ISSUER, value: "750000" },
    FinishAfter: WSTAR_TRANCHES[n - 1].finishAfter, LedgerEntryType: "Escrow", Sequence: 1000 + n, index: "W" + n, ...extra,
  })

  it("reads IOU and XRP escrow objects, with Sequence as the OfferSequence", () => {
    const parsed = parseEscrowObject(rch)
    assert.equal(parsed.symbol, "RCH")
    assert.equal(parsed.value, 9712500000)
    assert.equal(parsed.sequence, 91028304)
    assert.equal(parsed.native, false)
    const xrp = parseEscrowObject({ ...rch, Amount: "2500000" })
    assert.equal(xrp.native, true)
    assert.equal(xrp.value, 2.5)
    assert.equal(parseEscrowObject({ LedgerEntryType: "RippleState" }), null)
  })

  it("marks an escrow ready only after FinishAfter", () => {
    const parsed = parseEscrowObject(rch)
    assert.equal(escrowReady(parsed, 863024400), false)
    assert.equal(escrowReady(parsed, 863024401), true)
  })

  it("matches WSTAR Distribution escrows to the four tranches", () => {
    const parsed = [wstarEscrow(1), wstarEscrow(3)].map((o) => parseEscrowObject(o))
    assert.equal(matchTranche(parsed[0]).n, 1)
    assert.equal(matchTranche(parseEscrowObject(rch)), null)
    const wrongAmount = parseEscrowObject(wstarEscrow(2, { Amount: { currency: WSTAR_CURRENCY, issuer: WSTAR_ISSUER, value: "700000" } }))
    assert.equal(matchTranche(wrongAmount), null)
    const status = trancheStatus(parsed)
    assert.deepEqual(status.map((s) => s.locked), [true, false, true, false])
    assert.deepEqual(trancheStatus([]).map((s) => s.locked), [false, false, false, false])
  })

  it("detects AllowTrustLineLocking from account_flags or the raw flag bit", () => {
    assert.equal(issuerAllowsLocking({ account_flags: { allowTrustLineLocking: true } }), true)
    assert.equal(issuerAllowsLocking({ account_flags: { allowTrustLineLocking: false } }), false)
    assert.equal(issuerAllowsLocking({ account_data: { Flags: 0x40910000 } }), true)
    assert.equal(issuerAllowsLocking({ account_data: { Flags: 0x00910000 } }), false)
  })

  it("computes balance percentages without float noise", () => {
    assert.equal(percentOfBalance(5000000, 25), "1250000")
    assert.equal(percentOfBalance(5000000, 75), "3750000")
    assert.equal(percentOfBalance(10, 50), "5")
  })
})

describe("Escrows tab on swap.html", () => {
  const swap = read("../src/pages/swap.js")
  it("adds Escrows beside Swap and Pools and refreshes on return", () => {
    assert.match(swap, /tab\("escrows", "Escrows"\)/)
    assert.match(swap, /state\.work === "escrows" \? escrowsCard\(\)/)
    assert.match(swap, /visibilitychange/)
    assert.match(swap, /"Create Escrow in Xaman"/)
    assert.match(swap, /"Release Escrow in Xaman"/)
    assert.match(swap, /"Fill Tranche " \+ row\.n/)
    assert.match(swap, /"Locked on Ledger"/)
  })

  it("keeps swap.html and verify.html publicly indexable", () => {
    for (const page of ["swap.html", "verify.html"]) assert.doesNotMatch(read("../" + page), /noindex/)
  })
})
