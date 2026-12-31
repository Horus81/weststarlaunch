import { describe, it, before, after } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { isTrustPage, listedTrustTokens, parseTrustlineLink, trustlinePath } from "../src/lib/trustline-link.js"
import { createTrustlineController } from "../src/ui/trustline-ui.js"
import { SWAP_TOKENS, WSTAR } from "../content/swap.js"

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const tokens = listedTrustTokens(SWAP_TOKENS, [WSTAR])
const parse = (url) => {
  const u = new URL(url, "https://weststarlaunch.com")
  return parseTrustlineLink(u.search, u.pathname, tokens)
}

describe("trust line deep links", () => {
  it("resolves every listed XRPL token, ignoring case", () => {
    assert.deepEqual(tokens.map(t => t.symbol), ["RLUSD", "USDC", "RCH", "McCoyCoin", "SLHI", "MCH", "WSTAR"])
    for (const token of tokens) {
      assert.equal(parse(new URL(trustlinePath(token), "https://weststarlaunch.com/trust.html").href).token, token)
      assert.equal(parse("/trust.html?token=" + token.symbol.toLowerCase()).token, token)
      assert.equal(parse("/trust.html?token=" + token.symbol.toUpperCase()).token, token)
      assert.equal(parse("/wallet.html?trustline=" + token.symbol).token, token)
    }
  })

  it("ignores normal Wallet visits and offers a choice on the bare trust page", () => {
    assert.equal(parse("/wallet.html"), null)
    assert.equal(parse("/wallet.html?chain=xpr"), null)
    assert.equal(isTrustPage("/trust.html"), true)
    assert.equal(isTrustPage("/wallet.html"), false)
    assert.deepEqual(parse("/trust.html"), { status: "none", token: null })
    assert.equal(parse("/trust.html?trustline=RCH").token.symbol, "RCH")
  })

  it("rejects unknown, native and ambiguous tokens and never takes an issuer from the link", () => {
    for (const query of ["token=", "token=XRP", "token=XPR", "token=__proto__", "token=constructor",
      "token=%3Cscript%3E", "token=WSTAR&token=RCH"]) {
      assert.deepEqual(parse("/trust.html?" + query), { status: "unknown", token: null }, query)
    }
    assert.equal(parse("/trust.html?token=WSTAR&issuer=rOther&currency=USD").token, WSTAR)
  })

  it("builds the trust page from the shared Wallet signing code", () => {
    assert.match(read("vite.config.js"), /"trust\.html":/)
    assert.match(read("trust.html"), /src="\.\/src\/pages\/wallet\.js"/)
    assert.match(read("trust.html"), /name="viewport"/)
    const wallet = read("src/pages/wallet.js")
    assert.match(wallet, /id: "trustline-link-card"/)
    assert.match(wallet, /trustlines\.control\(\{ currency: token\.currency, issuer: token\.issuer, symbol: token\.symbol \}, \{ featured: true \}\)/)
    assert.match(wallet, /function scrollToTrustLink/)
  })
})

class FakeNode {
  constructor(tag, text = "") {
    this.tag = tag
    this.children = []
    this.attrs = {}
    this.listeners = {}
    this.text = text
    this.disabled = false
  }
  setAttribute(k, v) { this.attrs[k] = v }
  addEventListener(k, fn) { this.listeners[k] = fn }
  append(...nodes) { this.children.push(...nodes) }
  all() { return [this, ...this.children.flatMap(c => c.all())] }
  get textContent() { return this.text + this.children.map(c => c.textContent).join(" ") }
  button(label) { return this.all().find(n => n.tag === "button" && n.textContent === label) }
}

describe("highlighted trust line controls", () => {
  const saved = {}
  before(() => {
    for (const k of ["document", "Node"]) saved[k] = globalThis[k]
    globalThis.Node = FakeNode
    globalThis.document = {
      createElement: tag => new FakeNode(tag),
      createTextNode: text => new FakeNode("#text", text),
    }
  })
  after(() => {
    for (const k of ["document", "Node"]) {
      if (saved[k] === undefined) delete globalThis[k]
      else globalThis[k] = saved[k]
    }
  })

  it("shows connection options and fallback immediately, and connects only after a tap", async () => {
    let session = null
    const connections = []
    const controller = createTrustlineController({
      getSession: () => session,
      providers: ["xaman", "gemwallet", "crossmark"],
      connect: async provider => {
        connections.push(provider)
        session = { account: "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN", provider, networkId: "mainnet" }
      },
      readLines: async () => [],
    })
    const card = controller.control(WSTAR, { featured: true })
    assert.ok(card.button("Set Trustline"))
    for (const label of ["Connect Xaman", "Connect GemWallet", "Connect Crossmark"]) assert.ok(card.button(label), label)
    const fallback = card.all().find(n => n.tag === "a")
    assert.equal(new URL(fallback.attrs.href).searchParams.get("issuer"), WSTAR.issuer)
    assert.deepEqual(connections, [])

    await card.button("Set Trustline").listeners.click()
    const prompted = controller.control(WSTAR, { featured: true })
    assert.equal(prompted.all().filter(n => n.tag === "button" && n.textContent === "Connect Xaman").length, 1)
    assert.deepEqual(connections, [])

    await prompted.button("Connect Xaman").listeners.click()
    assert.deepEqual(connections, ["xaman"])
    const connected = controller.control(WSTAR, { featured: true })
    assert.equal(connected.button("Set Trustline").disabled, false)
    assert.equal(connected.button("Connect Xaman"), undefined)
    assert.doesNotMatch(connected.textContent, /Waiting for signature/)
  })

  it("shows an existing trust line and leaves ordinary cards unchanged", async () => {
    const account = "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"
    let session = null
    const controller = createTrustlineController({
      getSession: () => session,
      readLines: async () => [{ account: WSTAR.issuer, currency: WSTAR.currency, balance: "1", limit: "10000000" }],
    })
    assert.equal(controller.control(WSTAR).button("Connect Xaman"), undefined)
    session = { account, provider: "xaman", networkId: "mainnet" }
    await controller.loadLines(account)
    const card = controller.control(WSTAR, { featured: true })
    assert.equal(card.button("Trustline set ✓").disabled, true)
    assert.equal(controller.control({ currency: "XRP", native: true }, { featured: true }), null)
  })
})
