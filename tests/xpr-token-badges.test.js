import { afterEach, describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { xprTokenBadge } from "../src/lib/wallet-xpr.js"
import { clearBridgeCache, fetchWalletVerification } from "../src/lib/kyc-gate.js"

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")

afterEach(() => clearBridgeCache())

describe("XPR token verification badges", () => {
  const canonical = [
    ["eosio.token", "XPR", "native", "Native Asset ✓", "Native Asset ✓"],
    ["xmd.token", "XMD", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XUSDC", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XUSDT", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XPYUSD", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XPAX", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XEUROC", "official-stablecoin", "Official Stablecoin ✓", "Official Stablecoin ✓"],
    ["xtokens", "XXRP", "official-ecosystem", "Official Ecosystem ✓", "Official ✓"],
    ["xtokens", "METAL", "official-ecosystem", "Official Ecosystem ✓", "Official ✓"],
    ["loan.token", "LOAN", "official-ecosystem", "Official Ecosystem ✓", "Official ✓"],
  ]

  it("marks canonical official contract and symbol pairs with blue badges", () => {
    for (const [contract, symbol, status, label, short] of canonical) {
      const badge = xprTokenBadge(contract, symbol, [])
      assert.ok(badge, contract + ":" + symbol)
      assert.deepEqual(
        { status: badge.status, tone: badge.tone, label: badge.label, short: badge.short },
        { status, tone: "blue", label, short },
      )
      assert.ok(badge.note.includes(contract))
    }
    assert.equal(xprTokenBadge("eosio.token", "XPR").note, "Native coin of the XPR Network (eosio.token).")
    assert.match(xprTokenBadge("xmd.token", "XMD").note, /reserve-backed/)
    assert.match(xprTokenBadge("xtokens", "XXRP").note, /Metallicus's official xtokens bridge contract/)
  })

  it("marks all confirmed wrapped xtokens assets as official ecosystem tokens", () => {
    const symbols = "XBTC XETH XXRP XDOGE XSOL XLTC XHBAR XADA XXLM XBNB XDC XMT XMDA XBCH XUNI XFIL XEOS XDOT XTRX XPAXG XINCH XLINK METAL XLUNR XAVAX XTHETA".split(" ")
    for (const symbol of symbols) {
      assert.equal(xprTokenBadge("xtokens", symbol, [])?.status, "official-ecosystem", symbol)
      assert.equal(xprTokenBadge("evil.acct", symbol, []), null, symbol)
    }
  })

  it("never trusts a symbol without its exact canonical contract", () => {
    for (const [, symbol] of canonical) {
      for (const fake of ["evil.acct", "metaltoken", "liquidtokens", "metal.token", "xpr.metal", "proton.swaps"]) {
        assert.equal(xprTokenBadge(fake, symbol, []), null, fake + ":" + symbol)
      }
    }
    assert.equal(xprTokenBadge("evil.acct", "XMD"), null)
    assert.equal(xprTokenBadge("evil.acct", "XUSDC"), null)
  })

  it("does not mark mismatched pairs, test tokens, or unconfirmed contracts", () => {
    const pairs = [
      ["eosio.token", "XMD"], ["eosio.token", "SYS"], ["xmd.token", "XPR"],
      ["xtokens", "XMD"], ["xtokens", "XPR"], ["xtokens", "LOAN"],
      ["xtokens", "FOOBAR"], ["loan.token", "TEST"], ["xtokens", "NEWTOKEN"],
      ["xtokens", "XMTL"], ["xtokens", "XUSDP"], ["xtokens", "XUST"],
      ["metal.token", "METAL"], ["proton.wrap", "XPR"],
      ["sense", "XSENSE"], ["snipcoins", "SNIPS"],
    ]
    for (const [contract, symbol] of pairs) assert.equal(xprTokenBadge(contract, symbol, []), null, contract + ":" + symbol)
  })

  it("rejects missing, malformed, and prototype-like inputs", () => {
    for (const [contract, symbol] of [
      [undefined, "XPR"], [null, "XMD"], ["", "XPR"], ["eosio.token", ""],
      ["eosio.token", undefined], [42, "XPR"], [{}, "XPR"], ["eosio.token", ["XPR"]],
      ["EOSIO.TOKEN", "XPR"], ["eosio.token ", "XPR"], ["@eosio.token", "XPR"],
      ["xtokens", "xusdc"], ["xtokens", "XUSDC "], ["xtokens", "__proto__"],
      ["__proto__", "XPR"], ["constructor", "XPR"], ["toString", "XPR"],
    ]) assert.equal(xprTokenBadge(contract, symbol, []), null)
  })

  it("shows green Gates of Lera badges only for verified XPR issuers", () => {
    assert.equal(xprTokenBadge("christopherw", "MINE").label, "Platform Admin ✓")
    assert.equal(xprTokenBadge("christopherw", "MINE").tone, "green")
    const registry = [
      { address: "ky.cissuer", chain: "xpr", status: "kyc-verified" },
      { address: "kybissuer", chain: "xpr", status: "kyb-verified", label: "Example Business" },
      { address: "adminissuer", chain: "xpr", status: "platform-admin" },
      { address: "pending", chain: "xpr", status: "pending" },
      { address: "otherchain", chain: "xrpl", status: "kyc-verified" },
    ]
    const kyc = xprTokenBadge("ky.cissuer", "ABC", registry)
    const kyb = xprTokenBadge("kybissuer", "ABC", registry)
    assert.equal(kyc.label, "KYC Verified ✓")
    assert.equal(kyc.short, "KYC ✓")
    assert.equal(kyc.tone, "green")
    assert.equal(kyb.label, "KYB Verified ✓")
    assert.equal(kyb.tone, "green")
    assert.match(kyb.note, /Example Business/)
    assert.equal(xprTokenBadge("adminissuer", "ABC", registry).label, "Platform Admin ✓")
    assert.equal(xprTokenBadge("pending", "ABC", registry), null)
    assert.equal(xprTokenBadge("otherchain", "ABC", registry), null)
    assert.equal(xprTokenBadge("evil.acct", "ABC", registry), null)
    // A Gates of Lera issuer badge is not an official XPR asset badge.
    assert.equal(xprTokenBadge("kybissuer", "XMD", registry).status, "kyb-verified")
    assert.equal(xprTokenBadge("xmd.token", "XMD", [{ address: "xmd.token", chain: "xpr", status: "kyb-verified" }]).status, "official-stablecoin")
  })

  it("picks up live Didit verification for the exact XPR issuer", async () => {
    const reply = (verified, status, chain = "xpr") => async () => new Response(JSON.stringify({ verified, status, chain }), {
      status: 200, headers: { "content-type": "application/json" },
    })
    const config = { bridgeApiUrl: "https://bridge.example" }
    assert.equal(xprTokenBadge("liveissuer", "LIVE"), null)
    await fetchWalletVerification("@liveissuer", { config, fetchImpl: reply(true, "kyb-verified") })
    assert.equal(xprTokenBadge("liveissuer", "LIVE").label, "KYB Verified ✓")
    assert.equal(xprTokenBadge("liveissuer", "LIVE").tone, "green")
    assert.equal(xprTokenBadge("otherlive", "LIVE"), null)

    await fetchWalletVerification("@liveperson", { config, fetchImpl: reply(true, "kyc-verified") })
    assert.equal(xprTokenBadge("liveperson", "PEOPLE").label, "KYC Verified ✓")

    await fetchWalletVerification("@unverified", { config, fetchImpl: reply(false, "kyc-verified") })
    assert.equal(xprTokenBadge("@unverified", "NOPE"), null)
    assert.equal(xprTokenBadge("unverified", "NOPE"), null)

    await fetchWalletVerification("@failissuer", { config, fetchImpl: async () => { throw new Error("offline") } })
    assert.equal(xprTokenBadge("failissuer", "FAIL"), null)

    clearBridgeCache()
    assert.equal(xprTokenBadge("liveissuer", "LIVE"), null)
  })

  it("uses the shared helper and matching badge styles on Wallet and Swap", () => {
    const wallet = read("src/pages/wallet-xpr.js")
    const swap = read("src/pages/swap-xpr.js")
    for (const page of [wallet, swap]) assert.match(page, /xprTokenBadge[^]*from "\.\.\/lib\/wallet-xpr\.js"/)
    assert.match(wallet, /"wallet-badge verified" \+ \(badge\.tone === "blue" \? " blue" : ""\)/)
    assert.match(wallet, /tokenVerificationEl\("eosio\.token", "XPR"/)
    assert.match(wallet, /tokenVerificationEl\(contract, symbol, meta\)/)
    assert.match(swap, /xprTokenBadge\(token\.contract, token\.symbol\)/)
    assert.match(swap, /swapTokenVerification\(tokens\(\)\.get\(x\.from\)/)
    assert.match(swap, /swapTokenVerification\(tokens\(\)\.get\(x\.to\)/)
    assert.match(swap, /swapTokenVerification\(pool\.a/)
    assert.match(swap, /swapTokenVerification\(pool\.b/)
    assert.match(swap, /"verify-badge tone-"/)
  })
})
