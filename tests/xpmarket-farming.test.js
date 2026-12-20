import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { xpmarketFarming } from "../content/xpmarket-farming.js"

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8")

describe("XPMarket liquidity farming section", () => {
  it("explains XPM Farming accurately, with the benefits, risks, and West Star Launch", () => {
    assert.equal(xpmarketFarming.heading, "XPMarket Liquidity Farming")
    assert.equal(xpmarketFarming.id, "xpmarket-farming")
    const intro = xpmarketFarming.intro.join(" ")
    assert.match(intro, /XPM Farming/)
    assert.match(intro, /XPMarket's own token/)
    assert.match(intro, /on top of the pool's normal trading fees/)
    assert.match(intro, /do not show a way for a token creator to start their own reward farm/)
    assert.equal(xpmarketFarming.benefits.length, 5)
    assert.equal(xpmarketFarming.risksHeading, "The risks and costs, plainly")
    const risks = xpmarketFarming.risks.join(" ")
    assert.match(risks, /impermanent loss/)
    assert.match(risks, /price of XPM/)
    assert.match(risks, /not confirmed/)
    assert.match(risks, /Nothing here is financial advice/)
    assert.match(xpmarketFarming.westStar.join(" "), /\$1,000 flat fee includes your XPMarket logo listing \(\$300 value\)/)
    const everything = JSON.stringify(xpmarketFarming)
    assert.doesNotMatch(everything, /\$\d+ (setup|farm)/)
  })

  it("links to the verified XPMarket farming page and the calculator", () => {
    assert.ok(xpmarketFarming.links.some((link) => link.href === "https://xpmarket.com/farming"))
    for (const link of xpmarketFarming.links) assert.match(link.href, /^https:\/\/xpmarket\.com\//)
    assert.equal(xpmarketFarming.calculatorLink.href, "#calculator")
  })

  it("replaces the old pools section on the Liquidity page and on Home", () => {
    const page = read("../src/pages/liquidity.js")
    assert.ok(page.indexOf("xpmarketFarmingSection(),") > 0)
    assert.ok(page.indexOf("xpmarketFarmingSection(),") < page.indexOf("calculatorCard(),"))
    assert.ok(page.includes('href: "#xpmarket-farming"'))
    const home = read("../src/pages/home.js")
    assert.ok(home.includes('id: "xpmarket-farming-callout"'))
    assert.ok(home.includes("./liquidity.html#xpmarket-farming"))
    for (const path of ["../src/pages/liquidity.js", "../src/pages/home.js", "../src/ui/xpmarket-farming.js", "../content/xpmarket-farming.js"]) {
      assert.ok(!read(path).includes("xpmarket-pools"), path)
    }
  })
})
