import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { siteConfig } from "../site.config.js"
import { describeFee, foundingRateLabel, tokenPaymentPlan } from "../src/lib/fee.js"
import { tokenIntent } from "../src/lib/payment.js"
import { faqEntries } from "../content/faq.js"

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8")
const RATE = "$700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee)"

describe("$700 Founding Client Launch Rate", () => {
  it("charges $700 now, with the regular $1,000 fee and the limit of 10 in config", () => {
    assert.equal(siteConfig.feeUsd, "700")
    assert.equal(siteConfig.regularFeeUsd, "1000")
    assert.equal(siteConfig.foundingClientLimit, 10)
    assert.equal(describeFee().amount, "700")
  })

  it("builds the founding rate label from config", () => {
    assert.equal(foundingRateLabel(), RATE)
  })

  it("asks for 700 USDC or RLUSD on the XRP Ledger", () => {
    for (const tokenId of ["usdc", "rlusd"]) {
      const plan = tokenPaymentPlan({ account: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W", memo: "WSL-1-package-mainnet", tokenId })
      assert.equal(plan.tx.Amount.value, "700")
    }
    const token = siteConfig.payment.xrplTokens[0]
    assert.equal(tokenIntent({ token, memo: "m" }).minValue, "700")
  })

  it("shows the founding rate on Home, Order and FAQ", () => {
    assert.match(read("src/pages/home.js"), /foundingRateLabel\(\)/)
    assert.match(read("src/pages/order.js"), /foundingRateLabel\(\)/)
    const faq = JSON.stringify(faqEntries)
    assert.ok(faq.includes(RATE))
    assert.doesNotMatch(faq, /1,000 (USDC|RLUSD)|1,000 of either|\$1,000 at the live XRP price/)
    assert.match(faq, /700 USDC/)
    assert.match(faq, /700 RLUSD/)
  })

  it("does not leave a stale $1,000 flat fee line on Home, Order or FAQ", () => {
    for (const file of ["src/pages/home.js", "src/pages/order.js", "content/faq.js", "src/pages/setup.js", "content/package.js"]) {
      assert.doesNotMatch(read(file), /(fee|Fee)[^"]{0,40}\$1,000(?! flat fee\))/, file)
    }
  })
})
