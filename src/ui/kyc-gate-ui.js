// KYC / KYB gate banner for the Order, XRPL setup and Liquidity pages.
// Visitors can read everything on the page. When a connected wallet has not passed verification,
// the banner says so and links to verify.html ("Pass Through the Gates of Lera").
import { el } from "./dom.js"
import { KYC_CONFIG } from "../../content/kyc.js"
import { checkWalletVerification, gateAllows, verifyPageUrl } from "../lib/kyc-gate.js"

const ACTIONS = {
  order: "paying for an order",
  setup: "signing token setup steps",
  liquidity: "signing pool transactions",
}

export function kycGateBanner(account, page) {
  if (!KYC_CONFIG.requireKycGate) return null
  const action = ACTIONS[page] || "using platform actions"
  if (!account) {
    return el("div", { class: "kyc-gate", id: "kyc-gate", role: "status", dataset: { gate: "none" } }, [
      el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
      el("p", {}, [el("strong", {}, "KYC / KYB verification is required before " + action + ". "), "Connect your wallet to check its status, or verify it first."]),
      el("a", { class: "kyc-gate-link", href: verifyPageUrl("") }, "Pass Through the Gates of Lera →"),
    ])
  }
  const gate = gateAllows(account)
  if (gate.allowed) {
    const check = checkWalletVerification(account)
    return el("div", { class: "kyc-gate verified", id: "kyc-gate", role: "status", dataset: { gate: "verified" } }, [
      el("span", { class: "kyc-gate-icon", ariaHidden: true }, "✓"),
      el("p", {}, [el("strong", {}, check.statusLabel + ". "), "This wallet is cleared for " + action + "."]),
      el("a", { class: "kyc-gate-link", href: verifyPageUrl(account) }, "Verification details →"),
    ])
  }
  return el("div", { class: "kyc-gate blocked", id: "kyc-gate", role: "status", dataset: { gate: "blocked" } }, [
    el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
    el("p", {}, [el("strong", {}, "KYC / KYB verification required. "), "This wallet is not verified yet, so " + action + " is locked until verification is complete."]),
    el("a", { class: "kyc-gate-link", href: verifyPageUrl(account) }, "Pass Through the Gates of Lera →"),
  ])
}

/** Button that replaces a locked action for an unverified wallet. */
export function kycGateAction(account, label) {
  return el("div", { class: "kyc-gate-action" }, [
    el("a", { class: "btn primary wide kyc-verify-btn", href: verifyPageUrl(account || "") }, "Verify wallet (KYC / KYB) to " + label),
    el("p", { class: "hint center" }, "This wallet has not passed KYC or KYB yet. Verify it at the Gates of Lera to unlock this step."),
  ])
}

/** True when a connected wallet must verify before it can act. */
export function kycBlocks(account) {
  return Boolean(account) && !gateAllows(account).allowed
}
