import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { packageIncludes } from "../content/package.js"
import { faqEntries, tomlLogoNote } from "../content/faq.js"
import { siteConfig } from "../site.config.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (p) => readFileSync(path.join(root, p), "utf8")

function walk(dir, out = []) {
  for (const name of readdirSync(path.join(root, dir))) {
    const rel = path.join(dir, name)
    if (statSync(path.join(root, rel)).isDirectory()) walk(rel, out)
    else if (/\.(js|css|html|json|toml|txt|webmanifest)$/.test(name)) out.push(rel)
  }
  return out
}

describe("XPMarket removed from West Star Launch", () => {
  it("has no XPMarket mention in content, src, public or any page", () => {
    const files = [...walk("content"), ...walk("src"), ...(existsSync(path.join(root, "public")) ? walk("public") : []),
      ...readdirSync(root).filter((f) => f.endsWith(".html")), "site.config.js"]
    const hits = files.filter((f) => /xpmarket|xp market/i.test(read(f)))
    assert.deepEqual(hits, [])
  })

  it("removes the unused XPMarket farming modules", () => {
    for (const f of ["content/xpmarket-farming.js", "src/ui/xpmarket-farming.js"]) assert.equal(existsSync(path.join(root, f)), false, f)
  })

  it("keeps the flat $1,000 fee and drops the listing split", () => {
    assert.equal(siteConfig.feeUsd, "1000")
    assert.equal(siteConfig.xpmarketListingUsd, undefined)
  })

  it("lists the West Star Swap verified listing in the package", () => {
    assert.ok(packageIncludes.some((item) => /Verified listing on West Star Swap/.test(item) && /xrp-ledger\.toml explorer metadata/.test(item) && /Xaman and XRPLMeta/.test(item)))
    assert.match(tomlLogoNote, /West Star Swap/)
    assert.match(tomlLogoNote, /Optional paid third-party explorer listings are separate/)
    const faq = JSON.stringify(faqEntries)
    assert.match(faq, /verified listing on West Star Swap/)
    assert.match(faq, /\$1,000/)
  })

  it("links Home and Liquidity to West Star Swap instead of XPMarket", () => {
    const home = read("src/pages/home.js")
    assert.match(home, /id: "swap-callout"/)
    assert.match(home, /West Star Swap, Live Pools & Escrows/)
    assert.match(home, /href: "\.\/swap\.html"/)
    const liq = read("src/pages/liquidity.js")
    assert.match(liq, /id: "swap-pools-link"/)
    assert.match(liq, /Live Pools & My AMM Pools on West Star Swap/)
    assert.doesNotMatch(liq, /xpmarketFarmingSection/)
  })

  it("keeps the built site free of XPMarket copy (when built)", () => {
    const dist = path.join(root, "dist")
    if (!existsSync(dist)) return
    const hits = walk("dist").filter((f) => /xpmarket/i.test(read(f)))
    assert.deepEqual(hits, [])
  })
})
