import { siteConfig } from "../../site.config.js"
import { packageIncludes } from "../../content/package.js"
import { learnPage } from "../../content/learn.js"
import { xpmarketLogoNote, xpmarketSite } from "../../content/faq.js"
import { whyNow } from "../../content/why-now.js"
import { describeCurrency, encodeCurrencyCode } from "../lib/currency.js"
import { describeFee, feePaymentPlan, serviceAmount } from "../lib/fee.js"
import { normalizeIssuedValue } from "../lib/amount.js"
import { getNetworkId, clearDraft, clearOrder, clearSignResult, loadDraft, loadOrder, loadPending, loadSignResult, saveDraft, saveOrder } from "../lib/storage.js"
import { NETWORKS } from "../lib/network.js"
import { createOrderId, safeMediaSrc } from "../lib/order.js"
import { connectProvider, requestSignature } from "../lib/sign.js"
import { xamanKeyReady } from "../lib/xaman.js"
import { encodeDomain, feeMemo } from "../lib/transactions.js"
import { getClient } from "../lib/ledger.js"
import { fetchReserves } from "../lib/verify.js"
import { fundingGuide } from "../lib/reserves.js"
import { copyText, el, field, fill, statusBox, txPreview } from "../ui/dom.js"
import { contactBlock } from "../ui/contact.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { mountWallet } from "../ui/wallet.js"

const main = mountPage("order")
setPageMeta({
  title: `Order · ${siteConfig.siteName}`,
  description: `Order the West Star Launch package. You keep the keys and sign the fee in your own wallet.`,
})

const walletHost = el("div")
const body = el("div")
main.append(walletHost, body)
let session = null
let reserves = null
let reserveError = ""
let reservesLoading = true
mountWallet(walletHost, (next) => {
  session = next
  render()
})

applyFeeResult()
render()
loadReserves()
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
      el("h1", {}, "Launch package"),
      el("p", {}, "Your name and email stay in this browser. The ledger only sees the XRP payment and a short order id."),
      el("p", { id: "why-teaser" }, [
        whyNow.teaser,
        " ",
        el("a", { href: "./learn.html#why-now" }, "Why now: how payments are changing"),
      ]),
      expectBox(),
      contactBlock(),
    ]),
    order?.payment ? paidCard(order) : formCard(draft || order || {}),
    order && !order.payment ? payCard(order) : null,
    order?.payment ? el("div", { class: "actions" }, nextLinks(order)) : null,
  ])
}

function expectBox() {
  const amount = serviceAmount("package")
  return el("section", { class: "card", id: "what-youll-pay" }, [
    el("h2", {}, "What you'll pay and what to expect"),
    el("ul", { class: "plain" }, [
      el("li", {}, amount && describeFee().address
        ? `The package fee is ${amount} XRP, paid on Mainnet to ${describeFee().address}. It is one flat fee. Its dollar value moves when the price of XRP moves. It is not sent on Testnet. You will see this amount and address again before you sign.`
        : "The package fee will be shown here before you sign. It is one flat fee in XRP, paid on Mainnet, so its dollar value moves with the price of XRP. It is not sent on Testnet."),
      el("li", {}, reserveLine()),
      el("li", {}, "The ledger also charges a small transaction fee each time you sign. That fee is separate from the package, and it is tiny next to the reserve."),
      el("li", {}, poolLine()),
      el("li", {}, xpmarketLogoNote),
      el("li", {}, "A website for the toml file is optional. If you want explorers to match the file to a domain, you need a domain and a host of your own. West Star Launch prepares and checks the file. It does not sell a domain or include hosting."),
      el("li", {}, "You sign every XRP Ledger step in Xaman, or in GemWallet or Crossmark if you use those. This site never holds your keys, and it has nowhere to paste a recovery phrase. The XPR account is created in the official WebAuth app."),
    ]),
    el("h3", {}, "After you order"),
    el("ol", { class: "plain" }, [
      el("li", {}, "You save the order: your name, email, token details, and the clawback and escrow choices. Those choices start off."),
      el("li", {}, "You connect your wallet and approve the package fee. Nothing is spent until you approve it, and the page waits until the ledger validates the payment."),
      el("li", {}, "You copy two public addresses from Xaman, an issuer and a distribution account, and you sign each setup step yourself."),
      el("li", {}, "The liquidity page explains the pool. If you add liquidity, you choose the amounts and you sign that too."),
      el("li", {}, "The XPR Network and Metal X part is coaching. You create the WebAuth account yourself."),
      el("li", {}, "We prepare the toml file. You publish it only if you have a site, or you decide to get one."),
    ]),
    el("p", {}, el("a", { href: xpmarketSite, rel: "noopener noreferrer" }, "XPMarket, for the current logo-refresh price")),
  ])
}

