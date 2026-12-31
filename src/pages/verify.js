// Verification Gate page. KYC for individuals, KYB + owner KYC for small businesses.
// No ID, passport, SSN or EIN is ever collected here: documents are checked on Didit's hosted page.
import "../styles/verify.css"
import { siteConfig } from "../../site.config.js"
import { KYC_CONFIG } from "../../content/kyc.js"
import { el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import {
  bridgeBaseUrl, buildDiditUrl, checkWalletVerification, diditKycVerification, createVerificationSession, fetchWalletVerification, parseWalletInput,
} from "../lib/kyc-gate.js"


const main = mountPage("verify")
setPageMeta({
  title: "Verification Gate · " + siteConfig.siteName,
  description: "West Star Launch KYC and KYB verification gate, powered by Didit.",
})

const params = new URLSearchParams(location.search)
const initialWallet = (params.get("wallet") || "").trim()
// Didit sends people back here with ?wallet=...&status=done (the bridge also passes verificationSessionId when Didit adds it).
const returnedFromDidit = params.get("status") === "done" || Boolean(params.get("verificationSessionId"))
const LAST_VERIFICATION_KEY = "wsl-last-verification"

// The worker returns to verify.html without the verification type; restore it for the same wallet.
function initialType() {
  if (params.get("type") === "kyb") return "kyb"
  if (params.has("type") || !returnedFromDidit || !initialWallet) return "kyc"
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_VERIFICATION_KEY) || "null")
    const parsed = parseWalletInput(initialWallet)
    const sid = params.get("verificationSessionId")
    if (saved && parsed.ok && saved.wallet === walletTextOf(parsed) && Date.now() - saved.at < 7 * 24 * 60 * 60 * 1000
      && (!sid || !saved.sessionId || sid === saved.sessionId) && saved.type === "kyb") return "kyb"
  } catch {
    // Storage may be unavailable; the default tab is still usable.
  }
  return "kyc"
}

function rememberVerification(wallet, type, sessionId = "") {
  try {
    localStorage.setItem(LAST_VERIFICATION_KEY, JSON.stringify({ wallet, type, sessionId, at: Date.now() }))
  } catch {
    // Verification still works without storage.
  }
}

const state = {
  type: initialType(),
  wallet: initialWallet,
  checked: initialWallet ? checkWalletVerification(initialWallet) : null,
  proofs: { toml: false, email: false, social: false },
  liveBusy: false,
  liveNote: "",
  starting: false,
  startNote: "",
  returned: returnedFromDidit,
}
let pollTimer = null
let pollCount = 0

const isBiz = () => state.type === "kyb"
const bridgeReady = () => Boolean(bridgeBaseUrl())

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
    el("span", { class: "preview-pill" }, [el("span", { class: "preview-dot", ariaHidden: true }), "KYC / KYB Verification"]),
    isBiz()
      ? el("a", { class: "verify-back", href: "./index.html" }, "← West Star Launch home")
      : el("a", { class: "verify-back", href: "./index.html" }, "← West Star Launch home"),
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

// Platform access (owner status) is not the same as completing individual KYC or business KYB.
function verificationComplete(c = state.checked) {
  if (!c?.ok) return false
  if (isBiz()) {
    if (c.verified && c.status === "kyb-verified") return true
    const wallet = boundWallet()
    return Boolean(wallet && walletTextOf(c) === walletTextOf(wallet) && state.bridgeStatus?.wallet === walletTextOf(wallet)
      && state.bridgeStatus.data?.verified === true && state.bridgeStatus.data.diditStatus === "kyb-verified")
  }
  return Boolean(c.wallet && diditKycVerification(walletTextOf(c)))
}

function boundWallet() {
  const parsed = parseWalletInput(state.wallet)
  return parsed.ok ? parsed : null
}

function walletTextOf(wallet) {
  return wallet.chain === "xpr" ? "@" + wallet.wallet : wallet.wallet
}

// ---- live status ----------------------------------------------------------------------------------
async function refreshLiveStatus({ force = false } = {}) {
  const wallet = boundWallet()
  if (!wallet || !bridgeReady()) return
  const text = walletTextOf(wallet)
  state.liveBusy = true
  paintResult()
  const result = await fetchWalletVerification(text, { force })
  if (!boundWallet() || walletTextOf(boundWallet()) !== text) return
  state.liveBusy = false
  state.checked = checkWalletVerification(text)
  if (result.bridge) state.bridgeStatus = { wallet: text, data: result.bridge }
  if (verificationComplete()) {
    state.liveNote = ""
    stopPolling()
  } else if (!result.bridgeOk) {
    state.liveNote = "Could not reach the live verification service right now. Your saved verification status is shown; tap Refresh status to try again."
  } else if (state.returned) {
    state.liveNote = "Didit is still reviewing your verification, or the result has not arrived yet. This usually takes a minute or two. Tap Refresh status to check again."
  } else {
    state.liveNote = ""
  }
  paintResult()
  paintDidit()
}

