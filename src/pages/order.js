import { siteConfig } from "../../site.config.js"
import { describeCurrency, encodeCurrencyCode } from "../lib/currency.js"
import { describeFee, serviceAmount } from "../lib/fee.js"
import { normalizeIssuedValue } from "../lib/amount.js"
import { getNetworkId, clearDraft, clearOrder, clearSignResult, loadDraft, loadOrder, loadPending, loadSignResult, saveDraft, saveOrder } from "../lib/storage.js"
import { NETWORKS } from "../lib/network.js"
import { createOrderId, safeMediaSrc } from "../lib/order.js"
import { requestSignature } from "../lib/sign.js"
import { buildFeePayment, encodeDomain, feeMemo } from "../lib/transactions.js"
import { copyText, el, field, fill, statusBox, txPreview } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { mountWallet } from "../ui/wallet.js"

const main = mountPage("order")
setPageMeta({
  title: `Order · ${siteConfig.siteName}`,
  description: `Order an XRPL token launch or XPR Network coaching from ${siteConfig.siteName}. You keep the keys and sign the fee in your own wallet.`,
})

const walletHost = el("div")
const body = el("div")
main.append(walletHost, body)
let session = null
mountWallet(walletHost, (next) => {
  session = next
})

applyFeeResult()
render()
window.addEventListener("wgd-sign", (event) => {
  if (event.detail?.purpose !== "fee" && event.detail?.phase !== "done") return
  if (event.detail?.purpose === "fee" || event.detail?.result?.purpose === "fee") {
    applyFeeResult()
    render()
  }
})

function render() {
  const order = loadOrder()
  const draft = loadDraft()
  fill(body, [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "Order"),
      el("h1", {}, "Choose a service"),
      el("p", {}, "Your name and email stay in this browser. The ledger only sees the XRP payment and a short order id."),
    ]),
    order?.payment ? paidCard(order) : formCard(draft || order || {}),
    order && !order.payment ? payCard(order) : null,
    order?.payment ? el("div", { class: "actions" }, nextLinks(order)) : null,
  ])
}

