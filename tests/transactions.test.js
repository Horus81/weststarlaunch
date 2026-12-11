import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  AMMDepositFlags,
  AMMWithdrawFlags,
  AccountSetAsfFlags,
  Wallet,
  isValidClassicAddress,
  xrpToDrops as officialDrops,
} from "xrpl"
import { AccountRootFlags } from "xrpl/dist/npm/models/ledger/AccountRoot.js"
import { hexToText } from "../src/lib/hex.js"
import { normalizeIssuedValue, xrpToDrops } from "../src/lib/amount.js"
import { createOrderId } from "../src/lib/order.js"
import { classifyAddressInput } from "../src/lib/address.js"
import { setupSteps } from "../src/lib/steps.js"
import { buildLedgerToml } from "../src/lib/toml.js"
import {
  ASF_ALLOW_TRUST_LINE_CLAWBACK,
  ASF_ALLOW_TRUST_LINE_LOCKING,
  ASF_DEFAULT_RIPPLE,
  ASF_DISABLE_MASTER,
  BLACKHOLE_REGULAR_KEY,
  LSF_ALLOW_TRUST_LINE_CLAWBACK,
  LSF_ALLOW_TRUST_LINE_LOCKING,
  LSF_DEFAULT_RIPPLE,
  LSF_DISABLE_MASTER,
  hasLedgerFlag,
  TF_TWO_ASSET,
  buildAmmCreate,
  buildAmmDeposit,
  buildAmmWithdraw,
  buildAccountFlagSet,
  buildDisableMaster,
  buildFeePayment,
  buildIssuerAccountSet,
  buildSetRegularKey,
  buildSupplyPayment,
  buildTrustSet,
  feeMemo,
  tradingFeeFromPercent,
} from "../src/lib/transactions.js"

const issuer = "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh"
const holder = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe"

