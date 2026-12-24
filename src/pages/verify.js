// Verification Gate page (unlisted private preview). KYC for individuals, KYB + owner KYC for small businesses.
// No ID, passport, SSN or EIN is ever collected here: documents are checked on Didit's hosted page.
import "../styles/verify.css"
import { siteConfig } from "../../site.config.js"
import { KYC_CONFIG } from "../../content/kyc.js"
import { el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { buildDiditUrl, checkWalletVerification, parseWalletInput } from "../lib/kyc-gate.js"

const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement("meta"))
robots.setAttribute("name", "robots")
robots.setAttribute("content", "noindex, nofollow")

const main = mountPage("verify")
setPageMeta({
  title: "Verification Gate (Private Preview) · " + siteConfig.siteName,
  description: "Private preview of the West Star Launch KYC and KYB verification gate. Not publicly listed.",
})

const params = new URLSearchParams(location.search)
const initialWallet = (params.get("wallet") || "").trim()
const state = {
  type: params.get("type") === "kyb" ? "kyb" : "kyc",
  wallet: initialWallet,
  checked: initialWallet ? checkWalletVerification(initialWallet) : null,
  proofs: { toml: false, email: false, social: false },
}

const isBiz = () => state.type === "kyb"

function hero() {
  return el("section", { class: "lera-hero", id: "lera-hero" }, [
    el("img", {
      class: "lera-hero-img",
      src: "./hero/lera-gates.webp",
      alt: "The Gates of Lera: ornate golden gates opening into starlight among luminous clouds in a midnight-navy sky",
      width: "1280",
      height: "720",
      decoding: "async",
      fetchpriority: "high",
    }),
    el("div", { class: "lera-hero-shade", ariaHidden: true }),
    el("div", { class: "lera-hero-copy" }, [
      el("p", { class: "lera-eyebrow" }, "WEST STAR LAUNCH · VERIFICATION GATE"),
      el("h1", {}, "Pass Through the Gates of Lera"),
      el("p", { class: "lera-sub" }, "Complete your KYC or KYB verification to launch tokens, create pools, and enter the West Star Launch platform."),
    ]),
  ])
}

function previewPill() {
  return el("div", { class: "preview-row verify-preview-row" }, [
    el("span", { class: "preview-pill" }, [el("span", { class: "preview-dot", ariaHidden: true }), "Private Preview — Unlisted"]),
    el("a", { class: "verify-back", href: KYC_CONFIG.swapPage }, "← Back to Swap preview"),
  ])
}

function typeToggle() {
  const tab = (id, label, sub) => el("button", {
    type: "button",
    class: "type-tab" + (state.type === id ? " active" : ""),
    role: "tab",
    ariaSelected: state.type === id ? "true" : "false",
    id: "type-" + id,
    onClick: () => { state.type = id; render() },
  }, [el("span", { class: "type-tab-label" }, label), el("span", { class: "type-tab-sub" }, sub)])
  return el("div", { class: "type-toggle", role: "tablist", ariaLabel: "Account type" }, [
    tab("kyc", "Individual (KYC)", "Personal wallet"),
    tab("kyb", "Small Business (KYB)", "Business + owner"),
  ])
}

function typeSummary() {
  return el("p", { class: "type-summary" }, isBiz()
    ? "Small Business (KYB + Owner KYC): a US business registry and ownership check plus the owner's ID check through Didit, bound to the business wallet, the company domain (xrp-ledger.toml) and official social proof."
    : "Individual (KYC): a government ID and selfie liveness check through Didit, bound to your XRPL or XPR wallet.")
}

function privacyNote() {
  return el("div", { class: "privacy-note" }, [
    el("span", { class: "privacy-icon", ariaHidden: true }, "🔒"),
    el("p", {}, [
      el("strong", {}, "Zero sensitive documents on weststarlaunch.com. "),
      "All ID and business documents are verified directly on Didit's encrypted hosted page. West Star Launch never sees or stores your ID, passport, SSN or business registration documents, and this page never asks for them.",
    ]),
  ])
}

function stepHead(n, title) {
  return el("div", { class: "step-head" }, [el("span", { class: "step-num", ariaHidden: true }, String(n)), el("h2", {}, title)])
}

