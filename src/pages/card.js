import "../styles/card-waitlist.css"
import { KYC_CONFIG } from "../../content/kyc.js"
import { siteConfig } from "../../site.config.js"
import { CARD_CHOICES, COUNTRY_CODES, NETWORK_CHOICES, SPENDING_CHOICES, US_STATES } from "../lib/card-options.js"
import { CUSTODY_PROMISE, checkCardWallet, unsafePersonalText } from "../lib/card-waitlist.js"
import { contactLinks } from "../lib/contact.js"
import { el, field, fill, statusBox } from "../ui/dom.js"
import { debitChip } from "../ui/debit-chip.js"
import { cardShimmer } from "../ui/token-shimmer.js"
import { tokenChips } from "../ui/card-callout.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("card")
main.classList.add("ws-card-page")
setPageMeta({
  title: "West Star Card — Join the waitlist",
  description: "Join the free waitlist for the planned West Star Card, a debit card you could top up with stablecoins (RLUSD, USDC, XMD) from your XRPL or XPR Network wallet. Not available yet.",
})

const visual = el("div", { class: "ws-debit token-card", "data-token": "WSTAR", ariaLabel: "Illustration of the planned West Star Card", role: "img" }, [
  el("span", { class: "ws-debit-art", ariaHidden: true }),
  el("span", { class: "ws-debit-scrim", ariaHidden: true }),
  el("div", { class: "ws-debit-top", ariaHidden: true }, [
    debitChip("star"),
    el("span", {}, "WEST STAR"),
  ]),
  el("div", { class: "ws-debit-bottom", ariaHidden: true }, [
    el("strong", {}, ["West Star", el("span", { class: "ws-title-break" }, " "), "Card"]),
    el("span", {}, "Planned debit card"),
  ]),
  cardShimmer(),
])

visual.querySelector(".ws-debit-art").style.setProperty("--ws-debit-art", "url('" + new URL("./logos/wstar-card-hd.webp", location.href).href + "')")

function select(id, choices, placeholder, required = true) {
  return el("select", { id, name: id, required }, [
    el("option", { value: "" }, placeholder),
    ...choices.map(([value, label]) => el("option", { value }, label)),
  ])
}

const display = new Intl.DisplayNames(["en"], { type: "region" })
const otherCountries = COUNTRY_CODES.filter((c) => c !== "US")
  .map((c) => [c, display.of(c) || c])
  .sort((a, b) => a[1].localeCompare(b[1], "en"))

const email = el("input", { id: "email", name: "email", type: "email", required: true, autocomplete: "email", inputMode: "email", maxlength: "254", placeholder: "you@example.com" })
const name = el("input", { id: "name", name: "name", type: "text", autocomplete: "given-name", maxlength: "100" })
const country = select("country", [["US", "United States"], ...otherCountries], "Choose a country")
const state = select("state", Object.entries(US_STATES), "Choose a state or territory", false)
state.disabled = true
const spending = select("monthlySpend", Object.entries(SPENDING_CHOICES), "Choose a monthly range")
const wallet = el("input", {
  id: "wallet", name: "wallet", type: "text", autocomplete: "off", autocapitalize: "off",
  autocorrect: "off", spellcheck: "false", placeholder: "r... or @xpraccount",
})
const consent = el("input", { id: "consent", name: "consent", type: "checkbox", required: true })

country.addEventListener("change", () => {
  const us = country.value === "US"
  state.disabled = !us
  state.required = us
  if (!us) state.value = ""
  state.options[0].textContent = us || !country.value ? "Choose a state or territory" : "Not applicable outside the US"
})

const networks = el("fieldset", { class: "choice ws-card-choice", id: "networks", tabindex: "-1" }, [
  el("legend", {}, "Which network would you use to top up with stablecoins?"),
  el("p", { class: "hint" }, "Planned stablecoins: RLUSD, USDC and XMD. Choose all that apply."),
  el("div", { class: "ws-card-options" }, Object.entries(NETWORK_CHOICES).map(([value, label]) =>
    el("label", { class: "radio ws-card-option" }, [
      el("input", { type: "checkbox", name: "networks", value }), el("span", {}, ({ xrpl: "XRP Ledger (XRPL) — RLUSD, USDC", xpr: "XPR Network — XMD", other: "Other network" })[value] || label),
    ]))),
])
const cardTypes = el("fieldset", { class: "choice ws-card-choice", id: "cardType", tabindex: "-1" }, [
  el("legend", {}, "Which type of card would you prefer?"),
  el("div", { class: "ws-card-options ws-card-two" }, Object.entries(CARD_CHOICES).map(([value, label]) =>
    el("label", { class: "radio ws-card-option" }, [
      el("input", { type: "radio", name: "cardType", value, required: true }), el("span", {}, ({ xrpl: "XRP Ledger (XRPL) — RLUSD, USDC", xpr: "XPR Network — XMD", other: "Other network" })[value] || label),
    ]))),
])

