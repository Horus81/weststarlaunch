import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { Wallet } from "xrpl"
import { encodeDomain, LSF_DEFAULT_RIPPLE } from "../src/lib/transactions.js"
import { hexToText } from "../src/lib/hex.js"
import {
  HOSTING_NOTES,
  buildOwnerToml,
  checkHostedToml,
  explainCurrency,
  ledgerChecks,
  parseToml,
  reviewToml,
} from "../src/lib/owner-toml.js"

const issuer = Wallet.generate().address
const modified = "2026-12-11T00:00:00.000Z"

function sample(overrides = {}) {
  return reviewToml({
    domain: "westgraphics.test",
    issuer,
    accountDesc: "Issuer account",
    issuerName: "West Star",
    ticker: "WGDT",
    ledgerCode: "",
    tokenName: "Widget",
    tokenDesc: "A practice token",
    displayDecimals: "6",
    iconUrl: "https://example.com/icon.png",
    principalName: "Ada",
    principalEmail: "ada@example.com",
    websiteUrl: "https://example.com",
    socialUrl: "https://example.com/social",
    modified,
    networkId: "testnet",
    ...overrides,
  })
}

describe("owner toml builder", () => {
  it("writes the spec sections and the XLS-26 token fields", () => {
    const review = sample()
    assert.equal(review.ok, true)
    const toml = review.toml
    assert.match(toml, /\[METADATA\]\nmodified = 2026-12-11T00:00:00\.000Z/)
    assert.match(toml, /\[\[ACCOUNTS\]\]/)
    assert.match(toml, new RegExp(`address = "${issuer}"`))
    assert.match(toml, /\[\[ISSUERS\]\]/)
    assert.match(toml, /\[\[CURRENCIES\]\]/)
    assert.match(toml, /code = "5747445400000000000000000000000000000000"/)
    assert.match(toml, /display_decimals = 6/)
    assert.match(toml, /name = "Widget"/)
    assert.match(toml, /desc = "A practice token"/)
    assert.match(toml, /icon = "https:\/\/example.com\/icon.png"/)
    assert.match(toml, /\[\[TOKENS\]\]/)
    assert.match(toml, /currency = "5747445400000000000000000000000000000000"/)
    assert.match(toml, /\[\[TOKENS\.URLS\]\][\s\S]*type = "website"/)
    assert.match(toml, /\[\[TOKENS\.URLS\]\][\s\S]*type = "social"/)
    assert.match(toml, /\[\[PRINCIPALS\]\]/)
    assert.match(toml, /email = "ada@example.com"/)
    assert.match(toml, /network = "testnet"/)
    assert.equal(review.hostingUrl, "https://westgraphics.test/.well-known/xrp-ledger.toml")
    assert.match(HOSTING_NOTES.join("\n"), /Access-Control-Allow-Origin: \*/)
    assert.match(HOSTING_NOTES.join("\n"), /\.nojekyll/)
  })

  it("leaves out optional principals and links when they are blank", () => {
    const toml = buildOwnerToml({
      domain: "example.com",
      issuer,
      accountDesc: "Issuer account",
      issuerName: "Example",
      code: "USD",
      tokenName: "Dollar",
      tokenDesc: "A dollar",
      displayDecimals: 2,
      iconUrl: "https://example.com/a.png",
      network: "main",
      modified,
    })
    assert.equal(toml.includes("[[PRINCIPALS]]"), false)
    assert.equal(toml.includes("[[TOKENS.URLS]]"), false)
    assert.match(toml, /network = "main"/)
  })

  it("shows a standard ticker and its ledger code, and flags a hex mismatch", () => {
    const standard = explainCurrency("USD")
    assert.equal(standard.ok, true)
    assert.equal(standard.code, "USD")
    assert.equal(standard.hex, "")
    assert.match(standard.message, /not a 40-character hex code/)

    const longer = explainCurrency("WGDT")
    assert.equal(longer.ok, true)
    assert.equal(longer.ticker, "WGDT")
    assert.equal(longer.hex, "5747445400000000000000000000000000000000")
    assert.match(longer.message, /Ticker WGDT encodes to hex 5747445400000000000000000000000000000000/)

    const mismatch = explainCurrency("USD", "5747445400000000000000000000000000000000")
    assert.equal(mismatch.ok, false)
    assert.equal(mismatch.mismatch, true)
    assert.match(mismatch.error, /USD/)
    assert.match(mismatch.error, /5747445400000000000000000000000000000000/)

    const xrp = explainCurrency("XRP")
    assert.equal(xrp.ok, false)
  })

  it("rejects a bad address, an http icon, and a website that is not https", () => {
    const review = sample({
      issuer: "rNotAnAddress",
      iconUrl: "http://example.com/icon.png",
      websiteUrl: "http://example.com",
    })
    const byId = Object.fromEntries(review.checks.map((item) => [item.id, item]))
    assert.equal(byId.issuer.status, "fail")
    assert.equal(byId.icon.status, "fail")
    assert.match(byId.icon.message, /https:\/\//)
    assert.equal(byId.website.status, "fail")
    assert.equal(review.ok, false)
  })

  it("parses the file it generated and checks a hosted copy", () => {
    const review = sample()
    const parsed = parseToml(review.toml)
    assert.equal(parsed.ok, true)
    assert.equal(parsed.tables.METADATA.modified, modified)
    assert.equal(parsed.tables.CURRENCIES[0].display_decimals, 6)
    assert.equal(parsed.tables.CURRENCIES[0].code, "5747445400000000000000000000000000000000")
    assert.equal(parsed.tables.TOKENS[0].icon, "https://example.com/icon.png")
    const hosted = checkHostedToml(review.toml, {
      issuer,
      code: "5747445400000000000000000000000000000000",
    })
    assert.equal(hosted.every((item) => item.status === "pass"), true)
    const wrong = checkHostedToml("this is not toml\n= bad", { issuer, code: "USD" })
    assert.equal(wrong[0].status, "fail")
  })

  it("reads Domain, Default Ripple, and gateway_balances", () => {
    const domain = "westgraphics.test"
    const code = "5747445400000000000000000000000000000000"
    const pass = ledgerChecks({
      domain,
      currencyCode: code,
      accountData: { Domain: encodeDomain(domain), Flags: LSF_DEFAULT_RIPPLE },
      gateway: { obligations: { [code]: "1000" } },
      gatewayError: "",
    })
    assert.equal(pass.every((item) => item.status === "pass"), true)
    assert.equal(hexToText(encodeDomain(domain)), domain)
    const fail = ledgerChecks({
      domain,
      currencyCode: code,
      accountData: { Domain: encodeDomain("other.example"), Flags: 0 },
      gateway: { obligations: {} },
      gatewayError: "",
    })
    const failed = Object.fromEntries(fail.map((item) => [item.id, item]))
    assert.equal(failed["ledger-domain"].status, "fail")
    assert.match(failed["ledger-domain"].message, /other\.example/)
    assert.match(failed["ledger-domain"].message, /westgraphics\.test/)
    assert.equal(failed["default-ripple"].status, "fail")
    assert.equal(failed.issued.status, "fail")
  })
})
