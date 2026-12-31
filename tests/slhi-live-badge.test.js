import { describe, it, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { SWAP_TOKENS } from "../content/swap.js"
import { clearBridgeCache, fetchWalletVerification, tokenVerificationBadge } from "../src/lib/kyc-gate.js"
import { verifiedBadge, verifiedWallet } from "../src/lib/wallet-links.js"

const slhi = SWAP_TOKENS.find((t) => t.id === "slhi")
const mccoy = SWAP_TOKENS.find((t) => t.id === "mccoy")
const creator = "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7"
const issuer = "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4"
const answer = (verified, status) => async () => ({ ok: true, json: async () => ({ verified, status }) })
const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8")

describe("SLHI live creator badge", () => {
  beforeEach(() => clearBridgeCache())

  it("uses the same creator wallet as McCoyCoin and starts pending", async () => {
    assert.equal(slhi.issuer, issuer)
    assert.equal(slhi.creatorWallet, creator)
    assert.equal(slhi.creatorWallet, mccoy.creatorWallet)
    assert.equal(tokenVerificationBadge(slhi).label, "KYB Verification Required / Pending")
    assert.equal(verifiedBadge(issuer), null)
    await fetchWalletVerification(creator, { fetchImpl: answer(false, "unverified") })
    assert.equal(tokenVerificationBadge(slhi).key, "kyb-pending")
  })

  it("replaces pending with green Creator KYC Verified from the creator's existing KYC", async () => {
    const requests = []
    await fetchWalletVerification(creator, { fetchImpl: async (url) => {
      requests.push(url)
      return { ok: true, json: async () => ({ verified: true, status: "kyc-verified" }) }
    } })
    assert.equal(requests.length, 1)
    for (const token of [slhi, mccoy]) {
      const badge = tokenVerificationBadge(token)
      assert.equal(badge.label, "Creator KYC Verified")
      assert.equal(badge.tone, "green")
      assert.equal(verifiedBadge(token.issuer).short, "Creator KYC ✓")
    }
    assert.equal(verifiedWallet(issuer), null)
    assert.equal(tokenVerificationBadge({ ...slhi, id: "custom" }).key, "community-unverified")
    assert.equal(tokenVerificationBadge({ ...slhi, id: "copied", creatorWallet: undefined }).key, "kyb-pending")
  })

  it("does not use another holder's verification and stays pending if the bridge fails", async () => {
    await fetchWalletVerification("rnn1WwNS3Z8HAzhUrBLJvHZHovzRiNLHyr", { fetchImpl: answer(true, "kyc-verified") })
    await fetchWalletVerification(creator, { fetchImpl: async () => { throw new Error("offline") } })
    assert.equal(tokenVerificationBadge(slhi).key, "kyb-pending")
    assert.equal(verifiedBadge(issuer), null)
  })

  it("shows KYB Verified only for KYB", async () => {
    await fetchWalletVerification(creator, { fetchImpl: answer(true, "kyb-verified") })
    assert.equal(tokenVerificationBadge(slhi).key, "kyb-verified")
    assert.equal(verifiedBadge(issuer).status, "kyb-verified")
  })

  it("renders live badges in Wallet holdings, trust line sections, and Swap info and lists", () => {
    const wallet = read("src/pages/wallet.js")
    const swap = read("src/pages/swap.js")
    assert.match(wallet, /verifiedBadgeEl\(token\.issuer, true, token\.currency\)/)
    assert.match(wallet, /verifiedBadgeEl\(line\.issuerAddress, true, line\.currency\)/)
    const trust = wallet.slice(wallet.indexOf('id: "trustline-link-title"'))
    assert.ok(trust.slice(0, trust.indexOf("A trust line lets")).includes("verifiedBadgeEl(token.issuer, true, token.currency)"))
    assert.match(swap, /verificationBadgeRow\(token\)/)
    assert.match(swap, /legendCreatorBadge\(token\)/)
    assert.match(swap, /data-legend-verification/)
  })
})
