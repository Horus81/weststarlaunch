import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { siteConfig } from "../site.config.js"
import { describeFee, returningClientNote, returningClientRateLabel } from "../src/lib/fee.js"
import { faqEntries } from "../content/faq.js"

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8")
const RATE = "$500 Returning Client Rate (50% off the regular $1,000 flat fee)"

describe("$500 Returning Client Rate", () => {
  it("is 50% off the regular $1,000 flat fee, and leaves the charged fee unchanged", () => {
    assert.equal(siteConfig.returningClientFeeUsd, "500")
    assert.equal(siteConfig.returningClientDiscountPercent, 50)
    assert.equal(Number(siteConfig.returningClientFeeUsd), Number(siteConfig.regularFeeUsd) * (1 - siteConfig.returningClientDiscountPercent / 100))
    assert.equal(siteConfig.feeUsd, "700")
    assert.equal(siteConfig.regularFeeUsd, "1000")
    assert.equal(describeFee().amount, "700")
    assert.equal(returningClientRateLabel(), RATE)
  })

  it("explains KYC/KYB and the existing xrp-ledger.toml file", () => {
    const note = returningClientNote()
    assert.ok(note.includes(RATE))
    assert.match(note, /do not need to redo KYC\/KYB through the Gates of Lera unless their business entity changed/)
    assert.match(note, /\[\[ACCOUNTS\]\] and \[\[CURRENCIES\]\] blocks are added to their existing xrp-ledger\.toml file/)
    assert.match(note, /contact West Star Launch before you pay/)
  })

  it("shows the returning-client note on Home and Order without changing payment warnings", () => {
    assert.match(read("src/pages/home.js"), /returningClientNote\(\)/)
    assert.match(read("src/pages/order.js"), /returningClientNote\(\)/)
    assert.match(read("src/pages/home.js"), /Double-check the address\. Crypto payments can't be reversed\./)
    assert.match(read("src/pages/order.js"), /Double-check the address\. Crypto payments can't be reversed\./)
  })

  it("answers launching another token and minting more of an existing token in the FAQ", () => {
    const another = faqEntries.find((e) => /launch another token/.test(e.q))
    assert.ok(another, "FAQ question about launching another token")
    assert.ok(another.a.includes(RATE))
    assert.match(another.a, /50% off/)
    assert.match(another.a, /Gates of Lera/)
    assert.match(another.a, /existing xrp-ledger\.toml file/)
    const more = faqEntries.find((e) => /mint more of a token/.test(e.q))
    assert.ok(more, "FAQ question about minting more of an existing token")
    assert.match(more.a, /tiny XRP Ledger network fee/)
    assert.match(more.a, /blackhole/)
  })

  it("keeps XPMarket off the new copy", () => {
    assert.doesNotMatch(JSON.stringify(faqEntries) + returningClientNote(), /xpmarket/i)
  })
})
