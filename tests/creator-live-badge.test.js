import { describe, it, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { SWAP_TOKENS } from "../content/swap.js"
import { clearBridgeCache, fetchWalletVerification, tokenVerificationBadge } from "../src/lib/kyc-gate.js"
import { verifiedBadge, verifiedWallet } from "../src/lib/wallet-links.js"

const mccoy = SWAP_TOKENS.find((t) => t.id === "mccoy")
const creator = "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7"
const answer = (verified, status) => async () => ({ ok: true, json: async () => ({ verified, status }) })

describe("McCoyCoin live creator badge", () => {
  beforeEach(() => clearBridgeCache())

  it("is tied to the wallet that created the current McCoyCoin issuer", () => {
    assert.equal(mccoy.creatorWallet, creator)
    assert.equal(tokenVerificationBadge(mccoy).key, "kyb-pending")
    assert.equal(verifiedBadge(mccoy.issuer), null)
  })

  it("shows Creator KYC Verified after the creator passes KYC, not for other holders", async () => {
    await fetchWalletVerification("rnn1WwNS3Z8HAzhUrBLJvHZHovzRiNLHyr", { fetchImpl: answer(true, "kyc-verified") })
    assert.equal(verifiedBadge(mccoy.issuer), null)

    await fetchWalletVerification(creator, { fetchImpl: answer(false, "unverified") })
    assert.equal(tokenVerificationBadge(mccoy).key, "kyb-pending")

    await fetchWalletVerification(creator, { fetchImpl: answer(true, "kyc-verified"), force: true })
    const badge = tokenVerificationBadge(mccoy)
    assert.equal(badge.label, "Creator KYC Verified")
    assert.equal(badge.tone, "green")
    assert.equal(verifiedBadge(mccoy.issuer).short, "Creator KYC ✓")
    assert.equal(verifiedBadge(creator).label, "KYC Verified ✓")
    assert.equal(verifiedBadge("rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3"), null)
    assert.equal(tokenVerificationBadge({ id: "unlinked", issuer: "rKXERPbHvHqPj7cZcvGup6o8gq9S5rq2RT", verification: "kyb-pending" }).key, "kyb-pending")
    assert.equal(tokenVerificationBadge({ ...mccoy, id: "custom" }).key, "community-unverified")
  })

  it("does not verify the issuer account itself", async () => {
    await fetchWalletVerification(creator, { fetchImpl: answer(true, "kyc-verified") })
    assert.equal(verifiedWallet(mccoy.issuer), null)
  })

  it("leaves the badge pending when the bridge is unavailable", async () => {
    await fetchWalletVerification(creator, { fetchImpl: async () => { throw new Error("offline") } })
    assert.equal(tokenVerificationBadge(mccoy).key, "kyb-pending")
    assert.equal(verifiedBadge(mccoy.issuer), null)
  })

  it("shows KYB only when the creator has KYB", async () => {
    await fetchWalletVerification(creator, { fetchImpl: answer(true, "kyb-verified") })
    assert.equal(tokenVerificationBadge(mccoy).key, "kyb-verified")
    assert.equal(verifiedBadge(mccoy.issuer).status, "kyb-verified")
  })
})
