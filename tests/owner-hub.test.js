import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { CLIENT_TOML_URL, buildPrefilledClientTomlLink } from "../src/lib/owner-hub.js"
import { clientTomlPrefillFromSearch } from "../src/lib/client-toml.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")

const PUBLIC_HTML = ["index.html", "card.html", "order.html", "setup.html", "liquidity.html", "swap.html", "verify.html", "faq.html", "learn.html", "xpr.html", "story.html"]

const OWNER_LINKS = [
  "./owner-toml.html",
  "./client-toml.html",
  "https://weststarlaunch.com/client-toml.html",
  "https://cloud.umami.is/share/coRVl18xZpbuGRe7",
  "https://business.didit.me/",
  "https://github.com/Horus81/weststarlaunch",
]

const CLIENT_LINKS = [
  "https://weststarlaunch.com/",
  "https://weststarlaunch.com/order.html",
  "https://weststarlaunch.com/setup.html",
  "https://weststarlaunch.com/verify.html",
  "https://verify.didit.me/u/XPhKlfxsQlm2PAHJMGoLSw",
  "https://verify.didit.me/u/DdeSmTYNTmOxMhPtDEASrg",
  "https://weststarlaunch.com/learn.html#clawback",
  "https://weststarlaunch.com/faq.html",
  "https://weststarlaunch.com/liquidity.html",
  "https://weststarlaunch.com/swap.html",
]

