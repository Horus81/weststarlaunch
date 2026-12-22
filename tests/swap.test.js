import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"
import { encodeCurrencyCode, decodeCurrencyCode } from "../src/lib/currency.js"
import {
  ammIn, ammOut, bestSplit, ammVenue, bookVenue, formatAmount, minReceived, offersToLevels, parseAmountInput, parseSlippage, priceImpactPercent,
} from "../src/lib/swap-math.js"
import { buildSwapPayment, buildTrustLine, TF_PARTIAL_PAYMENT } from "../src/lib/swap-tx.js"
import { CUSTOM_TOKEN, PHASE2_FEATURES, SLIPPAGE_PRESETS, SWAP_SERVERS, SWAP_TOKENS, WSTAR } from "../content/swap.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")
const token = (id) => SWAP_TOKENS.find((item) => item.id === id)

describe("swap page is an unlisted private preview", () => {
  it("marks swap.html noindex, nofollow", () => {
    assert.match(read("swap.html"), /<meta\s+name="robots"\s+content="noindex,\s*nofollow"\s*\/?>/)
    assert.match(read("src/pages/swap.js"), /"noindex, nofollow"/)
  })

  it("shows the private preview pill", () => {
    assert.match(read("src/pages/swap.js"), /Private Preview — Unlisted/)
  })

  it("is not linked from any other page, the shared nav/footer, or a sitemap", () => {
    const pages = readdirSync(root).filter((file) => file.endsWith(".html") && file !== "swap.html" && file !== "verify.html") // verify.html is the other unlisted preview page and links back to swap.html
    assert.ok(pages.includes("index.html") && pages.includes("liquidity.html"))
    for (const file of pages) assert.doesNotMatch(read(file), /swap\.html/i, file + " links to swap.html")
    const uiFiles = readdirSync(path.join(root, "src/ui")).map((file) => "src/ui/" + file)
    for (const file of uiFiles) assert.doesNotMatch(read(file), /swap\.html/i, file + " links to swap.html")
    for (const file of ["sitemap.xml", "public/sitemap.xml"]) {
      if (existsSync(path.join(root, file))) assert.doesNotMatch(read(file), /swap/i, file)
    }
  })
})