function walletResult() {
  const c = state.checked
  if (!c) return null
  if (!c.ok) return el("div", { class: "wallet-result bad", role: "alert" }, [el("p", {}, c.error)])
  const shown = c.chain === "xpr" ? "@" + c.wallet : c.wallet
  if (c.verified) {
    return el("div", { class: "wallet-result ok", role: "status" }, [
      el("p", {}, [el("strong", {}, "✓ " + c.statusLabel), " · ", el("span", { class: "mono" }, shown)]),
      el("p", { class: "hint" }, (c.label ? c.label + ". " : "") + "This wallet can use West Star Launch."),
    ])
  }
  return el("div", { class: "wallet-result wait", role: "status" }, [
    el("p", {}, [el("strong", {}, "Not verified yet"), " · ", el("span", { class: "mono" }, shown)]),
    el("p", { class: "hint" }, "Continue to Step 2 to start " + (isBiz() ? "KYB" : "KYC") + " verification for this " + (c.chain === "xpr" ? "XPR account" : "XRPL wallet") + "."),
  ])
}

function stepWallet() {
  const input = el("input", {
    type: "text", id: "verify-wallet", class: "verify-input", value: state.wallet,
    placeholder: "r... XRPL address or @XPR account", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
    onInput: (event) => { state.wallet = event.currentTarget.value; state.checked = null; paintResult(); paintDidit() },
    onKeydown: (event) => { if (event.key === "Enter") { event.preventDefault(); checkNow() } },
  })
  const checkNow = () => {
    state.checked = parseWalletInput(state.wallet).empty ? { ok: false, error: "Enter your XRPL address or XPR account." } : checkWalletVerification(state.wallet)
    paintResult()
    paintDidit()
  }
  return el("section", { class: "card verify-step", id: "step-wallet" }, [
    stepHead(1, "Bind Your Wallet"),
    el("p", { class: "hint" }, "Enter the " + (isBiz() ? "business " : "") + "wallet that will use West Star Launch. Your verification is tied to this wallet."),
    el("div", { class: "wallet-row" }, [
      el("label", { class: "sr-only", for: "verify-wallet" }, "Wallet address or XPR account"),
      input,
      el("button", { type: "button", class: "btn primary verify-check", onClick: checkNow }, "Check wallet"),
    ]),
    el("div", { id: "wallet-result-host" }, walletResult()),
    el("p", { class: "hint" }, "Using the Swap preview? Connect Xaman there and the gate links here with your wallet already filled in."),
  ])
}

function paintResult() {
  const host = document.getElementById("wallet-result-host")
  if (host) fill(host, [walletResult()])
}

function boundWallet() {
  const parsed = parseWalletInput(state.wallet)
  return parsed.ok ? parsed : null
}

function diditBody() {
  const link = buildDiditUrl(state.type, state.wallet)
  const name = isBiz() ? "KYB" : "KYC"
  const wallet = boundWallet()
  const walletText = wallet ? (wallet.chain === "xpr" ? "@" + wallet.wallet : wallet.wallet) : ""
  if (link.ready) {
    return [
      el("p", { class: "hint" }, "Opens Didit's encrypted hosted " + name + " verification page in a new tab." + (KYC_CONFIG.attachVendorData ? (wallet ? " Your wallet is attached as the reference." : " Check your wallet in Step 1 first so it can be attached as the reference.") : " Check your wallet in Step 1 first, and keep that wallet address handy: West Star Launch matches your Didit result to it.")),
      el("a", {
        class: "btn primary wide didit-start", href: link.url, target: "_blank", rel: "noopener noreferrer",
        ariaDisabled: wallet ? null : "true",
      }, "Start " + name + " Verification"),
      wallet ? el("p", { class: "hint mono didit-ref" }, "Reference: " + walletText) : null,
    ]
  }
  return [
    el("div", { class: "didit-preview", role: "status" }, [
      el("span", { class: "didit-preview-pill" }, "Didit Verification Link Ready to Connect"),
      el("p", {}, "This step activates the moment the Didit " + (isBiz() ? "KYB" : "KYC") + " workflow link is pasted into the preview settings (content/kyc.js). Until then no one is sent to Didit."),
      el("ol", { class: "didit-how" }, [
        el("li", {}, "Create the " + (isBiz() ? "KYB + owner KYC" : "KYC (ID + selfie liveness)") + " workflow in the Didit Business Console."),
        el("li", {}, "Copy that workflow's hosted verification link."),
        el("li", {}, ["Paste it as ", el("code", {}, isBiz() ? "kybVerificationUrl" : "kycVerificationUrl"), " in ", el("code", {}, "content/kyc.js"), "."]),
      ]),
    ]),
    el("button", { type: "button", class: "btn wide didit-start preview", disabled: true, ariaDisabled: "true" }, "Start " + name + " Verification · Preview"),
    el("p", { class: "hint center" }, wallet ? ["Wallet to bind once live: ", el("span", { class: "mono" }, walletText)] : "Check your wallet in Step 1 to bind it once live."),
  ]
}

