import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { checkCardWallet, unsafePersonalText } from "../src/lib/card-waitlist.js"

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8")

test("card waitlist accepts only public wallet addresses", () => {
  assert.deepEqual(checkCardWallet(""), { ok: true, wallet: "" })
  assert.equal(checkCardWallet("rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe").ok, true)
  assert.deepEqual(checkCardWallet("@christopherw"), { ok: true, wallet: "@christopherw" })
  assert.equal(checkCardWallet("0x" + "12".repeat(20), ["other"]).ok, true)
  assert.equal(checkCardWallet("not a wallet").ok, false)
  const secrets = [
    "sn3nxiW7v8KXzPzAqzyHXbSSKNuN9",
    "PVT_K1_" + "a".repeat(50),
    "0x" + "ab".repeat(32),
    "abandon ability able about above absent absorb abstract absurd abuse access accident",
    Array(8).fill("123456").join(" "),
  ]
  for (const secret of secrets) {
    const result = checkCardWallet(secret, ["xrpl", "xpr", "other"])
    assert.equal(result.ok, false, secret)
    assert.equal(result.rejectedSecret, true, secret)
  }
  assert.equal(unsafePersonalText("Maria de los Angeles Perez"), false)
  assert.equal(unsafePersonalText("person@example.com", true), false)
  assert.equal(unsafePersonalText("123-45-6789"), true)
})

test("card waitlist is linked from navigation, home and both wallet views", () => {
  for (const p of ["src/ui/shell.js", "src/ui/card-callout.js"]) assert.match(read(p), /card\.html/)
  for (const p of ["src/pages/home.js", "src/pages/wallet.js", "src/pages/wallet-xpr.js"]) assert.match(read(p), /cardCallout\(\)/)
  assert.match(read("card.html"), /src\/pages\/card\.js/)
  assert.match(read("vite.config.js"), /"card\.html"/)
  const sibling = new URL("../../kyc-worker/src/card-options.js", import.meta.url)
  if (existsSync(sibling)) assert.equal(readFileSync(sibling, "utf8"), read("src/lib/card-options.js"))
})

test("owner hub keeps waitlist admin access out of storage and public code", () => {
  const owner = read("src/ui/owner-card-waitlist.js")
  assert.match(owner, /Authorization/)
  assert.doesNotMatch(owner, /localStorage|sessionStorage|document\.cookie/)
  assert.match(read("src/pages/owner-hub.js"), /ownerCardWaitlist\(\)/)
})

test("card artwork uses the official HD logo and a gold chip", () => {
  const page = read("src/pages/card.js")
  assert.match(page, /logos\/wstar-card-hd\.webp/)
  assert.doesNotMatch(page, /mark\.svg/)
  assert.match(page, /debitChip\("classic"\)/)
  assert.match(page, /cardShimmer\(\)/)
  const chips = read("src/ui/card-callout.js")
  assert.match(chips, /tokens = \["RLUSD", "USDC", "XMD"\]/)
  for (const logo of ["rlusd.svg", "usdc.svg", "xmd-card-hd.webp"]) assert.ok(existsSync(new URL("../public/logos/" + logo, import.meta.url)), logo)
  assert.doesNotMatch(page, /and other tokens/)
  assert.match(page, /stablecoins \(RLUSD, USDC, XMD\)/)
})