describe("transaction builders", () => {
  it("matches the ledger flag numbers used by xrpl.js", () => {
    assert.equal(ASF_DEFAULT_RIPPLE, AccountSetAsfFlags.asfDefaultRipple)
    assert.equal(ASF_DISABLE_MASTER, AccountSetAsfFlags.asfDisableMaster)
    assert.equal(LSF_DEFAULT_RIPPLE, AccountRootFlags.lsfDefaultRipple)
    assert.equal(LSF_DISABLE_MASTER, AccountRootFlags.lsfDisableMaster)
    assert.equal(TF_TWO_ASSET, AMMDepositFlags.tfTwoAsset)
    assert.equal(TF_TWO_ASSET, AMMWithdrawFlags.tfTwoAsset)
    assert.equal(isValidClassicAddress(BLACKHOLE_REGULAR_KEY), true)
  })

  it("sets Default Ripple and an optional domain, and leaves transfer fee and tick size alone", () => {
    const plain = buildIssuerAccountSet({ account: issuer })
    assert.equal(plain.SetFlag, 8)
    assert.equal("Domain" in plain, false)
    assert.equal("TransferRate" in plain, false)
    assert.equal("TickSize" in plain, false)

    const withDomain = buildIssuerAccountSet({ account: issuer, domain: "https://Example.com/docs" })
    assert.equal(withDomain.Domain, "6578616D706C652E636F6D")
    assert.equal("TransferRate" in withDomain, false)
    assert.equal("TickSize" in withDomain, false)
  })

  it("builds the trust line and the full-supply payment", () => {
    const trust = buildTrustSet({ account: holder, issuer, currency: "WGD", supply: "1000" })
    assert.equal(trust.TransactionType, "TrustSet")
    assert.deepEqual(trust.LimitAmount, { currency: "WGD", issuer, value: "1000" })

    const payment = buildSupplyPayment({ issuer, distribution: holder, currency: "WGD", supply: "1000" })
    assert.equal(payment.Account, issuer)
    assert.equal(payment.Destination, holder)
    assert.deepEqual(payment.Amount, { currency: "WGD", issuer, value: "1000" })
  })

  it("builds the fee payment in drops with a public order memo", () => {
    assert.equal(xrpToDrops("1"), officialDrops("1"))
    assert.equal(xrpToDrops("0.1"), officialDrops("0.1"))
    assert.equal(xrpToDrops("25.5"), officialDrops("25.5"))
    const memo = feeMemo("WGD-20261210-ABCD", "testnet")
    const tx = buildFeePayment({
      account: holder,
      destination: issuer,
      drops: xrpToDrops("25"),
      memo,
    })
    assert.equal(tx.Amount, "25000000")
    assert.equal(hexToText(tx.Memos[0].Memo.MemoData), memo)
    assert.equal(hexToText(tx.Memos[0].Memo.MemoType), "order")
    assert.equal(JSON.stringify(tx).includes(memo) === false || tx.Memos[0].Memo.MemoData !== memo, true)
  })

  it("locks the issuer with the blackhole regular key, then disables the master key", () => {
    const regular = buildSetRegularKey({ account: issuer })
    assert.equal(regular.RegularKey, "rrrrrrrrrrrrrrrrrrrrBZbvji")
    const master = buildDisableMaster({ account: issuer })
    assert.equal(master.SetFlag, 4)
    assert.equal("Domain" in master, false)
  })

  it("converts a 0 to 1 percent trading fee into ledger units", () => {
    assert.equal(tradingFeeFromPercent(0), 0)
    assert.equal(tradingFeeFromPercent("0.5"), 500)
    assert.equal(tradingFeeFromPercent(1), 1000)
    assert.equal(tradingFeeFromPercent(0.001), 1)
    assert.throws(() => tradingFeeFromPercent(1.001))
    assert.throws(() => tradingFeeFromPercent(-0.1))
  })

  it("builds the AMM create, deposit, and withdraw transactions", () => {
    const create = buildAmmCreate({
      account: holder,
      currency: "WGD",
      issuer,
      tokenValue: "100",
      xrpDrops: "10000000",
      tradingFee: 500,
    })
    assert.equal(create.TransactionType, "AMMCreate")
    assert.equal(create.Amount2, "10000000")
    assert.equal(create.TradingFee, 500)

    const deposit = buildAmmDeposit({
      account: holder,
      currency: "WGD",
      issuer,
      tokenValue: "50",
      xrpDrops: "5000000",
    })
    assert.equal(deposit.Flags, TF_TWO_ASSET)
    assert.deepEqual(deposit.Asset2, { currency: "XRP" })

    const withdraw = buildAmmWithdraw({
      account: holder,
      currency: "WGD",
      issuer,
      tokenValue: "20",
      xrpDrops: "2000000",
    })
    assert.equal(withdraw.TransactionType, "AMMWithdraw")
    assert.equal(withdraw.Flags, AMMWithdrawFlags.tfTwoAsset)
  })

  it("orders the setup signatures, and adds the lock only when asked", () => {
    const order = {
      issuer,
      distribution: holder,
      currencyCode: "WGD",
      supply: "1000",
      domain: "example.com",
      blackhole: false,
      tokenName: "Sample",
    }
    const open = setupSteps(order, "West Graphics Digital")
    assert.deepEqual(open.map((step) => step.id), ["accountset", "trustset", "supply"])
    assert.equal(open[0].transaction.SetFlag, ASF_DEFAULT_RIPPLE)
    assert.equal(open[1].transaction.Account, holder)
    assert.equal(open[2].transaction.Destination, holder)

    const locked = setupSteps({ ...order, blackhole: true }, "West Graphics Digital")
    assert.deepEqual(locked.map((step) => step.id), ["accountset", "trustset", "supply", "regularKey", "disableMaster"])
    assert.equal(locked[3].transaction.RegularKey, BLACKHOLE_REGULAR_KEY)
    assert.equal(locked[4].transaction.SetFlag, ASF_DISABLE_MASTER)

    const opted = setupSteps({ ...order, clawback: true, trustLineLocking: true }, "West Graphics Digital")
    assert.deepEqual(opted.map((step) => step.id), ["clawback", "accountset", "locking", "trustset", "supply"])
    assert.equal(opted[0].transaction.SetFlag, ASF_ALLOW_TRUST_LINE_CLAWBACK)
    assert.equal(opted[0].transaction.SetFlag, AccountSetAsfFlags.asfAllowTrustLineClawback)
    assert.equal(opted[2].transaction.SetFlag, ASF_ALLOW_TRUST_LINE_LOCKING)
    assert.equal(opted[2].transaction.SetFlag, AccountSetAsfFlags.asfAllowTrustLineLocking)
    assert.equal(opted[1].transaction.SetFlag, ASF_DEFAULT_RIPPLE)
    assert.equal("ClearFlag" in opted[0].transaction, false)
    assert.equal(opted[0].transaction.Account, issuer)
  })

  it("reads the clawback and trust-line-locking ledger flags without a 32-bit overflow", () => {
    assert.equal(LSF_ALLOW_TRUST_LINE_CLAWBACK, AccountRootFlags.lsfAllowTrustLineClawback)
    assert.equal(LSF_ALLOW_TRUST_LINE_LOCKING, AccountRootFlags.lsfAllowTrustLineLocking)
    assert.equal(hasLedgerFlag(AccountRootFlags.lsfAllowTrustLineClawback, LSF_ALLOW_TRUST_LINE_CLAWBACK), true)
    assert.equal(hasLedgerFlag(AccountRootFlags.lsfAllowTrustLineLocking, LSF_ALLOW_TRUST_LINE_LOCKING), true)
    assert.equal(hasLedgerFlag(0, LSF_ALLOW_TRUST_LINE_CLAWBACK), false)
    const tx = buildAccountFlagSet({ account: issuer, flag: ASF_ALLOW_TRUST_LINE_CLAWBACK })
    assert.equal(tx.TransactionType, "AccountSet")
    assert.equal(Object.keys(tx).filter((key) => key === "SetFlag").length, 1)
  })

  it("does not put signing material in any built transaction", () => {
    const blobs = [
      buildIssuerAccountSet({ account: issuer, domain: "example.com" }),
      buildTrustSet({ account: holder, issuer, currency: "WGD", supply: "1" }),
      buildSupplyPayment({ issuer, distribution: holder, currency: "WGD", supply: "1" }),
      buildFeePayment({ account: holder, destination: issuer, drops: "1", memo: "WGD-1-testnet" }),
      buildSetRegularKey({ account: issuer }),
      buildDisableMaster({ account: issuer }),
      buildAmmCreate({ account: holder, currency: "WGD", issuer, tokenValue: "1", xrpDrops: "1", tradingFee: 0 }),
    ]
    for (const tx of blobs) {
      const text = JSON.stringify(tx)
      assert.equal(text.includes("Seed"), false)
      assert.equal(text.includes("PrivateKey"), false)
      assert.equal(text.includes("SigningPubKey"), false)
    }
  })
})

