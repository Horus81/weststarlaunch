import "../styles/card-waitlist.css"
import { ownerCardWaitlist } from "../ui/owner-card-waitlist.js"
import { siteConfig } from "../../site.config.js"
import { CLIENT_TOML_URL, SITE_URL, buildPrefilledClientTomlLink } from "../lib/owner-hub.js"
import { copyText, el, field, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("owner-hub")
setPageMeta({
  title: "Owner Hub · " + siteConfig.siteName,
  description: "Owner hub for West Star Launch tools, dashboards, and client links. Not part of the public menu.",
})
const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement("meta"))
robots.setAttribute("name", "robots")
robots.setAttribute("content", "noindex,nofollow")

const CLAWBACK_ANSWER = "Clawback is a built-in XRP Ledger feature that lets your business pull back your own tokens from a wallet after they've been sent, kind of like how a business can void a stolen gift card or reverse fraudulent store credit. It only affects your token, never anyone's XRP.\n\n" +
  "It's great if your token works like loyalty points, gift cards, prepaid service credits, or something with compliance rules, where you might need to reverse fraud, theft, or promo abuse. The main trade-off is trust and setup: we have to turn it on before the very first token is issued, it can't be turned off later, and you have to keep control of your issuer wallet instead of permanently locking (blackholing) it. If you want people to freely buy, trade, or hold your token like a community coin, most projects leave Clawback off. If you want store-credit style protection, we turn it on from day one."

const RETURNING_ANSWER = "Yes, returning verified clients get 50% off when launching another token: the $500 Returning Client Rate (50% off the regular $1,000 flat fee) for each additional, brand-new token launched by the same verified business. You don't need to redo KYC/KYB through the Gates of Lera unless your business entity changed, and the new token is added to your existing xrp-ledger.toml file, so you don't need a second website. The order page charges the current launch rate, so just message West Star Launch before you pay for an additional token and we'll apply the $500 returning-client rate.\n\n" +
  "Minting more of the same existing token is different: if you did not blackhole your issuer wallet, you own it and can mint more supply of that same token yourself for just the tiny XRP Ledger network fee, with no new West Star Launch fee unless you want hands-on help. A blackholed issuer is permanently locked and cannot issue more."

function openLink(href, label = "Open") {
  const external = /^https?:/i.test(href) && !href.startsWith(SITE_URL)
  return el("a", {
    class: "btn primary",
    href,
    target: external ? "_blank" : null,
    rel: external ? "noopener noreferrer" : null,
    ariaLabel: label + " " + href,
  }, label)
}

function copyButton(text, label = "Copy link") {
  return el("button", {
    type: "button",
    class: "btn ghost",
    ariaLabel: label + ": " + text,
    onClick: (event) => copyText(text, event.currentTarget),
  }, label)
}

function linkRow(item) {
  const actions = [openLink(item.open || item.url)]
  if (item.copy) actions.push(copyButton(item.copy))
  return el("li", { class: "owner-hub-item" }, [
    el("div", { class: "owner-hub-text" }, [
      el("strong", {}, item.label),
      item.note ? el("span", { class: "hint" }, item.note) : null,
      el("span", { class: "owner-hub-url mono" }, item.copy || item.url),
    ]),
    el("div", { class: "owner-hub-actions" }, actions),
  ])
}

const ownerTools = [
  { label: "Owner TOML Builder & Ledger Checker", note: "Your full owner diagnostic tool: build a file and verify an issuer or hosted TOML live on XRPL.", url: "./owner-toml.html", copy: SITE_URL + "/owner-toml.html" },
  { label: "Client TOML Builder", note: "Send this link only to paying clients so they can build and download their xrp-ledger.toml themselves.", url: "./client-toml.html", copy: CLIENT_TOML_URL },
  { label: "Umami Live Site Analytics", url: "https://cloud.umami.is/share/coRVl18xZpbuGRe7" },
  { label: "Didit KYC/KYB Dashboard", note: "Check client verifications.", url: "https://business.didit.me/" },
  { label: "West Star Launch GitHub Repo", note: "The live site code.", url: "https://github.com/Horus81/weststarlaunch" },
].map((item) => ({ ...item, copy: item.copy || null }))