function stopPolling() {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
}

// After returning from Didit, re-check a few times while the webhook result lands.
function schedulePoll() {
  stopPolling()
  // Owner wallets can also complete Didit KYC or KYB; poll until that separate result arrives.
  if (!state.returned || !state.checked || verificationComplete() || pollCount >= 12) return
  pollTimer = setTimeout(async () => {
    pollCount += 1
    await refreshLiveStatus({ force: true })
    schedulePoll()
  }, 10000)
}

function walletResult() {
  const c = state.checked
  if (!c) return null
  if (!c.ok) return el("div", { class: "wallet-result bad", role: "alert" }, [el("p", {}, c.error)])
  const shown = c.chain === "xpr" ? "@" + c.wallet : c.wallet
  const refreshButton = bridgeReady()
    ? el("button", {
        type: "button", class: "btn ghost small verify-refresh", id: "verify-refresh", disabled: state.liveBusy,
        onClick: () => refreshLiveStatus({ force: true }),
      }, state.liveBusy ? "Checking…" : "Refresh status")
    : null
  if (c.verified) {
    return el("div", { class: "wallet-result ok", role: "status", id: "verify-status" }, [
      el("p", {}, [el("strong", {}, "✓ " + c.statusLabel), " · ", el("span", { class: "mono" }, shown)]),
      el("p", { class: "hint" }, (c.label && !c.live ? c.label + ". " : "") + "This wallet can use West Star Launch." + (c.live ? " Verified automatically through Didit." : "")),
      !verificationComplete(c) ? el("p", { class: "hint" }, isBiz()
        ? "Your existing access does not replace business verification. Continue to Step 2 to start KYB for this wallet."
        : "This wallet has platform access, but no individual Didit KYC approval is recorded. Continue to Step 2 to start KYC for this wallet.") : null,
      state.liveNote ? el("p", { class: "hint" }, state.liveNote) : null,
      refreshButton ? el("div", { class: "actions" }, [refreshButton]) : null,
    ])
  }
  return el("div", { class: "wallet-result wait", role: "status", id: "verify-status" }, [
    el("p", {}, [el("strong", {}, state.liveBusy ? "Checking verification…" : "Not verified yet"), " · ", el("span", { class: "mono" }, shown)]),
    el("p", { class: "hint" }, state.returned
      ? "Welcome back from Didit. Your " + (c.chain === "xpr" ? "XPR account" : "XRPL wallet") + " unlocks automatically as soon as Didit approves it."
      : "Continue to Step 2 to start " + (isBiz() ? "KYB" : "KYC") + " verification for this " + (c.chain === "xpr" ? "XPR account" : "XRPL wallet") + "."),
    state.liveNote ? el("p", { class: "hint" }, state.liveNote) : null,
    refreshButton ? el("div", { class: "actions" }, [refreshButton]) : null,
  ])
}

// ---- wallet connect (optional) --------------------------------------------------------------------
async function connectXrpl() {
  state.startNote = ""
  try {
    const { readSession } = await import("../lib/sign.js")
    let session = await Promise.race([readSession().catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), 4000))])
    if (!session?.account) {
      const { connectXaman } = await import("../lib/xaman.js")
      await connectXaman()
      session = await readSession().catch(() => null)
    }
    if (session?.account) useWallet(session.account)
    else state.liveNote = "No XRPL wallet was connected. You can also paste your public r... address."
  } catch (error) {
    state.liveNote = "The XRPL wallet did not connect: " + (error?.message || "the request was closed") + ". You can also paste your public r... address."
  }
  paintResult()
}

async function connectXpr() {
  try {
    const { connectWebAuth } = await import("../lib/webauth.js")
    const session = await connectWebAuth("mainnet")
    if (session?.account) useWallet("@" + session.account)
  } catch (error) {
    state.liveNote = "WebAuth did not connect: " + (error?.message || "the request was closed") + ". You can also type your @account."
    paintResult()
  }
}