describe("amounts and orders", () => {
  it("normalizes supply and rejects bad numbers", () => {
    assert.equal(normalizeIssuedValue("0001.2300"), "1.23")
    assert.equal(normalizeIssuedValue("1000"), "1000")
    assert.throws(() => normalizeIssuedValue("0"))
    assert.throws(() => normalizeIssuedValue("1e6"))
    assert.throws(() => normalizeIssuedValue("12345678901234567"))
  })

  it("builds a stable order id", () => {
    const id = createOrderId(new Date("2026-12-10T12:00:00Z"), () => "ABCD")
    assert.equal(id, "WGD-20261210-ABCD")
  })
})

describe("address entry", () => {
  it("accepts a classic address and rejects a seed without returning it", () => {
    const wallet = Wallet.generate()
    assert.equal(classifyAddressInput(wallet.address).address, wallet.address)
    const rejected = classifyAddressInput(wallet.seed)
    assert.equal(rejected.rejectedSecret, true)
    assert.equal(rejected.address, undefined)
    assert.equal(JSON.stringify(rejected).includes(wallet.seed), false)
    assert.equal(classifyAddressInput(BLACKHOLE_REGULAR_KEY).blackhole, true)
  })
})

describe("toml", () => {
  it("drafts a publishable snippet for the order's network and code", () => {
    const toml = buildLedgerToml({
      domain: "example.com",
      issuer,
      distribution: holder,
      currencyCode: "5745535400000000000000000000000000000000",
      ticker: "WEST",
      tokenName: "West",
      networkId: "testnet",
      modified: "2026-12-10T00:00:00.000Z",
      logoUrl: "https://example.com/logo.png",
    })
    assert.match(toml, /https:\/\/example\.com\/\.well-known\/xrp-ledger\.toml/)
    assert.match(toml, /code = "5745535400000000000000000000000000000000"/)
    assert.match(toml, /network = "testnet"/)
    assert.match(toml, /Human-readable ticker: WEST/)
    assert.match(toml, /Access-Control-Allow-Origin/)
  })
})
