import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import {
  mergeTokenPools, parsePoolManagerLink, poolManagerUrl, poolQueryKey, publicPoolEntry, tokenPoolQueries,
} from "../src/lib/wallet-amm.js"
import { ECOSYSTEM_TOKENS, lpPosition } from "../src/lib/wallet-dashboard.js"

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")
const wstar = ECOSYSTEM_TOKENS.find((t) => t.symbol === "WSTAR")
const mccoy = ECOSYSTEM_TOKENS.find((t) => t.symbol === "McCoyCoin")
const response = (token, account) => ({
  amm: {
    account,
    amount: "771710257",
    amount2: { currency: token.currency, issuer: token.issuer, value: "4576996.349551614" },
    lp_token: { currency: "036A1C0EC53811CFB04A55173E3090A6F9F78067", issuer: account, value: "1000" },
    trading_fee: 1000,
  },
})
const WSTAR_POOL = "rNCBSdk981rTmqDkKDHWXJonZ7MfvmZbuB"

describe("public AMM pools on wallet token cards", () => {
  it("looks up the WSTAR/XRP pool by currency and issuer", () => {
    assert.deepEqual(tokenPoolQueries(wstar), [{
      asset: { currency: "XRP" },
      asset2: { currency: wstar.currency, issuer: wstar.issuer },
    }])
    assert.deepEqual(tokenPoolQueries({ currency: "XRP", native: true }), [])
    assert.deepEqual(tokenPoolQueries({ symbol: "XPR", contract: "eosio.token" }), [])
  })

  it("includes the listed token-to-token pools and shares cache keys for the same pair", () => {
    const queries = tokenPoolQueries(mccoy)
    assert.equal(queries.length, 3)
    const usdc = { currency: queries[1].asset.currency, issuer: queries[1].asset.issuer }
    assert.ok(tokenPoolQueries(usdc).some((q) => poolQueryKey("mainnet", q) === poolQueryKey("mainnet", queries[1])))
    assert.notEqual(poolQueryKey("mainnet", queries[0]), poolQueryKey("testnet", queries[0]))
  })

  it("shows a public pool to a holder with no LP tokens", () => {
    for (const [token, account] of [[wstar, WSTAR_POOL], [mccoy, "r3Cf7QsA8MV5BN7emUJ725XhSnPxp2UAZs"]]) {
      const entry = publicPoolEntry(response(token, account), token)
      assert.equal(entry.publicPool, true)
      assert.equal(entry.position.poolAccount, account)
      assert.equal(entry.position.a.value, 771.710257)
      assert.equal(entry.position.feeText, "1.00%")
      assert.deepEqual(mergeTokenPools([], [entry]), [entry])
    }
  })

  it("ignores missing pools and pools for a different issuer", () => {
    assert.equal(publicPoolEntry({ error: "actNotFound" }, wstar), null)
    assert.equal(publicPoolEntry(null, wstar), null)
    assert.equal(publicPoolEntry(response(wstar, WSTAR_POOL), { ...wstar, issuer: mccoy.issuer }), null)
  })

  it("keeps the owner's position and does not duplicate the same pool", () => {
    const line = { account: WSTAR_POOL, balance: "1000" }
    const owned = [{ line, position: lpPosition(line, response(wstar, WSTAR_POOL)) }]
    const pub = publicPoolEntry(response(wstar, WSTAR_POOL), wstar)
    assert.deepEqual(mergeTokenPools(owned, [pub]), owned)
    assert.deepEqual(mergeTokenPools([], [pub], owned), owned)
    assert.equal(owned[0].position.sharePercent, 100)
  })

  it("opens the selected pool on the Swap page", () => {
    const { position } = publicPoolEntry(response(wstar, WSTAR_POOL), wstar)
    const url = new URL(poolManagerUrl(position), "https://weststarlaunch.com/wallet.html")
    assert.equal(url.pathname, "/swap.html")
    assert.deepEqual(parsePoolManagerLink(url.search), {
      a: { currency: "XRP", issuer: "", native: true },
      b: { currency: wstar.currency, issuer: wstar.issuer, native: false },
    })
    assert.equal(parsePoolManagerLink(""), null)
    assert.equal(parsePoolManagerLink("?view=pools&a=XRP&b=WSTAR&bIssuer=invalid"), null)
    assert.equal(parsePoolManagerLink("?view=pools&a=XRP&b=XRP"), null)
  })

  it("adds public pools to holdings, liquidity-only and trust line section cards", () => {
    const wallet = read("src/pages/wallet.js")
    assert.match(wallet, /pools = cardPools\(pools, line\.currency, line\.issuerAddress, data\)/)
    assert.match(wallet, /cardPools\(pools, currency, issuer, data\)/)
    const listed = wallet.slice(wallet.indexOf("function listedTokenCard"), wallet.indexOf("function renderListedTokens"))
    assert.match(listed, /tokenActions\(pools, key, token\.symbol/)
    assert.match(listed, /ammPanel\(pools, key\)/)
    assert.match(listed, /trustlines\.control/)
    assert.match(wallet, /Add Liquidity/)
    assert.doesNotMatch(read("src/pages/wallet-xpr.js"), /wallet-amm\.js/)
  })
})
