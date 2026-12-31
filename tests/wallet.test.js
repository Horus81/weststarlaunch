import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  accountBadges, currencyLabel, ecosystemToken, escrowSummary, feePercentText, isLpLine, lpPosition, lpPositionLines,
  offerSummary, parseViewAddress, reserveBreakdown, reservesFromServerInfo, summarizeTransaction, tokenLines,
  tokenXrpPriceFromAmm, xrpUsdFromStablePool,
} from "../src/lib/wallet-dashboard.js"
import { dateToRippleTime } from "../src/lib/escrow.js"
import {
  TIMEFRAMES, chartAxisPrice, chartCandidates, chartPctText, chartPriceText, chartUsdText, chartView, emptyChartMessage,
  loadWalletChart, walletChartKey,
} from "../src/lib/wallet-chart.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")

const WSTAR = "5753544152000000000000000000000000000000"
const WSTAR_ISSUER = "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw"
const DIST = "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"
const POOL = "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB"

describe("wallet: currency decoding and LP detection", () => {
  it("decodes 40-character hex currency codes", () => {
    assert.equal(currencyLabel(WSTAR), "WSTAR")
    assert.equal(currencyLabel("4D63436F79436F696E0000000000000000000000"), "McCoyCoin")
    assert.equal(currencyLabel("524C555344000000000000000000000000000000"), "RLUSD")
    assert.equal(currencyLabel("RCH"), "RCH")
    assert.equal(currencyLabel("USD"), "USD")
  })

  it("detects AMM LP token lines (hex starting with 03) and separates holdings", () => {
    const lp = { account: POOL, currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "59160797.83099615" }
    const wstar = { account: WSTAR_ISSUER, currency: WSTAR, balance: "2000000" }
    const emptyLp = { account: "rOther", currency: "03AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA", balance: "0" }
    assert.equal(isLpLine(lp), true)
    assert.equal(isLpLine(wstar), false)
    assert.deepEqual(lpPositionLines([lp, wstar, emptyLp]), [lp])
    assert.deepEqual(tokenLines([lp, wstar, emptyLp]), [wstar])
  })

  it("highlights only ecosystem tokens from the right issuer", () => {
    assert.equal(ecosystemToken(WSTAR, WSTAR_ISSUER)?.symbol, "WSTAR")
    assert.equal(ecosystemToken("RCH", "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f")?.symbol, "RCH")
    assert.equal(ecosystemToken("4D63436F79436F696E0000000000000000000000", "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF")?.symbol, "McCoyCoin")
    // Retired McCoyCoin issuer is never highlighted.
    assert.equal(ecosystemToken("4D63436F79436F696E0000000000000000000000", "rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3"), null)
    // Copycat ticker from another issuer is not highlighted.
    assert.equal(ecosystemToken(WSTAR, DIST), null)
  })
})