const error = el("div", { class: "ws-card-error", role: "alert", ariaLive: "assertive" })
const submit = el("button", { type: "submit", class: "btn primary" }, "Join the waitlist")
let busy = false
// Require the visitor to notice that an optional field was cleared before saving anything.
const clearedFields = new Set()

function selectedNetworks() {
  return [...networks.querySelectorAll("input:checked")].map((input) => input.value)
}
function showError(message, target) {
  fill(error, [statusBox("bad", "Please check your information", message)])
  if (target) target.focus()
  else error.scrollIntoView({ block: "center" })
}
function guardWallet() {
  const checked = checkCardWallet(wallet.value, selectedNetworks())
  if (checked.rejectedSecret) {
    wallet.value = ""
    clearedFields.add(wallet)
    showError(checked.error, wallet)
    return false
  }
  return true
}
function guardPrivate(input, isEmail) {
  if (!unsafePersonalText(input.value, isEmail)) return true
  input.value = ""
  clearedFields.add(input)
  showError("Please don't enter secret keys, recovery words, ID numbers, or card numbers. It was cleared and not saved.", input)
  return false
}
wallet.addEventListener("input", guardWallet)
name.addEventListener("input", () => guardPrivate(name, false))
email.addEventListener("input", () => guardPrivate(email, true))

const contact = contactLinks(siteConfig)
const removalHref = contact.email
  ? "mailto:" + contact.email + "?subject=" + encodeURIComponent("Remove me from the West Star Card waitlist")
  : "./faq.html"

const privacy = el("div", { class: "ws-card-privacy" }, [
  el("h3", {}, "Your privacy"),
  el("p", {}, [
    "Your information is used only for the West Star Card launch. We never sell it. To ask for your entry to be removed, contact West Star Launch",
    contact.email ? " at " : "",
    el("a", { href: removalHref }, contact.email || "through our website"),
    ".",
  ]),
  el("p", { class: "hint" }, "To protect the form from abuse, a hashed version of your IP address is kept temporarily for rate limiting."),
  el("p", {}, "Do not enter your Social Security number, ID, card numbers, private keys, or recovery words."),
])

const result = el("section", { class: "card ws-card-result", hidden: true, ariaLive: "polite" })

const form = el("form", { class: "ws-card-form", method: "post", noValidate: true }, [
  field("Email address (required)", email),
  field("Name (optional)", name),
  el("div", { class: "ws-card-grid" }, [
    field("Country", country),
    field("US state or territory", state, "Only if you live in the United States."),
  ]),
  networks,
  field("How much would you spend with the card each month? (USD)", spending),
  cardTypes,
  field("Public wallet address (optional)", wallet, "Public address only: an XRPL address, an XPR Network account, or a public 0x address if you selected Other. Never enter a secret key or recovery words."),
  privacy,
  el("label", { class: "radio ws-card-consent" }, [
    consent,
    el("span", {}, "I agree to receive emails from West Star Launch about the West Star Card. (required)"),
  ]),
  error,
  submit,
])

function showResult(duplicate) {
  form.reset()
  state.disabled = true
  state.required = false
  form.hidden = true
  const heading = el("h2", { tabindex: "-1" }, duplicate ? "You're already on the waitlist" : "You're on the waitlist!")
  fill(result, [
    el("p", { class: "kicker" }, "West Star Card"),
    heading,
    statusBox(duplicate ? "wait" : "ok", duplicate ? "No need to sign up again" : "Thank you for your interest",
      duplicate
        ? "This email is already on the West Star Card waitlist. Your original entry is saved, and there's nothing else you need to do."
        : "We've saved your entry and will email you about the West Star Card as plans develop."),
    el("p", {}, "The West Star Card is not available yet."),
    el("p", {}, CUSTODY_PROMISE),
    el("a", { class: "btn ghost", href: "./index.html" }, "Back to West Star Launch"),
  ])
  formSection.hidden = true
  result.hidden = false
  heading.focus({ preventScroll: true })
  result.scrollIntoView({ behavior: "instant", block: "start" })
}

