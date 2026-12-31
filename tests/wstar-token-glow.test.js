import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { WSTAR, SWAP_TOKENS } from "../content/swap.js"
import { clearBridgeCache, fetchWalletVerification, tokenVerificationBadge, gateAllows } from "../src/lib/kyc-gate.js"
import { verifiedBadge, wstarTokenBadge } from "../src/lib/wallet-links.js"
import { TOKEN_GLOW_COLORS, TOKEN_GLOW_LOGOS, knownGlowToken, tokenFromLogo, tokenFromTrustline } from "../src/lib/token-glow.js"
import { LOCAL_XPR_LOGOS } from "../src/lib/wallet-xpr.js"

const creator = "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W"
const response = (data) => async () => new Response(JSON.stringify({ wallet: creator, chain: "xrpl", verified: true, ...data }))

test("WSTAR shows platform owner until its funding wallet has an actual Didit KYC approval", async () => {
  clearBridgeCache()
  assert.equal(WSTAR.creatorWallet, creator)
  const owner = () => {
    assert.equal(tokenVerificationBadge(WSTAR).label, "Creator Verified · Platform Owner")
    assert.equal(tokenVerificationBadge(WSTAR).tone, "green")
    assert.equal(wstarTokenBadge(WSTAR.issuer).status, "creator-platform-owner")
  }
  owner()
  const load = (data) => fetchWalletVerification(creator, { force: true, fetchImpl: response({ status: "platform-admin", ...data }) })

  await load({ verifiedAt: null, kycVerified: false, kycVerifiedAt: null })
  owner()
  await load({ verifiedAt: "2026-12-31T18:00:00Z" })
  owner()
  await load({ diditStatus: "kyb-verified", diditVerifiedAt: "2026-12-31T18:00:00Z", kycVerified: false, kycVerifiedAt: null })
  owner()
  await load({ kycVerified: true, kycVerifiedAt: null })
  owner()
  await load({ wallet: "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7", kycVerified: true, kycVerifiedAt: "2026-12-31T18:00:00Z" })
  owner()

  await load({ diditStatus: "kyc-verified", kycVerified: true, kycVerifiedAt: "2026-12-31T18:00:00Z" })
  assert.equal(tokenVerificationBadge(WSTAR).label, "Creator KYC Verified")
  assert.equal(wstarTokenBadge(WSTAR.issuer).label, "Creator KYC Verified ✓")
  assert.equal(verifiedBadge(WSTAR.issuer).status, "platform-admin")
  assert.equal(gateAllows(creator).allowed, true)

  await load({ kycVerified: false, kycVerifiedAt: null })
  owner()
  clearBridgeCache()
  assert.equal(wstarTokenBadge("rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7"), null)
})

test("shared glow colors match existing Swap outlines and cover XPR logos", () => {
  for (const token of SWAP_TOKENS) {
    assert.equal(TOKEN_GLOW_COLORS[token.symbol.toUpperCase()], token.accent)
    assert.equal(knownGlowToken(token.id), token.symbol.toUpperCase())
    assert.equal(tokenFromLogo("./" + token.logo), token.symbol.toUpperCase())
    if (token.issuer) assert.equal(tokenFromTrustline(token.currency + ":" + token.issuer), token.symbol.toUpperCase())
  }
  assert.equal(TOKEN_GLOW_COLORS.WSTAR, "#ffffff")
  for (const [key, logo] of Object.entries(LOCAL_XPR_LOGOS)) {
    const symbol = key.split(":")[1]
    assert.match(TOKEN_GLOW_COLORS[symbol], /^#[0-9a-f]{6}$/i)
    assert.ok(TOKEN_GLOW_LOGOS[symbol])
    assert.ok(tokenFromLogo(logo))
  }
  assert.equal(tokenFromLogo("https://example.com/logos/xrp.svg"), "")
  const css = readFileSync(new URL("../src/styles/token-glow.css", import.meta.url), "utf8")
  assert.match(css, /prefers-reduced-motion: reduce/)
  assert.match(css, /site-token-pulse 3.2s/)
})