function poolLine() {
  const base = "If you open a liquidity pool, you choose how much XRP, or another asset such as a stablecoin, to put in. That amount is yours. It is not part of the package fee, and this site does not set it. Creating the pool also burns one owner-reserve amount of XRP as its transaction cost. A normal signature costs a tiny fraction of an XRP."
  if (!reserves) return base
  return `${base} The owner reserve just read from the ledger is ${reserves.ownerXrp} XRP, so that is the burn for opening a pool right now. It can change when the network votes.`
}

function reserveLine() {
  if (reservesLoading) return "Your own XRP, beyond the fee, also covers account reserves. The current reserve numbers are loading from the ledger."
  if (reserveError || !reserves) return "Your own XRP, beyond the fee, also covers account reserves and the ledger's small transaction fees. The reserve numbers could not be read just now. The setup page reads the same figures."
  const guide = fundingGuide(reserves, "0")
  const network = NETWORKS[getNetworkId()] || NETWORKS.testnet
  return `Your own XRP, beyond the fee. On ${network.label}, the ledger currently requires a reserve of ${reserves.baseXrp} XRP for each account, plus ${reserves.ownerXrp} XRP for each item an account owns. Before any XRP goes into a pool, plan on about ${guide.issuerMin} XRP in the issuer account and ${guide.distributionMin} XRP in the distribution account. You cannot spend the reserve itself.`
}

