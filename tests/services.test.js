import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isValidClassicAddress } from "xrpl"
import { siteConfig } from "../site.config.js"
import { feePaymentPlan, serviceAmount } from "../src/lib/fee.js"
import { xrpToDrops } from "../src/lib/amount.js"

describe("service fees", () => {
  it("uses the single package fee in feeXrp", () => {
    const config = { feeXrp: "1000", feeXprXrp: "15" }
    assert.equal(serviceAmount("package", config), "1000")
    assert.equal(serviceAmount("xrpl", config), "1000")
    assert.equal(serviceAmount("xpr", config), "1000")
    assert.equal(serviceAmount("both", config), "1000")
    assert.equal(serviceAmount("package", { feeXrp: "" }), "")
  })

  it("pays the package fee on Mainnet to the owner's classic address", () => {
    assert.equal(isValidClassicAddress(siteConfig.feeAddress), true)
    assert.equal(siteConfig.feeAddress, "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N")
    const plan = feePaymentPlan({ account: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe", memo: "WSL-1-mainnet" })
    assert.equal(plan.networkId, "mainnet")
    assert.equal(plan.forceNetwork, "MAINNET")
    assert.notEqual(plan.forceNetwork, "TESTNET")
    assert.equal(plan.tx.Destination, siteConfig.feeAddress)
    assert.equal(plan.tx.Amount, xrpToDrops("1000"))
    assert.equal(plan.tx.TransactionType, "Payment")
  })
})
