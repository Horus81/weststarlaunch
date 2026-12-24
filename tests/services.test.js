import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isValidClassicAddress } from "xrpl"
import { siteConfig } from "../site.config.js"
import { describeFee, feePaymentPlan, serviceAmount, tokenPaymentPlan } from "../src/lib/fee.js"
import { hexToText } from "../src/lib/hex.js"

const SENDER = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"

describe("service fees", () => {
  it("uses the single package fee in dollars, feeUsd", () => {
    const config = { feeUsd: "1000", feeXprXrp: "15" }
    assert.equal(serviceAmount("package", config), "1000")
    assert.equal(serviceAmount("xrpl", config), "1000")
    assert.equal(serviceAmount("both", config), "1000")
    assert.equal(serviceAmount("package", { feeUsd: "" }), "")
    assert.equal(siteConfig.feeUsd, "1000")
    assert.equal(siteConfig.xpmarketListingUsd, undefined)
    assert.equal(describeFee().ok, true)
    assert.equal(describeFee({ ...siteConfig, feeUsd: "free" }).ok, false)
  })

  it("pays the XRP option on Mainnet to the owner's classic address, in the locked amount", () => {
    assert.equal(isValidClassicAddress(siteConfig.feeAddress), true)
    assert.equal(siteConfig.feeAddress, "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N")
    const plan = feePaymentPlan({ account: SENDER, memo: "WSL-1-package-mainnet", drops: "505000000" })
    assert.equal(plan.networkId, "mainnet")
    assert.equal(plan.forceNetwork, "MAINNET")
    assert.equal(plan.tx.Destination, siteConfig.feeAddress)
    assert.equal(plan.tx.Amount, "505000000")
    assert.equal(plan.tx.TransactionType, "Payment")
    assert.equal(hexToText(plan.tx.Memos[0].Memo.MemoData), "WSL-1-package-mainnet")
    assert.throws(() => feePaymentPlan({ account: SENDER, memo: "m" }), /locked XRP amount/)
    assert.throws(() => feePaymentPlan({ account: SENDER, memo: "m", drops: "0" }), /locked XRP amount/)
  })

  it("builds a 1,000 USDC or RLUSD payment to the same address with the official issuer", () => {
    const usdc = tokenPaymentPlan({ account: SENDER, memo: "WSL-1-package-mainnet", tokenId: "usdc" })
    assert.deepEqual(usdc.tx.Amount, {
      currency: "5553444300000000000000000000000000000000",
      issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE",
      value: "1000",
    })
    assert.equal(usdc.tx.Destination, siteConfig.feeAddress)
    assert.equal(usdc.forceNetwork, "MAINNET")
    const rlusd = tokenPaymentPlan({ account: SENDER, memo: "WSL-1-package-mainnet", tokenId: "rlusd" })
    assert.deepEqual(rlusd.tx.Amount, {
      currency: "524C555344000000000000000000000000000000",
      issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
      value: "1000",
    })
    assert.equal(rlusd.tx.Flags, undefined)
    assert.throws(() => tokenPaymentPlan({ account: SENDER, memo: "m", tokenId: "usdt" }), /not accepted/)
  })
})
