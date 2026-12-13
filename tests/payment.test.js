import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isValidClassicAddress } from "xrpl"
import { siteConfig } from "../site.config.js"
import { textToHex } from "../src/lib/hex.js"
import { fetchXrpUsd } from "../src/lib/price.js"
import {
  PRICE_MAX_AGE_MS, checkFeePayment, extractTxId, isAwaiting, isPaid, priceUsable, tokenIntent, xrpIntent, xrpQuote,
} from "../src/lib/payment.js"

const MEMO = "WSL-20261212-ABCD-package-mainnet"
const SENDER = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"
const DEST = siteConfig.feeAddress
const USDC = siteConfig.payment.xrplTokens.find((token) => token.id === "usdc")
const RLUSD = siteConfig.payment.xrplTokens.find((token) => token.id === "rlusd")

function memos(text = MEMO) {
  return [{ Memo: { MemoType: textToHex("order"), MemoData: textToHex(text) } }]
}

function ledgerTx({ amount, delivered, dest = DEST, account = SENDER, result = "tesSUCCESS", validated = true, memo = MEMO, flags } = {}) {
  return {
    validated,
    hash: "A".repeat(64),
    tx_json: { TransactionType: "Payment", Account: account, Destination: dest, Amount: amount, Memos: memos(memo), Flags: flags },
    meta: { TransactionResult: result, delivered_amount: delivered ?? amount },
  }
}

describe("XRP quote", () => {
  it("turns $1,000 into XRP at the live price with a 1% buffer, rounded up to 0.01 XRP", () => {
    const quote = xrpQuote({ usd: "1000", price: 2, bufferPercent: 1 })
    assert.equal(quote.xrp, "505")
    assert.equal(quote.drops, "505000000")
    const odd = xrpQuote({ usd: "1000", price: 2.3456, bufferPercent: 1 })
    assert.equal(odd.xrp, "430.6")
    assert.ok(Number(odd.drops) / 1e6 * 2.3456 >= 1010)
    assert.equal(Number(odd.drops) % 10000, 0)
  })

  it("never rounds down, so the customer is not short", () => {
    for (const price of [0.31, 1.7777, 2.01, 3.14159, 0.9999]) {
      const quote = xrpQuote({ usd: "1000", price, bufferPercent: 1 })
      assert.ok(Number(quote.drops) / 1e6 * price >= 1000 * 1.01 - 1e-6, "price " + price)
    }
  })

  it("rejects a missing or silly price and buffer", () => {
    assert.throws(() => xrpQuote({ usd: "1000", price: 0, bufferPercent: 1 }))
    assert.throws(() => xrpQuote({ usd: "1000", price: null, bufferPercent: 1 }))
    assert.throws(() => xrpQuote({ usd: "0", price: 2, bufferPercent: 1 }))
    assert.throws(() => xrpQuote({ usd: "1000", price: 2, bufferPercent: 50 }))
  })

  it("only trusts a price at most three minutes old", () => {
    const now = Date.now()
    assert.equal(PRICE_MAX_AGE_MS, 180000)
    assert.equal(priceUsable({ price: 2, at: new Date(now - 60000) }, now), true)
    assert.equal(priceUsable({ price: 2, at: new Date(now - 181000) }, now), false)
    assert.equal(priceUsable({ price: 0, at: new Date(now) }, now), false)
    assert.equal(priceUsable(null, now), false)
  })

  it("falls through CoinGecko, Bitstamp and Kraken and throws when none answer", async () => {
    const seen = []
    const fetchFn = async (url) => {
      seen.push(url)
      if (url.includes("coingecko")) return { ok: false, status: 429 }
      if (url.includes("bitstamp")) return { ok: true, json: async () => ({ last: "2.25" }) }
      throw new Error("not reached")
    }
    const got = await fetchXrpUsd({ fetchFn })
    assert.equal(got.source, "Bitstamp")
    assert.equal(seen.length, 2)
    await assert.rejects(() => fetchXrpUsd({ fetchFn: async () => ({ ok: false, status: 500 }) }), /No price source/)
  })
})

describe("accepted tokens", () => {
  it("lists only the Circle USDC and Ripple RLUSD issuers, with hex currency codes", () => {
    assert.equal(USDC.issuer, "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE")
    assert.equal(RLUSD.issuer, "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De")
    assert.equal(USDC.currency, textToHex("USDC").padEnd(40, "0"))
    assert.equal(RLUSD.currency, textToHex("RLUSD").padEnd(40, "0"))
    assert.equal(siteConfig.payment.xrplTokens.length, 2)
    for (const token of siteConfig.payment.xrplTokens) assert.equal(isValidClassicAddress(token.issuer), true)
  })

  it("holds the Ethereum and XPR Network details the owner chose", () => {
    assert.equal(siteConfig.payment.ethereum.address, "0x124D5a12d2f16A45899DC29C50dBc506B912B898")
    assert.equal(siteConfig.payment.ethereum.contract, "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48")
    assert.equal(siteConfig.payment.xpr.account, "christopherw")
    assert.deepEqual(siteConfig.payment.xpr.tokens.map((token) => token.symbol), ["XMD", "XUSDT"])
  })
})

