import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { xpmarketPools } from "../content/xpmarket-pools.js"

describe("XPMarket liquidity pool section", () => {
  it("covers what the pool is, the benefits, the risks, and West Star Launch", () => {
    assert.equal(xpmarketPools.heading, "XPMarket's Liquidity Pools")
    assert.equal(xpmarketPools.id, "xpmarket-pools")
    assert.match(xpmarketPools.intro.join(" "), /Automated Market Maker/)
    assert.match(xpmarketPools.intro.join(" "), /USDC or RLUSD/)
    assert.equal(xpmarketPools.benefits.length, 5)
    const all = xpmarketPools.benefits.map((item) => item.title + " " + item.text).join(" ")
    for (const phrase of ["24/7", "live price", "stablecoin", "share", "Xaman"]) assert.ok(all.includes(phrase), phrase)
    assert.match(xpmarketPools.risks.join(" "), /impermanent loss/)
    assert.match(xpmarketPools.westStar.join(" "), /\$1,000 flat fee includes your XPMarket logo listing \(\$300 value\)/)
  })

  it("links only to XPMarket pool pages and the calculator", () => {
    for (const link of xpmarketPools.links) assert.match(link.href, /^https:\/\/xpmarket\.com\//)
    assert.equal(xpmarketPools.calculatorLink.href, "#calculator")
  })

  it("is placed on the Liquidity page before the calculator, and linked from Home", () => {
    const page = readFileSync(new URL("../src/pages/liquidity.js", import.meta.url), "utf8")
    assert.ok(page.indexOf("xpmarketPoolsSection(),") > 0)
    assert.ok(page.indexOf("xpmarketPoolsSection(),") < page.indexOf("calculatorCard(),"))
    const home = readFileSync(new URL("../src/pages/home.js", import.meta.url), "utf8")
    assert.ok(home.includes("./liquidity.html#xpmarket-pools"))
  })
})
