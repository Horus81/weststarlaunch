import { siteConfig } from "../../site.config.js"
import { NETWORKS } from "../lib/network.js"
import { getNetworkId } from "../lib/storage.js"
import { fetchIssuerSnapshot } from "../lib/owner-ledger.js"
import {
  HOSTING_NOTES,
  checkHostedToml,
  ledgerChecks,
  reviewToml,
} from "../lib/owner-toml.js"
import { copyText, el, field, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("owner")
setPageMeta({
  title: `Owner toml · ${siteConfig.siteName}`,
  description: "Owner tool for preparing an xrp-ledger.toml file.",
})
const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement("meta"))
robots.setAttribute("name", "robots")
robots.setAttribute("content", "noindex,nofollow")

const formHost = el("div")
const reportHost = el("div")
main.append(formHost, reportHost)

const state = {
  domain: "",
  issuer: "",
  accountDesc: "Issuer account",
  issuerName: "",
  ticker: "",
  ledgerCode: "",
  tokenName: "",
  tokenDesc: "",
  displayDecimals: "6",
  iconUrl: "",
  principalName: "",
  principalEmail: "",
  websiteUrl: "",
  socialUrl: "",
  modified: new Date().toISOString(),
  ledger: [],
  ledgerNote: "",
  hosted: [],
  hostedNote: "",
}

renderForm()

function currentReview() {
  return reviewToml({ ...state, networkId: getNetworkId() })
}

function renderForm() {
  const network = NETWORKS[getNetworkId()] || NETWORKS.testnet
  fill(formHost, [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "Owner tool, not linked publicly."),
      el("h1", {}, "xrp-ledger.toml"),
      el("p", {}, "This page builds the public file for a customer's domain. It asks only for public details. It is not in the site menu."),
      el("p", { class: "hint" }, `The file's network value follows the toggle: ${network.label} is written as ${network.tomlNetwork}.`),
    ]),
    el("form", { class: "card", id: "toml-form" }, [
      el("h2", {}, "Public details"),
      field("Domain", input("domain", state.domain, { placeholder: "example.com", autocapitalize: "off", spellcheck: "false" }), "The host that will serve the file. No https:// and no path."),
      field("Issuer address", input("issuer", state.issuer, { autocapitalize: "off", spellcheck: "false", placeholder: "r..." }), "The classic address that starts with r."),
      field("Account description", input("accountDesc", state.accountDesc), "Written on [[ACCOUNTS]] and [[ISSUERS]]."),
      field("Issuer name", input("issuerName", state.issuerName), "Optional display name for [[ISSUERS]]. If you leave it blank, the token name is used."),
      field("Ticker", input("ticker", state.ticker, { autocapitalize: "off", spellcheck: "false" }), "Three standard characters stay as themselves. A longer ticker becomes 40-character hex."),
      field("Ledger code, if you already have one", input("ledgerCode", state.ledgerCode, { autocapitalize: "off", spellcheck: "false" }), "Leave this blank to use the ticker. If you fill it in, it has to match the ticker."),
      field("Token name", input("tokenName", state.tokenName)),
      field("Token description", input("tokenDesc", state.tokenDesc)),
      field("Display decimals", input("displayDecimals", state.displayDecimals, { inputmode: "numeric" }), "How many decimal places a wallet should show. 6 is a useful start."),
      field("Icon URL", input("iconUrl", state.iconUrl, { placeholder: "https://", autocapitalize: "off", spellcheck: "false" }), "https only. Written on [[TOKENS]] and copied onto [[CURRENCIES]]."),
      field("Website URL", input("websiteUrl", state.websiteUrl, { placeholder: "https://", autocapitalize: "off", spellcheck: "false" }), "Optional. Becomes a [[TOKENS.URLS]] entry with type website."),
      field("Social URL", input("socialUrl", state.socialUrl, { placeholder: "https://", autocapitalize: "off", spellcheck: "false" }), "Optional. Becomes a [[TOKENS.URLS]] entry with type social."),
      field("Principal name", input("principalName", state.principalName), "Optional contact on [[PRINCIPALS]]."),
      field("Principal email", input("principalEmail", state.principalEmail, { autocapitalize: "off", spellcheck: "false" }), "Optional. Public, because the file is public."),
      field("Modified", input("modified", state.modified, { autocapitalize: "off", spellcheck: "false" }), "UTC time for [METADATA]. The spec asks for millisecond precision and a Z offset."),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "btn ghost", id: "stamp-modified" }, "Set modified to now"),
        el("button", { type: "button", class: "btn primary", id: "check-ledger" }, "Check this issuer on the ledger"),
      ]),
    ]),
  ])
  formHost.querySelector("#toml-form").addEventListener("input", (event) => {
    const name = event.target?.name
    if (!name || !(name in state)) return
    state[name] = event.target.value
    state.ledger = []
    state.ledgerNote = ""
    state.hosted = []
    state.hostedNote = ""
    paintReport(currentReview())
  })
  formHost.querySelector("#stamp-modified").addEventListener("click", () => {
    state.modified = new Date().toISOString()
    formHost.querySelector("#modified").value = state.modified
    paintReport(currentReview())
  })
  formHost.querySelector("#check-ledger").addEventListener("click", () => checkLedger())
  paintReport(currentReview())
}