describe("swap token config", () => {
  it("lists XRP, RLUSD, USDC, RCH, McCoyCoin, SLHI and MCH with verified issuers and currency codes", () => {
    assert.deepEqual(SWAP_TOKENS.map((item) => item.id), ["xrp", "rlusd", "usdc", "rch", "mccoy", "slhi", "mch"])
    assert.equal(token("rlusd").issuer, "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De")
    assert.equal(token("rlusd").currency, encodeCurrencyCode("RLUSD").code)
    assert.equal(token("usdc").issuer, "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE")
    assert.equal(token("usdc").currency, encodeCurrencyCode("USDC").code)
    assert.equal(token("rch").issuer, "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f")
    assert.equal(token("rch").currency, "RCH")
    assert.equal(token("mccoy").issuer, "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF")
    assert.equal(token("slhi").issuer, "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4")
    assert.equal(token("slhi").currency, encodeCurrencyCode("SLHI").code)
    assert.equal(token("slhi").currency, "534C484900000000000000000000000000000000")
    assert.equal(token("mch").issuer, "rsX7fQMqFQqGb4HWbXK99ZgxUgSAzX73b6")
    assert.equal(token("mch").currency, "MCH")
    assert.equal(token("mch").name, "Ark Angel Michael")
    assert.equal(token("mccoy").currency, "4D63436F79436F696E0000000000000000000000")
    assert.equal(decodeCurrencyCode(token("mccoy").currency), "McCoyCoin")
  })

  it("gives every token its own accent color and badge glyph", () => {
    const all = [...SWAP_TOKENS, WSTAR, CUSTOM_TOKEN]
    assert.equal(new Set(all.map((item) => item.accent.toLowerCase())).size, all.length)
    for (const item of all) {
      assert.match(item.accent, /^#[0-9a-f]{6}$/i)
      assert.ok(item.glyph, item.id + " needs a glyph")
    }
  })

  it("shows WSTAR as live and tradable now that it is minted", () => {
    assert.equal(WSTAR.live, true)
    assert.equal(WSTAR.currency, "5753544152000000000000000000000000000000")
    assert.equal(WSTAR.issuer, "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw")
  })

  it("uses public Mainnet servers and the standard slippage presets", () => {
    assert.equal(SWAP_SERVERS[0].name, "xrplcluster.com")
    assert.deepEqual(SLIPPAGE_PRESETS, [0.5, 1, 2])
  })

  it("features the XPR Network and Metal ecosystem in the Phase 2 preview", () => {
    assert.deepEqual(PHASE2_FEATURES.map((item) => item.name), ["XPR Network", "WebAuth", "Metal X", "Metal Dollar (XMD)", "Metal DAO (METAL)"])
    const page = read("src/pages/swap.js")
    assert.doesNotMatch(page, /phase2[^"]*"\s*,\s*disabled|disabled:\s*true/)
    assert.match(page, /tab\("xpr", "XPR Network \/ Metal", "Phase 2"\)/)
  })
})

describe("swap page logos", () => {
  const entries = [...SWAP_TOKENS, WSTAR, ...PHASE2_FEATURES]

  it("gives every token and Phase 2 card a local logo file in public/ and in the build output (when built)", () => {
    // CI runs the tests before the build, so check dist/ only when a build output exists.
    const dirs = existsSync(path.join(root, "dist")) ? ["public", "dist"] : ["public"]
    for (const item of entries) {
      assert.ok(item.logo, item.id + " needs a logo")
      assert.match(item.logo, /^logos\/[a-z0-9-]+\.(svg|png|jpg|webp)$/)
      for (const dir of dirs) {
        const file = path.join(root, dir, item.logo)
        assert.ok(existsSync(file), dir + "/" + item.logo + " is missing")
        assert.ok(statSync(file).size > 200, dir + "/" + item.logo + " looks empty")
      }
    }
  })

  it("does not hotlink any logo from another site", () => {
    for (const item of entries) assert.doesNotMatch(item.logo, /^https?:|\/\//)
    const page = read("src/pages/swap.js")
    assert.match(page, /class: "tok-logo", src: "\.\/" \+ token\.logo/)
    assert.match(page, /class: "phase2-logo", src: "\.\/" \+ item\.logo/)
  })

  it("never mentions the retired McCoyCoin issuer", () => {
    for (const file of ["content/swap.js", "src/pages/swap.js", "src/lib/swap-quote.js", "src/lib/swap-tx.js", "swap.html"]) {
      assert.doesNotMatch(read(file), /rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3/, file)
    }
  })
})

describe("swap math", () => {
  it("prices a constant-product AMM swap with and without a fee", () => {
    assert.equal(ammOut(1000, 1000, 100), (1000 * 100) / 1100)
    const fee = 0.01
    const inWithFee = 100 * (1 - fee)
    assert.ok(Math.abs(ammOut(1000, 2000, 100, 1000) - (2000 * inWithFee) / (1000 + inWithFee)) < 1e-9)
    assert.equal(ammOut(0, 1000, 10), 0)
  })

  it("inverts the AMM output", () => {
    const out = ammOut(5000, 3000, 50, 500)
    assert.ok(Math.abs(ammIn(5000, 3000, out, 500) - 50) < 1e-6)
    assert.equal(ammIn(5000, 3000, 3000), Infinity)
  })

  it("never lets a swap output reach the pool reserve and moves price against the trader", () => {
    assert.ok(ammOut(1000, 1000, 1e9) < 1000)
    const small = ammOut(1000, 1000, 1) / 1
    const large = ammOut(1000, 1000, 500) / 500
    assert.ok(large < small)
  })

  it("turns book offers into levels only when the assets match", () => {
    const rlusd = token("rlusd")
    const offers = [
      { TakerPays: "10000000", TakerGets: { currency: rlusd.currency, issuer: rlusd.issuer, value: "7.5" } },
      { TakerPays: "10000000", TakerGets: { currency: rlusd.currency, issuer: "rSomeoneElse111111111111111111111", value: "7.5" } },
    ]
    const levels = offersToLevels(offers, { currency: "XRP" }, rlusd)
    assert.deepEqual(levels, [{ in: 10, out: 7.5 }])
  })

  it("splits an input across the AMM and the order book without losing output", () => {
    const amm = ammVenue(1000, 1000, 0)
    const book = bookVenue([{ in: 10, out: 9.9 }, { in: 100, out: 90 }])
    const split = bestSplit([amm, book], 50)
    assert.ok(split.out >= amm.out(50) - 1e-9)
    assert.ok(split.out >= book.out(50) - 1e-9)
    const used = split.parts.reduce((sum, part) => sum + part.amountIn, 0)
    assert.ok(Math.abs(used - 50) < 1e-6)
  })

  it("applies slippage to the minimum received", () => {
    assert.ok(Math.abs(minReceived(100, 1) - 99) < 1e-12)
    assert.ok(Math.abs(minReceived(7.5, 0.5) - 7.4625) < 1e-12)
    assert.throws(() => minReceived(10, 100))
    assert.equal(parseSlippage("1.5").value, 1.5)
    assert.equal(parseSlippage("abc").ok, false)
    assert.equal(parseSlippage("150").ok, false)
  })

  it("reads amounts and reports price impact", () => {
    assert.deepEqual(parseAmountInput("1,000.5"), { ok: true, value: 1000.5 })
    assert.equal(parseAmountInput("").ok, false)
    assert.equal(parseAmountInput("-3").ok, false)
    assert.ok(Math.abs(priceImpactPercent(100, 95, 1) - 5) < 1e-9)
    assert.equal(priceImpactPercent(100, 101, 1), 0)
  })

  it("formats very small rates in plain decimals", () => {
    assert.equal(formatAmount(3.1768e-9, 8), "0.0000000031768")
    assert.equal(formatAmount(0), "0")
  })
})

describe("swap transactions", () => {
  const account = "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W"

  it("builds a self-payment with a spend cap and a minimum to receive", () => {
    const tx = buildSwapPayment({ account, from: token("xrp"), to: token("rlusd"), amountIn: 10, minOut: 7.4 })
    assert.equal(tx.TransactionType, "Payment")
    assert.equal(tx.Account, account)
    assert.equal(tx.Destination, account)
    assert.equal(tx.SendMax, "10000000")
    assert.equal(tx.Flags, TF_PARTIAL_PAYMENT)
    assert.deepEqual(tx.DeliverMin, { currency: token("rlusd").currency, issuer: token("rlusd").issuer, value: "7.4" })
    assert.equal(tx.Paths, undefined)
  })

  it("sets the middle asset as the path for a two-step route", () => {
    const tx = buildSwapPayment({
      account, from: token("rlusd"), to: token("xrp"), amountIn: 10, minOut: 12,
      hops: [{ from: token("rlusd"), to: token("usdc") }, { from: token("usdc"), to: token("xrp") }],
    })
    assert.deepEqual(tx.Paths, [[{ currency: token("usdc").currency, issuer: token("usdc").issuer }]])
    assert.equal(tx.DeliverMin, "12000000")
  })

  it("builds a trust line and refuses one for XRP", () => {
    const tx = buildTrustLine({ account, token: token("rch") })
    assert.equal(tx.TransactionType, "TrustSet")
    assert.equal(tx.LimitAmount.currency, "RCH")
    assert.equal(tx.LimitAmount.issuer, token("rch").issuer)
    assert.throws(() => buildTrustLine({ account, token: token("xrp") }))
  })
})

describe("swap token info card", () => {
  const all = [...SWAP_TOKENS, WSTAR]
  const byId = (id) => all.find((item) => item.id === id)
  const LINK_FIELDS = ["website", "githubSite", "xUrl"]
  // Links checked over HTTP on Dec 21, 2026 (project sites, official sites).
  const VERIFIED = {
    xrp: { website: "https://xrpl.org", githubSite: "", xUrl: "" },
    rlusd: { website: "https://ripple.com/solutions/stablecoin/", githubSite: "", xUrl: "https://x.com/Ripple" },
    usdc: { website: "https://www.circle.com/usdc", githubSite: "", xUrl: "https://x.com/circle" },
    rch: { website: "", githubSite: "https://horus81.github.io/", xUrl: "" },
    mccoy: { website: "https://www.realmccoybodyworx.com/", githubSite: "https://clouserbryan13-bot.github.io/mccoycoin/", xUrl: "https://x.com/RealMcCoybodywo" },
    slhi: { website: "", githubSite: "https://clouserbryan13-bot.github.io/slhi/", xUrl: "https://x.com/RealMcCoybodywo" },
    mch: { website: "", githubSite: "https://dparrbusch.github.io/", xUrl: "" },
    wstar: { website: "https://weststarlaunch.com", githubSite: "", xUrl: "" },
  }

  it("gives every token an info block with a category, a description and the three link fields", () => {
    for (const item of all) {
      assert.ok(item.info, item.id + " needs an info block")
      assert.ok(item.info.category, item.id + " needs a category")
      assert.ok(item.info.description && item.info.description.length > 20, item.id + " needs a description")
      for (const field of LINK_FIELDS) assert.equal(typeof item.info[field], "string", item.id + "." + field)
    }
    assert.equal(byId("xrp").info.category, "Native Coin")
    assert.equal(byId("rlusd").info.category, "Stablecoin")
    assert.equal(byId("usdc").info.category, "Stablecoin")
    assert.equal(WSTAR.info.category, "Platform Token")
    assert.doesNotMatch(WSTAR.info.description, /upcoming|once it is minted/i)
    for (const id of ["rch", "mccoy", "slhi", "mch"]) assert.equal(byId(id).info.category, "Community Token")
  })

  it("links only the verified websites, project sites and X accounts", () => {
    for (const [id, links] of Object.entries(VERIFIED)) {
      for (const field of LINK_FIELDS) assert.equal(byId(id).info[field], links[field], id + "." + field)
    }
    for (const item of all) {
      for (const field of LINK_FIELDS) {
        const url = item.info[field]
        if (url) assert.match(url, /^https:\/\/[^\s]+$/, item.id + "." + field + " must be an https URL")
      }
      if (item.info.xUrl) assert.match(item.info.xUrl, /^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/, item.id + " X link")
    }
  })

  it("does not offer xrp-ledger.toml links in the Token Info card", () => {
    for (const item of all) {
      assert.equal(item.info.toml, undefined, item.id + " still has a toml field")
      for (const value of Object.values(item.info)) {
        if (typeof value === "string" && /^https:/.test(value)) assert.doesNotMatch(value, /\.toml(\b|$)|\.well-known\//i, item.id + " links a TOML file")
      }
    }
    const page = read("src/pages/swap.js")
    assert.doesNotMatch(page, /xrp-ledger\.toml/i)
    assert.doesNotMatch(page, /info\.toml|\.toml"|toml:/i)
    assert.doesNotMatch(page, /download/i)
    assert.doesNotMatch(read("content/swap.js"), /toml:/)
  })

  it("renders the Token Info card with safe external links, copy and the token list spotlight", () => {
    const page = read("src/pages/swap.js")
    assert.match(page, /id: "token-info"/)
    assert.match(page, /\[tokenInfoCard\(\), walletCard\(\), tokenLegend\(\)\]/)
    assert.match(page, /target: "_blank", rel: "noopener noreferrer"/)
    assert.match(page, /navigator\.clipboard\.writeText/)
    assert.match(page, /https:\/\/xrpscan\.com\/account\//)
    assert.match(page, /linkButton\(info\.website,/)
    assert.match(page, /linkButton\(info\.githubSite,/)
    assert.match(page, /linkButton\(info\.xUrl,/)
    assert.match(page, /class: "legend-btn"/)
    assert.match(page, /state\.infoId = token\.id/)
    assert.match(read("src/styles/swap.css"), /\.token-info \{/)
  })

  it("never mentions the retired McCoyCoin issuer in the token info", () => {
    assert.doesNotMatch(JSON.stringify(all), /rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3/)
  })
})

describe("swap WSTAR logo and WebAuth request identity", () => {
  it("uses the official West Star Launch emblem for the WSTAR token logo", () => {
    assert.equal(WSTAR.logo, "logos/wstar.webp")
    const dirs = existsSync(path.join(root, "dist")) ? ["public", "dist"] : ["public"]
    for (const dir of dirs) {
      const file = path.join(root, dir, WSTAR.logo)
      assert.ok(existsSync(file), dir + "/" + WSTAR.logo + " is missing")
      assert.ok(statSync(file).size > 20000, dir + "/" + WSTAR.logo + " looks too small to be the emblem")
    }
  })

  it("asks WebAuth with a real XPR account name so the app is not shown as unknown", async () => {
    const { WEBAUTH_REQUEST_ACCOUNT, WEBAUTH_APP_LOGO } = await import("../src/lib/webauth.js").catch(() => ({}))
    const lib = read("src/lib/webauth.js")
    assert.match(lib, /export const WEBAUTH_REQUEST_ACCOUNT = "christopherw"/)
    assert.doesNotMatch(lib, /requestAccount: siteConfig\.siteName/)
    assert.equal((lib.match(/requestAccount: WEBAUTH_REQUEST_ACCOUNT/g) || []).length, 2)
    assert.match(lib, /appLogo: WEBAUTH_APP_LOGO/)
    assert.ok(existsSync(path.join(root, "public/logos/wstar.png")))
    if (WEBAUTH_REQUEST_ACCOUNT) assert.match(WEBAUTH_REQUEST_ACCOUNT, /^[a-z1-5.]{1,12}$/)
    if (WEBAUTH_APP_LOGO) assert.equal(WEBAUTH_APP_LOGO, "https://weststarlaunch.com/logos/wstar.png")
  })
})