const clientLinks = [
  { label: "Home Page", url: SITE_URL + "/" },
  { label: "Order Page", url: SITE_URL + "/order.html" },
  { label: "Token Setup Page", url: SITE_URL + "/setup.html" },
  { label: "Gates of Lera — Verification Gate", url: SITE_URL + "/verify.html" },
  { label: "Direct Didit KYC Link", url: "https://verify.didit.me/u/XPhKlfxsQlm2PAHJMGoLSw" },
  { label: "Direct Didit KYB Link", url: "https://verify.didit.me/u/DdeSmTYNTmOxMhPtDEASrg" },
  { label: "Clawback & Escrow Guide", url: SITE_URL + "/learn.html#clawback" },
  { label: "FAQ Page", url: SITE_URL + "/faq.html" },
  { label: "Liquidity Guide", url: SITE_URL + "/liquidity.html" },
  { label: "West Star Swap", url: SITE_URL + "/swap.html" },
  { label: "West Star Wallet", note: "Read-only wallet dashboard: XRP and reserves, tokens, AMM liquidity, escrows, offers, and recent activity.", url: SITE_URL + "/wallet.html" },
].map((item) => ({ ...item, copy: item.url }))

const jumps = [
  ["#card-waitlist", "Card waitlist"],
  ["#owner-tools", "Tools"],
  ["#client-links", "Client links"],
  ["#prefill", "Pre-filled link"],
  ["#checklist", "Checklist"],
  ["#talking-points", "Talking points"],
]

