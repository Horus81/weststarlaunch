import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { KYC_CONFIG, VERIFIED_WALLETS } from "../content/kyc.js"
import { SWAP_TOKENS, WSTAR } from "../content/swap.js"
import {
  buildDiditUrl, checkWalletVerification, diditLinkReady, gateAllows, parseWalletInput, tokenVerificationBadge, verifyPageUrl,
} from "../src/lib/kyc-gate.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")

const ADMINS = [
  "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N",
  "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw",
  "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN",
  "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W",
]
const STRANGER = "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF"

describe("wallet format validation", () => {
  it("accepts valid XRPL classic addresses", () => {
    for (const a of ADMINS) assert.deepEqual(parseWalletInput(a), { ok: true, chain: "xrpl", wallet: a })
    assert.equal(parseWalletInput("  " + STRANGER + " ").wallet, STRANGER)
  })

  it("accepts XPR account names with or without @", () => {
    assert.deepEqual(parseWalletInput("@christopherw"), { ok: true, chain: "xpr", wallet: "christopherw" })
    assert.deepEqual(parseWalletInput("christopherw"), { ok: true, chain: "xpr", wallet: "christopherw" })
    assert.equal(parseWalletInput("abc.def").ok, true)
  })

  it("rejects bad addresses, bad names, secrets and empty input", () => {
    assert.equal(parseWalletInput("").empty, true)
    assert.equal(parseWalletInput("rNotAnAddress").ok, false)
    assert.equal(parseWalletInput("r" + "1".repeat(40)).ok, false)
    assert.equal(parseWalletInput("@toolongaccountname").ok, false)
    assert.equal(parseWalletInput("@bad name").ok, false)
    assert.equal(parseWalletInput("@UPPER").wallet, "upper")
    assert.equal(parseWalletInput("hello world!").ok, false)
    const secret = parseWalletInput("snoPBrXtMeMyMHUVTgbuqAfg1SUTb")
    assert.equal(secret.ok, false)
    assert.match(secret.error, /secret/i)
  })
})

describe("verified wallets registry and gate", () => {
  it("pre-approves the four West Star Launch operational wallets as Platform Admin / Verified", () => {
    for (const a of ADMINS) {
      const check = checkWalletVerification(a)
      assert.equal(check.verified, true, a)
      assert.equal(check.statusLabel, "Platform Admin / Verified", a)
    }
    assert.equal(VERIFIED_WALLETS.length >= 4, true)
  })

  it("marks other wallets unverified", () => {
    const check = checkWalletVerification(STRANGER)
    assert.equal(check.ok, true)
    assert.equal(check.verified, false)
    assert.equal(checkWalletVerification("@christopherw").verified, false)
  })

  it("is case-insensitive for XPR names and matches @names", () => {
    const registry = [{ address: "@Alice.x", chain: "xpr", status: "kyc-verified" }]
    assert.equal(checkWalletVerification("alice.x", registry).verified, true)
    assert.equal(checkWalletVerification("@ALICE.X", registry).statusLabel, "KYC Verified")
  })

  it("requireKycGate: true blocks unverified wallets and allows verified wallets", () => {
    assert.equal(KYC_CONFIG.requireKycGate, true)
    assert.equal(gateAllows(STRANGER, { requireKycGate: true }).allowed, false)
    assert.equal(gateAllows("", { requireKycGate: true }).allowed, false)
    assert.equal(gateAllows("rNotAnAddress", { requireKycGate: true }).allowed, false)
    for (const a of ADMINS) assert.equal(gateAllows(a, { requireKycGate: true }).allowed, true, a)
    const kyb = [{ address: STRANGER, chain: "xrpl", status: "kyb-verified" }]
    assert.equal(gateAllows(STRANGER, { requireKycGate: true, registry: kyb }).allowed, true)
  })

  it("requireKycGate: false bypasses the gate", () => {
    assert.equal(gateAllows(STRANGER, { requireKycGate: false }).allowed, true)
    assert.equal(gateAllows("", { requireKycGate: false }).allowed, true)
  })

  it("links to verify.html with the wallet pre-filled", () => {
    assert.equal(verifyPageUrl(""), "./verify.html")
    assert.equal(verifyPageUrl("!!!"), "./verify.html")
    assert.equal(verifyPageUrl(STRANGER), "./verify.html?wallet=" + STRANGER)
    assert.equal(verifyPageUrl("@christopherw"), "./verify.html?wallet=%40christopherw")
  })
})

describe("Didit hosted link builder", () => {
  it("reports not ready while no Didit link is configured", () => {
    assert.deepEqual(buildDiditUrl("kyc", STRANGER, { ...KYC_CONFIG, kycVerificationUrl: "" }), { ready: false, url: "" })
    assert.equal(diditLinkReady("http://verify.didit.me/u/abc"), false)
    assert.equal(diditLinkReady("javascript:alert(1)"), false)
    assert.equal(buildDiditUrl("kyb", STRANGER, { ...KYC_CONFIG, kybVerificationUrl: "not a url" }).ready, false)
  })

  it("appends the wallet as the vendor reference", () => {
    const config = { ...KYC_CONFIG, attachVendorData: true, kycVerificationUrl: "https://verify.didit.me/u/abc123", kybVerificationUrl: "https://verify.didit.me/u/biz456" }
    const kyc = buildDiditUrl("kyc", STRANGER, config)
    assert.equal(kyc.ready, true)
    assert.equal(kyc.url, "https://verify.didit.me/u/abc123?vendor_data=" + STRANGER)
    const kyb = buildDiditUrl("kyb", "@christopherw", config)
    assert.equal(kyb.url, "https://verify.didit.me/u/biz456?vendor_data=%40christopherw")
  })

  it("keeps existing query parameters and skips an invalid wallet", () => {
    const config = { ...KYC_CONFIG, attachVendorData: true, kycVerificationUrl: "https://verify.didit.me/u/abc123?lang=en" }
    assert.equal(buildDiditUrl("kyc", STRANGER, config).url, "https://verify.didit.me/u/abc123?lang=en&vendor_data=" + STRANGER)
    const none = buildDiditUrl("kyc", "rBad", config)
    assert.equal(none.url, "https://verify.didit.me/u/abc123?lang=en")
    assert.equal(none.bound, false)
  })
})

