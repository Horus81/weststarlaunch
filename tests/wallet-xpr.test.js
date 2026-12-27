import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  centralTimeText, chainFromSearch, farmLpBalances, groupLpByToken, hyperionTimeToUnix, indexTokenRegistry,
  isLpBalance, isValidXprAccountName, looksLikeXprSecret, lpPositionFor, onChainKyc, parseLightBalances,
  parseXprAccountInput, priceFromPoolRow, resourcesFromAccount, seriesFromDeltas, stakedFromVoterRow,
  summarizeXprActivity, tokenKey, walletLpBalances, xprChartChoice, xprRegistryBadge, xprTokenLinks,
  xprTokenLogo, xprTokenPrice, xprUsdPrice,
} from "../src/lib/wallet-xpr.js"
import { parsePools } from "../src/lib/metalx.js"
import { chartView, emptyChartMessage } from "../src/lib/wallet-chart.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")

const POOLS = parsePools([
  { lt_symbol: "8,XPRUSDC", pool1: { quantity: "658847132.9317 XPR", contract: "eosio.token" }, pool2: { quantity: "902712.234494 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,LUNRXPR", pool1: { quantity: "81963.7984 XLUNR", contract: "xtokens" }, pool2: { quantity: "350915.2376 XPR", contract: "eosio.token" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,METAXPR", pool1: { quantity: "7046473.00142456 METAL", contract: "xtokens" }, pool2: { quantity: "383669789.4959 XPR", contract: "eosio.token" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
  { lt_symbol: "8,BTCUSDC", pool1: { quantity: "0.00596904 XBTC", contract: "xtokens" }, pool2: { quantity: "305.848014 XUSDC", contract: "xtokens" }, fee: { exchange_fee: 20 }, active: 1, amplifier: 0 },
])

describe("xpr wallet: account names and secret rejection", () => {
  it("accepts @christopherw and christopherw", () => {
    assert.deepEqual(parseXprAccountInput("@christopherw"), { ok: true, account: "christopherw" })
    assert.deepEqual(parseXprAccountInput(" christopherw "), { ok: true, account: "christopherw" })
    assert.deepEqual(parseXprAccountInput("@June55"), { ok: true, account: "june55" })
  })

  it("validates standard XPR account names", () => {
    assert.equal(isValidXprAccountName("a"), true)
    assert.equal(isValidXprAccountName("eosio.proton"), true)
    assert.equal(isValidXprAccountName("abcdefghijklm"), false)
    assert.equal(isValidXprAccountName("hello6"), false)
    assert.equal(isValidXprAccountName(".abc"), false)
    assert.equal(isValidXprAccountName("abc."), false)
  })

  it("rejects invalid names and XRPL addresses with helpful errors", () => {
    assert.equal(parseXprAccountInput("").ok, false)
    assert.equal(parseXprAccountInput("bad!name").ok, false)
    const xrpl = parseXprAccountInput("rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw")
    assert.equal(xrpl.ok, false)
    assert.match(xrpl.error, /XRPL/)
  })

  it("refuses pasted private keys, seeds and recovery phrases", () => {
    for (const secret of [
      "5KQwrPbwdL6PhXujxW37FSSQZ1JiwsST4cqQzDeyXtP79zkvFD3",
      "PVT_K1_2jK8Y9abcdef",
      "sEdVabcdefghijklmnopqrstuvwx",
      "one two three four five six seven eight nine ten eleven twelve",
    ]) {
      const parsed = parseXprAccountInput(secret)
      assert.equal(parsed.ok, false, secret)
      assert.equal(parsed.rejectedSecret, true, secret)
      assert.equal(looksLikeXprSecret(secret), true, secret)
    }
    assert.equal(looksLikeXprSecret("@christopherw"), false)
  })
})

describe("xpr wallet: chain switcher", () => {
  it("reads ?chain=xpr and ?account=", () => {
    assert.equal(chainFromSearch("?chain=xpr&account=christopherw"), "xpr")
    assert.equal(chainFromSearch("?chain=XPR"), "xpr")
    assert.equal(chainFromSearch("?account=christopherw"), "xpr")
    assert.equal(chainFromSearch(""), "xrpl")
    assert.equal(chainFromSearch("?address=rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN"), "xrpl")
    assert.equal(chainFromSearch("?chain=xrpl&account=christopherw"), "xrpl")
  })

  it("wallet page renders the XRPL | XPR Network switcher and keeps XRPL rendering", () => {
    const page = read("src/pages/wallet.js")
    assert.match(page, /wallet-chain-switch/)
    assert.match(page, /"XRPL"/)
    assert.match(page, /"XPR Network"/)
    assert.match(page, /chainSwitcher\(\),\n\s*renderConnectCard\(\)/)
    assert.match(page, /if \(chain === "xpr"\)/)
    assert.match(read("src/styles/main.css"), /\.wallet-chain-switch/)
  })

  it("XPR view has WebAuth connect, read-only lookup and the non-custodial banner", () => {
    const view = read("src/pages/wallet-xpr.js")
    assert.match(view, /Connect WebAuth \/ Anchor/)
    assert.match(view, /View any XPR account \(read-only\)/)
    assert.match(view, /Read-only ledger view — West Star Launch never sees your keys\. WebAuth\/Anchor only opens when you sign a transaction\./)
    assert.match(view, /connectWebAuth\("mainnet"\)/)
  })
})

describe("xpr wallet: balances, staking and resources", () => {
  it("parses Light API balances", () => {
    const list = parseLightBalances({ balances: [
      { contract: "eosio.token", amount: "0.0000", currency: "XPR", decimals: "4" },
      { contract: "xtokens", amount: "9.238416", decimals: "6", currency: "XXLM" },
      { contract: "proton.swaps", amount: "7.94000715", decimals: "8", currency: "XPRUSDC" },
      { bad: true },
    ] })
    assert.equal(list.length, 3)
    assert.equal(list[1].symbol, "XXLM")
    assert.equal(list[1].amount, 9.238416)
    assert.equal(isLpBalance(list[2]), true)
    assert.equal(isLpBalance(list[1]), false)
  })

  it("reads staked XPR from votersxpr (1/10000 units)", () => {
    assert.equal(stakedFromVoterRow({ owner: "a", staked: 10000 }), 1)
    assert.equal(stakedFromVoterRow(null), 0)
  })

  it("summarizes RAM, CPU and NET", () => {
    const r = resourcesFromAccount({ ram_usage: 9195, ram_quota: 16607, cpu_limit: { used: 208, max: 3177827 }, net_limit: { used: 377, max: 17223885 } })
    assert.equal(r.ramUsed, 9195)
    assert.equal(r.ramQuota, 16607)
    assert.ok(r.cpuPercent < 0.01)
    assert.ok(r.netPercent < 0.01)
  })
})

describe("xpr wallet: verified badges", () => {
  it("detects christopherw as Platform Admin / Verified from content/kyc.js", () => {
    const badge = xprRegistryBadge("christopherw")
    assert.equal(badge.status, "platform-admin")
    assert.equal(badge.label, "Platform Admin / Verified ✓")
    assert.equal(xprRegistryBadge("@christopherw").status, "platform-admin")
    assert.equal(xprRegistryBadge("june55"), null)
  })

  it("detects on-chain KYC from eosio.proton usersinfo", () => {
    const kyc = onChainKyc({ acc: "christopherw", name: "WestStarLaunch", verified: 0, kyc: [{ kyc_provider: "metal.kyc", kyc_level: "metal.kyc:firstname", kyc_date: 1785873754 }] })
    assert.equal(kyc.verified, true)
    assert.equal(kyc.providers[0].provider, "metal.kyc")
    assert.equal(kyc.profileName, "WestStarLaunch")
    assert.equal(onChainKyc({ acc: "x", verified: 0, kyc: [] }).verified, false)
    assert.equal(onChainKyc(null).verified, false)
    assert.equal(onChainKyc({ acc: "y", verified: 1, kyc: [] }).verified, true)
  })
})

describe("xpr wallet: token registry, logos and links", () => {
  const registry = indexTokenRegistry([
    { id: 1000033, tcontract: "xtokens", tname: "Stellar", url: "https://xprnetwork.org", iconurl: "https://app.metalx.com/img/tokens/XLM.png", symbol: "6,XXLM", blisted: 0 },
    { id: 1000001, tcontract: "eosio.token", tname: "XPR Network", url: "http://insecure.example", iconurl: "https://app.metalx.com/img/tokens/XPR.png", symbol: "4,XPR", blisted: 0 },
    { id: 1000458, tcontract: "xrln", tname: "Proton", url: "", iconurl: "https://i.imgur.com/nEQlTV9.png", symbol: "4,XPR", blisted: 0 },
    { id: 1000999, tcontract: "scam", tname: "Scam", url: "https://scam.example", iconurl: "javascript:alert(1)", symbol: "4,SCAM", blisted: 1 },
  ])

  it("matches registry entries on contract AND symbol", () => {
    assert.equal(registry.get(tokenKey("xtokens", "XXLM")).name, "Stellar")
    assert.equal(registry.get(tokenKey("xrln", "XPR")).name, "Proton")
  })

  it("uses site logos for XPR, registry icons otherwise, and falls back to none", () => {
    assert.equal(xprTokenLogo("eosio.token", "XPR", registry), "./logos/xpr.png")
    assert.equal(xprTokenLogo("xtokens", "XXLM", registry), "./logos/xlm.svg")
    assert.equal(xprTokenLogo("unknown", "NONE", registry), "")
    assert.equal(xprTokenLogo("scam", "SCAM", registry), "")
    assert.equal(xprTokenLogo("xtokens", "XXLM", null), "./logos/xlm.svg")
  })

  it("only shows https links", () => {
    assert.deepEqual(xprTokenLinks("xtokens", "XXLM", registry), [{ url: "https://xprnetwork.org/", label: "Website" }])
    assert.deepEqual(xprTokenLinks("eosio.token", "XPR", registry), [])
  })
})

describe("xpr wallet: pricing", () => {
  it("prices XPR in USD from the XPR/XUSDC pool", () => {
    const usd = xprUsdPrice(POOLS)
    assert.ok(Math.abs(usd.rate - 902712.234494 / 658847132.9317) < 1e-12)
  })

  it("prices tokens through XPR pools or stable pools, and returns null without a pool", () => {
    const usd = xprUsdPrice(POOLS)
    const lunr = xprTokenPrice(POOLS, "XLUNR", "xtokens", usd)
    assert.ok(Math.abs(lunr.xpr - 350915.2376 / 81963.7984) < 1e-9)
    const btc = xprTokenPrice(POOLS, "XBTC", "xtokens", usd)
    assert.ok(btc.usd > 50000 && btc.usd < 52000)
    assert.equal(xprTokenPrice(POOLS, "XXLM", "xtokens", usd), null)
  })
})

describe("xpr wallet: Metal X LP positions", () => {
  it("reads wallet LP tokens and farm-staked LP tokens", () => {
    const wallet = walletLpBalances([{ balance: "7.94000715 XPRUSDC" }, { balance: "0.00000000 METAXPR" }])
    assert.equal(wallet.length, 1)
    assert.equal(wallet[0].where, "wallet")
    const farm = farmLpBalances([{ account: "june55", stakes: [
      { key: { sym: "8,XPRUSDC", contract: "proton.swaps" }, value: { balance: "11141503988767" } },
      { key: { sym: "4,SLOAN", contract: "locked.token" }, value: { balance: "5" } },
    ] }])
    assert.equal(farm.length, 1)
    assert.equal(farm[0].symbol, "XPRUSDC")
    assert.ok(Math.abs(farm[0].amount - 111415.03988767) < 1e-6)
  })

  it("computes pool share and underlying amounts, and groups by token side", () => {
    const pool = POOLS.find((p) => p.id === "XPRUSDC")
    const position = lpPositionFor({ symbol: "XPRUSDC", amount: 1835969.333006346, where: "wallet" }, pool, 18359693.33006346)
    assert.ok(Math.abs(position.sharePercent - 10) < 1e-6)
    assert.ok(Math.abs(position.a.amount - 65884713.29317) < 1)
    assert.equal(position.feePercent, 0.2)
    const grouped = groupLpByToken([position])
    assert.equal(grouped.get(tokenKey("eosio.token", "XPR")).length, 1)
    assert.equal(grouped.get(tokenKey("xtokens", "XUSDC")).length, 1)
  })
})

describe("xpr wallet: charts", () => {
  it("chooses USD for XPR and XPR for tokens with an XPR pool", () => {
    assert.equal(xprChartChoice(POOLS, "XPR", "eosio.token").quoteSymbol, "USD")
    assert.equal(xprChartChoice(POOLS, "XLUNR", "xtokens").quoteSymbol, "XPR")
    assert.equal(xprChartChoice(POOLS, "XBTC", "xtokens").quoteSymbol, "USD")
    assert.equal(xprChartChoice(POOLS, "XXLM", "xtokens"), null)
  })

  it("builds a price series from pool deltas", () => {
    const price = priceFromPoolRow({ pool1: { quantity: "100.0000 XPR", contract: "eosio.token" }, pool2: { quantity: "1.000000 XUSDC", contract: "xtokens" } }, "XPR", "eosio.token")
    assert.equal(price, 0.01)
    const series = seriesFromDeltas([
      { timestamp: "2026-12-27T09:00:00.000", present: 1, data: { pool1: { quantity: "100.0000 XPR", contract: "eosio.token" }, pool2: { quantity: "1.000000 XUSDC", contract: "xtokens" } } },
      { timestamp: "2026-12-27T10:00:00.000", present: 1, data: { pool1: { quantity: "100.0000 XPR", contract: "eosio.token" }, pool2: { quantity: "2.000000 XUSDC", contract: "xtokens" } } },
    ], "XPR", "eosio.token")
    assert.equal(series.length, 2)
    assert.equal(series[1].price, 0.02)
    assert.equal(series[1].t - series[0].t, 3600)
  })

  it("formats chart views and honest empty states", () => {
    const now = Date.now() / 1000
    const view = chartView({ pool: "XPRUSDC", series: [{ t: now - 3600, price: 0.0013 }, { t: now, price: 0.0014, live: true }], quoteSymbol: "USD" }, "1D", now)
    assert.equal(view.kind, "ready")
    assert.ok(view.change > 0)
    assert.equal(chartView({ pool: null, series: [] }, "1D").kind, "nopool")
    assert.match(emptyChartMessage("nopool", "XXLM", ""), /No AMM pool/)
    const view2 = chartView({ pool: "X", series: [{ t: now - 10 * 86400, price: 1 }] }, "1D", now)
    assert.equal(view2.kind, "ready")
    assert.equal(view2.points.length, 2)
    assert.match(emptyChartMessage("nowindow", "XPR", ""), /No trades in this timeframe/)
  })
})

describe("xpr wallet: activity", () => {
  const actions = [
    { trx_id: "a1", timestamp: "2026-12-27T03:52:34.000", act: { account: "xtokens", name: "transfer", data: { from: "christopherw", to: "proton.wrap", quantity: "2982.94369475 METAL", memo: "METAL:evm:0x1" } } },
    { trx_id: "b2", timestamp: "2026-12-23T08:41:06.000", act: { account: "xtokens", name: "transfer", data: { from: "proton.swaps", to: "christopherw", quantity: "2687.16038971 METAL", memo: "" } } },
    { trx_id: "b2", timestamp: "2026-12-23T08:41:06.000", act: { account: "xtokens", name: "transfer", data: { from: "christopherw", to: "proton.swaps", quantity: "200.000000 XUSDC", memo: "" } } },
    { trx_id: "c3", timestamp: "2026-12-22T13:11:28.000", act: { account: "eosio.proton", name: "setusername", data: { acc: "christopherw", name: "WestStarLaunch" } } },
  ]

  it("groups actions by transaction and summarizes in plain English", () => {
    const list = summarizeXprActivity(actions, "christopherw", 15)
    assert.equal(list.length, 3)
    assert.equal(list[0].type, "Bridge transfer")
    assert.match(list[0].summary, /Sent 2982\.94369475 METAL to the Metal X bridge/)
    assert.equal(list[1].type, "Metal X swap")
    assert.equal(list[1].summary, "Swapped 200.000000 XUSDC for 2687.16038971 METAL on Metal X.")
    assert.match(list[2].summary, /WestStarLaunch/)
    assert.equal(list[0].explorer, "https://explorer.xprnetwork.org/transaction/a1")
  })

  it("shows times in Central time", () => {
    assert.equal(hyperionTimeToUnix("2026-12-27T03:52:34.000"), Date.UTC(2026, 11, 27, 3, 52, 34) / 1000)
    assert.equal(centralTimeText(Date.UTC(2026, 11, 27, 3, 52, 34) / 1000), "Dec 26, 2026, 9:52 PM CT")
  })

  it("limits to 15 transactions", () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ trx_id: "t" + i, timestamp: "2026-12-01T00:00:00.000", act: { account: "eosio.token", name: "transfer", data: { from: "a", to: "christopherw", quantity: "1.0000 XPR" } } }))
    assert.equal(summarizeXprActivity(many, "christopherw", 15).length, 15)
  })
})

