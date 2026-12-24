import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import {
  BLACKHOLE_REGULAR_KEY, XRPL_SERVICES_URL, blackholeComplete, disableMasterUnlocked, isLockStep, lockStepState,
} from "../src/lib/blackhole.js"

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8")
const setup = read("../src/pages/setup.js")
const swap = read("../src/pages/swap.js")
const sign = read("../src/lib/sign.js")

const none = { regularKey: { ok: false }, disableMaster: { ok: false, disabled: false, keyOk: false } }
const keyOnly = { regularKey: { ok: true }, disableMaster: { ok: false, disabled: false, keyOk: true, regularKey: BLACKHOLE_REGULAR_KEY } }
const both = { regularKey: { ok: true }, disableMaster: { ok: true, disabled: true, keyOk: true, regularKey: BLACKHOLE_REGULAR_KEY } }

describe("setup blackhole steps use XRP Tools and verify on the ledger", () => {
  it("uses the official lock address and the xrpl.services home page", () => {
    assert.equal(BLACKHOLE_REGULAR_KEY, "rrrrrrrrrrrrrrrrrrrrBZbvji")
    assert.equal(XRPL_SERVICES_URL, "https://xrpl.services/")
  })

  it("tracks each lock step separately and only completes when both are confirmed", () => {
    assert.equal(isLockStep("regularKey"), true)
    assert.equal(isLockStep("disableMaster"), true)
    assert.equal(isLockStep("supply"), false)
    assert.equal(lockStepState("regularKey", none).done, false)
    assert.equal(lockStepState("regularKey", keyOnly).done, true)
    assert.equal(lockStepState("disableMaster", keyOnly).done, false)
    assert.equal(lockStepState("disableMaster", both).done, true)
    assert.equal(disableMasterUnlocked(none), false)
    assert.equal(disableMasterUnlocked(keyOnly), true)
    assert.equal(blackholeComplete(none), false)
    assert.equal(blackholeComplete(keyOnly), false)
    assert.equal(blackholeComplete(both), true)
    assert.equal(blackholeComplete({}), false)
  })

  it("renders the lock steps without a Xaman sign button", () => {
    assert.match(setup, /if \(isLockStep\(step\.id\)\) return lockStepCard\(step, order, \{ paid, networkOk \}\)/)
    const card = setup.slice(setup.indexOf("function lockStepCard"), setup.indexOf("function blackholeWarning"))
    assert.doesNotMatch(card, /Sign: /)
    assert.doesNotMatch(card, /signStep/)
    assert.match(card, /"Copy lock address"/)
    assert.match(card, /copyText\(BLACKHOLE_REGULAR_KEY/)
    assert.match(card, /target: "_blank"/)
    assert.match(card, /rel: "noopener noreferrer"/)
    assert.match(card, /"Open XRP Tools: Set Regular Key"/)
    assert.match(card, /"Open XRP Tools: Account Set"/)
    assert.match(card, /"Sign in with Xaman"/)
    assert.match(card, /"Disable Master Key"/)
    assert.match(card, /xrpl\.services/)
    assert.match(card, /"Issuer permanently blackholed"/)
    assert.match(card, /Finish Set Regular Key first/)
  })

  it("keeps the BLACKHOLE confirmation and the fee and network checks", () => {
    assert.match(setup, /lockWordMatches\(lockWord\)/)
    assert.match(setup, /else if \(!armed\(\)\) reason = "Tick the box and type BLACKHOLE/)
    const card = setup.slice(setup.indexOf("function lockStepCard"), setup.indexOf("function blackholeWarning"))
    assert.match(card, /if \(!paid\) reason/)
    assert.match(card, /\(!isMaster \|\| keyReady\)/)
  })

  it("offers Verify on Ledger and re-checks when the customer comes back", () => {
    assert.match(setup, /"Verify on Ledger"/)
    assert.match(setup, /async function verifyOnLedger\(\)/)
    assert.match(setup, /visibilitychange/)
    assert.match(setup, /function catchUp\(\)/)
  })

  it("keeps Xaman signing for the ordinary steps", () => {
    assert.match(setup, /Sign: .{0,2}step\.title/)
    assert.match(setup, /await requestSignature\(/)
  })
})

describe("swap wallet disconnect", () => {
  it("shows a Disconnect / Switch Wallet button when a wallet is connected", () => {
    assert.match(swap, /id: "wallet-disconnect"/)
    assert.match(swap, /"Disconnect \/ Switch Wallet"/)
    assert.match(swap, /onClick: disconnectWallet/)
  })

  it("ends the Xaman session and clears wallet-specific state", () => {
    const fn = swap.slice(swap.indexOf("async function disconnectWallet"), swap.indexOf("async function restoreWallet"))
    assert.match(fn, /disconnectProvider\(\)/)
    assert.match(fn, /clearPending\(\)/)
    for (const line of ["state.wallet = null", "state.balances = null", "state.trust = {}", "state.sign = null", "pool.lines = null", "pool.lpBalance = null", "render()"]) {
      assert.ok(fn.includes(line), line)
    }
  })

  it("logs out of Xaman even when the swap page never saved the wallet", () => {
    const fn = sign.slice(sign.indexOf("export async function disconnectProvider"), sign.indexOf("export async function requestSignature"))
    assert.match(fn, /clearWallet\(\)/)
    assert.match(fn, /await disconnectXaman\(\)/)
    assert.doesNotMatch(fn, /if \(session\?\.provider === "xaman"\)/)
  })

  it("ignores balance reads that finish after disconnect or a wallet switch", () => {
    assert.match(swap, /if \(!state\.wallet\?\.account \|\| info\?\.account_data\?\.Account && info\.account_data\.Account !== state\.wallet\.account\) return/)
    assert.match(swap, /if \(state\.wallet\?\.account !== account\) return/)
  })

  it("keeps swap.html and verify.html publicly indexable", () => {
    for (const page of ["swap.html", "verify.html"]) {
      assert.doesNotMatch(read("../" + page), /noindex/)
    }
  })
})
