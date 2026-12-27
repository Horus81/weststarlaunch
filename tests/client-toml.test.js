import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync, existsSync } from "node:fs"
import { Wallet } from "xrpl"
import {
  CLIENT_TOML_DEFAULTS,
  buildClientToml,
  cleanDomainInput,
  clientTomlPrefillFromSearch,
  normalizeHttpsLink,
  webHostMessage,
} from "../src/lib/client-toml.js"
import { parseToml } from "../src/lib/owner-toml.js"

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const issuer = Wallet.generate().address
const distribution = Wallet.generate().address

function build(overrides = {}) {
  return buildClientToml({
    domain: "yourbusiness.com",
    issuer,
    ticker: "MYCO",
    networkId: "mainnet",
    modified: "2026-12-27T07:00:00.000Z",
    ...overrides,
  })
}

describe("client toml builder: cleaning and defaults", () => {
  it("cleans pasted full URLs down to the plain domain", () => {
    for (const raw of [
      "https://yourbusiness.com/",
      "http://yourbusiness.com",
      "HTTPS://YourBusiness.com/about?x=1#top",
      "  yourbusiness.com/  ",
      "yourbusiness.com.",
      "//yourbusiness.com",
      "https://yourbusiness.com:443/",
    ]) {
      assert.equal(cleanDomainInput(raw), "yourbusiness.com", raw)
    }
    assert.equal(cleanDomainInput("https://www.yourbusiness.com/"), "www.yourbusiness.com")
    const result = build({ domain: "https://yourbusiness.com/" })
    assert.equal(result.ready, true)
    assert.equal(result.domain, "yourbusiness.com")
    assert.equal(result.hostingUrl, "https://yourbusiness.com/.well-known/xrp-ledger.toml")
    assert.match(result.toml, /# Publish at https:\/\/yourbusiness\.com\/\.well-known\/xrp-ledger\.toml/)
  })

  it("turns tickers longer than 3 characters into the 40-character hex code", () => {
    const long = build({ ticker: "MYCO" })
    assert.equal(long.code, "4D59434F00000000000000000000000000000000")
    assert.match(long.toml, /code = "4D59434F00000000000000000000000000000000"/)
    assert.match(long.toml, /currency = "4D59434F00000000000000000000000000000000"/)
    const short = build({ ticker: "ABC" })
    assert.equal(short.code, "ABC")
    assert.match(short.toml, /code = "ABC"/)
  })

  it("fills the technical defaults: UTC modified time, display decimals 6, Issuer account", () => {
    assert.equal(CLIENT_TOML_DEFAULTS.displayDecimals, 6)
    assert.equal(CLIENT_TOML_DEFAULTS.accountDesc, "Issuer account")
    const result = buildClientToml({ domain: "yourbusiness.com", issuer, ticker: "MYCO", networkId: "mainnet" })
    assert.match(result.modified, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    assert.match(result.toml, /\[METADATA\]\nmodified = \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/)
    assert.match(result.toml, /display_decimals = 6/)
    assert.match(result.toml, /desc = "Issuer account"/)
    assert.match(result.toml, /network = "main"/)
    assert.match(build({ networkId: "testnet" }).toml, /network = "testnet"/)
  })

  it("writes the optional details and uses the ticker as the name when none is given", () => {
    const result = build({
      tokenName: "My Company",
      tokenDesc: "Rewards for our customers.",
      logoUrl: "yourbusiness.com/logo.png",
      socialUrl: "x.com/mycompany",
      contactName: "Jane Smith",
      contactEmail: "hello@yourbusiness.com",
    })
    const toml = result.toml
    assert.match(toml, /name = "My Company"/)
    assert.match(toml, /desc = "Rewards for our customers\."/)
    assert.match(toml, /icon = "https:\/\/yourbusiness\.com\/logo\.png"/)
    assert.match(toml, /url = "https:\/\/x\.com\/mycompany"\ntype = "social"/)
    assert.match(toml, /\[\[PRINCIPALS\]\]\nname = "Jane Smith"\nemail = "hello@yourbusiness\.com"/)
    assert.match(build().toml, /name = "MYCO"/)
    const parsed = parseToml(toml)
    assert.equal(parsed.ok, true, parsed.error)
  })

  it("uses https:// plus the domain as the website link when it is left blank", () => {
    assert.match(build().toml, /url = "https:\/\/yourbusiness\.com"\ntype = "website"/)
    assert.match(build({ websiteUrl: "shop.yourbusiness.com" }).toml, /url = "https:\/\/shop\.yourbusiness\.com\/"\ntype = "website"/)
  })

  it("adds the distribution account when setup knows it", () => {
    const toml = build({ distribution, tokenName: "My Company" }).toml
    assert.match(toml, new RegExp('\\[\\[ACCOUNTS\\]\\]\\naddress = "' + distribution + '"\\ndesc = "Distribution account for My Company"'))
    assert.ok(toml.indexOf(issuer) < toml.indexOf(distribution))
    assert.ok(toml.indexOf(distribution) < toml.indexOf("[[ISSUERS]]"))
    assert.equal(parseToml(toml).ok, true)
    assert.equal(build().toml.includes("Distribution account"), false)
  })

  it("asks plainly for the three needed details and never echoes a secret", () => {
    const empty = buildClientToml({})
    assert.equal(empty.ready, false)
    assert.equal(empty.toml, "")
    assert.match(empty.errors.domain, /website domain/)
    assert.match(empty.errors.issuer, /issuer wallet address/)
    assert.match(empty.errors.ticker, /token ticker/)
    const secret = build({ issuer: "sEdV19BLfeQeKdEXyYA4NhjPJe6XBfG" })
    assert.equal(secret.ready, false)
    assert.match(secret.errors.issuer, /secret/i)
    assert.equal(build({ issuer: "not-an-address" }).ready, false)
    assert.equal(build({ domain: "not a domain" }).ready, false)
  })

  it("skips bad optional links with a gentle note instead of blocking the download", () => {
    const result = build({ logoUrl: "http://yourbusiness.com/logo.png", contactEmail: "not-an-email" })
    assert.equal(result.ready, true)
    assert.equal(result.toml.includes("icon ="), false)
    assert.equal(result.toml.includes("[[PRINCIPALS]]"), false)
    assert.equal(result.notes.length, 2)
    assert.equal(normalizeHttpsLink("https://example.com/a.png").url, "https://example.com/a.png")
  })

  it("escapes quotes typed into the details", () => {
    const toml = build({ tokenName: 'The "Best" Token' }).toml
    assert.match(toml, /name = "The \\"Best\\" Token"/)
    assert.equal(parseToml(toml).ok, true)
  })
})

describe("client toml builder: web host message and link prefill", () => {
  it("writes a short 2-sentence message for the web host with the exact upload address", () => {
    const message = webHostMessage("https://yourbusiness.com/")
    assert.match(message, /https:\/\/yourbusiness\.com\/\.well-known\/xrp-ledger\.toml/)
    assert.match(message, /Access-Control-Allow-Origin: \*/)
    assert.equal((message.match(/[.!?](\s|$)/g) || []).length, 2)
    assert.equal(build().hostMessage, message)
    assert.match(webHostMessage(""), /https:\/\/YOUR-DOMAIN\/\.well-known\/xrp-ledger\.toml/)
  })

  it("reads prefill values from the link", () => {
    const prefill = clientTomlPrefillFromSearch("?domain=https%3A%2F%2Fa.com%2F&issuer=" + issuer + "&ticker=MYCO&name=Alpha&network=testnet")
    assert.equal(prefill.domain, "https://a.com/")
    assert.equal(prefill.issuer, issuer)
    assert.equal(prefill.ticker, "MYCO")
    assert.equal(prefill.tokenName, "Alpha")
    assert.equal(prefill.networkId, "testnet")
    assert.equal(clientTomlPrefillFromSearch("").domain, "")
  })
})

describe("client toml builder: customer-only placement", () => {
  it("marks client-toml.html noindex,nofollow and builds it as a Vite page with analytics", () => {
    assert.match(read("client-toml.html"), /<meta name="robots" content="noindex,nofollow">/)
    assert.match(read("client-toml.html"), /src\/pages\/client-toml\.js/)
    assert.match(read("src/pages/client-toml.js"), /"noindex,nofollow"/)
    assert.match(read("src/pages/client-toml.js"), /Create Your xrp-ledger\.toml File — For West Star Launch Clients/)
    assert.match(read("src/pages/client-toml.js"), /West Star Launch Client Tool/)
    assert.match(read("vite.config.js"), /"client-toml\.html": \{/)
    assert.match(read("tests/analytics.test.js"), /"client-toml\.html"/)
    if (existsSync(new URL("../dist/client-toml.html", import.meta.url))) {
      const built = read("dist/client-toml.html")
      assert.match(built, /<meta name="robots" content="noindex,nofollow">/)
      assert.match(built, /cloud\.umami\.is\/script\.js/)
    }
  })

  it("is not linked from the public header, footer, or any public page", () => {
    assert.doesNotMatch(read("src/ui/shell.js"), /client-toml|owner-toml/)
    for (const file of ["index.html", "order.html", "setup.html", "liquidity.html", "swap.html", "verify.html", "faq.html", "learn.html", "xpr.html", "story.html"]) {
      assert.doesNotMatch(read(file), /client-toml/, file)
    }
    for (const file of ["src/pages/home.js", "src/pages/order.js", "src/pages/faq.js", "src/pages/learn.js", "src/pages/swap.js", "content/faq.js", "content/swap.js"]) {
      assert.doesNotMatch(read(file), /client-toml/, file)
    }
  })

  it("keeps the owner diagnostic page intact", () => {
    assert.ok(existsSync(new URL("../owner-toml.html", import.meta.url)))
    assert.match(read("owner-toml.html"), /noindex,nofollow/)
    assert.match(read("vite.config.js"), /"owner-toml\.html": \{/)
    assert.match(read("src/pages/owner-toml.js"), /Check this issuer on the ledger/)
  })

  it("is built into the post-mint toml card on setup.html and keeps typed details across repaints", () => {
    const setup = read("src/pages/setup.js")
    assert.match(setup, /createClientTomlBuilder/)
    assert.match(setup, /tomlHost\.replaceChildren/)
    assert.match(setup, /tomlBuilder\.updatePrefill\(prefill\)/)
    assert.match(setup, /tomlLogoNote/)
    assert.doesNotMatch(setup, /buildLedgerToml/)
  })

  it("offers Download, Copy file text, the 3-step guide, and the web host message button", () => {
    const ui = read("src/ui/client-toml.js")
    assert.match(ui, /"Download xrp-ledger\.toml"/)
    assert.match(ui, /"Copy file text"/)
    assert.match(ui, /"Copy message for your web host"/)
    assert.match(ui, /What to do with this file/)
    assert.match(ui, /link\.download = filename/)
    assert.match(ui, /copyText\(current\.toml/)
    assert.match(ui, /copyText\(current\.hostMessage/)
    for (const label of ["Website domain", "Issuer wallet address", "Token ticker", "Business or token name \\(optional\\)",
      "Short description \\(optional\\)", "Logo image link \\(optional\\)", "Website link \\(optional\\)",
      "Social media link \\(optional\\)", "Public contact name \\(optional, public\\)", "Public contact email \\(optional, public\\)"]) {
      assert.match(ui, new RegExp(label), label)
    }
  })

  it("keeps XPMarket out and adds no toml links to public Token Info cards", () => {
    for (const file of ["src/lib/client-toml.js", "src/ui/client-toml.js", "src/pages/client-toml.js", "client-toml.html"]) {
      assert.doesNotMatch(read(file), /xpmarket/i, file)
    }
    assert.doesNotMatch(read("src/pages/swap.js"), /xrp-ledger\.toml/i)
  })
})
