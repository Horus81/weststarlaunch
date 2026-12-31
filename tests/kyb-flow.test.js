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

async function openPage(query, { status, storage = new Map(), failSession = false, blockPopup = false } = {}) {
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
    return new Response(JSON.stringify(status ? { verified: true, status } : { verified: false, status: "unverified" }))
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

const query = (wallet, type = "kyb") => new URLSearchParams({ wallet, type }).toString()

test("KYB starts a Didit business session for unverified, owner and individually verified XRPL and XPR wallets", async () => {
  const cases = [
    { wallet: NEW_WALLET },
    { wallet: OWNER, status: "platform-admin" },
    { wallet: CREATOR, status: "kyc-verified" },
    { wallet: "@christopherw", status: "platform-admin" },
    { wallet: "@business", status: "kyc-verified" },
  ]
  for (const c of cases) {
    for (const button of ["didit-start", "kyb-continue"]) {
      const p = await openPage(query(c.wallet), { status: c.status })
      await p.checkProofs()
      const links = p.main.all().filter((n) => n.tag === "a").map((n) => n.href || "")
      assert.equal(links.some((href) => /swap/.test(href)), false, c.wallet)
      assert.equal(p.sessions().length, 0, "ticking ownership boxes does not itself create a session")
      assert.ok(p.byId(button), button + " for " + c.wallet)
      await p.byId(button).fire()
      assert.deepEqual(p.sessions(), [{ wallet: c.wallet, type: "kyb" }])
      assert.equal(p.opened[0].location.href, "https://verify.didit.me/session/test")
      assert.equal(new URL(p.location.href).pathname, "/verify.html")
    }
  }
})

test("KYB without a wallet asks for a wallet on the same page", async () => {
  const p = await openPage("type=kyb")
  await p.checkProofs()
  await p.byId("kyb-continue").fire()
  assert.equal(new URL(p.location.href).pathname, "/verify.html")
  assert.equal(p.sessions().length, 0)
  assert.ok(p.byId("verify-connect-xrpl"))
  assert.ok(p.byId("verify-connect-xpr"))
  assert.match(p.byId("step-wallet").text, /Connect your wallet/)
})

test("KYB session failures and blocked pop-ups keep the user in business verification", async () => {
  const failed = await openPage(query(OWNER), { failSession: true })
  await failed.byId("kyb-continue").fire()
  assert.match(failed.byId("step-didit").text, /Service unavailable/)
  assert.equal(failed.byId("step-didit").all().find((n) => n.tag === "a").href, KYC_CONFIG.kybVerificationUrl)

  const blocked = await openPage(query(OWNER), { blockPopup: true })
  await blocked.byId("kyb-continue").fire()
  assert.equal(blocked.location.href, "https://verify.didit.me/session/test")
})

test("returning from Didit restores KYB, while a completed KYB stays on verification", async () => {
  const p = await openPage(query(CREATOR), { status: "kyc-verified" })
  await p.byId("didit-start").fire()
  const back = await openPage(new URLSearchParams({ wallet: CREATOR, status: "done", verificationSessionId: "test-session" }).toString(),
    { status: "kyb-verified", storage: p.storage })
  assert.equal(back.byId("type-kyb").ariaSelected, "true")
  assert.match(back.byId("step-didit").text, /completed business verification/)
  assert.equal(back.main.all().some((n) => n.tag === "a" && /swap/.test(n.href || "")), false)
})

test("individual KYC behavior and existing platform access are preserved", async () => {
  const owner = await openPage(query(OWNER, "kyc"))
  assert.equal(owner.byId("didit-start").text, "Start KYC")
  await owner.byId("type-kyb").fire()
  assert.ok(owner.byId("didit-start"))

  const p = await openPage(query(NEW_WALLET, "kyc"))
  await p.byId("didit-start").fire()
  assert.deepEqual(p.sessions(), [{ wallet: NEW_WALLET, type: "kyc" }])
  assert.equal(gate.gateAllows(OWNER).allowed, true)
})
