import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import vm from "node:vm"
import * as gate from "../src/lib/kyc-gate.js"
import { KYC_CONFIG } from "../content/kyc.js"

const source = readFileSync(new URL("../src/pages/verify.js", import.meta.url), "utf8")
  .replace(/^import[\s\S]*?from\s+"[^"]+"\n/gm, "")
  .replace(/^import "[^"]+"\n/gm, "")

const OWNER = "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"
const CREATOR = "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7"
const NEW_WALLET = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"

class Node {
  constructor(tag, attrs = {}, children = []) {
    this.tag = tag
    Object.assign(this, attrs)
    this.listeners = new Map()
    for (const [key, value] of Object.entries(attrs)) {
      if (key.startsWith("on") && typeof value === "function") this.listeners.set(key.slice(2).toLowerCase(), value)
    }
    this.children = []
    this.setChildren(children)
  }
  setChildren(children) {
    this.children = [children].flat(Infinity).filter((c) => c != null && c !== false)
  }
  get text() {
    return this.children.map((c) => c instanceof Node ? c.text : String(c)).join(" ")
  }
  all() {
    return [this, ...this.children.flatMap((c) => c instanceof Node ? c.all() : [])]
  }
  scrollIntoView() {}
  focus() {}
  async fire(type = "click") {
    this.currentTarget = this
    await this.listeners.get(type)?.({ currentTarget: this, target: this, preventDefault() {} })
  }
}

const tick = () => new Promise((resolve) => setImmediate(resolve))

async function openPage(query, { status, extra = {}, storage = new Map(), failSession = false, blockPopup = false } = {}) {
  const main = new Node("main")
  const requests = []
  const opened = []
  const url = new URL("https://weststarlaunch.com/verify.html?" + query)
  const location = { search: url.search, href: url.href }
  const document = {
    getElementById(id) { return main.all().find((n) => n.id === id) || null },
    addEventListener() {},
  }
  const window = {
    location,
    open(link) {
      const tab = { opener: null, closed: false, location: { href: link || "" }, close() { this.closed = true } }
      if (blockPopup) return null
      opened.push(tab)
      return tab
    },
  }
  const fetchImpl = async (target, init = {}) => {
    requests.push({ url: String(target), ...init })
    if (String(target).endsWith("/api/session")) {
      const data = failSession ? { error: "Service unavailable" } : { url: "https://verify.didit.me/session/test", session_id: "test-session" }
      return new Response(JSON.stringify(data), { status: failSession ? 503 : 200 })
    }
    return new Response(JSON.stringify({ ...(status ? { verified: true, status } : { verified: false, status: "unverified" }), ...extra }))
  }
  gate.clearBridgeCache()
  const context = vm.createContext({
    document, window, location, URL, URLSearchParams, setTimeout: () => 0, clearTimeout() {},
    localStorage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, value) => storage.set(k, String(value)),
    },
    siteConfig: { siteName: "West Star Launch" },
    KYC_CONFIG,
    el: (tag, attrs, children) => new Node(tag, attrs, children),
    fill: (node, children) => node.setChildren(children),
    mountPage: () => main,
    setPageMeta() {},
    bridgeBaseUrl: gate.bridgeBaseUrl,
    buildDiditUrl: gate.buildDiditUrl,
    checkWalletVerification: gate.checkWalletVerification,
    parseWalletInput: gate.parseWalletInput,
    diditKycVerification: gate.diditKycVerification,
    createVerificationSession: (wallet, type) => gate.createVerificationSession(wallet, type, { fetchImpl }),
    fetchWalletVerification: (wallet, options) => gate.fetchWalletVerification(wallet, { ...options, fetchImpl }),
  })
  vm.runInContext(source, context)
  await tick()
  await tick()
  const byId = (id) => document.getElementById(id)
  return {
    main, byId, requests, opened, location, storage,
    sessions: () => requests.filter((r) => r.url.endsWith("/api/session")).map((r) => JSON.parse(r.body)),
    async checkProofs() {
      for (let i = 0; i < 3; i++) {
        const boxes = byId("step-business").all().filter((n) => n.type === "checkbox")
        boxes[i].checked = true
        await boxes[i].fire("change")
      }
    },
  }
}

const query = (wallet, type = "kyc") => new URLSearchParams({ wallet, type }).toString()