function useWallet(value) {
  state.wallet = value
  state.checked = checkWalletVerification(value)
  state.liveNote = ""
  state.returned = false
  const input = document.getElementById("verify-wallet")
  if (input) input.value = value
  paintResult()
  paintDidit()
  refreshLiveStatus()
}

function stepWallet() {
  const input = el("input", {
    type: "text", id: "verify-wallet", class: "verify-input", value: state.wallet,
    placeholder: "r... XRPL address or @XPR account", autocomplete: "off", spellcheck: "false", autocapitalize: "off",
    onInput: (event) => { state.wallet = event.currentTarget.value; state.checked = null; state.liveNote = ""; state.startNote = ""; paintResult(); paintDidit() },
    onKeydown: (event) => { if (event.key === "Enter") { event.preventDefault(); checkNow() } },
  })
  const checkNow = () => {
    state.checked = parseWalletInput(state.wallet).empty ? { ok: false, error: "Enter your XRPL address or XPR account." } : checkWalletVerification(state.wallet)
    state.liveNote = ""
    paintResult()
    paintDidit()
    if (state.checked.ok) refreshLiveStatus()
  }
  return el("section", { class: "card verify-step", id: "step-wallet" }, [
    stepHead(1, "Bind Your Wallet"),
    el("p", { class: "hint" }, "Enter the " + (isBiz() ? "business " : "") + "wallet that will use West Star Launch, or connect it. Your verification is tied to this wallet. Only enter a public address or account name, never a secret key or recovery words."),
    el("div", { class: "wallet-row" }, [
      el("label", { class: "sr-only", for: "verify-wallet" }, "Wallet address or XPR account"),
      input,
      el("button", { type: "button", class: "btn primary verify-check", onClick: checkNow }, "Check wallet"),
    ]),
    el("div", { class: "actions verify-connect" }, [
      el("button", { type: "button", class: "btn ghost small", id: "verify-connect-xrpl", onClick: connectXrpl }, "Connect XRPL wallet (Xaman)"),
      el("button", { type: "button", class: "btn ghost small", id: "verify-connect-xpr", onClick: connectXpr }, "Connect XPR wallet (WebAuth)"),
    ]),
    el("div", { id: "wallet-result-host" }, walletResult()),
    el("p", { class: "hint" }, "Coming from Swap? Connect your wallet there and the gate links here with your wallet already filled in."),
  ])
}

function paintResult() {
  const host = document.getElementById("wallet-result-host")
  if (host) fill(host, [walletResult()])
}

// ---- Didit ------------------------------------------------------------------------------------------
function promptForWallet() {
  const parsed = parseWalletInput(state.wallet)
  if (!parsed.ok) state.checked = parsed.empty ? { ok: false, error: "Connect your wallet or enter your XRPL address or XPR account here to continue " + (isBiz() ? "KYB" : "KYC") + "." } : parsed
  render()
  const section = document.getElementById("step-wallet")
  section?.scrollIntoView?.({ behavior: "smooth", block: "center" })
  document.getElementById("verify-wallet")?.focus({ preventScroll: true })
}

async function startVerification() {
  const wallet = boundWallet()
  if (state.starting) return
  if (!wallet) {
    promptForWallet()
    return
  }
  const kind = state.type
  const walletText = walletTextOf(wallet)
  const fallback = buildDiditUrl(kind, state.wallet)
  if (!bridgeReady()) {
    if (fallback.ready) {
      rememberVerification(walletText, kind)
      window.open(fallback.url, "_blank", "noopener")
    }
    return
  }
  // Open the tab during the click so phones do not block it as a pop-up.
  let tab = null
  try {
    tab = window.open("", "_blank")
    if (tab) tab.opener = null
  } catch {
    tab = null
  }
  state.starting = true
  state.startNote = "Starting your secure Didit session…"
  paintDidit()
  const session = await createVerificationSession(walletText, kind)
  state.starting = false
  if (session.ok) {
    rememberVerification(walletText, kind, session.session_id)
    state.startNote = ""
    if (kind === "kyb") state.kybSession = { url: session.url, wallet: walletText }
    if (tab && !tab.closed) tab.location.href = session.url
    else window.location.href = session.url
    paintDidit()
    return
  }
  if (tab && !tab.closed) tab.close()
  state.startNote = "The automatic verification service could not start a session (" + session.error + ")."
    + (fallback.ready ? " You can use the regular Didit link below instead; West Star Launch will then match your result to this wallet." : " Please try again in a moment.")
  paintDidit()
}