// Pre-filled client TOML link builder
const inputs = {
  domain: el("input", { id: "hub-domain", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "yourbusiness.com" }),
  issuer: el("input", { id: "hub-issuer", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "r..." }),
  ticker: el("input", { id: "hub-ticker", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false", placeholder: "MYCO" }),
  name: el("input", { id: "hub-name", type: "text", autocomplete: "off", placeholder: "Your Business LLC" }),
}
const preview = el("p", { class: "owner-hub-preview mono", id: "hub-prefill-url", ariaLive: "polite" })
const warnings = el("div", { class: "owner-hub-warnings", ariaLive: "polite" })
const copyPrefill = el("button", { type: "button", class: "btn primary" }, "Copy pre-filled link")
const openPrefill = el("a", { class: "btn ghost", href: CLIENT_TOML_URL, target: "_blank", rel: "noopener noreferrer" }, "Open preview")
let currentLink = CLIENT_TOML_URL

function refreshPrefill() {
  const result = buildPrefilledClientTomlLink({
    domain: inputs.domain.value,
    issuer: inputs.issuer.value,
    ticker: inputs.ticker.value,
    name: inputs.name.value,
  })
  currentLink = result.url
  preview.textContent = result.url
  openPrefill.setAttribute("href", result.url)
  fill(warnings, result.warnings.map((text) => el("p", { class: "client-toml-error" }, text)))
}

for (const input of Object.values(inputs)) input.addEventListener("input", refreshPrefill)
copyPrefill.addEventListener("click", (event) => copyText(currentLink, event.currentTarget))
refreshPrefill()

function talkingPoint(title, text) {
  return el("div", { class: "owner-hub-talk" }, [
    el("h3", {}, title),
    el("p", { class: "owner-hub-talk-text" }, text),
    el("div", { class: "owner-hub-actions" }, [
      el("button", { type: "button", class: "btn ghost", onClick: (event) => copyText(text, event.currentTarget) }, "Copy answer"),
    ]),
  ])
}

main.append(
  el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, "Owner tool, not linked publicly."),
    el("h1", {}, "West Star Launch Owner Hub"),
    el("p", {}, "Bookmark this page on your phone and desktop for quick access to your tools, dashboards, and client links. Tap Open to jump straight in, or Copy link to send a link to a client."),
    el("nav", { class: "owner-hub-jumps", ariaLabel: "On this page" }, jumps.map(([href, label]) => el("a", { href }, label))),
  ]),

  ownerCardWaitlist(),

  el("section", { class: "card", id: "owner-tools" }, [
    el("h2", {}, "Owner Tools & Dashboards"),
    el("p", { class: "hint" }, "Open any tool in one tap."),
    el("ul", { class: "owner-hub-list" }, ownerTools.map(linkRow)),
  ]),

  el("section", { class: "card", id: "client-links" }, [
    el("h2", {}, "Quick Client Links"),
    el("p", { class: "hint" }, "Each link has an Open button and a one-tap Copy link button."),
    el("ul", { class: "owner-hub-list" }, clientLinks.map(linkRow)),
  ]),

  el("section", { class: "card", id: "prefill" }, [
    el("h2", {}, "Quick Pre-Filled Client TOML Link Builder"),
    el("p", {}, "Fill in any of the client's public token details (all optional) to make a ready-to-send Client TOML Builder link, so a paying client opens the builder with their token info already filled in."),
    el("div", { class: "owner-hub-grid" }, [
      field("Domain (optional)", inputs.domain),
      field("Issuer address (optional, public r... address only)", inputs.issuer),
      field("Ticker (optional)", inputs.ticker),
      field("Token or business name (optional)", inputs.name),
    ]),
    el("p", { class: "field-label" }, "Ready-to-send link"),
    preview,
    warnings,
    el("div", { class: "owner-hub-actions" }, [copyPrefill, openPrefill]),
    el("p", { class: "hint" }, "Only public details belong here. Never type or paste a secret key, seed, or secret numbers."),
  ]),

  el("section", { class: "card", id: "checklist" }, [
    el("h2", {}, "5-Step Customer Service Checklist"),
    el("ol", { class: "steps owner-hub-checklist" }, [
      el("li", {}, [el("strong", {}, "Verify (Gates of Lera): "), "Send new clients to ", el("a", { href: "./verify.html" }, "verify.html"), " (or the direct KYC/KYB link). Returning verified businesses skip this unless their business entity changed."]),
      el("li", {}, [el("strong", {}, "Confirm rate & payment: "), "$700 Founding Client Rate (first 10 businesses), $1,000 regular flat fee, or $500 Returning Client Rate (50% off) for additional tokens from the same verified business."]),
      el("li", {}, [el("strong", {}, "Mint on setup.html: "), "Confirm Clawback (on for store-credit/loyalty style tokens, off for public/tradable tokens) and Blackholing/Escrows, then walk them through minting on ", el("a", { href: "./setup.html" }, "setup.html"), "."]),
      el("li", {}, [el("strong", {}, "Generate xrp-ledger.toml: "), "Have them fill in their basic info on ", el("a", { href: "./setup.html" }, "setup.html"), " or send them the ", el("a", { href: "./client-toml.html" }, "client-toml.html"), " link (or run a live ledger check on ", el("a", { href: "./owner-toml.html" }, "owner-toml.html"), ")."]),
      el("li", {}, [el("strong", {}, "Upload to website: "), "They upload xrp-ledger.toml to https://theirdomain.com/.well-known/xrp-ledger.toml using the copy-and-paste web host message built into the client builder."]),
    ]),
  ]),

  el("section", { class: "card", id: "talking-points" }, [
    el("h2", {}, "Quick Talking Points"),
    el("p", { class: "hint" }, "Ready to copy and paste to a customer."),
    talkingPoint("Clawback plain-English answer", CLAWBACK_ANSWER),
    talkingPoint("Returning-Client 50% Off & Minting More Supply", RETURNING_ANSWER),
  ]),
)