describe("checking an XRP Ledger payment", () => {
  const xrpIntentValue = () => xrpIntent({ memo: MEMO, quote: xrpQuote({ usd: "1000", price: 2, bufferPercent: 1 }), source: "Test", at: new Date() })

  it("accepts XRP that delivers at least the locked amount", () => {
    const intent = xrpIntentValue()
    assert.equal(checkFeePayment(ledgerTx({ amount: "505000000" }), intent, { sender: SENDER }).ok, true)
    assert.equal(checkFeePayment(ledgerTx({ amount: "600000000" }), intent).ok, true)
  })

  it("rejects short XRP, the wrong destination, the wrong sender, a missing memo and a failed result", () => {
    const intent = xrpIntentValue()
    assert.match(checkFeePayment(ledgerTx({ amount: "504990000" }), intent).reason, /less than/)
    assert.match(checkFeePayment(ledgerTx({ amount: "505000000", dest: "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe" }), intent).reason, /different address/)
    assert.match(checkFeePayment(ledgerTx({ amount: "505000000" }), intent, { sender: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh" }).reason, /different account/)
    assert.match(checkFeePayment(ledgerTx({ amount: "505000000", memo: "WSL-OTHER-package-mainnet" }), intent).reason, /memo/)
    assert.match(checkFeePayment(ledgerTx({ amount: "505000000", result: "tecPATH_DRY" }), intent).reason, /did not succeed/)
    assert.match(checkFeePayment(ledgerTx({ amount: "505000000", validated: false }), intent).reason, /not validated/)
  })

  it("uses delivered_amount, so a partial payment that delivers less is rejected", () => {
    const intent = xrpIntentValue()
    const partial = ledgerTx({ amount: "999000000", delivered: "1000000", flags: 0x00020000 })
    assert.equal(checkFeePayment(partial, intent).ok, false)
    const unreported = ledgerTx({ amount: "999000000", flags: 0x00020000 })
    delete unreported.meta.delivered_amount
    assert.match(checkFeePayment(unreported, intent).reason, /did not report/)
  })

  it("rejects a token paid when XRP was locked, and the other way around", () => {
    const xrp = xrpIntentValue()
    assert.equal(checkFeePayment(ledgerTx({ amount: { currency: USDC.currency, issuer: USDC.issuer, value: "1000" } }), xrp).ok, false)
    const usdc = tokenIntent({ token: USDC, memo: MEMO })
    assert.equal(checkFeePayment(ledgerTx({ amount: "1000000000" }), usdc).ok, false)
  })

  it("accepts 1,000 USDC or RLUSD from the official issuers only", () => {
    const usdc = tokenIntent({ token: USDC, memo: MEMO })
    const rlusd = tokenIntent({ token: RLUSD, memo: MEMO })
    assert.equal(usdc.minValue, "1000")
    assert.equal(checkFeePayment(ledgerTx({ amount: { currency: USDC.currency, issuer: USDC.issuer, value: "1000" } }), usdc, { sender: SENDER }).ok, true)
    assert.equal(checkFeePayment(ledgerTx({ amount: { currency: USDC.currency, issuer: USDC.issuer, value: "1000.5" } }), usdc).ok, true)
    assert.equal(checkFeePayment(ledgerTx({ amount: { currency: RLUSD.currency, issuer: RLUSD.issuer, value: "1000" } }), rlusd).ok, true)
  })

  it("rejects a lookalike token, the wrong currency, and too little", () => {
    const usdc = tokenIntent({ token: USDC, memo: MEMO })
    const fake = ledgerTx({ amount: { currency: USDC.currency, issuer: RLUSD.issuer, value: "1000" } })
    assert.match(checkFeePayment(fake, usdc).reason, /different issuer/)
    const lookalike = ledgerTx({ amount: { currency: USDC.currency, issuer: SENDER, value: "100000" } })
    assert.match(checkFeePayment(lookalike, usdc).reason, /different issuer/)
    const wrongCode = ledgerTx({ amount: { currency: RLUSD.currency, issuer: USDC.issuer, value: "1000" } })
    assert.match(checkFeePayment(wrongCode, usdc).reason, /different currency/)
    const short = ledgerTx({ amount: { currency: USDC.currency, issuer: USDC.issuer, value: "999.99" } })
    assert.match(checkFeePayment(short, usdc).reason, /less than/)
    const partial = ledgerTx({ amount: { currency: USDC.currency, issuer: USDC.issuer, value: "1000" }, delivered: { currency: USDC.currency, issuer: USDC.issuer, value: "1" }, flags: 0x00020000 })
    assert.equal(checkFeePayment(partial, usdc).ok, false)
  })
})

describe("manual payments", () => {
  const eth = "0x" + "ab12".repeat(16)
  const xpr = "9f".repeat(32)

  it("pulls an Ethereum hash or an XPR transaction id out of what was pasted", () => {
    assert.equal(extractTxId("eth-usdc", " " + eth + " "), eth)
    assert.equal(extractTxId("eth-usdc", "https://etherscan.io/tx/" + eth), eth)
    assert.equal(extractTxId("eth-usdc", "0x1234"), "")
    assert.equal(extractTxId("eth-usdc", xpr), "")
    assert.equal(extractTxId("xpr", xpr), xpr)
    assert.equal(extractTxId("xpr", "https://explorer.xprnetwork.org/transaction/" + xpr.toUpperCase()), xpr)
    assert.equal(extractTxId("xpr", "abc"), "")
    assert.equal(extractTxId("xpr", xpr + "ff"), "")
  })

  it("opens setup for a verified payment or a submitted manual one, and not before", () => {
    assert.equal(isPaid(null), false)
    assert.equal(isPaid({ payment: null }), false)
    assert.equal(isPaid({ payment: { engineResult: "tesSUCCESS", status: "verified" } }), true)
    const awaiting = { payment: { status: "awaiting", engineResult: "awaiting", hash: eth } }
    assert.equal(isPaid(awaiting), true)
    assert.equal(isAwaiting(awaiting), true)
    assert.equal(isAwaiting({ payment: { status: "verified" } }), false)
    assert.equal(isPaid({ payment: { engineResult: "tecPATH_DRY" } }), false)
  })
})
