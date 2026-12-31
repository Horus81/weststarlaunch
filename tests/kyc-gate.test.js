import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { KYC_CONFIG, VERIFIED_WALLETS } from "../content/kyc.js"
import { SWAP_TOKENS, WSTAR } from "../content/swap.js"
import {
  BRIDGE_CACHE_MS, bridgeBaseUrl, buildDiditUrl, checkWalletVerification, clearBridgeCache, createVerificationSession,
  diditLinkReady, fetchWalletVerification, gateAllows, parseWalletInput, tokenVerificationBadge, verifyPageUrl,
} from "../src/lib/kyc-gate.js"
import { verifiedBadge } from "../src/lib/wallet-links.js"
import { xprRegistryBadge } from "../src/lib/wallet-xpr.js"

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
    assert.equal(checkWalletVerification("@christopherw").verified, true) // owner XPR account, pre-approved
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
  it("labels WSTAR as created by the verified platform owner", () => {
    assert.equal(tokenVerificationBadge(WSTAR).label, "Creator Verified · Platform Owner")
  })
  it("labels RLUSD and USDC as Official Stablecoin and XRP as Native Asset", () => {
    assert.equal(tokenVerificationBadge(byId("rlusd")).label, "Official Stablecoin")
    assert.equal(tokenVerificationBadge(byId("rlusd")).tone, "blue")
    assert.equal(tokenVerificationBadge(byId("usdc")).label, "Official Stablecoin")
    assert.equal(tokenVerificationBadge(byId("usdc")).tone, "blue")
    assert.equal(tokenVerificationBadge(byId("xrp")).label, "Native Asset")
  })
  it("labels pending community tokens as KYB Pending and RCH/MCH as Creator KYC Verified, never KYB Verified", () => {
    for (const id of ["mccoy", "slhi"]) {
      assert.equal(tokenVerificationBadge(byId(id)).label, "KYB Verification Required / Pending", id)
    }
    for (const id of ["rch", "mch"]) {
      const b = tokenVerificationBadge(byId(id))
      assert.equal(b.label, "Creator KYC Verified", id)
      assert.equal(b.tone, "green", id)
    }
    assert.doesNotMatch(JSON.stringify([...SWAP_TOKENS, WSTAR]), /"kyb-verified"/)
  })
  it("labels custom or unknown tokens as Not Verified", () => {
    assert.equal(tokenVerificationBadge({ id: "custom" }).label, "Not Verified")
    assert.equal(tokenVerificationBadge({ id: "x", verification: "made-up" }).label, "Not Verified")
    assert.equal(tokenVerificationBadge(null).label, "Not Verified")
  })
})

describe("verification page is public", () => {
  it("does not mark verify.html noindex and adds it to the build", () => {
    assert.doesNotMatch(read("verify.html"), /noindex/)
    assert.doesNotMatch(read("src/pages/verify.js"), /noindex/)
    assert.match(read("vite.config.js"), /"verify\.html"/)
  })

  it("is linked from the shared nav and footer", () => {
    const pages = readdirSync(root).filter((f) => f.endsWith(".html") && f !== "verify.html" && f !== "swap.html")
    assert.ok(pages.includes("index.html"))
    assert.match(read("src/ui/shell.js"), /\["verify\.html", "Verify", "verify"\]/)
    for (const f of ["sitemap.xml", "public/sitemap.xml"]) if (existsSync(path.join(root, f))) assert.doesNotMatch(read(f), /verify|swap/i, f)
  })

  it("links the two preview pages to each other and collects no documents", () => {
    assert.doesNotMatch(read("src/pages/verify.js"), /KYC_CONFIG\.swapPage|Go to Swap/)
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
    assert.equal(VERIFIED_WALLETS.filter((w) => w.status === "platform-admin").length, 5) // four XRPL owner wallets + XPR christopherw
  })

  it("mentions international support and keeps the headline", () => {
    const page = readFileSync(new URL("../src/pages/verify.js", import.meta.url), "utf8")
    assert.match(page, /200\+ countries/)
    assert.match(page, /AML, sanctions, and PEP/)
    assert.match(page, /Pass Through the Gates of Lera/)
  })
})