describe("owner hub: unlisted placement", () => {
  it("marks owner-hub.html noindex,nofollow and builds it as a Vite page with analytics", () => {
    assert.match(read("owner-hub.html"), /<meta name="robots" content="noindex,nofollow">/)
    assert.match(read("owner-hub.html"), /src\/pages\/owner-hub\.js/)
    assert.match(read("src/pages/owner-hub.js"), /"noindex,nofollow"/)
    assert.match(read("vite.config.js"), /"owner-hub\.html": \{/)
    assert.match(read("tests/analytics.test.js"), /"owner-hub\.html"/)
    if (existsSync(path.join(root, "dist/owner-hub.html"))) {
      const built = read("dist/owner-hub.html")
      assert.match(built, /<meta name="robots" content="noindex,nofollow">/)
      assert.match(built, /cloud\.umami\.is\/script\.js/)
    }
  })

  it("is not linked from the public header, footer, or any public page", () => {
    assert.doesNotMatch(read("src/ui/shell.js"), /owner-hub/)
    for (const file of PUBLIC_HTML) assert.doesNotMatch(read(file), /owner-hub/, file)
    const pageScripts = readdirSync(path.join(root, "src/pages")).filter((f) => f.endsWith(".js") && f !== "owner-hub.js")
    for (const file of pageScripts) assert.doesNotMatch(read("src/pages/" + file), /owner-hub/, file)
    for (const file of readdirSync(path.join(root, "content"))) {
      assert.doesNotMatch(read("content/" + file), /owner-hub/, "content/" + file)
    }
    for (const file of ["client-toml.html", "owner-toml.html"]) assert.doesNotMatch(read(file), /owner-hub/, file)
  })

  it("keeps owner-toml.html and client-toml.html intact", () => {
    for (const page of ["owner-toml", "client-toml"]) {
      assert.ok(existsSync(path.join(root, page + ".html")))
      assert.match(read(page + ".html"), /noindex,nofollow/)
      assert.match(read("vite.config.js"), new RegExp('"' + page + '\\.html": \\{'))
    }
    assert.match(read("src/pages/owner-toml.js"), /Check this issuer on the ledger/)
    assert.match(read("src/pages/client-toml.js"), /Create Your xrp-ledger\.toml File — For West Star Launch Clients/)
  })
})

describe("owner hub: content", () => {
  const page = () => read("src/pages/owner-hub.js")

  it("has the header and intro", () => {
    assert.match(page(), /"Owner tool, not linked publicly\."/)
    assert.match(page(), /"West Star Launch Owner Hub"/)
    assert.match(page(), /Bookmark this page on your phone and desktop/)
  })

  it("lists every owner tool, dashboard, and client link", () => {
    const literals = { "https://weststarlaunch.com/client-toml.html": "CLIENT_TOML_URL" }
    for (const link of [...OWNER_LINKS, ...CLIENT_LINKS]) {
      const viaConst = link.startsWith("https://weststarlaunch.com/")
        ? 'SITE_URL + "' + link.slice("https://weststarlaunch.com".length) + '"'
        : null
      const found = page().includes('"' + link + '"') || (viaConst && page().includes(viaConst)) ||
        (literals[link] && page().includes("copy: " + literals[link]))
      assert.ok(found, link)
    }
    for (const label of ["Owner Tools & Dashboards", "Quick Client Links", "Owner TOML Builder & Ledger Checker",
      "Client TOML Builder", "Umami Live Site Analytics", "Didit KYC/KYB Dashboard", "West Star Launch GitHub Repo",
      "Gates of Lera — Verification Gate", "Direct Didit KYC Link", "Direct Didit KYB Link", "Clawback & Escrow Guide",
      "West Star Swap"]) {
      assert.ok(page().includes(label), label)
    }
    assert.match(page(), /"Copy link"/)
    assert.match(page(), /copy: CLIENT_TOML_URL/)
  })

  it("has the pre-filled link builder with Copy pre-filled link and Open preview", () => {
    assert.match(page(), /Quick Pre-Filled Client TOML Link Builder/)
    assert.match(page(), /"Copy pre-filled link"/)
    assert.match(page(), /"Open preview"/)
    assert.match(page(), /buildPrefilledClientTomlLink/)
    for (const id of ["hub-domain", "hub-issuer", "hub-ticker", "hub-name"]) assert.ok(page().includes('"' + id + '"'), id)
  })

  it("has the 5-step checklist and both talking points with copy buttons", () => {
    assert.match(page(), /5-Step Customer Service Checklist/)
    for (const step of ["Verify (Gates of Lera): ", "Confirm rate & payment: ", "Mint on setup.html: ",
      "Generate xrp-ledger.toml: ", "Upload to website: "]) {
      assert.ok(page().includes(step), step)
    }
    assert.match(page(), /\$700 Founding Client Rate/)
    assert.match(page(), /\$500 Returning Client Rate \(50% off\)/)
    assert.match(page(), /https:\/\/theirdomain\.com\/\.well-known\/xrp-ledger\.toml/)
    assert.match(page(), /Quick Talking Points/)
    assert.match(page(), /Clawback plain-English answer/)
    assert.match(page(), /Returning-Client 50% Off & Minting More Supply/)
    assert.match(page(), /never anyone's XRP/)
    assert.match(page(), /can't be turned off later/)
    assert.match(page(), /"Copy answer"/)
  })

  it("contains zero secrets and keeps existing conventions", () => {
    for (const file of ["owner-hub.html", "src/pages/owner-hub.js", "src/lib/owner-hub.js"]) {
      const text = read(file)
      assert.doesNotMatch(text, /\bs[1-9A-HJ-NP-Za-km-z]{25,}\b/, file + " looks like it contains a seed")
      assert.doesNotMatch(text, /\b\d{6}(\s+\d{6}){7}\b/, file + " looks like it contains secret numbers")
      assert.doesNotMatch(text, /password|private[_ -]?key|api[_ -]?key|secret[_ -]?key\s*[:=]|ghp_|github_pat_/i, file)
      assert.doesNotMatch(text, /xpmarket/i, file)
      assert.doesNotMatch(text, /aquarianstar|@gmail|christopher/i, file)
    }
    assert.doesNotMatch(read("src/pages/swap.js"), /xrp-ledger\.toml/i)
  })
})

describe("owner hub: pre-filled client link builder", () => {
  it("returns the plain client link when nothing is filled in", () => {
    assert.equal(CLIENT_TOML_URL, "https://weststarlaunch.com/client-toml.html")
    assert.deepEqual(buildPrefilledClientTomlLink({}), { url: CLIENT_TOML_URL, included: [], warnings: [] })
    assert.equal(buildPrefilledClientTomlLink({ domain: "  ", issuer: "", ticker: " ", name: "" }).url, CLIENT_TOML_URL)
  })

  it("builds a link the client builder reads back", () => {
    const result = buildPrefilledClientTomlLink({
      domain: "https://www.Example.com/about",
      issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw",
      ticker: "McCoyCoin",
      name: "Real McCoy & Co",
    })
    assert.equal(result.url, "https://weststarlaunch.com/client-toml.html?domain=www.example.com&issuer=rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw&ticker=McCoyCoin&name=Real+McCoy+%26+Co")
    assert.deepEqual(result.warnings, [])
    const back = clientTomlPrefillFromSearch(new URL(result.url).search)
    assert.equal(back.domain, "www.example.com")
    assert.equal(back.issuer, "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw")
    assert.equal(back.ticker, "McCoyCoin")
    assert.equal(back.tokenName, "Real McCoy & Co")
  })

  it("includes only the fields that are filled in", () => {
    const result = buildPrefilledClientTomlLink({ ticker: "WSTAR" })
    assert.equal(result.url, CLIENT_TOML_URL + "?ticker=WSTAR")
    assert.deepEqual(result.included, ["ticker"])
  })

  it("never puts a secret seed or secret numbers into the link", () => {
    for (const secret of ["sn3nxiW7v8KXzPzAqzyHXbSSKNuN9", "123456 123456 123456 123456 123456 123456 123456 123456"]) {
      const result = buildPrefilledClientTomlLink({ issuer: secret, ticker: "ABC" })
      assert.equal(result.url, CLIENT_TOML_URL + "?ticker=ABC")
      assert.ok(!result.url.includes(secret.replace(/\s+/g, "")))
      assert.match(result.warnings.join(" "), /looks like a secret/)
    }
  })

  it("leaves out unusable domain, issuer, and ticker values with a warning", () => {
    const result = buildPrefilledClientTomlLink({ domain: "not a domain", issuer: "rNotReal", ticker: "a b", name: "Keep" })
    assert.equal(result.url, CLIENT_TOML_URL + "?name=Keep")
    assert.equal(result.warnings.length, 3)
  })
})