function formCard(values = {}) {
  const form = el("form", { class: "card", novalidate: "true" }, [
    el("h2", {}, values?.id ? "Order details" : "New order"),
    el("p", {}, serviceFeeSentence()),
    el("ul", { class: "plain" }, packageIncludes.map((item) => el("li", {}, item))),
    field("Your name", input("customerName", "text", values.customerName, { autocomplete: "name", required: "true", maxlength: "80" })),
    field("Email", input("email", "email", values.email, { autocomplete: "email", required: "true", maxlength: "120" }), "Used only if you choose to email the order. It is not written on the ledger."),
    field("Token name", input("tokenName", "text", values.tokenName, { maxlength: "40" }), "The display name. The ledger itself stores the ticker, not this sentence."),
    field("Ticker", input("ticker", "text", values.ticker || values.tickerInput, { maxlength: "20", autocapitalize: "characters", spellcheck: "false" }), "Three characters such as WSL stay as a standard code. A longer name becomes a 40-character hex code."),
    el("p", { class: "hint", id: "ticker-preview" }, "The code appears here as you type."),
    field("Total supply", input("supply", "text", values.supply, { inputmode: "decimal" }), "The full amount the issuer will send to your distribution account."),
    field("Domain (optional)", input("domain", "text", values.domain, { autocapitalize: "off", spellcheck: "false", placeholder: "example.com" }), "Only if you already have a website, or you choose to buy a domain and hosting yourself. We prepare the file. We do not register a domain or host it."),
    field("Logo URL (optional)", input("logoUrl", "url", values.logoUrl, { placeholder: "https://" }), "The custom logo for the package. It is not stored on the ledger."),
    el("fieldset", { class: "choice" }, [
      el("legend", {}, "Issuer account after the supply is sent"),
      radio("blackhole", "no", "Keep the issuer active", !values.blackhole),
      radio("blackhole", "yes", "I want the option to lock it permanently", Boolean(values.blackhole)),
      el("p", { class: "hint" }, "Locking is a separate step with its own warning. Choosing it here does not lock anything yet."),
    ]),
    el("fieldset", { class: "choice", id: "clawback-choice" }, [
      el("legend", {}, "Clawback"),
      radio("clawback", "no", "Don't enable", !values.clawback),
      radio("clawback", "yes", "Enable", Boolean(values.clawback)),
      el("p", { class: "hint" }, learnPage.clawback.choice),
      el("p", {}, learnPage.clawback.prompt),
      el("a", { href: "./learn.html#clawback" }, "Read the clawback guide"),
      el("p", { class: "hint" }, "This has to be signed before any trust line exists, and it cannot be turned off. On the practice Testnet this site uses, clawback was not turned on when last checked, so that signature is expected to fail there."),
    ]),
    el("fieldset", { class: "choice", id: "locking-choice" }, [
      el("legend", {}, "Allow Trust Line Locking"),
      radio("locking", "no", "Don't enable", !values.trustLineLocking),
      radio("locking", "yes", "Enable, so tokens can be escrowed", Boolean(values.trustLineLocking)),
      el("p", { class: "hint" }, "Needed before a holder can lock your token in an escrow. You can turn it off later. Escrows already open can still be finished. The longer reading is on the Learn page."),
      el("a", { href: "./learn.html#escrow" }, "Read the escrow guide"),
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
  const service = order.service || "package"
  const fee = describeFee(siteConfig, service)
  const xamanReady = xamanKeyReady()
  const memo = feeMemo(`${order.id}-${service}`, "mainnet")
  const plan = fee.ok && session?.account
    ? feePaymentPlan({ account: session.account, memo })
    : null
  return el("section", { class: "card" }, [
    el("h2", {}, "Pay the service fee"),
    el("p", {}, `Order ${order.id}. The public memo will be ${memo}. Your email is not included.`),
    fee.ok ? el("p", { class: "fee-figure" }, [
      el("span", { class: "fee-amount" }, `${fee.amount} XRP`),
      el("span", {}, "Mainnet payment to"),
      el("span", { class: "mono" }, fee.address),
    ]) : el("div", {}, [
      statusBox("wait", "Payment", "Payment isn't open yet. West Star Launch's XRP address will be shown here before you sign."),
      ...(import.meta.env?.DEV ? fee.gaps.map((gap) => statusBox("bad", "Config", gap)) : []),
    ]),
    fee.ok ? el("p", {}, `This is a real Mainnet payment of ${fee.amount} XRP to ${fee.address}. It is not sent on Testnet. You will see this amount and address in Xaman before you sign. Token setup stays on ${NETWORKS[getNetworkId()].label} until you change the toggle.`) : null,
    !xamanReady ? statusBox("wait", "Payment", "The pay button stays off until Xaman sign-in is turned on. The amount and address above are the Mainnet payment you will sign.") : null,
    xamanReady && !session ? el("p", {}, "Pay opens Xaman. The amount and address above are the Mainnet payment you will approve.") : null,
    ...signatureBits("fee"),
    plan ? txPreview(plan.tx) : null,
    el("div", { class: "actions" }, [
      el("button", {
        type: "button",
        class: "btn primary",
        disabled: !fee.ok || !xamanReady || Boolean(loadPending()),
        onClick: () => pay(order, memo),
      }, `Pay ${fee.amount || ""} XRP`.trim()),
      el("button", { type: "button", class: "btn ghost", onClick: resetOrder }, "Start over"),
    ]),
    fee.email ? el("p", { class: "hint" }, "After the payment validates, you can email the summary. Nothing is sent until you choose to.") : null,
  ])
}

async function pay(order, memo) {
  clearSignResult()
  try {
    if (!session?.account) {
      session = await connectProvider("xaman")
      render()
      if (!session?.account) return
    }
    const plan = feePaymentPlan({ account: session.account, memo })
    await requestSignature({
      purpose: "fee",
      label: "Service fee",
      instruction: `Pay ${describeFee().amount} XRP on Mainnet to ${plan.tx.Destination}. The public memo is your order id. Your email is not on this transaction. This is not a Testnet payment.`,
      networkId: plan.networkId,
      tx: plan.tx,
    })
    render()
  } catch (error) {
    if (/redirect|authorize/i.test(error?.message || "")) return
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
    service: "package",
    tokenName: String(data.get("tokenName") || "").trim(),
    ticker: String(data.get("ticker") || "").trim(),
    supply: String(data.get("supply") || "").trim(),
    domain: String(data.get("domain") || "").trim(),
    logoUrl: String(data.get("logoUrl") || "").trim(),
    blackhole: data.get("blackhole") === "yes",
    clawback: data.get("clawback") === "yes",
    trustLineLocking: data.get("locking") === "yes",
  }
}

function validate(input) {
  if (input.customerName.length < 1 || input.customerName.length > 80) return { error: "Enter your name." }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return { error: "Enter an email address." }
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
  return {
    value: {
      customerName: input.customerName,
      email: input.email,
      service: "package",
      tokenName: input.tokenName,
      tickerInput: currency.ticker,
      currencyCode: currency.code,
      currencyForm: currency.form,
      supply,
      domain: input.domain.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase(),
      logoUrl,
      blackhole: input.blackhole,
      clawback: input.clawback,
      trustLineLocking: input.trustLineLocking,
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
    `Clawback: ${order.clawback ? "enable" : "off"}`,
    `Allow Trust Line Locking: ${order.trustLineLocking ? "enable" : "off"}`,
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

function serviceLabel() {
  return "Launch package"
}

function serviceFeeSentence() {
  const amount = serviceAmount("package")
  if (!amount) {
    return import.meta.env?.DEV
      ? "The package fee is not set in site.config.js yet. You can still save the order. Payment stays off until the amount and address are filled in."
      : "The package fee will be shown before you sign. You can still save the order."
  }
  return `The package fee is ${amount} XRP, paid to West Star Launch's XRP address (shown before you sign).`
}

function nextLinks() {
  return [
    el("a", { class: "btn primary", href: "./setup.html" }, "Continue to XRPL setup"),
    el("a", { class: "btn ghost", href: "./liquidity.html" }, "Liquidity lesson"),
    el("a", { class: "btn ghost", href: "./xpr.html" }, "XPR and Metal X guide"),
  ]
}

async function loadReserves() {
  reservesLoading = true
  try {
    const client = await getClient(getNetworkId())
    reserves = await fetchReserves(client)
    reserveError = ""
  } catch (error) {
    reserveError = error.message || "The ledger did not respond."
  } finally {
    reservesLoading = false
    render()
  }
}

function radio(name, value, label, checked) {
  return el("label", { class: "radio" }, [
    el("input", { type: "radio", name, value, checked }),
    el("span", {}, label),
  ])
}