describe("live Didit verification bridge", () => {
  const BRIDGE = "https://weststar-kyc-bridge.aquarianstar2018.workers.dev"
  const NEW_XRPL = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"
  const NEW_XPR = "june55"
  const jsonResponse = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

  it("points at the live bridge and keeps the owner wallets and Didit UniLinks as fallback", () => {
    assert.equal(KYC_CONFIG.bridgeApiUrl, BRIDGE)
    assert.equal(bridgeBaseUrl(), BRIDGE)
    assert.equal(VERIFIED_WALLETS.filter((w) => w.status === "platform-admin").length, 5)
    assert.equal(KYC_CONFIG.kycVerificationUrl, "https://verify.didit.me/u/XPhKlfxsQlm2PAHJMGoLSw")
    assert.equal(KYC_CONFIG.kybVerificationUrl, "https://verify.didit.me/u/DdeSmTYNTmOxMhPtDEASrg")
    assert.doesNotMatch(read("content/kyc.js"), /api[_-]?key\s*[:=]\s*["'][^"']+/i)
  })

  it("approves a newly verified XRPL wallet from the bridge so gateAllows unlocks immediately", async () => {
    clearBridgeCache()
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url, init })
      return jsonResponse({ verified: true, status: "kyc-verified", label: "KYC Verified", chain: "xrpl", wallet: NEW_XRPL })
    }
    assert.equal(gateAllows(NEW_XRPL).allowed, false)
    const result = await fetchWalletVerification(NEW_XRPL, { fetchImpl })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, BRIDGE + "/api/status?wallet=" + NEW_XRPL)
    assert.equal(calls[0].init.method, "GET")
    assert.equal(result.verified, true)
    assert.equal(result.source, "bridge")
    assert.equal(checkWalletVerification(NEW_XRPL).statusLabel, "KYC Verified")
    assert.equal(checkWalletVerification(NEW_XRPL).live, true)
    assert.equal(gateAllows(NEW_XRPL).allowed, true)
    assert.equal(verifiedBadge(NEW_XRPL).label, "KYC Verified ✓")
    clearBridgeCache()
    assert.equal(gateAllows(NEW_XRPL).allowed, false)
  })

  it("approves a newly verified XPR account from the bridge so gateAllows unlocks immediately", async () => {
    clearBridgeCache()
    let asked = ""
    const fetchImpl = async (url) => {
      asked = url
      return jsonResponse({ verified: true, status: "kyb-verified", label: "KYB Verified", chain: "xpr", wallet: NEW_XPR })
    }
    assert.equal(gateAllows("@" + NEW_XPR).allowed, false)
    const result = await fetchWalletVerification("@" + NEW_XPR, { fetchImpl })
    assert.equal(asked, BRIDGE + "/api/status?wallet=" + encodeURIComponent("@" + NEW_XPR))
    assert.equal(result.verified, true)
    assert.equal(checkWalletVerification(NEW_XPR).status, "kyb-verified")
    assert.equal(gateAllows("@" + NEW_XPR).allowed, true)
    assert.equal(gateAllows(NEW_XPR).allowed, true)
    assert.equal(xprRegistryBadge(NEW_XPR).label, "KYB Verified ✓")
    clearBridgeCache()
  })

  it("leaves an unverified bridge answer locked and caches answers for about 30 seconds", async () => {
    clearBridgeCache()
    let count = 0
    const fetchImpl = async () => {
      count += 1
      return jsonResponse({ verified: false, status: "unverified", chain: "xrpl", wallet: NEW_XRPL })
    }
    const first = await fetchWalletVerification(NEW_XRPL, { fetchImpl, now: 1000 })
    assert.equal(first.verified, false)
    assert.equal(first.bridgeOk, true)
    const second = await fetchWalletVerification(NEW_XRPL, { fetchImpl, now: 1000 + BRIDGE_CACHE_MS - 1 })
    assert.equal(second.source, "cache")
    assert.equal(count, 1)
    await fetchWalletVerification(NEW_XRPL, { fetchImpl, now: 1000 + BRIDGE_CACHE_MS + 1 })
    assert.equal(count, 2)
    await fetchWalletVerification(NEW_XRPL, { fetchImpl, force: true, now: 1000 + BRIDGE_CACHE_MS + 2 })
    assert.equal(count, 3)
    assert.equal(gateAllows(NEW_XRPL).allowed, false)
    clearBridgeCache()
  })

  it("falls back to the built-in owner wallets when the bridge is unreachable", async () => {
    clearBridgeCache()
    const offline = async () => { throw new TypeError("Failed to fetch") }
    for (const a of [...ADMINS, "@christopherw"]) {
      const result = await fetchWalletVerification(a, { fetchImpl: offline })
      assert.equal(result.verified, true, a)
      assert.equal(result.source, "local")
      assert.equal(result.status, "platform-admin", a)
      assert.equal(gateAllows(a).allowed, true, a)
    }
    const stranger = await fetchWalletVerification(STRANGER, { fetchImpl: offline })
    assert.equal(stranger.verified, false)
    assert.equal(stranger.bridgeOk, false)
    const serverError = async () => jsonResponse({ error: "boom" }, 500)
    assert.equal((await fetchWalletVerification(ADMINS[1], { fetchImpl: serverError })).verified, true)
    // A bridge answer can never remove an owner wallet.
    const denies = async () => jsonResponse({ verified: false, status: "unverified" })
    assert.equal((await fetchWalletVerification(ADMINS[1], { fetchImpl: denies })).verified, true)
    assert.equal(gateAllows(ADMINS[1]).allowed, true)
    clearBridgeCache()
  })

  it("does not call the bridge for invalid input or secret keys", async () => {
    let called = false
    const fetchImpl = async () => { called = true; return jsonResponse({}) }
    const secret = await fetchWalletVerification("snoPBrXtMeMyMHUVTgbuqAfg1SUTb", { fetchImpl })
    assert.equal(secret.ok, false)
    assert.equal(called, false)
  })

  it("createVerificationSession sends { wallet, type } to /api/session and returns the Didit url", async () => {
    const calls = []
    const fetchImpl = async (url, init) => {
      calls.push({ url, init })
      return jsonResponse({ url: "https://verify.didit.me/session/abc", session_id: "sess-1" })
    }
    const kyc = await createVerificationSession(NEW_XRPL, "kyc", { fetchImpl })
    assert.deepEqual(kyc, { ok: true, url: "https://verify.didit.me/session/abc", session_id: "sess-1" })
    assert.equal(calls[0].url, BRIDGE + "/api/session")
    assert.equal(calls[0].init.method, "POST")
    assert.equal(calls[0].init.headers["Content-Type"], "application/json")
    assert.deepEqual(JSON.parse(calls[0].init.body), { wallet: NEW_XRPL, type: "kyc" })

    const kyb = await createVerificationSession(NEW_XPR, "kyb", { fetchImpl })
    assert.equal(kyb.ok, true)
    assert.deepEqual(JSON.parse(calls[1].init.body), { wallet: "@" + NEW_XPR, type: "kyb" })
  })

  it("createVerificationSession reports failures and refuses secret keys", async () => {
    const notReady = async () => jsonResponse({ error: "Verification is not configured yet." }, 503)
    const failed = await createVerificationSession(NEW_XRPL, "kyc", { fetchImpl: notReady })
    assert.equal(failed.ok, false)
    assert.match(failed.error, /not configured/)
    const offline = async () => { throw new TypeError("Failed to fetch") }
    assert.equal((await createVerificationSession(NEW_XRPL, "kyc", { fetchImpl: offline })).ok, false)
    let called = false
    const spy = async () => { called = true; return jsonResponse({}) }
    assert.equal((await createVerificationSession("snoPBrXtMeMyMHUVTgbuqAfg1SUTb", "kyc", { fetchImpl: spy })).ok, false)
    assert.equal(called, false)
    const insecure = async () => jsonResponse({ url: "http://evil.example/session", session_id: "x" })
    assert.equal((await createVerificationSession(NEW_XRPL, "kyc", { fetchImpl: insecure })).ok, false)
  })

  it("wires the bridge into verify, swap and wallet pages and keeps the Gates of Lera headline", () => {
    const verify = read("src/pages/verify.js")
    assert.match(verify, /createVerificationSession\(/)
    assert.match(verify, /fetchWalletVerification\(/)
    assert.match(verify, /Start KYC/)
    assert.match(verify, /Start Small Business KYB/)
    assert.match(verify, /Refresh status/)
    assert.match(verify, /verificationSessionId/)
    assert.match(verify, /el\("h1", \{\}, "Pass Through the Gates of Lera"\)/)
    for (const f of ["src/pages/swap.js", "src/pages/swap-xpr.js", "src/pages/wallet.js", "src/pages/wallet-xpr.js"]) {
      assert.match(read(f), /fetchWalletVerification\(/, f)
    }
  })
})