describe("token verification badges", () => {
  const byId = (id) => SWAP_TOKENS.find((t) => t.id === id)
  it("labels WSTAR as West Star Platform", () => {
    assert.equal(tokenVerificationBadge(WSTAR).label, "West Star Platform")
  })
  it("labels RLUSD and USDC as Verified Issuer and XRP as Native Asset", () => {
    assert.equal(tokenVerificationBadge(byId("rlusd")).label, "Verified Issuer")
    assert.equal(tokenVerificationBadge(byId("usdc")).label, "Verified Issuer")
    assert.equal(tokenVerificationBadge(byId("xrp")).label, "Native Asset")
  })
  it("labels community tokens as KYB Verification Required / Pending, never KYB Verified", () => {
    for (const id of ["rch", "mccoy", "slhi", "mch"]) {
      assert.equal(tokenVerificationBadge(byId(id)).label, "KYB Verification Required / Pending", id)
    }
    assert.doesNotMatch(JSON.stringify([...SWAP_TOKENS, WSTAR]), /"kyb-verified"/)
  })
  it("labels custom or unknown tokens as Not Verified", () => {
    assert.equal(tokenVerificationBadge({ id: "custom" }).label, "Not Verified")
    assert.equal(tokenVerificationBadge({ id: "x", verification: "made-up" }).label, "Not Verified")
    assert.equal(tokenVerificationBadge(null).label, "Not Verified")
  })
})

describe("verification preview stays unlisted", () => {
  it("marks verify.html noindex, nofollow and adds it to the build", () => {
    assert.match(read("verify.html"), /<meta\s+name="robots"\s+content="noindex,\s*nofollow"\s*\/?>/)
    assert.match(read("vite.config.js"), /"verify\.html"/)
  })

  it("is not linked from public pages, the shared nav/footer, or a sitemap", () => {
    const pages = readdirSync(root).filter((f) => f.endsWith(".html") && f !== "verify.html" && f !== "swap.html")
    assert.ok(pages.includes("index.html"))
    for (const f of pages) assert.doesNotMatch(read(f), /verify\.html|swap\.html/i, f)
    for (const f of readdirSync(path.join(root, "src/ui"))) assert.doesNotMatch(read("src/ui/" + f), /verify\.html|swap\.html/i, f)
    for (const f of ["sitemap.xml", "public/sitemap.xml"]) if (existsSync(path.join(root, f))) assert.doesNotMatch(read(f), /verify|swap/i, f)
  })

  it("links the two preview pages to each other and collects no documents", () => {
    assert.match(read("src/pages/verify.js"), /KYC_CONFIG\.swapPage/)
    assert.match(read("src/pages/swap.js"), /verifyPageUrl/)
    assert.doesNotMatch(read("src/pages/verify.js"), /type: "file"|type="file"/)
    assert.match(read("src/pages/verify.js"), /Pass Through the Gates of Lera/)
    assert.doesNotMatch(read("src/pages/verify.js"), /Lyra/)
    assert.ok(existsSync(path.join(root, "public/hero/lera-gates.webp")))
  })
})

describe("Live Didit UniLinks for West Star Launch labs", () => {
  it("uses the base64url of the 16 raw UUID bytes for both workflows", () => {
    assert.equal(KYC_CONFIG.kycVerificationUrl, "https://verify.didit.me/u/XPhKlfxsQlm2PAHJMGoLSw")
    assert.equal(KYC_CONFIG.kybVerificationUrl, "https://verify.didit.me/u/DdeSmTYNTmOxMhPtDEASrg")
    const encode = (id) => Buffer.from(id.replace(/-/g, ""), "hex").toString("base64url")
    assert.equal(new URL(KYC_CONFIG.kycVerificationUrl).pathname, "/u/" + encode("5cf84a95-fc6c-4259-b63c-01c9306a0b4b"))
    assert.equal(new URL(KYC_CONFIG.kybVerificationUrl).pathname, "/u/" + encode("0dd79299-360d-4e63-b132-13ed0c4012ae"))
  })

  it("does not append vendor_data while Didit rejects it on UniLinks", () => {
    assert.equal(KYC_CONFIG.attachVendorData, false)
    assert.equal(buildDiditUrl("kyc", STRANGER).url, KYC_CONFIG.kycVerificationUrl)
    assert.equal(buildDiditUrl("kyb", STRANGER).url, KYC_CONFIG.kybVerificationUrl)
    assert.equal(buildDiditUrl("kyc", STRANGER).ready, true)
  })

  it("keeps the gate on and the four owner wallets pre-approved", () => {
    assert.equal(KYC_CONFIG.requireKycGate, true)
    assert.equal(VERIFIED_WALLETS.filter((w) => w.status === "platform-admin").length, 4)
  })

  it("mentions international support and keeps the headline", () => {
    const page = readFileSync(new URL("../src/pages/verify.js", import.meta.url), "utf8")
    assert.match(page, /200\+ countries/)
    assert.match(page, /AML, sanctions, and PEP/)
    assert.match(page, /Pass Through the Gates of Lera/)
  })
})