function diditBody() {
  const link = buildDiditUrl(state.type, state.wallet)
  const name = isBiz() ? "KYB" : "KYC"
  const startLabel = isBiz() ? "Start Small Business KYB" : "Start KYC"
  const wallet = boundWallet()
  const walletText = wallet ? walletTextOf(wallet) : ""
  const verified = wallet && verificationComplete() && walletTextOf(state.checked) === walletText
  if (verified) {
    if (isBiz()) {
      return [
        el("p", { class: "hint" }, [el("strong", {}, "✓ KYB Verified. "), el("span", { class: "mono" }, walletText), " has completed business verification."]),
        el("div", { class: "actions" }, [
          el("button", { type: "button", class: "btn ghost", id: "verify-recheck", disabled: state.liveBusy, onClick: () => refreshLiveStatus({ force: true }) }, "Re-check KYB status"),
        ]),
      ]
    }
    return [
      el("p", { class: "hint" }, [el("strong", {}, "✓ KYC Verified. "), el("span", { class: "mono" }, walletText), " has completed individual Didit KYC."]),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "linklike text-link", id: "verify-recheck", disabled: state.liveBusy, onClick: () => refreshLiveStatus({ force: true }) }, "Re-check KYC status"),
        el("button", { type: "button", class: "linklike text-link", id: "verify-kyc-again", disabled: state.starting, onClick: startVerification }, state.starting ? "Starting…" : "Re-check / continue with Didit KYC"),
      ]),
      state.startNote ? el("div", { class: "status wait", role: "status" }, [el("p", {}, state.startNote)]) : null,
    ]
  }
  if (link.ready) {
    const nodes = [
      el("p", { class: "hint" }, bridgeReady()
        ? "Opens Didit's encrypted hosted " + name + " verification page. Your " + (isBiz() ? "business " : "") + "wallet is attached automatically, and it unlocks here as soon as Didit approves you."
        : "Opens Didit's encrypted hosted " + name + " verification page in a new tab. Check your wallet in Step 1 first, and keep that wallet address handy: West Star Launch matches your Didit result to it."),
    ]
    if (bridgeReady()) {
      nodes.push(el("button", {
        type: "button", class: "btn primary wide didit-start", id: "didit-start",
        disabled: state.starting,
        ariaDisabled: state.starting ? "true" : null,
        onClick: startVerification,
      }, state.starting ? "Starting…" : startLabel))
      if (!wallet && isBiz()) {
        nodes.push(walletPrompt("verify-kyb"))
      } else if (!wallet) nodes.push(el("p", { class: "hint center" }, "Enter or connect your wallet in Step 1, then tap Start KYC."))
    } else {
      nodes.push(el("a", {
        class: "btn primary wide didit-start", href: link.url, target: "_blank", rel: "noopener noreferrer",
        ariaDisabled: wallet ? null : "true",
      }, startLabel))
    }
    if (wallet) nodes.push(el("p", { class: "hint mono didit-ref" }, "Wallet: " + walletText))
    if (state.startNote) {
      nodes.push(el("div", { class: "status wait", role: "status" }, [el("p", {}, state.startNote)]))
      if (!state.starting && bridgeReady()) {
        nodes.push(el("a", { class: "btn ghost wide", href: link.url, target: "_blank", rel: "noopener noreferrer" }, "Open the regular Didit " + name + " link"))
      }
    }
    if (isBiz() && wallet && state.kybSession?.wallet === walletText && !state.startNote) {
      nodes.push(el("div", { class: "status wait", role: "status" }, [
        el("p", {}, [
          "Your Didit business verification is ready. ",
          el("a", { href: state.kybSession.url, target: "_blank", rel: "noopener noreferrer" }, "Open Didit KYB"),
          ". When you finish, return here and refresh the verification status.",
        ]),
      ]))
    }
    return nodes
  }
  return [
    el("div", { class: "didit-preview", role: "status" }, [
      el("span", { class: "didit-preview-pill" }, "Didit Verification Link Ready to Connect"),
      el("p", {}, "This step activates the moment the Didit " + (isBiz() ? "KYB" : "KYC") + " workflow link is pasted into the preview settings (content/kyc.js). Until then no one is sent to Didit."),
    ]),
    el("button", { type: "button", class: "btn wide didit-start preview", disabled: true, ariaDisabled: "true" }, startLabel + " · Preview"),
  ]
}