function paintDidit() {
  const host = document.getElementById("didit-host")
  if (host) fill(host, diditBody())
}

function stepDidit() {
  return el("section", { class: "card verify-step", id: "step-didit" }, [
    stepHead(2, isBiz() ? "Launch Didit KYB Check" : "Launch Didit KYC Check"),
    el("div", { id: "didit-host" }, diditBody()),
  ])
}

function stepBusiness() {
  if (!isBiz()) {
    return el("section", { class: "card verify-step muted-step", id: "step-business" }, [
      stepHead(3, "Domain & Social Ownership Check"),
      el("p", { class: "hint" }, "Only for Small Business (KYB) accounts. Individuals finish after the Didit KYC check. "),
      el("button", { type: "button", class: "btn ghost small", onClick: () => { state.type = "kyb"; render() } }, "Switch to Small Business (KYB)"),
    ])
  }
  const wallet = boundWallet()
  const issuer = wallet && wallet.chain === "xrpl" ? wallet.wallet : "your issuer address"
  const proofs = [
    { key: "toml", title: "Issuer ledger Domain + xrp-ledger.toml", text: "The business issuer account sets its on-ledger Domain to the company website, and that site publishes /.well-known/xrp-ledger.toml listing the issuer address. Anyone can check that the token really belongs to that domain." },
    { key: "email", title: "Confirmation from a company-domain email", text: "A confirmation sent from an email address on the same company domain (for example name@yourbusiness.com), not a free webmail address." },
    { key: "social", title: "Verification post from the official social account", text: "A post from the business's official social account mentioning " + issuer + ", proving the account and the issuer belong together." },
  ]
  const done = proofs.filter((p) => state.proofs[p.key]).length
  return el("section", { class: "card verify-step", id: "step-business" }, [
    stepHead(3, "Domain & Social Ownership Check"),
    el("p", { class: "hint" }, "Three anti-spoofing proofs are required before a business gets a KYB Verified listing. They stop impersonators from copying a real business's logo or social media."),
    el("ul", { class: "proof-list" }, proofs.map((p) => el("li", { class: "proof" + (state.proofs[p.key] ? " done" : "") }, [
      el("label", {}, [
        el("input", { type: "checkbox", checked: state.proofs[p.key], onChange: (event) => { state.proofs[p.key] = event.currentTarget.checked; render() } }),
        el("span", { class: "proof-text" }, [el("strong", {}, p.title), el("span", {}, p.text)]),
      ]),
    ]))),
    el("p", { class: "proof-count" }, done + " of 3 proofs marked ready. West Star Launch reviews each proof before the KYB Verified badge is added."),
  ])
}

function whyCard() {
  return el("section", { class: "card why-card", id: "why-verification" }, [
    el("p", { class: "kicker" }, "Why Verification Is Required"),
    el("p", {}, "Passing KYC or KYB is required before creating tokens, opening pools, or using West Star Launch. This protects real small businesses from brand and social-media impersonators who copy their logos or accounts, and it keeps scammers off the platform."),
    el("ul", { class: "why-list" }, [
      el("li", {}, "Individuals verify with KYC: government ID + selfie liveness, through Didit."),
      el("li", {}, "Small businesses verify with KYB + owner KYC, plus domain and social ownership proofs."),
      el("li", {}, "Every verification is bound to the wallet that uses the platform."),
      el("li", {}, "International users are welcome: Didit supports verification in 200+ countries and territories, with automated AML, sanctions, and PEP (politically exposed person) screening."),
    ]),
  ])
}

function render() {
  fill(main, [
    previewPill(),
    hero(),
    el("div", { class: "verify-layout" }, [
      el("div", { class: "verify-main" }, [typeToggle(), typeSummary(), privacyNote(), stepWallet(), stepDidit(), stepBusiness()]),
      el("aside", { class: "verify-aside" }, [whyCard()]),
    ]),
  ])
}

render()
