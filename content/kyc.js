/**
 * KYC / KYB verification settings and the verified-wallets registry.
 * Used only by the unlisted preview pages (swap.html and verify.html).
 *
 * NEVER put a Didit API key or webhook secret here. Only the public hosted
 * verification links (UniLinks, https://verify.didit.me/u/...) belong here.
 */
import { siteConfig } from "../site.config.js"

export const KYC_CONFIG = {
  // Enforcement toggle for platform actions (Swap, Create Pool, Add Liquidity, Withdraw, Token Creation).
  // true  = only wallets in VERIFIED_WALLETS may use those actions.
  // false = the gate is off and every wallet may use them.
  requireKycGate: true,

  // Paste the Didit hosted verification links here once the Didit account and workflows exist.
  // Leave "" to show the "Didit Verification Link Ready to Connect" preview state.
  kycVerificationUrl: "", // Individual (KYC) workflow link
  kybVerificationUrl: "", // Small Business (KYB + owner KYC) workflow link

  // Query parameter that carries the wallet as the vendor reference on the Didit link.
  diditVendorParam: "vendor_data",

  // Page the preview links point back to.
  swapPage: "./swap.html",
  verifyPage: "./verify.html",
}

/**
 * Verified wallets. status is one of:
 *   "platform-admin"  West Star Launch operational wallet (pre-approved)
 *   "kyc-verified"    individual passed Didit KYC
 *   "kyb-verified"    business passed Didit KYB + owner KYC and the ownership proofs
 * Add a wallet only after its Didit result has been checked.
 */
export const VERIFIED_WALLETS = [
  { address: siteConfig.feeAddress, chain: "xrpl", status: "platform-admin", label: "West Star Launch fee wallet" },
  { address: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw", chain: "xrpl", status: "platform-admin", label: "WSTAR issuer" },
  { address: "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN", chain: "xrpl", status: "platform-admin", label: "West Star Launch operational wallet" },
  { address: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W", chain: "xrpl", status: "platform-admin", label: "RCH holder wallet" },
]

/** Status labels shown for verified wallets. */
export const VERIFIED_STATUS_LABELS = {
  "platform-admin": "Platform Admin / Verified",
  "kyc-verified": "KYC Verified",
  "kyb-verified": "KYB Verified",
}

/**
 * Token Info badge labels. A token's "verification" field in content/swap.js picks one.
 * Keep these truthful: no business is labelled KYB Verified until it has passed Didit KYB.
 */
export const TOKEN_VERIFICATION_BADGES = {
  "platform-verified": { label: "West Star Platform", tone: "gold", note: "Issued by West Star Launch." },
  "verified-issuer": { label: "Verified Issuer", tone: "blue", note: "Established issuer with a published issuer domain." },
  "native": { label: "Native Asset", tone: "blue", note: "Native coin of the XRP Ledger." },
  "kyb-verified": { label: "KYB Verified", tone: "green", note: "The business passed KYB and the ownership checks." },
  "kyb-pending": { label: "KYB Verification Required / Pending", tone: "amber", note: "This business has not completed KYB verification yet." },
  "community-unverified": { label: "Not Verified", tone: "muted", note: "This token has not been verified. Check the issuer before you trade." },
}