describe("xpr wallet: no XPMarket references", () => {
  it("has no XPMarket mention in the XPR wallet files", () => {
    for (const file of ["src/lib/wallet-xpr.js", "src/pages/wallet-xpr.js", "src/pages/wallet.js", "wallet.html"]) {
      assert.doesNotMatch(read(file), /xpmarket|xp market/i, file)
    }
  })
})

describe("xpr wallet: crisp logos and Metal shortcuts", () => {
  it("uses a crisp vector for Stellar XXLM instead of the 64px Metal X raster", () => {
    const registry = indexTokenRegistry([
      { id: 1000033, tcontract: "xtokens", tname: "Stellar", url: "https://xprnetwork.org", iconurl: "https://app.metalx.com/img/tokens/XLM.png", symbol: "6,XXLM", blisted: 0 },
    ])
    assert.equal(xprTokenLogo("xtokens", "XXLM", registry), "./logos/xlm.svg")
    const svg = read("public/logos/xlm.svg")
    assert.match(svg, /<svg\b/)
    assert.match(svg, /<path\b/)
  })

  it("maps other small Metal X icons to local vector logos", () => {
    assert.equal(xprTokenLogo("xtokens", "XLUNR", null), "./logos/xlunr.svg")
    assert.equal(xprTokenLogo("xtokens", "XETH", null), "./logos/xeth.svg")
    assert.equal(xprTokenLogo("xtokens", "XXRP", null), "./logos/xrp.svg")
  })

  it("shows Metal X Lending and Metal Pay buttons in the XPR overview and token holdings", () => {
    const page = read("src/pages/wallet-xpr.js")
    assert.match(page, /https:\/\/app\.metalx\.com\/lending/)
    assert.match(page, /https:\/\/www\.metalpay\.com\//)
    assert.match(page, /Metal X Lending ↗/)
    assert.match(page, /Metal Pay ↗/)
    const uses = page.split("metalServiceButtons()").length - 1
    assert.ok(uses >= 3, "helper definition plus overview and holdings")
    assert.match(page, /target: "_blank"/)
  })
})
