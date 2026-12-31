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

  // Didit hosted verification links (UniLinks) for the Live workflows in "West Star Launch labs".
  // UniLink format: https://verify.didit.me/u/ + base64url of the 16 raw bytes of the workflow UUID.
  // Leave "" to show the "Didit Verification Link Ready to Connect" preview state.
  kycVerificationUrl: "https://verify.didit.me/u/XPhKlfxsQlm2PAHJMGoLSw", // KYC + AML (Individual), workflow 5cf84a95-fc6c-4259-b63c-01c9306a0b4b
  kybVerificationUrl: "https://verify.didit.me/u/DdeSmTYNTmOxMhPtDEASrg", // Company onboarding (KYB, Small Business), workflow 0dd79299-360d-4e63-b132-13ed0c4012ae

  // Query parameter that carries the wallet as the vendor reference on the Didit link.
  diditVendorParam: "vendor_data",
  // Didit rejects ?vendor_data= on a UniLink unless the workflow setting
  // "Allow creating sessions with vendor_data without API key" is turned on (checked Dec 23, 2026: off).
  // Keep false until that setting is enabled, or the Start buttons would open a rejected link.
  attachVendorData: false,

  // Live Didit verification bridge (Cloudflare Worker, free tier). Creates Didit sessions tagged
  // with the visitor's wallet (POST /api/session) and reports live verification status
  // (GET /api/status?wallet=...). Public URL only: no API key or secret belongs here.
  // If the bridge is unreachable, the site falls back to the Didit UniLinks above and VERIFIED_WALLETS below.
  bridgeApiUrl: "https://weststar-kyc-bridge.aquarianstar2018.workers.dev",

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
  { address: "christopherw", chain: "xpr", status: "platform-admin", label: "West Star Launch owner XPR Network account" },
]

/** Owner accounts on XPR Network, pre-approved for the KYC / KYB gate. */
export const ownerXprAccounts = ["christopherw"]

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
  "official-stablecoin": { label: "Official Stablecoin", tone: "blue", note: "Official regulated XRPL stablecoin from its verified issuer." },
  "native": { label: "Native Asset", tone: "blue", note: "Native coin of the XRP Ledger." },
  "kyb-verified": { label: "KYB Verified", tone: "green", note: "The business passed KYB and the ownership checks." },
  "creator-kyc-verified": { label: "Creator KYC Verified", tone: "green", note: "The token creator passed individual Didit KYC through the Gates of Lera." },
  "creator-platform-owner": { label: "Creator Verified · Platform Owner", tone: "green", note: "The token creator is a verified West Star Launch platform-owner wallet. This badge does not indicate an individual Didit KYC approval." },
  "kyb-pending": { label: "KYB Verification Required / Pending", tone: "amber", note: "This business has not completed KYB verification yet." },
  "community-unverified": { label: "Not Verified", tone: "muted", note: "This token has not been verified. Check the issuer before you trade." },
}