const ADMIN = "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W"
const AT = "2026-12-31T18:00:00.000Z"

function noSwapAction(p) {
  const links = p.main.all().filter((n) => (n.tag === "a" || n.tag === "button") && /swap/i.test((n.href || "") + " " + n.text))
  assert.deepEqual(links.map((n) => n.text), [])
}

const startCases = [
  { name: "admin", wallet: ADMIN, status: "platform-admin", extra: { kycVerified: false, kycVerifiedAt: null } },
  { name: "legacy admin response", wallet: ADMIN, status: "platform-admin" },
  { name: "KYB-only", wallet: NEW_WALLET, status: "kyb-verified", extra: { kycVerified: false, kycVerifiedAt: null } },
  { name: "new", wallet: NEW_WALLET },
  { name: "new XPR", wallet: "@xprnew" },
  { name: "XPR KYB-only", wallet: "@xprbusiness", status: "kyb-verified" },
  { name: "XPR admin", wallet: "@christopherw", status: "platform-admin", extra: { kycVerified: false, kycVerifiedAt: null } },
]

for (const c of startCases) {
  test("KYC tab starts Didit KYC for " + c.name + " wallet", async () => {
    const p = await openPage(query(c.wallet), { status: c.status, extra: c.extra })
    const button = p.byId("didit-start")
    assert.ok(button)
    assert.equal(button.text, "Start KYC")
    assert.equal(Boolean(button.disabled), false)
    noSwapAction(p)
    await button.fire()
    assert.deepEqual(p.sessions(), [{ wallet: c.wallet, type: "kyc" }])
    assert.equal(p.opened[0].location.href, "https://verify.didit.me/session/test")
  })
}

for (const c of [
  { name: "XRPL", wallet: CREATOR, status: "kyc-verified", extra: { verifiedAt: AT } },
  { name: "admin", wallet: ADMIN, status: "platform-admin", extra: { kycVerified: true, kycVerifiedAt: AT } },
  { name: "XPR", wallet: "@xprapproved", status: "kyc-verified", extra: { kycVerified: true, kycVerifiedAt: AT } },
  { name: "KYB with separate KYC", wallet: NEW_WALLET, status: "kyb-verified", extra: { kycVerified: true, kycVerifiedAt: AT } },
]) {
  test("KYC tab shows approved " + c.name + " wallet with optional re-check", async () => {
    const p = await openPage(query(c.wallet), { status: c.status, extra: c.extra })
    assert.match(p.byId("step-didit").text, /KYC Verified/)
    assert.equal(p.byId("didit-start"), null)
    noSwapAction(p)
    const before = p.requests.length
    await p.byId("verify-recheck").fire()
    assert.ok(p.requests.length > before)
    assert.equal(p.sessions().length, 0)
    assert.match(p.byId("verify-kyc-again").text, /Re-check \/ continue/)
    await p.byId("verify-kyc-again").fire()
    assert.deepEqual(p.sessions(), [{ wallet: c.wallet, type: "kyc" }])
  })
}

test("KYC tab with an empty wallet asks for a wallet on the same page", async () => {
  const p = await openPage("type=kyc")
  const button = p.byId("didit-start")
  assert.ok(button)
  assert.equal(button.text, "Start KYC")
  noSwapAction(p)
  await button.fire()
  assert.equal(p.sessions().length, 0)
  assert.match(p.byId("step-wallet").text, /Connect your wallet or enter/)
  assert.equal(new URL(p.location.href).pathname, "/verify.html")

  const input = p.byId("verify-wallet")
  input.value = "@xprnew"
  await input.fire("input")
  await p.byId("didit-start").fire()
  assert.deepEqual(p.sessions(), [{ wallet: "@xprnew", type: "kyc" }])
})

test("KYC tab does not reuse another wallet's approval and neither tab turns Swap into an action", async () => {
  const p = await openPage(query(ADMIN), { status: "platform-admin" })
  await p.byId("type-kyb").fire()
  assert.ok(p.byId("didit-start"))
  noSwapAction(p)
  await p.byId("type-kyc").fire()
  assert.equal(p.byId("didit-start").text, "Start KYC")
  noSwapAction(p)

  const business = await openPage(query(CREATOR, "kyb"), { status: "kyb-verified" })
  assert.match(business.byId("step-didit").text, /completed business verification/)
  noSwapAction(business)
})