function paintReport(review) {
  const network = NETWORKS[getNetworkId()] || NETWORKS.testnet
  fill(reportHost, [
    el("section", { class: "card" }, [
      el("h2", {}, "Checks"),
      el("ul", { class: "check-list" }, review.checks.map(checkItem)),
      state.ledgerNote ? el("p", { class: "hint" }, state.ledgerNote) : null,
      state.ledger.length ? el("ul", { class: "check-list" }, state.ledger.map(checkItem)) : null,
    ]),
    el("section", { class: "card" }, [
      el("h2", {}, "Where to host it"),
      review.hostingUrl
        ? el("p", { class: "mono" }, review.hostingUrl)
        : el("p", {}, "Enter a domain to see the exact URL."),
      el("ul", { class: "plain" }, HOSTING_NOTES.map((note) => el("li", {}, note))),
      el("p", { class: "hint" }, `The ledger check uses ${network.label}, the same network as the toggle above.`),
      el("div", { class: "actions" }, [
        el("button", {
          type: "button",
          class: "btn ghost",
          disabled: !review.hostingUrl,
          onClick: () => checkHosted(review),
        }, "Check hosted file"),
      ]),
      state.hostedNote ? el("p", {}, state.hostedNote) : null,
      state.hosted.length ? el("ul", { class: "check-list" }, state.hosted.map(checkItem)) : null,
    ]),
    el("section", { class: "card" }, [
      el("h2", {}, "Preview"),
      el("p", { class: "hint" }, "[[CURRENCIES]] carries the xrpl.org fields. name, desc, and icon are also written there as extra fields, and again on [[TOKENS]], which is where XLS-26 defines them. XLS-26 is still a draft. XRPL Meta reads the [[TOKENS]] copy."),
      el("pre", { class: "toml", id: "toml-preview" }, review.toml),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "btn ghost", onClick: (event) => copyText(review.toml, event.currentTarget) }, "Copy"),
        el("button", { type: "button", class: "btn primary", onClick: () => downloadToml(review.toml) }, "Download"),
      ]),
    ]),
  ])
}

function checkItem(item) {
  const label = item.status === "pass" ? "Pass" : "Fail"
  return el("li", { class: `check ${item.status}` }, [
    el("strong", {}, label),
    el("span", {}, item.message),
  ])
}

async function checkLedger() {
  const review = currentReview()
  const currency = review.currency
  if (!review.issuer || !currency?.ok || !review.domain) {
    state.ledger = []
    state.ledgerNote = "Fix the domain, the issuer address, and the ticker before the ledger check."
    paintReport(review)
    return
  }
  state.ledgerNote = `Reading ${NETWORKS[getNetworkId()].label}…`
  state.ledger = []
  paintReport(review)
  try {
    const snapshot = await fetchIssuerSnapshot(getNetworkId(), review.issuer)
    state.ledger = ledgerChecks({
      domain: review.domain,
      currencyCode: currency.code,
      ...snapshot,
    })
    state.ledgerNote = ""
  } catch (error) {
    const code = error?.data?.error || error?.code || ""
    const missing = code === "actNotFound" || /actNotFound/.test(error?.message || "")
    state.ledger = [{
      id: "ledger-account",
      status: "fail",
      message: missing
        ? "This address has no account on the selected network."
        : (error?.message || "The ledger did not respond."),
    }]
    state.ledgerNote = ""
  }
  paintReport(currentReview())
}

async function checkHosted(review) {
  if (!review.hostingUrl) return
  state.hostedNote = "Fetching the live file…"
  state.hosted = []
  paintReport(review)
  try {
    const response = await fetch(review.hostingUrl)
    if (!response.ok) {
      state.hosted = [{ id: "hosted-fetch", status: "fail", message: `The server answered ${response.status} for ${review.hostingUrl}.` }]
      state.hostedNote = ""
    } else {
      const text = await response.text()
      state.hosted = checkHostedToml(text, {
        issuer: review.issuer,
        code: review.currency?.ok ? review.currency.code : "",
      })
      state.hostedNote = ""
    }
  } catch {
    state.hosted = [{
      id: "hosted-fetch",
      status: "fail",
      message: `The browser could not read ${review.hostingUrl}. The file has to be served over HTTPS with Access-Control-Allow-Origin: *.`,
    }]
    state.hostedNote = ""
  }
  paintReport(currentReview())
}

function downloadToml(text) {
  const blob = new Blob([text], { type: "application/toml" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = "xrp-ledger.toml"
  link.click()
  URL.revokeObjectURL(url)
}

function input(name, value, attrs = {}) {
  return el("input", { name, id: name, type: "text", value: value || "", ...attrs })
}