form.addEventListener("submit", async (event) => {
  event.preventDefault()
  if (busy) return
  fill(error, [])
  const walletSafe = guardWallet()
  const nameSafe = guardPrivate(name, false)
  const emailSafe = guardPrivate(email, true)
  if (!walletSafe || !nameSafe || !emailSafe) return

  if (clearedFields.size) {
    const first = [...clearedFields][0]
    const remaining = [...clearedFields].some((input) => !input.value.trim())
    clearedFields.clear()
    if (remaining) {
      return showError("A field containing private information was cleared, and nothing was saved. Enter a safe value, or press Join the waitlist again to continue without that optional information.", first)
    }
  }

  const address = email.value.trim()
  if (!address || !email.validity.valid || address.length > 254) return showError("Enter a valid email address.", email)
  if (!country.value) return showError("Choose your country.", country)
  if (country.value === "US" && !state.value) return showError("Choose your US state or territory.", state)
  const funding = selectedNetworks()
  if (!funding.length) return showError("Choose at least one network you would use to top up with stablecoins.", networks.querySelector("input"))
  if (!spending.value) return showError("Choose how much you'd spend each month.", spending)
  const chosenCard = cardTypes.querySelector("input:checked")
  if (!chosenCard) return showError("Choose a physical or virtual card preference.", cardTypes.querySelector("input"))
  const checkedWallet = checkCardWallet(wallet.value, funding)
  if (!checkedWallet.ok) return showError(checkedWallet.error, wallet)
  if (!consent.checked) return showError("Please agree to be emailed about the West Star Card.", consent)

  const payload = {
    email: address,
    name: name.value.trim(),
    country: country.value,
    state: country.value === "US" ? state.value : "",
    networks: funding,
    monthlySpend: spending.value,
    cardType: chosenCard.value,
    wallet: checkedWallet.wallet,
    consent: true,
  }
  busy = true
  submit.disabled = true
  submit.textContent = "Joining the waitlist…"
  try {
    const response = await fetch(KYC_CONFIG.bridgeApiUrl.replace(/\/+$/, "") + "/api/card-waitlist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
      signal: AbortSignal.timeout(15000),
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data.ok !== true) {
      const target = data.field ? document.getElementById(data.field) : null
      showError(data.error || "We couldn't save your entry. Please try again later.", target?.matches?.("input, select") ? target : null)
      return
    }
    showResult(Boolean(data.duplicate))
  } catch {
    showError("We couldn't reach the waitlist. Check your connection and try again.")
  } finally {
    busy = false
    submit.disabled = false
    submit.textContent = "Join the waitlist"
  }
})

// The helper lowercases attribute event names; disable native validation on the node itself.
form.noValidate = true

const formSection = el("section", { class: "card", id: "waitlist" }, [
  el("h2", {}, "Join the waitlist"),
  el("p", {}, "Joining the waitlist is free and doesn't create an account or check your credit."),
  form,
])

main.append(
  el("section", { class: "ws-card-hero" }, [
    el("div", { class: "ws-card-intro" }, [
      el("p", { class: "kicker" }, "Planned · Not available yet"),
      el("h1", {}, "West Star Card"),
      el("p", { class: "lede" }, "We're exploring a West Star-branded Visa or Mastercard debit card. The plan is for you to top it up with stablecoins (RLUSD, USDC, XMD) from your XRPL or XPR Network wallet, and spend it anywhere cards are accepted."),
    ]),
    el("div", { class: "ws-card-visual" }, [
      visual,
      tokenChips(),
    ]),
    el("div", { class: "ws-card-hero-end" }, [
      el("a", { class: "btn primary", href: "#waitlist" }, "Join the waitlist"),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "What we're planning"),
    el("ul", { class: "plain" }, [
      el("li", {}, [el("strong", {}, "Top up from your wallet. "), "Use the stablecoins RLUSD, USDC and XMD from your XRP Ledger or XPR Network wallet."]),
      el("li", {}, [el("strong", {}, "Spend with a debit card. "), "A Visa or Mastercard debit card for everyday purchases."]),
      el("li", {}, [el("strong", {}, "Possible WSTAR rewards. "), "We may offer WSTAR rewards later. This is not a promise of rewards."]),
    ]),
    el("div", { class: "ws-card-custody" }, [
      el("strong", {}, "Your funds"),
      el("p", {}, CUSTODY_PROMISE),
    ]),
    el("p", { class: "ws-card-disclaimer" }, "The West Star Card is not available yet, and no card provider has been chosen. Features, fees, and availability are not guaranteed. We're using this waitlist to see whether people would use a card like this."),
  ]),
  formSection,
  result,
)
