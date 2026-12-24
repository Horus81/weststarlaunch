import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync, existsSync } from "node:fs"
import { KYC_CONFIG, VERIFIED_WALLETS } from "../content/kyc.js"
import { gateAllows } from "../src/lib/kyc-gate.js"

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const OWNERS = [
  "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw",
  "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN",
  "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W",
  "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N",
]

describe("swap.html and verify.html are public", () => {
  it("have no noindex robots tag in the HTML or the page scripts", () => {
    for (const f of ["swap.html", "verify.html", "src/pages/swap.js", "src/pages/verify.js"]) assert.doesNotMatch(read(f), /noindex/i, f)
  })

  it("are linked from the shared header nav and footer on every page", () => {
    const shell = read("src/ui/shell.js")
    assert.match(shell, /\["swap\.html", "Swap", "swap"\]/)
    assert.match(shell, /\["verify\.html", "Verify", "verify"\]/)
    assert.equal((shell.match(/NAV\.map/g) || []).length, 2, "header nav and footer both render NAV")
  })

  it("are listed in the sitemap when one exists", () => {
    for (const f of ["sitemap.xml", "public/sitemap.xml"]) {
      if (!existsSync(new URL("../" + f, import.meta.url))) continue
      assert.match(read(f), /swap\.html/)
      assert.match(read(f), /verify\.html/)
    }
  })

  it("no longer call themselves an unlisted private preview, and keep the Gates of Lera headline", () => {
    for (const f of ["src/pages/swap.js", "src/pages/verify.js"]) assert.doesNotMatch(read(f), /Private Preview — Unlisted|Private Preview\)/, f)
    assert.match(read("src/pages/verify.js"), /el\("h1", \{\}, "Pass Through the Gates of Lera"\)/)
  })
})

describe("KYC / KYB gate across Order, XRPL setup, Liquidity and Swap", () => {
  it("is switched on", () => {
    assert.equal(KYC_CONFIG.requireKycGate, true)
  })

  it("pre-approves all 4 owner wallets and blocks others", () => {
    for (const a of OWNERS) {
      assert.ok(VERIFIED_WALLETS.some((w) => w.address === a), a + " missing from registry")
      assert.equal(gateAllows(a).allowed, true, a)
    }
    assert.equal(gateAllows("rUnverifiedWalletXXXXXXXXXXXXXXXXX").allowed, false)
    assert.equal(gateAllows("").allowed, false)
  })

  it("shows the gate banner in the wallet card on order, setup and liquidity", () => {
    for (const page of ["order", "setup", "liquidity"]) {
      assert.match(read("src/pages/" + page + ".js"), new RegExp('gatePage: "' + page + '"'), page)
    }
    assert.match(read("src/ui/wallet.js"), /kycGateBanner\(session\?\.account \|\| "", options\.gatePage\)/)
    assert.match(read("src/ui/kyc-gate-ui.js"), /Pass Through the Gates of Lera/)
    assert.match(read("src/ui/kyc-gate-ui.js"), /verifyPageUrl/)
  })

  it("replaces payment and signing buttons for unverified wallets", () => {
    assert.match(read("src/pages/order.js"), /orderWalletVerified\(\) \? orderGateNotice\(\)/)
    assert.equal((read("src/pages/order.js").match(/kycGateAction\(session\.account, "pay for this order"\)/g) || []).length, 2)
    assert.match(read("src/pages/setup.js"), /kycBlocks\(session\?\.account\) \? kycGateAction\(session\.account, "sign setup steps"\)/)
    assert.match(read("src/pages/liquidity.js"), /kycBlocks\(session\?\.account\) \? \[kycGateAction\(session\.account, "create or manage pools"\)\]/)
    assert.match(read("src/pages/swap.js"), /walletBlocked\(\)/)
  })

  it("refuses to open a signature request for an unverified wallet", () => {
    const sign = read("src/lib/sign.js")
    assert.match(sign, /const gate = gateAllows\(session\.account\)/)
    assert.match(sign, /if \(!gate\.allowed\)/)
  })
})