function formCard(values = {}) {
  const form = el("form", { class: "card", novalidate: "true" }, [
    el("h2", {}, values?.id ? "Order details" : "New order"),
    el("fieldset", { class: "choice" }, [
      el("legend", {}, "Service"),
      radio("service", "xrpl", "XRPL token launch", (values.service || "xrpl") === "xrpl"),
      radio("service", "xpr", "XPR Network account and Metal X setup coaching", values.service === "xpr"),
      radio("service", "both", "Both services", values.service === "both"),
      el("p", { class: "hint", id: "service-fee-hint" }, serviceFeeSentence(values.service || "xrpl")),
    ]),
    field("Your name", input("customerName", "text", values.customerName, { autocomplete: "name", required: "true", maxlength: "80" })),
    field("Email", input("email", "email", values.email, { autocomplete: "email", required: "true", maxlength: "120" }), "Used only if you choose to email the order. It is not written on the ledger."),
    el("div", { id: "token-fields", hidden: (values.service || "xrpl") === "xpr" }, [
      field("Token name", input("tokenName", "text", values.tokenName, { maxlength: "40" }), "The display name. The ledger itself stores the ticker, not this sentence."),
      field("Ticker", input("ticker", "text", values.ticker || values.tickerInput, { maxlength: "20", autocapitalize: "characters", spellcheck: "false" }), "Three characters such as WGD stay as a standard code. A longer name becomes a 40-character hex code."),
      el("p", { class: "hint", id: "ticker-preview" }, "The code appears here as you type."),
      field("Total supply", input("supply", "text", values.supply, { inputmode: "decimal" }), "The full amount the issuer will send to your distribution account."),
      field("Domain (optional)", input("domain", "text", values.domain, { autocapitalize: "off", spellcheck: "false", placeholder: "example.com" }), "Published on the issuer account so it can match an xrp-ledger.toml file."),
      field("Logo URL (optional)", input("logoUrl", "url", values.logoUrl, { placeholder: "https://" }), "Used in the toml note. It is not stored on the ledger."),
      el("fieldset", { class: "choice" }, [
        el("legend", {}, "Issuer account after the supply is sent"),
        radio("blackhole", "no", "Keep the issuer active", !values.blackhole),
        radio("blackhole", "yes", "I want the option to lock it permanently", Boolean(values.blackhole)),
        el("p", { class: "hint" }, "Locking is a separate step with its own warning. Choosing it here does not lock anything yet."),
      ]),
    ]),
    el("p", { class: "form-error", id: "form-error", role: "alert" }),
    el("div", { class: "actions" }, [
      el("button", { type: "submit", class: "btn primary" }, "Save order"),
    ]),
  ])
  const ticker = form.querySelector('[name="ticker"]')
  const preview = form.querySelector("#ticker-preview")
  const showTicker = () => {
    const result = encodeCurrencyCode(ticker.value)
    preview.textContent = describeCurrency(result)
  }
  ticker.addEventListener("input", showTicker)
  showTicker()
  form.addEventListener("change", () => {
    const service = new FormData(form).get("service") || "xrpl"
    form.querySelector("#token-fields").hidden = service === "xpr"
    const hint = form.querySelector("#service-fee-hint")
    if (hint) hint.textContent = serviceFeeSentence(service)
  })
  form.addEventListener("input", () => saveDraft(readForm(form)))
  form.addEventListener("submit", (event) => {
    event.preventDefault()
    const error = form.querySelector("#form-error")
    const next = validate(readForm(form))
    if (next.error) {
      error.textContent = next.error
      return
    }
    const existing = loadOrder()
    const order = {
      id: existing?.id || createOrderId(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      network: getNetworkId(),
      ...next.value,
      payment: null,
      steps: {},
    }
    saveOrder(order)
    clearDraft()
    clearSignResult()
    render()
  })
  return form
}

function payCard(order) {
  const service = order.service || "xrpl"
  const fee = describeFee(siteConfig, service)
  const network = NETWORKS[order.network] || NETWORKS.testnet
  const wrongNetwork = getNetworkId() !== order.network
  const memo = feeMemo(`${order.id}-${service}`, order.network)
  const tx = fee.ok && session?.account
    ? buildFeePayment({ account: session.account, destination: fee.address, drops: fee.drops, memo })
    : null
  return el("section", { class: "card" }, [
    el("h2", {}, "Pay the service fee"),
    el("p", {}, `Order ${order.id}. Service: ${serviceLabel(service)}. The public memo will be ${memo}. Your email is not included.`),
    fee.ok ? el("p", { class: "fee-figure" }, [
      el("span", { class: "fee-amount" }, `${fee.amount} XRP`),
      el("span", { class: "mono" }, fee.address),
    ]) : el("div", {}, fee.gaps.map((gap) => statusBox("bad", "Config", gap))),
    wrongNetwork ? statusBox("bad", "Network", `This order was saved on ${network.label}. Switch the toggle before you pay.`) : null,
    !session ? statusBox("wait", "Wallet", "Connect the account that will pay the fee.") : null,
    ...signatureBits("fee"),
    tx ? txPreview(tx) : null,
    el("div", { class: "actions" }, [
      el("button", {
        type: "button",
        class: "btn primary",
        disabled: !fee.ok || !session || wrongNetwork || Boolean(loadPending()),
        onClick: () => pay(order, fee, memo),
      }, `Pay ${fee.amount || ""} XRP`.trim()),
      el("button", { type: "button", class: "btn ghost", onClick: resetOrder }, "Start over"),
    ]),
    fee.email ? el("p", { class: "hint" }, "After the payment validates, you can email the summary. Nothing is sent until you choose to.") : null,
  ])
}

async function pay(order, fee, memo) {
  clearSignResult()
  try {
    await requestSignature({
      purpose: "fee",
      label: "Service fee",
      instruction: `Pay the ${siteConfig.siteName} service fee. The public memo is your order id. Your email is not on this transaction.`,
      networkId: order.network,
      tx: buildFeePayment({
        account: session.account,
        destination: fee.address,
        drops: fee.drops,
        memo,
      }),
    })
    render()
  } catch (error) {
    const card = body.querySelector(".card:last-of-type")
    card?.prepend(statusBox("bad", "Payment", error.message))
  }
}

function paidCard(order) {
  const summary = summaryText(order)
  return el("section", { class: "card" }, [
    statusBox("ok", "Fee validated", `${order.payment.engineResult} · ${order.payment.hash}`),
    el("h2", {}, order.tokenName || serviceLabel(order.service || "xrpl")),
    el("p", {}, summary),
    el("div", { class: "actions" }, [
      describeFee().email ? el("a", { class: "btn ghost", href: mailto(order, summary) }, "Email this summary") : null,
      el("button", { type: "button", class: "btn ghost", onClick: (event) => copyText(summary, event.currentTarget) }, "Copy summary"),
      el("button", { type: "button", class: "btn ghost", onClick: resetOrder }, "Start a different order"),
    ]),
  ])
}

function signatureBits(purpose) {
  const pending = loadPending()
  const result = loadSignResult()
  const nodes = []
  if (pending?.purpose === purpose) {
    nodes.push(statusBox("wait", "Waiting for your wallet", pending.pushed
      ? "Xaman should have a request waiting. You can also open it from here."
      : "Open Xaman and approve the request. This page will continue after the ledger validates it."))
    if (pending.openUrl) nodes.push(el("a", { class: "btn primary", href: pending.openUrl }, "Open in Xaman"))
    if (pending.qr) nodes.push(el("img", { class: "qr", src: pending.qr, alt: "QR code for the Xaman request" }))
  }
  if (result?.purpose === purpose && result.status !== "validated") {
    nodes.push(statusBox("bad", result.engineResult || "Not validated", `${result.message || "The transaction did not validate."}${result.hash ? ` ${result.hash}` : ""}`))
  }
  return nodes
}

function applyFeeResult() {
  const result = loadSignResult()
  const order = loadOrder()
  if (!result || result.purpose !== "fee" || !order) return
  if (result.status === "validated" && result.engineResult === "tesSUCCESS") {
    order.payment = { hash: result.hash, engineResult: result.engineResult, at: new Date().toISOString() }
    saveOrder(order)
    clearSignResult()
  }
}

function resetOrder() {
  if (!window.confirm("Clear this order from this browser?")) return
  clearOrder()
  clearDraft()
  clearSignResult()
  render()
}

function readForm(form) {
  const data = new FormData(form)
  return {
    customerName: String(data.get("customerName") || "").trim(),
    email: String(data.get("email") || "").trim(),
    service: String(data.get("service") || "xrpl"),
    tokenName: String(data.get("tokenName") || "").trim(),
    ticker: String(data.get("ticker") || "").trim(),
    supply: String(data.get("supply") || "").trim(),
    domain: String(data.get("domain") || "").trim(),
    logoUrl: String(data.get("logoUrl") || "").trim(),
    blackhole: data.get("blackhole") === "yes",
  }
}

function validate(input) {
  if (input.customerName.length < 1 || input.customerName.length > 80) return { error: "Enter your name." }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return { error: "Enter an email address." }
  const service = ["xrpl", "xpr", "both"].includes(input.service) ? input.service : ""
  if (!service) return { error: "Choose a service." }
  const wantsToken = service !== "xpr"
  let token = {
    tokenName: "",
    tickerInput: "",
    currencyCode: "",
    currencyForm: "",
    supply: "",
    domain: "",
    logoUrl: "",
    blackhole: false,
  }
  if (wantsToken) {
    if (input.tokenName.length < 1 || input.tokenName.length > 40) return { error: "Enter a token name, up to 40 characters." }
    const currency = encodeCurrencyCode(input.ticker)
    if (!currency.ok) return { error: currency.error }
    let supply = ""
    try {
      supply = normalizeIssuedValue(input.supply)
    } catch (error) {
      return { error: error.message }
    }
    if (input.domain) {
      try {
        encodeDomain(input.domain)
      } catch (error) {
        return { error: error.message }
      }
    }
    let logoUrl = ""
    if (input.logoUrl) {
      logoUrl = safeMediaSrc(input.logoUrl)
      if (!logoUrl.startsWith("https://")) return { error: "The logo URL must start with https://." }
    }
    token = {
      tokenName: input.tokenName,
      tickerInput: currency.ticker,
      currencyCode: currency.code,
      currencyForm: currency.form,
      supply,
      domain: input.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase(),
      logoUrl,
      blackhole: input.blackhole,
    }
  }
  return {
    value: {
      customerName: input.customerName,
      email: input.email,
      service,
      ...token,
    },
  }
}

function summaryText(order) {
  return [
    `Order: ${order.id}`,
    `Service: ${serviceLabel(order.service || "xrpl")}`,
    `Network: ${order.network}`,
    `Name: ${order.customerName}`,
    `Email: ${order.email}`,
    `Token: ${order.tokenName}`,
    `Ticker: ${order.tickerInput}`,
    `Ledger code: ${order.currencyCode}`,
    `Supply: ${order.supply}`,
    `Domain: ${order.domain || "(none)"}`,
    `Logo: ${order.logoUrl || "(none)"}`,
    `Lock issuer: ${order.blackhole ? "yes, after confirmation" : "no"}`,
    `Fee transaction: ${order.payment?.hash || "(not paid)"}`,
  ].join("\n")
}

function mailto(order, summary) {
  const email = describeFee().email
  const subject = encodeURIComponent(`${siteConfig.siteName} order ${order.id}`)
  const body = encodeURIComponent(summary)
  return `mailto:${email}?subject=${subject}&body=${body}`
}

function input(name, type, value, attrs = {}) {
  return el("input", { name, id: name, type, value: value || "", ...attrs })
}

function serviceLabel(service) {
  if (service === "xpr") return "XPR Network and Metal X coaching"
  if (service === "both") return "XRPL token launch and XPR coaching"
  return "XRPL token launch"
}

function serviceFeeSentence(service) {
  const amount = serviceAmount(service)
  if (!amount) return "That fee is not set in site.config.js yet. You can still save the order. Payment stays off until the amount and address are filled in."
  return `The fee for this choice is ${amount} XRP, paid to the address in site.config.js.`
}

function nextLinks(order) {
  const service = order.service || "xrpl"
  return [
    service !== "xpr" ? el("a", { class: "btn primary", href: "./setup.html" }, "Continue to XRPL setup") : null,
    service !== "xrpl" ? el("a", { class: "btn primary", href: "./xpr.html" }, "Open the XPR guide") : null,
  ]
}

function radio(name, value, label, checked) {
  return el("label", { class: "radio" }, [
    el("input", { type: "radio", name, value, checked }),
    el("span", {}, label),
  ])
}