describe("wallet: AMM share, fee and price math", () => {
  const amm = {
    amm: {
      account: POOL,
      amount: "740255958",
      amount2: { currency: WSTAR, issuer: WSTAR_ISSUER, value: "4765455.836423721" },
      lp_token: { currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", issuer: POOL, value: "59160797.83099615" },
      trading_fee: 1000,
    },
  }

  it("computes pool share, underlying amounts and fee", () => {
    const line = { account: POOL, currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", balance: "59160797.83099615" }
    const pos = lpPosition(line, amm)
    assert.ok(Math.abs(pos.share - 1) < 1e-12)
    assert.ok(Math.abs(pos.amountA - 740.255958) < 1e-6)
    assert.ok(Math.abs(pos.amountB - 4765455.836423721) < 1e-6)
    assert.equal(pos.feeText, "1.00%")
    const half = lpPosition({ ...line, balance: String(59160797.83099615 / 2) }, amm)
    assert.ok(Math.abs(half.sharePercent - 50) < 1e-9)
    assert.ok(Math.abs(half.amountA - 370.127979) < 1e-6)
  })

  it("formats trading fees", () => {
    assert.equal(feePercentText(1000), "1.00%")
    assert.equal(feePercentText(750), "0.75%")
    assert.equal(feePercentText(0), "0.00%")
  })

  it("reads a token price in XRP from the token/XRP pool", () => {
    const price = tokenXrpPriceFromAmm(amm, WSTAR, WSTAR_ISSUER)
    assert.ok(Math.abs(price.priceXrp - 740.255958 / 4765455.836423721) < 1e-15)
    assert.equal(tokenXrpPriceFromAmm({ error: "actNotFound" }, WSTAR, WSTAR_ISSUER), null)
    assert.equal(tokenXrpPriceFromAmm(amm, "RCH", WSTAR_ISSUER), null)
  })

  it("reads XRP/USD from a stablecoin pool", () => {
    const stable = { amm: { amount: "1000000000", amount2: { currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", value: "2500" } } }
    assert.equal(xrpUsdFromStablePool(stable), 2.5)
    assert.equal(xrpUsdFromStablePool({ error: "actNotFound" }), null)
  })
})

describe("wallet: reserves", () => {
  it("reads live reserves from server_info and falls back to 1 / 0.2", () => {
    assert.deepEqual(reservesFromServerInfo({ info: { validated_ledger: { reserve_base_xrp: 1, reserve_inc_xrp: 0.2 } } }), { baseXrp: 1, ownerXrp: 0.2, source: "ledger" })
    assert.deepEqual(reservesFromServerInfo({ info: { validated_ledger: { reserve_base: 1000000, reserve_inc: 200000 } } }), { baseXrp: 1, ownerXrp: 0.2, source: "ledger" })
    assert.deepEqual(reservesFromServerInfo(null), { baseXrp: 1, ownerXrp: 0.2, source: "fallback" })
  })

  it("splits total, locked reserve and spendable XRP", () => {
    const b = reserveBreakdown("6799959", 6, { baseXrp: 1, ownerXrp: 0.2, source: "ledger" })
    assert.ok(Math.abs(b.totalXrp - 6.799959) < 1e-9)
    assert.ok(Math.abs(b.lockedXrp - 2.2) < 1e-9)
    assert.ok(Math.abs(b.spendableXrp - 4.599959) < 1e-9)
    assert.equal(b.ownerCount, 6)
    const low = reserveBreakdown("500000", 0, { baseXrp: 1, ownerXrp: 0.2 })
    assert.equal(low.spendableXrp, 0)
  })
})

describe("wallet: escrows and offers", () => {
  it("decodes Ripple-epoch unlock dates", () => {
    const finishAfter = dateToRippleTime(new Date("2027-06-22T17:00:00Z"))
    assert.equal(finishAfter, 866998800)
    const escrow = escrowSummary({
      LedgerEntryType: "Escrow", Account: DIST, Destination: DIST, Sequence: 108916573,
      Amount: { currency: WSTAR, issuer: WSTAR_ISSUER, value: "750000" }, FinishAfter: finishAfter,
    }, DIST, Date.parse("2026-12-27T08:00:00Z") / 1000)
    assert.equal(escrow.finishDate.toISOString(), "2027-06-22T17:00:00.000Z")
    assert.equal(escrow.selfEscrow, true)
    assert.equal(escrow.amountText, "750,000 WSTAR")
    assert.equal(escrow.ready, false)
    assert.match(escrow.status, /Locked/)
    const later = escrowSummary({ LedgerEntryType: "Escrow", Account: DIST, Destination: DIST, Amount: "5000000", FinishAfter: finishAfter }, DIST, Date.parse("2027-07-01T00:00:00Z") / 1000)
    assert.equal(later.ready, true)
    assert.equal(later.amountText, "5 XRP")
    assert.match(later.status, /Ready for EscrowFinish/)
  })

  it("summarizes open offers with implied price", () => {
    const offer = offerSummary({ LedgerEntryType: "Offer", Account: DIST, TakerGets: "10000000", TakerPays: { currency: WSTAR, issuer: WSTAR_ISSUER, value: "5000" } }, DIST)
    assert.equal(offer.getsText, "10 XRP")
    assert.equal(offer.paysText, "5,000 WSTAR")
    assert.equal(offer.price, 500)
  })
})

describe("wallet: account badges", () => {
  it("detects a blackholed issuer and its flags", () => {
    const badges = accountBadges(
      { Flags: 1083244544, RegularKey: "rrrrrrrrrrrrrrrrrrrrBZbvji" },
      { disableMasterKey: true, allowTrustLineLocking: true, defaultRipple: true, allowTrustLineClawback: false, noFreeze: false },
    ).map((b) => b.label)
    assert.ok(badges.includes("Blackholed"))
    assert.ok(badges.includes("DefaultRipple"))
    assert.ok(badges.includes("AllowTrustLineLocking"))
    assert.ok(!badges.includes("Clawback Enabled"))
    assert.ok(!badges.includes("Regular Key Set"))
  })

  it("detects blackhole from raw Flags when account_flags is missing, and DisableMaster without the lock key", () => {
    const raw = accountBadges({ Flags: (0x00100000 | 0x80000000 | 0x00200000) >>> 0 }).map((b) => b.label)
    assert.ok(raw.includes("Blackholed"))
    assert.ok(raw.includes("Clawback Enabled"))
    assert.ok(raw.includes("NoFreeze"))
    const other = accountBadges({ Flags: 0x00100000, RegularKey: DIST }).map((b) => b.label)
    assert.ok(!other.includes("Blackholed"))
    assert.ok(other.includes("Master Key Disabled"))
    assert.deepEqual(accountBadges({ Flags: 0 }), [])
  })
})

describe("wallet: view-only address input", () => {
  it("accepts public r-addresses", () => {
    assert.deepEqual(parseViewAddress(" " + DIST + " "), { ok: true, address: DIST })
  })

  it("refuses secret seeds, secret numbers and private keys", () => {
    for (const secret of [
      "snoPBrXtMeMyMHUVTgbuqAfg1SUTb",
      "123456 123456 123456 123456 123456 123456 123456 123456",
      "0x" + "a".repeat(64),
    ]) {
      const result = parseViewAddress(secret)
      assert.equal(result.ok, false, secret)
      assert.equal(result.rejectedSecret, true, secret)
    }
    assert.equal(parseViewAddress("").ok, false)
    assert.equal(parseViewAddress("rNotAnAddress").ok, false)
  })
})

describe("wallet: activity summaries", () => {
  it("summarizes API v2 account_tx entries in plain English", () => {
    const payment = summarizeTransaction({
      tx: { TransactionType: "Payment", Account: "rSenderXXXXXXXXXXXXXXXXXXXXXXXXXX", Destination: DIST, Amount: "2500000", date: 851316481, hash: "ABC" },
      meta: { TransactionResult: "tesSUCCESS", delivered_amount: "2500000" },
    }, DIST)
    assert.match(payment.summary, /^Received 2\.5 XRP from/)
    assert.equal(payment.success, true)
    assert.equal(payment.date.getTime(), (851316481 + 946684800) * 1000)
    const escrow = summarizeTransaction({
      tx_json: { TransactionType: "EscrowCreate", Account: DIST, Destination: DIST, Amount: { currency: WSTAR, issuer: WSTAR_ISSUER, value: "750000" }, FinishAfter: 866998800, date: 851316481, hash: "DEF" },
      meta: { TransactionResult: "tecUNFUNDED_PAYMENT" },
    }, DIST)
    assert.match(escrow.summary, /Created an escrow of 750,000 WSTAR for itself/)
    assert.equal(escrow.success, false)
  })
})

describe("wallet: site wiring", () => {
  it("is in the shared nav and footer, built by Vite, and has analytics", () => {
    assert.match(read("src/ui/shell.js"), /\["wallet\.html", "Wallet", "wallet"\]/)
    assert.equal((read("src/ui/shell.js").match(/NAV\.map/g) || []).length, 2)
    assert.match(read("vite.config.js"), /"wallet\.html": \{/)
    assert.match(read("tests/analytics.test.js"), /"wallet\.html"/)
    assert.match(read("wallet.html"), /src\/pages\/wallet\.js/)
    if (existsSync(path.join(root, "dist/wallet.html"))) {
      assert.match(read("dist/wallet.html"), /cloud\.umami\.is\/script\.js/)
    }
  })

  it("is listed in the Owner Hub quick client links", () => {
    assert.match(read("src/pages/owner-hub.js"), /"West Star Wallet"/)
    assert.ok(read("src/pages/owner-hub.js").includes('SITE_URL + "/wallet.html"'))
  })

  it("reuses the shared wallet session and network toggle, and stays read-only", () => {
    const page = read("src/pages/wallet.js")
    assert.match(page, /readSession/)
    assert.match(page, /getNetworkId/)
    assert.match(page, /mountPage\("wallet"\)/)
    assert.match(page, /Read-only ledger view — West Star Launch never sees your keys\. Xaman only opens when you sign a transaction\./)
    assert.doesNotMatch(page, /requestSignature/)
  })

  it("has no XPMarket references", () => {
    for (const file of ["wallet.html", "src/pages/wallet.js", "src/lib/wallet-dashboard.js"]) {
      assert.doesNotMatch(read(file), /xpmarket|xp market/i, file)
    }
  })
})

import {
  KNOWN_LOGOS, cssLogoUrl, fetchRemoteLogo, knownLogo, logoFromXrplMeta, monogramText, safeLogoUrl, xrplMetaUrl,
} from "../src/lib/wallet-logos.js"

describe("wallet: token logos", () => {
  it("uses the site's own logos for known ecosystem tokens, matched by issuer and currency", () => {
    assert.equal(knownLogo(WSTAR, WSTAR_ISSUER), "./logos/wstar.png")
    assert.equal(knownLogo("RCH", "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f"), "./logos/rch.jpg")
    assert.equal(knownLogo("4D63436F79436F696E0000000000000000000000", "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF"), "./logos/mccoy.png")
    assert.equal(knownLogo("534C484900000000000000000000000000000000", "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4"), "./logos/slhi.jpg")
    assert.equal(knownLogo("524C555344000000000000000000000000000000", "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"), "./logos/rlusd.svg")
    assert.equal(knownLogo("XRP", "", true), "./logos/xrp.svg")
    // Retired McCoyCoin issuer and copycat tickers do not get the ecosystem logo.
    assert.equal(knownLogo("4D63436F79436F696E0000000000000000000000", "rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3"), "")
    assert.equal(knownLogo(WSTAR, DIST), "")
    for (const item of KNOWN_LOGOS) assert.ok(existsSync(path.join(root, "public", item.logo.replace("./", ""))), item.logo)
  })

  it("only accepts https logo URLs (plus the site's own logo files)", () => {
    assert.equal(safeLogoUrl("https://s1.xrplmeta.org/icon/C201DCB96B.png"), "https://s1.xrplmeta.org/icon/C201DCB96B.png")
    assert.equal(safeLogoUrl("./logos/wstar.png"), "./logos/wstar.png")
    assert.equal(safeLogoUrl("http://example.com/logo.png"), "")
    assert.equal(safeLogoUrl("javascript:alert(1)"), "")
    assert.equal(safeLogoUrl("data:image/png;base64,AAAA"), "")
    assert.equal(safeLogoUrl("./logos/../../secret.png"), "")
    assert.equal(safeLogoUrl(""), "")
    assert.equal(cssLogoUrl("https://s1.xrplmeta.org/icon/A.png"), 'url("https://s1.xrplmeta.org/icon/A.png")')
    assert.equal(cssLogoUrl("http://example.com/a.png"), "")
  })

  it("reads the icon from XRPLMeta v2 replies and builds the lookup URL", () => {
    assert.equal(xrplMetaUrl("rch", "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f"), "https://s1.xrplmeta.org/v2/token/RCH:r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f")
    assert.equal(logoFromXrplMeta({ meta: { token: { icon: "https://s1.xrplmeta.org/icon/A.png" } } }), "https://s1.xrplmeta.org/icon/A.png")
    assert.equal(logoFromXrplMeta({ meta: { token: { icon: "http://insecure/A.png" }, issuer: { icon: "https://s1.xrplmeta.org/icon/B.png" } } }), "https://s1.xrplmeta.org/icon/B.png")
    assert.equal(logoFromXrplMeta({}), "")
  })

  it("falls back to an empty logo when XRPLMeta fails", async () => {
    const failing = async () => { throw new Error("offline") }
    assert.equal(await fetchRemoteLogo("ZZZ", "rFailFailFailFailFailFailFailFailF", { fetchFn: failing }), "")
    const notFound = async () => ({ ok: false, status: 404 })
    assert.equal(await fetchRemoteLogo("YYY", "rNoneNoneNoneNoneNoneNoneNoneNoneN", { fetchFn: notFound }), "")
    const ok = async () => ({ ok: true, json: async () => ({ meta: { token: { icon: "https://s1.xrplmeta.org/icon/C.png" } } }) })
    assert.equal(await fetchRemoteLogo("XXX", "rOkOkOkOkOkOkOkOkOkOkOkOkOkOkOkOkO", { fetchFn: ok }), "https://s1.xrplmeta.org/icon/C.png")
  })

  it("makes a short monogram when a token has no logo", () => {
    assert.equal(monogramText("RCH"), "RCH")
    assert.equal(monogramText("McCoyCoin"), "MC")
    assert.equal(monogramText(""), "?")
  })

  it("renders logo badges, monograms, and full-card logo backgrounds", () => {
    const page = read("src/pages/wallet.js")
    assert.match(page, /wallet-token-logo/)
    assert.match(page, /wallet-token-mono/)
    assert.match(page, /"data-logo": logo \|\| "none"/)
    assert.match(page, /"data-logo-bg": bg \? "true" : "false"/)
    assert.match(page, /token-card-bg/)
    assert.match(page, /token-card-scrim/)
    assert.match(page, /addEventListener\("error"/)
    assert.match(page, /wallet-pair-logos/)
    const css = read("src/styles/main.css")
    assert.match(css, /\.token-card-bg \{[^}]*background-image: var\(--token-logo\)/)
    assert.match(css, /\.token-card-scrim/)
  })
})

import { readFileSync as readLogoFile } from "node:fs"

describe("wallet: dedicated XRP card and crisp RLUSD logo", () => {
  it("puts a dedicated XRP card at the top of Token Holdings", () => {
    const page = read("src/pages/wallet.js")
    assert.match(page, /function xrpCard\(data\)/)
    assert.match(page, /const body = \[xrpCard\(data\)\]/)
    assert.match(page, /id: "wallet-xrp-card"/)
    assert.match(page, /"Native XRPL asset"/)
    const card = page.slice(page.indexOf("function xrpCard"), page.indexOf("function renderTokens"))
    for (const text of ["Total XRP", "Spendable XRP", "Locked reserve", "Est. value (USD)", "./swap.html", 'logoFor("XRP", "", true)' , "cardBackground"]) {
      assert.ok(card.includes(text), text)
    }
    assert.equal(knownLogo("XRP", "", true), "./logos/xrp.svg")
  })

  it("uses a vector SVG for RLUSD on the wallet and swap pages", () => {
    assert.equal(knownLogo("524C555344000000000000000000000000000000", "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"), "./logos/rlusd.svg")
    assert.match(read("content/swap.js"), /logo: "logos\/rlusd\.svg"/)
    const svg = readLogoFile(path.join(root, "public/logos/rlusd.svg"), "utf8")
    assert.match(svg, /^<svg /)
    assert.match(svg, /<circle /)
    assert.match(svg, /<path /)
    assert.doesNotMatch(svg, /<image/)
  })

  it("keeps every wallet logo crisp: vector or at least 256px", () => {
    for (const item of KNOWN_LOGOS) {
      const file = path.join(root, "public", item.logo.replace("./", ""))
      assert.ok(existsSync(file), item.logo)
      if (file.endsWith(".svg")) continue
      const buf = readLogoFile(file)
      let w = 0
      let h = 0
      if (buf.slice(1, 4).toString() === "PNG") {
        w = buf.readUInt32BE(16)
        h = buf.readUInt32BE(20)
      } else if (buf[0] === 0xff && buf[1] === 0xd8) {
        let i = 2
        while (i < buf.length) {
          const marker = buf[i + 1]
          const len = buf.readUInt16BE(i + 2)
          if (marker >= 0xc0 && marker <= 0xc3) {
            h = buf.readUInt16BE(i + 5)
            w = buf.readUInt16BE(i + 7)
            break
          }
          i += 2 + len
        }
      }
      assert.ok(Math.min(w, h) >= 256, item.logo + " is " + w + "x" + h)
    }
  })

  it("softens small external raster logos used as card backgrounds", () => {
    const page = read("src/pages/wallet.js")
    assert.match(page, /LOW_RES_PX = 200/)
    assert.match(page, /token-card-bg blur/)
    assert.match(page, /crisp-center/)
    const css = read("src/styles/main.css")
    assert.match(css, /\.token-card-bg\.blur/)
    assert.match(css, /\.token-card-bg\.crisp-center/)
  })
})

import {
  ammToggleLabel, groupPositionsByToken, positionTokenTargets, tokenKey,
} from "../src/lib/wallet-dashboard.js"
import {
  MAX_TOKEN_LINKS, knownTokenLinks, linkLabel, linksFromXrplMeta, mergeTokenLinks, safeHttpsUrl, verifiedBadge, verifiedWallet,
} from "../src/lib/wallet-links.js"

const MCCOY = { currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF" }
const WSTAR_HEX = "5753544152000000000000000000000000000000"
const RLUSD_HEX = "524C555344000000000000000000000000000000"
const USDC_HEX = "5553444300000000000000000000000000000000"

describe("wallet: AMM pools consolidated into token cards", () => {
  const page = readFileSync(new URL("../src/pages/wallet.js", import.meta.url), "utf8")

  it("attaches token/XRP pools to the token card", () => {
    const targets = positionTokenTargets({ a: { native: true }, b: { currency: WSTAR_HEX, issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" } })
    assert.deepEqual(targets, [{ currency: WSTAR_HEX, issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" }])
  })

  it("attaches token/stablecoin pools to the non-stablecoin token", () => {
    const targets = positionTokenTargets({
      a: { currency: MCCOY.currency, issuer: MCCOY.issuer },
      b: { currency: RLUSD_HEX, issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" },
    })
    assert.deepEqual(targets, [MCCOY])
    const usdc = positionTokenTargets({
      a: { currency: USDC_HEX, issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE" },
      b: { currency: MCCOY.currency, issuer: MCCOY.issuer },
    })
    assert.deepEqual(usdc, [MCCOY])
  })

  it("attaches a pool of two non-stable tokens to both token cards", () => {
    const targets = positionTokenTargets({
      a: { currency: MCCOY.currency, issuer: MCCOY.issuer },
      b: { currency: WSTAR_HEX, issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw" },
    })
    assert.equal(targets.length, 2)
  })

  it("groups several pools of one token together and keeps unmatched pools", () => {
    const pool = (a, b) => ({ line: {}, position: { a, b } })
    const grouped = groupPositionsByToken([
      pool({ native: true }, { currency: MCCOY.currency, issuer: MCCOY.issuer }),
      pool({ currency: MCCOY.currency, issuer: MCCOY.issuer }, { currency: RLUSD_HEX, issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" }),
      pool({ currency: MCCOY.currency, issuer: MCCOY.issuer }, { currency: USDC_HEX, issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE" }),
      { line: { account: "rPool" }, position: null },
    ])
    assert.equal(grouped.byToken.get(tokenKey(MCCOY.currency, MCCOY.issuer)).length, 3)
    assert.equal(grouped.unplaced.length, 1)
  })

  it("labels the toggle AMM Pool (1) or AMM Pools (n)", () => {
    assert.equal(ammToggleLabel(1), "AMM Pool (1)")
    assert.equal(ammToggleLabel(4), "AMM Pools (4)")
  })

  it("renders the toggle and panel inside token cards and drops the standalone section", () => {
    assert.ok(page.includes("wallet-amm-toggle"))
    assert.ok(page.includes("ariaExpanded"))
    assert.ok(page.includes("ammToggleLabel(pools.length)"))
    assert.ok(page.includes("wallet-amm-panel"))
    assert.ok(page.includes("Manage Liquidity"))
    assert.ok(page.includes("tokenActions(pools, tokenKey(line.currency, line.issuerAddress), symbol,"))
    assert.ok(page.includes("poolOnlyCard(key, pools, data)"))
    assert.ok(!page.includes("renderPositions(state.data)"))
    assert.ok(!page.includes('id: "wallet-amm"'))
    assert.ok(!page.includes("AMM Liquidity Positions\""))
  })
})

describe("wallet: verified badges and token links", () => {
  const page = readFileSync(new URL("../src/pages/wallet.js", import.meta.url), "utf8")

  it("reads verified status from the Gates of Lera registry", () => {
    assert.equal(verifiedWallet("rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw").status, "platform-admin")
    assert.equal(verifiedBadge("rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw").label, "Platform Admin / Verified ✓")
    assert.equal(verifiedBadge("rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN").status, "platform-admin")
    assert.equal(verifiedBadge("rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W").status, "platform-admin")
    assert.equal(verifiedBadge("rsX7fQMqFQqGb4HWbXK99ZgxUgSAzX73b6").short, "Creator KYC ✓")
    assert.equal(verifiedBadge("rsX7fQMqFQqGb4HWbXK99ZgxUgSAzX73b6").status, "creator-kyc-verified")
    assert.equal(verifiedBadge("r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f").short, "Creator KYC ✓")
    assert.equal(verifiedBadge("r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f").status, "creator-kyc-verified")
    assert.equal(verifiedBadge("rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De").short, "Official Stablecoin ✓")
    assert.equal(verifiedBadge("rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De").tone, "blue")
    assert.equal(verifiedBadge("rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE").short, "Official Stablecoin ✓")
    assert.equal(verifiedBadge("rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE").tone, "blue")
    assert.equal(verifiedBadge("rNotVerified111111111111111111111"), null)
    assert.equal(verifiedBadge("christopherw"), null)
    assert.equal(verifiedBadge(""), null)
  })

  it("shows the badge on the overview and on token cards by issuer", () => {
    assert.ok(page.includes('id: "wallet-verified"'))
    assert.ok(page.includes("verifiedBadgeEl(data.address)"))
    assert.ok(page.includes("verifiedBadgeEl(line.issuerAddress, true, line.currency)"))
    assert.ok(page.includes("verifiedBadgeEl(issuer, true, currency)"))
  })

  it("accepts only https links", () => {
    assert.equal(safeHttpsUrl("https://weststarlaunch.com"), "https://weststarlaunch.com/")
    assert.equal(safeHttpsUrl("http://example.com"), "")
    assert.equal(safeHttpsUrl("javascript:alert(1)"), "")
    assert.equal(safeHttpsUrl("https://user:pw@example.com"), "")
    assert.equal(safeHttpsUrl(""), "")
  })

  it("labels social links by host", () => {
    assert.equal(linkLabel("https://x.com/a"), "X")
    assert.equal(linkLabel("https://twitter.com/a"), "X")
    assert.equal(linkLabel("https://t.me/a"), "Telegram")
    assert.equal(linkLabel("https://discord.gg/a"), "Discord")
    assert.equal(linkLabel("https://www.youtube.com/a"), "YouTube")
    assert.equal(linkLabel("https://instagram.com/a"), "Instagram")
    assert.equal(linkLabel("https://facebook.com/a"), "Facebook")
    assert.equal(linkLabel("https://weststarlaunch.com"), "Website")
  })

  it("uses the checked West Star Swap links for ecosystem tokens", () => {
    assert.deepEqual(knownTokenLinks(WSTAR_HEX, "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw").map((l) => l.url), ["https://weststarlaunch.com/"])
    const mccoy = knownTokenLinks(MCCOY.currency, MCCOY.issuer).map((l) => l.label)
    assert.deepEqual(mccoy, ["Website", "GitHub", "X"])
    assert.deepEqual(knownTokenLinks(MCCOY.currency, "rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3"), [])
    assert.deepEqual(knownTokenLinks("XRP", "", true).map((l) => l.url), ["https://xrpl.org/"])
  })

  it("extracts https links from XRPLMeta metadata", () => {
    const links = linksFromXrplMeta({ meta: { token: { urls: [
      { url: "https://example.org", type: "website" },
      { url: "https://x.com/example", type: "social" },
      { url: "http://insecure.example" },
      "https://t.me/example",
    ] } } })
    assert.deepEqual(links.map((l) => l.label), ["Website", "X", "Telegram"])
    assert.deepEqual(linksFromXrplMeta(null), [])
  })

  it("merges, dedupes, and caps links at four", () => {
    const merged = mergeTokenLinks(
      [{ url: "https://www.circle.com/usdc", label: "Website" }],
      [{ url: "https://circle.com/", label: "Website" }, { url: "https://x.com/circle", label: "X" }, { url: "http://bad.example" }],
    )
    assert.deepEqual(merged.map((l) => l.url), ["https://www.circle.com/usdc", "https://x.com/circle"])
    const many = mergeTokenLinks([1, 2, 3, 4, 5, 6].map((n) => ({ url: "https://site" + n + ".example/" })))
    assert.equal(many.length, MAX_TOKEN_LINKS)
  })

  it("renders link pills that open safely in a new tab", () => {
    assert.ok(page.includes("wallet-link-pill"))
    assert.ok(page.includes('rel: "noopener noreferrer"'))
    assert.ok(page.includes("tokenLinkPills(linksFor(line.currency, line.issuerAddress))"))
  })
})

describe("wallet: expandable price chart on token cards", () => {
  const page = readFileSync(new URL("../src/pages/wallet.js", import.meta.url), "utf8")
  const css = readFileSync(new URL("../src/styles/main.css", import.meta.url), "utf8")

  it("puts a Chart toggle next to Swap on the XRP card and on every token card", () => {
    assert.ok(page.includes('chartToggle("XRP", "XRP")'))
    assert.ok(page.includes("chartTarget ? chartToggle(key, symbol) : null"))
    // tokenRow (held and issued lines) and poolOnlyCard both pass a chart target.
    assert.equal((page.match(/tokenActions\(pools, [^\n]*chartTargetFor\(/g) || []).length, 2)
    assert.ok(page.includes('" Chart "'))
    assert.ok(page.includes("wallet-chevron"))
  })

  it("lazy-loads: chart panels render only when expanded, and history is fetched only from the panel", () => {
    assert.ok(page.includes("if (!expandedCharts.has(key)) return null"))
    assert.ok(page.includes("expandedCharts.add(key)"))
    assert.ok(page.includes("expandedCharts.delete(key)"))
    // loadWalletChart is only called inside ensureChart, which only the expanded panel schedules.
    assert.equal((page.match(/loadWalletChart\(/g) || []).length, 1)
    const ensure = page.slice(page.indexOf("async function ensureChart"), page.indexOf("function chartPanel"))
    assert.ok(ensure.includes("loadWalletChart("))
    const panel = page.slice(page.indexOf("function chartPanel"), page.indexOf("function renderEscrowsOffers"))
    assert.ok(panel.includes("setTimeout(() => ensureChart(key, symbol, target), 0)"))
    assert.ok(!/loadAccount[\s\S]*?loadWalletChart/.test(page.slice(page.indexOf("async function loadAccount"), page.indexOf("// ---- token logos"))))
  })

  it("shows loading, error with retry, and honest empty states inside a dark panel", () => {
    assert.ok(page.includes("Reading price history from XRPL Mainnet…"))
    assert.ok(page.includes("Try again"))
    assert.ok(page.includes("emptyChartMessage(view.kind, symbol, data.pairLabel)"))
    assert.ok(css.includes(".wallet-chart-panel"))
    assert.match(css, /\.wallet-chart-panel \{[^}]*background: rgba\(7, 11, 24, 0\.8/)
  })

  it("uses the same timeframes as the swap.html charts", () => {
    assert.deepEqual(TIMEFRAMES.map((tf) => tf.id), ["1D", "1W", "1M", "1Y", "ALL"])
  })

  it("prices XRP in USD via RLUSD then USDC, and tokens in XRP with a stablecoin fallback", () => {
    const xrp = chartCandidates({ currency: "XRP", native: true })
    assert.deepEqual(xrp.map((c) => c.quoteNote), ["RLUSD", "USDC"])
    assert.ok(xrp.every((c) => c.quoteSymbol === "USD"))
    const token = chartCandidates({ currency: WSTAR, issuer: WSTAR_ISSUER })
    assert.equal(token[0].quoteSymbol, "XRP")
    assert.deepEqual(token.slice(1).map((c) => c.quoteNote), ["RLUSD", "USDC"])
    const rlusd = chartCandidates({ currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De" })
    assert.deepEqual(rlusd.map((c) => c.quoteSymbol), ["XRP", "USD"])
    assert.equal(walletChartKey("XRP", "", true), "XRP")
    assert.equal(walletChartKey(WSTAR.toLowerCase(), WSTAR_ISSUER), WSTAR + ":" + WSTAR_ISSUER)
  })

  it("loads real WSTAR/XRP history from the pool account_tx and reports no pool honestly", async () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/wstar-amm-account-tx.json", import.meta.url), "utf8"))
    const calls = []
    const request = async (command, params) => {
      calls.push(command)
      if (command === "amm_info") {
        if (params.asset2?.issuer === WSTAR_ISSUER || params.asset?.issuer === WSTAR_ISSUER) {
          return { amm: { account: POOL, amount: "700000000", amount2: { currency: WSTAR, issuer: WSTAR_ISSUER, value: "5000000" } } }
        }
        if (params.asset2?.currency?.startsWith("524C555344")) {
          return { amm: { account: "rUsdPool", amount: "1000000000", amount2: { currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", value: "800" } } }
        }
        const err = new Error("actNotFound"); err.data = { error: "actNotFound" }; throw err
      }
      if (command === "account_tx") return { transactions: fixture }
      throw new Error("unexpected " + command)
    }
    const data = await loadWalletChart(request, { currency: WSTAR, issuer: WSTAR_ISSUER }, "WSTAR")
    assert.equal(data.pool, POOL)
    assert.equal(data.quoteSymbol, "XRP")
    assert.equal(data.pairLabel, "WSTAR / XRP")
    assert.ok(data.series.length >= 3)
    assert.ok(Math.abs(data.usdPerXrp - 0.8) < 1e-9)
    const view = chartView(data, "ALL")
    assert.equal(view.kind, "ready")
    assert.ok(view.high >= view.low)
    assert.ok(view.current > 0)

    const none = await loadWalletChart(async (command) => {
      if (command === "amm_info") { const err = new Error("actNotFound"); err.data = { error: "actNotFound" }; throw err }
      throw new Error("should not fetch history")
    }, { currency: "ABC", issuer: "rNoPoolIssuerxxxxxxxxxxxxxxxxxxxx" }, "ABC")
    assert.equal(none.pool, null)
    assert.equal(chartView(none, "1D").kind, "nopool")
    assert.match(emptyChartMessage("nopool", "ABC", ""), /No AMM pool was found for ABC/)
    assert.match(emptyChartMessage("nohistory", "ABC", "ABC / XRP"), /No on-chain trade history/)
    assert.match(emptyChartMessage("nowindow", "ABC", ""), /No trades in this timeframe/)
  })

  it("computes change, high and low over the selected window and flags a live-only series", () => {
    const now = 1_800_000_000
    const series = [
      { t: now - 3 * 86400, price: 2 },
      { t: now - 3600, price: 1 },
      { t: now - 60, price: 1.5 },
    ]
    const day = chartView({ pool: "rP", series }, "1D", now)
    assert.equal(day.kind, "ready")
    assert.equal(day.current, 1.5)
    assert.equal(day.high, 2)
    assert.equal(day.low, 1)
    assert.ok(Math.abs(day.change - ((1.5 - 2) / 2) * 100) < 1e-9)
    assert.equal(day.up, false)
    const all = chartView({ pool: "rP", series }, "ALL", now)
    assert.ok(Math.abs(all.change - ((1.5 - 2) / 2) * 100) < 1e-9)
    const live = chartView({ pool: "rP", series: [{ t: now, price: 3, live: true }] }, "1D", now)
    assert.equal(live.liveOnly, true)
    assert.equal(chartView({ pool: "rP", series: [] }, "1D", now).kind, "nohistory")
  })

  it("formats prices, percents and USD estimates without inventing values", () => {
    assert.equal(chartPctText(1.234), "+1.23%")
    assert.equal(chartPctText(-0.5), "-0.5%")
    assert.equal(chartPctText(0), "0%")
    assert.equal(chartPctText(null), "–")
    assert.equal(chartPriceText(NaN), "–")
    assert.equal(chartAxisPrice(0.000000612856).startsWith("0.0000006"), true)
    assert.ok(!chartAxisPrice(0.000000612856).includes("e"))
    assert.equal(chartUsdText(0.5, "XRP", 0.8), "≈ $0.4")
    assert.equal(chartUsdText(0.5, "USD", 1), "")
    assert.equal(chartUsdText(0.5, "XRP", null), "")
  })

  it("keeps the existing wallet features and adds no XPMarket links", () => {
    for (const needle of ["wallet-xrp-card", "wallet-amm-toggle", "verifiedBadgeEl", "tokenLinkPills"]) assert.ok(page.includes(needle), needle)
    assert.ok(!/xpmarket/i.test(page + read("src/lib/wallet-chart.js")))
    const swap = read("src/pages/swap.js")
    assert.ok(swap.includes("Token Performance Chart"))
  })
})
