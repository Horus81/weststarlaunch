import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { siteConfig } from "../site.config.js"
import { isOwnerOrder, isOwnerWallet, isPaid } from "../src/lib/payment.js"
import { setupSteps } from "../src/lib/steps.js"

const OWNERS = [
  "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw",
  "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN",
  "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W",
  "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N",
]
const CUSTOMER = "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF"
const CUSTOMER2 = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"

describe("owner wallet fee bypass on setup", () => {
  it("lists exactly the four West Star Launch owner wallets", () => {
    assert.deepEqual([...siteConfig.ownerWallets].sort(), [...OWNERS].sort())
    for (const a of OWNERS) assert.equal(isOwnerWallet(a), true, a)
    assert.equal(isOwnerWallet(CUSTOMER), false)
    assert.equal(isOwnerWallet(""), false)
    assert.equal(isOwnerWallet(undefined), false)
  })

  it("unlocks signing when the connected Xaman wallet is an owner wallet", () => {
    const order = { issuer: CUSTOMER, distribution: CUSTOMER2, payment: null }
    for (const a of OWNERS) assert.equal(isPaid(order, { account: a }), true, a)
  })

  it("unlocks signing when both the issuer and distribution are owner wallets", () => {
    const order = { issuer: OWNERS[0], distribution: OWNERS[1], payment: null }
    assert.equal(isPaid(order), true)
    assert.equal(isPaid(order, null), true)
    assert.equal(isPaid({ issuer: OWNERS[2], distribution: OWNERS[3] }, { account: CUSTOMER }), true)
    assert.equal(isOwnerOrder({ issuer: OWNERS[0], distribution: OWNERS[0] }, null), true)
  })

  it("still requires payment for non-owner customer wallets", () => {
    assert.equal(isPaid({ issuer: CUSTOMER, distribution: CUSTOMER2, payment: null }, { account: CUSTOMER }), false)
    assert.equal(isPaid({ issuer: CUSTOMER, distribution: CUSTOMER2, payment: null }), false)
    // Only one of the two order accounts is an owner wallet: not enough.
    assert.equal(isPaid({ issuer: OWNERS[0], distribution: CUSTOMER2, payment: null }, { account: CUSTOMER }), false)
    assert.equal(isPaid({ issuer: CUSTOMER, distribution: OWNERS[1], payment: null }, { account: CUSTOMER2 }), false)
    assert.equal(isPaid({ issuer: OWNERS[0], payment: null }), false)
    // A failed payment stays unpaid.
    assert.equal(isPaid({ issuer: CUSTOMER, distribution: CUSTOMER2, payment: { engineResult: "tecPATH_DRY" } }, { account: CUSTOMER }), false)
  })

  it("keeps the existing payment rules for customers", () => {
    assert.equal(isPaid({ payment: { engineResult: "tesSUCCESS", status: "verified" } }), true)
    assert.equal(isPaid({ payment: { status: "awaiting" } }, { account: CUSTOMER }), true)
    assert.equal(isPaid(null), false)
  })

  it("builds the WSTAR setup steps with Domain inside the Default Ripple AccountSet", () => {
    const steps = setupSteps({
      issuer: OWNERS[0], distribution: OWNERS[1], currencyCode: "5753544152000000000000000000000000000000",
      supply: "10000000", clawback: false, trustLineLocking: true, blackhole: true, domain: "weststarlaunch.com",
    })
    assert.deepEqual(steps.map((s) => s.id), ["accountset", "locking", "trustset", "supply", "regularKey", "disableMaster"])
    const accountSet = steps[0].transaction
    assert.equal(accountSet.TransactionType, "AccountSet")
    assert.equal(accountSet.SetFlag, 8)
    assert.equal(Buffer.from(accountSet.Domain, "hex").toString(), "weststarlaunch.com")
  })
})