function walletPrompt(prefix) {
  return el("div", { class: "kyb-wallet-prompt" }, [
    el("p", { class: "hint" }, "Connect a wallet here, or enter its public address or account name in Step 1, to tie business verification to your wallet."),
    el("div", { class: "actions verify-connect" }, [
      el("button", { type: "button", class: "btn ghost small", id: prefix + "-connect-xrpl", onClick: connectBusinessWallet("xrpl") }, "Connect XRPL wallet (Xaman)"),
      el("button", { type: "button", class: "btn ghost small", id: prefix + "-connect-xpr", onClick: connectBusinessWallet("xpr") }, "Connect XPR wallet (WebAuth)"),
    ]),
  ])
}

function connectBusinessWallet(chain) {
  return async () => {
    if (chain === "xrpl") await connectXrpl()
    else await connectXpr()
    if (!boundWallet() && state.liveNote) {
      state.checked = { ok: false, error: state.liveNote }
      paintResult()
      document.getElementById("step-wallet")?.scrollIntoView?.({ behavior: "smooth", block: "center" })
    }
  }
}

function businessActions() {
  if (!isBiz()) return []
  const wallet = boundWallet()
  if (wallet && verificationComplete() && walletTextOf(state.checked) === walletTextOf(wallet)) return []
  const link = buildDiditUrl("kyb", state.wallet)
  if (!link.ready) return []
  const nodes = [
    el("p", { class: "hint kyb-continue-note" }, "These ownership details are for the business badge. You can continue to Didit business verification independently of swapping."),
  ]
  const continueKyb = async () => {
    await startVerification()
    if (state.startNote) document.getElementById("step-didit")?.scrollIntoView?.({ behavior: "smooth", block: "center" })
  }
  nodes.push(el("button", {
    type: "button", class: "btn primary wide", id: "kyb-continue",
    disabled: state.starting, onClick: continueKyb,
  }, state.starting ? "Starting…" : "Continue to Didit KYB"))
  if (wallet && state.kybSession?.wallet === walletTextOf(wallet) && !state.startNote) {
    nodes.push(el("a", { class: "btn ghost wide kyb-open", href: state.kybSession.url, target: "_blank", rel: "noopener noreferrer" }, "Open Didit KYB"))
  }
  return nodes
}

function paintDidit() {
  const host = document.getElementById("didit-host")
  if (host) fill(host, diditBody())
  const businessHost = document.getElementById("kyb-actions-host")
  if (businessHost) fill(businessHost, businessActions())
}

function stepDidit() {
  return el("section", { class: "card verify-step", id: "step-didit" }, [
    stepHead(2, isBiz() ? "Launch Didit KYB Check" : "Launch Didit KYC Check"),
    el("div", { id: "didit-host" }, diditBody()),
  ])
}

function stepBusiness() {
  if (!isBiz()) {
    const contact = siteConfig.email || "aquarianstar2018@gmail.com"
    return el("section", { class: "card verify-step muted-step", id: "step-business" }, [
      stepHead(3, "Token Badge & Business Ownership Check"),
      el("p", { class: "hint" }, "Individuals finish after the Didit KYC check — no business KYB is needed for personal wallets or individual community tokens."),
      el("p", { class: "hint" }, [
        el("strong", {}, "Have an XRPL community token? "),
        "Once your wallet passes KYC, email ",
        el("a", { href: "mailto:" + contact + "?subject=" + encodeURIComponent("Creator KYC Verified Token Badge Request") }, contact),
        " with your verified wallet address, token ticker, and issuer address to get the green ",
        el("strong", {}, "Creator KYC Verified"),
        " badge added to your token card on West Star Swap.",
      ]),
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
    el("div", { id: "kyb-actions-host" }, businessActions()),
  ])
}

function whyCard() {
  return el("section", { class: "card why-card", id: "why-verification" }, [
    el("p", { class: "kicker" }, "Why Verification Is Required"),
    el("p", {}, "Passing KYC or KYB is required before creating tokens, opening pools, or using West Star Launch. This protects real small businesses from brand and social-media impersonators who copy their logos or accounts, and it keeps scammers off the platform."),
    el("ul", { class: "why-list" }, [
      el("li", {}, "Individuals verify with KYC: government ID + selfie liveness, through Didit."),
      el("li", {}, "Individual community token creators who pass KYC can request the green Creator KYC Verified badge on their West Star Swap token card without needing business KYB."),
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

if (initialWallet && boundWallet()) {
  refreshLiveStatus({ force: state.returned }).then(schedulePoll)
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && boundWallet() && !verificationComplete()) {
    refreshLiveStatus({ force: true })
  }
})
