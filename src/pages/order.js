import { siteConfig } from "../../site.config.js"
import { packageIncludes } from "../../content/package.js"
import { learnPage } from "../../content/learn.js"
import { tomlLogoNote, swapPage } from "../../content/faq.js"
import { whyNow } from "../../content/why-now.js"
import { describeCurrency, encodeCurrencyCode } from "../lib/currency.js"
import { describeFee, feePaymentPlan, foundingRateLabel, returningClientNote, tokenPaymentPlan } from "../lib/fee.js"
import { dropsToXrp, normalizeIssuedValue } from "../lib/amount.js"
import { fetchXrpUsd } from "../lib/price.js"
import {
  checkFeePayment, extractTxId, formatUsd, formatXrpAmount, isAwaiting, priceUsable, tokenIntent, xrpIntent, xrpQuote,
} from "../lib/payment.js"
import { getNetworkId, clearDraft, clearOrder, clearSignResult, loadDraft, loadOrder, loadPending, loadSignResult, saveDraft, saveOrder, saveSignResult } from "../lib/storage.js"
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
import { kycBlocks, kycGateAction } from "../ui/kyc-gate-ui.js"

const ALERT_LINE = "Double-check the address. Crypto payments can't be reversed."
let priceQuote = null
let priceError = ""
let priceLoading = true
let verifying = false
let verifyError = ""
let ackEth = false
let ackXpr = false
let xprSymbol = "XMD"
const typed = { eth: "", xpr: "" }
const manualError = { eth: "", xpr: "" }
const tokenLines = {}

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
}, { gatePage: "order" })

render()
applyFeeResult()
loadReserves()
window.addEventListener("wgd-sign", (event) => {
  if (event.detail?.purpose !== "fee" && event.detail?.phase !== "done") return
  if (event.detail?.purpose === "fee" || event.detail?.result?.purpose === "fee") {
    render()
    applyFeeResult()
  }
})

function render() {
  const order = loadOrder()
  const draft = loadDraft()
  fill(body, [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "Order"),
      el("h1", {}, "Launch package"),
      el("p", {}, "Your name and email stay in this browser. A payment on a blockchain only shows your wallet, the amount and a short order id."),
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
  return el("section", { class: "card", id: "what-youll-pay" }, [
    el("h2", {}, "What you'll pay and what to expect"),
    el("ul", { class: "plain" }, [
      el("li", {}, "The package fee is the " + foundingRateLabel() + ", kept by West Star Launch. It includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata for free indexing on Xaman and XRPLMeta."),
      el("li", { id: "returning-client-rate" }, returningClientNote()),
      el("li", {}, "You can pay in XRP, USDC or RLUSD on the XRP Ledger, USDC on Ethereum, or XMD or XUSDT on XPR Network. Each option shows its exact network, coin, address and a warning. The XRP amount is the dollar fee at the live price plus a 1% buffer, and it is locked when you tap Pay."),
      el("li", {}, reserveLine()),
      el("li", {}, "The ledger also charges a small transaction fee each time you sign. That fee is separate from the package, and it is tiny next to the reserve."),
      el("li", {}, poolLine()),
      el("li", {}, tomlLogoNote),
      el("li", {}, "A website for the toml file is optional. If you want explorers to match the file to a domain, you need a domain and a host of your own. West Star Launch prepares and checks the file. It does not sell a domain or include hosting."),
      el("li", {}, "You sign every XRP Ledger step in Xaman, or in GemWallet or Crossmark if you use those. This site never holds your keys, and it has nowhere to paste a recovery phrase. The XPR account is created in the official WebAuth app."),
    ]),
    el("h3", {}, "After you order"),
    el("ol", { class: "plain" }, [
      el("li", {}, "You save the order: your name, email, token details, and the clawback and escrow choices. Those choices start off."),
      el("li", {}, "You pick one way to pay. For XRP, USDC or RLUSD on the XRP Ledger you approve the payment in Xaman, and the page checks the ledger for the right destination, coin, issuer and amount before it counts. For USDC on Ethereum or XMD or XUSDT on XPR Network you send from your own wallet and paste the transaction id. That order waits for the owner to confirm it, and setup is open meanwhile."),
      el("li", {}, "You copy two public addresses from Xaman, an issuer and a distribution account, and you sign each setup step yourself."),
      el("li", {}, "The liquidity page explains the pool. If you add liquidity, you choose the amounts and you sign that too."),
      el("li", {}, "The XPR Network and Metal X part is coaching. You create the WebAuth account yourself."),
      el("li", {}, "We prepare the toml file. You publish it only if you have a site, or you decide to get one."),
    ]),
    el("p", {}, el("a", { href: swapPage }, "West Star Swap")),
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
    el("p", { class: "hint", id: "returning-client-note" }, returningClientNote()),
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

// ---- Payment options -------------------------------------------------------------------------
function payConfig() {
  return siteConfig.payment || {}
}

function repaintPay() {
  const host = document.getElementById("pay-card")
  const order = loadOrder()
  if (host && order && !order.payment) host.replaceWith(payCard(order))
}

async function refreshPrice() {
  try {
    priceQuote = await fetchXrpUsd()
    priceError = ""
  } catch (error) {
    priceError = error?.message || "No price source answered."
  }
  priceLoading = false
  repaintPay()
}

async function loadTokenLines() {
  const address = siteConfig.feeAddress
  for (const token of payConfig().xrplTokens || []) {
    try {
      const client = await getClient("mainnet")
      const response = await client.request({ command: "account_lines", account: address, peer: token.issuer, ledger_index: "validated" })
      const line = (response.result.lines || []).find((item) => String(item.currency).toUpperCase() === token.currency)
      tokenLines[token.id] = line && Number(line.limit) > 0 ? "ok" : "missing"
    } catch {
      tokenLines[token.id] = "unknown"
    }
  }
  repaintPay()
}

refreshPrice()
loadTokenLines()
setInterval(() => {
  refreshPrice()
}, 45000)

function copyButton(value, label) {
  return el("button", {
    type: "button",
    class: "btn ghost copy",
    ariaLabel: "Copy " + (label || "value"),
    onClick: (event) => copyText(value, event.currentTarget),
  }, "Copy")
}

function factRow(label, value, { copy = false, mono = false } = {}) {
  return [
    el("dt", {}, label),
    el("dd", {}, [
      el("span", { class: mono ? "mono" : "" }, value),
      copy ? copyButton(value, label) : null,
    ]),
  ]
}

// The high-contrast box that sits at the top of every payment option.
function warnBox(title, lines, facts) {
  return el("div", { class: "warn-box", role: "alert" }, [
    el("p", { class: "warn-title" }, "WARNING: " + title),
    el("ul", { class: "warn-list" }, [...lines, ALERT_LINE].map((line) => el("li", {}, line))),
    el("dl", { class: "warn-facts" }, facts),
  ])
}

// Orders open for payment only for a connected wallet that passed KYC / KYB (or an owner wallet).
function orderWalletVerified() {
  return Boolean(session?.account) && !kycBlocks(session.account)
}

function orderGateNotice() {
  const account = session?.account || ""
  return el("div", { class: "pay-locked", id: "order-kyc-lock" }, [
    kycGateAction(account, "pay for this order"),
    account ? null : el("p", { class: "hint center" }, "Connect the wallet that will place this order in the wallet card above. Payment options open once that wallet is verified."),
  ])
}

function payCard(order) {
  const fee = describeFee()
  const memo = feeMemo(order.id + "-" + (order.service || "package"), "mainnet")
  const pending = loadPending()
  const waiting = pending?.purpose === "fee"
  const usd = fee.amount
  return el("section", { class: "card", id: "pay-card" }, [
    el("h2", {}, "Pay the " + formatUsd(usd) + " fee"),
    el("p", {}, "Order " + order.id + ". The order id is the memo on every payment: " + memo + ". Your email is not included."),
    el("p", {}, "The fee is the " + foundingRateLabel() + ", kept by West Star Launch. It includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata."),
    el("p", { class: "hint" }, returningClientNote()),
    el("p", { class: "warn-note" }, "Pick ONE way to pay. Each option below lists the exact network, coin and address. " + ALERT_LINE),
    fee.ok ? null : el("div", {}, [
      statusBox("wait", "Payment", "Payment isn't open yet. The fee settings need attention before anyone can pay."),
      ...(import.meta.env?.DEV ? fee.gaps.map((gap) => statusBox("bad", "Config", gap)) : []),
    ]),
    fee.ok && !orderWalletVerified() ? orderGateNotice() : fee.ok ? el("div", { class: "pay-options" }, [
      xrpOption(order, memo, waiting),
      ...(payConfig().xrplTokens || []).map((token) => tokenOption(order, token, memo, waiting)),
      ethereumOption(order),
      xprOption(order, memo),
    ]) : null,
    el("div", { class: "actions" }, [
      el("button", { type: "button", class: "btn ghost", onClick: resetOrder }, "Start over"),
    ]),
  ])
}

function xrpOption(order, memo, waiting) {
  const fee = describeFee()
  const usable = priceUsable(priceQuote) ? priceQuote : null
  const intent = order.paymentIntent?.method === "xrp" && waiting ? order.paymentIntent : null
  const buffer = payConfig().xrpBufferPercent ?? 1
  let quote = null
  if (intent) quote = { drops: intent.minDrops, xrp: dropsToXrp(intent.minDrops), price: intent.priceUsd }
  else if (usable) quote = xrpQuote({ usd: fee.amount, price: usable.price, bufferPercent: buffer })
  const facts = [
    ...factRow("Network", "XRP Ledger Mainnet"),
    ...factRow("Coin", "XRP (the native coin, not a token)"),
    ...factRow("Send to", fee.address, { copy: true, mono: true }),
    ...factRow("Memo / order id", memo, { copy: true, mono: true }),
    ...factRow("Amount", quote ? formatXrpAmount(quote.xrp) + " XRP" + (intent ? " (locked)" : " (estimate until you tap Pay)") : "Not available right now"),
  ]
  const priceLine = intent
    ? "Locked at $" + Number(intent.priceUsd).toFixed(4) + " per XRP (" + intent.priceSource + ")."
    : usable
      ? "Live price used: $" + Number(usable.price).toFixed(4) + " per XRP (" + usable.source + ", " + new Date(usable.at).toLocaleTimeString() + ")."
      : ""
  return el("article", { class: "pay-option" }, [
    el("h3", {}, "1. XRP on the XRP Ledger"),
    warnBox("XRP on XRP Ledger Mainnet only", [
      "The XRP amount is locked at the live price shown when you tap Pay. The price is " + formatUsd(fee.amount) + " worth of XRP.",
      "Send native XRP on the XRP Ledger Mainnet only. Not a token, not another network.",
    ], facts),
    quote ? el("p", {}, [
      priceLine + " Amount: " + formatXrpAmount(quote.xrp) + " XRP, which includes a " + buffer + "% buffer so a small price move does not leave you short. ",
      "The amount is rounded up to 0.01 XRP.",
    ]) : (priceLoading
      ? statusBox("wait", "XRP price", "Reading the live XRP price…")
      : statusBox("bad", "No live XRP price", "There is no live XRP price right now, so paying in XRP is switched off. Pay with USDC or RLUSD on the XRP Ledger, USDC on Ethereum, or XMD or XUSDT on XPR Network instead.")),
    ...signatureBitsFor("xrp"),
    kycBlocks(session?.account) ? kycGateAction(session.account, "pay for this order") : el("div", { class: "actions" }, [
      el("button", {
        type: "button",
        class: "btn primary",
        disabled: !quote || waiting || !xamanKeyReady(),
        onClick: () => payXrpl(order, "xrp"),
      }, quote ? "Pay " + formatXrpAmount(quote.xrp) + " XRP with Xaman" : "XRP payment unavailable"),
    ])
  ])
}

function tokenOption(order, token, memo, waiting) {
  const fee = describeFee()
  const line = tokenLines[token.id]
  const closed = line === "missing"
  const facts = [
    ...factRow("Network", "XRP Ledger Mainnet"),
    ...factRow("Coin", token.label),
    ...factRow("Currency code", token.currency, { mono: true }),
    ...factRow("Issuer (only this one counts)", token.issuer, { copy: true, mono: true }),
    ...factRow("Send to", fee.address, { copy: true, mono: true }),
    ...factRow("Memo / order id", memo, { copy: true, mono: true }),
    ...factRow("Amount", formatNumberText(fee.amount) + " " + token.symbol),
  ]
  return el("article", { class: "pay-option" }, [
    el("h3", {}, (token.id === "usdc" ? "2" : "3") + ". " + token.label + " on the XRP Ledger"),
    warnBox(token.symbol + " from " + token.issuerName + " on XRP Ledger Mainnet only", [
      "Only " + token.symbol + " from the " + token.issuerName + " issuer shown below is accepted. A lookalike token with the same name from any other issuer is NOT payment and will not be credited.",
      "Send exactly " + formatNumberText(fee.amount) + " " + token.symbol + " on the XRP Ledger Mainnet.",
    ], facts),
    el("p", { class: "hint" }, [
      "Issuer checked against ",
      el("a", { href: token.source, rel: "noopener noreferrer" }, token.issuerName + "'s official page"),
      ". You need a " + token.symbol + " trust line and balance in your own wallet.",
    ]),
    closed ? statusBox("wait", "Not open yet", token.symbol + " payments are not switched on for this address yet. Please use another option.") : null,
    ...signatureBitsFor("xrpl-" + token.id),
    kycBlocks(session?.account) ? kycGateAction(session.account, "pay for this order") : el("div", { class: "actions" }, [
      el("button", {
        type: "button",
        class: "btn primary",
        disabled: closed || waiting || !xamanKeyReady(),
        onClick: () => payXrpl(order, "xrpl-" + token.id),
      }, "Pay " + formatNumberText(fee.amount) + " " + token.symbol + " with Xaman"),
    ])
  ])
}

function formatNumberText(value) {
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 })
}

function ethereumOption(order) {
  const eth = payConfig().ethereum
  const fee = describeFee()
  const facts = [
    ...factRow("Network", eth.network + " ONLY"),
    ...factRow("Coin", eth.coin + " (Circle's official USDC)"),
    ...factRow("USDC contract", eth.contract, { copy: true, mono: true }),
    ...factRow("Amount", formatNumberText(fee.amount) + " " + eth.coin),
    ...(ackEth
      ? factRow("Send to", eth.address, { copy: true, mono: true })
      : factRow("Send to", "Hidden until you tick the box below")),
    ...factRow("Order id", order.id + " (Ethereum has no memo field, so paste your transaction hash below and we match it to this order)"),
  ]
  return el("article", { class: "pay-option" }, [
    el("h3", {}, "4. USDC on Ethereum"),
    warnBox("Ethereum network ONLY", [
      "Ethereum network ONLY. Sending on Base, Solana, Polygon, Tron or any other network may be lost forever.",
      "Send USDC on the Ethereum network only. Other networks may be lost.",
    ], facts),
    ackBox("eth-ack", ackEth, (checked) => { ackEth = checked; repaintPay() }),
    ackEth ? manualForm("eth", order, "Transaction hash", "0x…", "After you send, paste the Ethereum transaction hash (it starts with 0x), or the Etherscan link.") : null,
  ])
}

function xprOption(order, memo) {
  const xpr = payConfig().xpr
  const fee = describeFee()
  const chosen = xpr.tokens.find((token) => token.symbol === xprSymbol) || xpr.tokens[0]
  const facts = [
    ...factRow("Network", xpr.network + " ONLY (not XRP Ledger, not Ethereum)"),
    ...factRow("Coin", xpr.tokens.map((token) => token.symbol + " (" + token.name + ", contract " + token.contract + ")").join(" or ")),
    ...factRow("Chosen coin", chosen.symbol + " (contract " + chosen.contract + ")"),
    ...factRow("Amount", formatNumberText(fee.amount) + " " + chosen.symbol),
    ...(ackXpr
      ? factRow("Send to account", xpr.account, { copy: true, mono: true })
      : factRow("Send to account", "Hidden until you tick the box below")),
    ...factRow("Memo / order id", order.id, { copy: true, mono: true }),
  ]
  return el("article", { class: "pay-option" }, [
    el("h3", {}, "5. Metal Dollar (XMD) or USDT (XUSDT) on XPR Network"),
    warnBox("XPR Network, XMD or XUSDT only", [
      "XMD or XUSDT only, to the XPR Network account " + xpr.account + ". Do not send XPR, XUSDC, or any other token.",
      "Put the order id " + order.id + " in the memo field of the transfer.",
    ], facts),
    el("fieldset", { class: "choice" }, [
      el("legend", {}, "Which coin will you send?"),
      ...xpr.tokens.map((token) => el("label", {}, [
        el("input", {
          type: "radio",
          name: "xpr-coin",
          value: token.symbol,
          checked: token.symbol === chosen.symbol,
          onChange: () => { xprSymbol = token.symbol; repaintPay() },
        }),
        " " + token.symbol + " (" + token.name + ")",
      ])),
    ]),
    ackBox("xpr-ack", ackXpr, (checked) => { ackXpr = checked; repaintPay() }),
    ackXpr ? manualForm("xpr", order, "Transaction ID", "64-character transaction id", "After you send, paste the XPR Network transaction id, or the explorer link.") : null,
  ])
}

function ackBox(id, checked, onToggle) {
  return el("label", { class: "ack", for: id }, [
    el("input", { type: "checkbox", id, checked, onChange: (event) => onToggle(event.currentTarget.checked) }),
    " I understand I must use this exact network",
  ])
}

function manualForm(kind, order, label, placeholder, hint) {
  const method = kind === "eth" ? "eth-usdc" : "xpr"
  const input = el("input", {
    type: "text",
    id: kind + "-hash",
    value: typed[kind],
    placeholder,
    autocomplete: "off",
    spellcheck: "false",
    autocapitalize: "off",
    onInput: (event) => { typed[kind] = event.currentTarget.value },
  })
  return el("div", { class: "manual" }, [
    field(label, input, hint),
    manualError[kind] ? el("p", { class: "form-error", role: "alert" }, manualError[kind]) : null,
    el("button", { type: "button", class: "btn primary", onClick: () => submitManual(order, kind, method) }, "I sent it: submit the " + label.toLowerCase()),
    el("p", { class: "hint" }, "This saves your order as payment submitted, awaiting the owner's confirmation. Setup opens now. The owner checks the blockchain and confirms."),
  ])
}

function submitManual(order, kind, method) {
  const id = extractTxId(method, typed[kind])
  if (!id) {
    manualError[kind] = kind === "eth"
      ? "That is not an Ethereum transaction hash. It starts with 0x and has 64 more characters."
      : "That is not an XPR Network transaction id. It is 64 letters and numbers."
    repaintPay()
    return
  }
  manualError[kind] = ""
  const fee = describeFee()
  const current = loadOrder()
  const coin = kind === "eth" ? "USDC on Ethereum" : xprSymbol + " on XPR Network"
  current.payment = {
    method,
    status: "awaiting",
    engineResult: "awaiting",
    hash: id,
    coin,
    amount: fee.amount,
    at: new Date().toISOString(),
  }
  saveOrder(current)
  render()
}

function signatureBitsFor(optionId) {
  const pending = loadPending()
  const result = loadSignResult()
  const intent = loadOrder()?.paymentIntent
  const mine = intent?.method === optionId
  const nodes = []
  if (!mine) return nodes
  if (pending?.purpose === "fee" || (result?.purpose === "fee" && result.status !== "validated")) nodes.push(...signatureBits("fee"))
  if (verifying) nodes.push(statusBox("wait", "Checking the ledger", "Your payment validated. Checking the destination, coin, issuer and amount before it counts."))
  if (verifyError) nodes.push(statusBox("bad", "Could not check the payment", verifyError))
  return nodes
}

async function payXrpl(order, optionId) {
  clearSignResult()
  verifyError = ""
  try {
    if (!session?.account) {
      session = await connectProvider("xaman")
      render()
      if (!session?.account) return
    }
    const fee = describeFee()
    const memo = feeMemo(order.id + "-" + (order.service || "package"), "mainnet")
    let plan
    let intent
    let instruction
    if (optionId === "xrp") {
      let live = null
      try {
        live = await fetchXrpUsd()
        priceQuote = live
        priceError = ""
      } catch {
        live = priceUsable(priceQuote) ? priceQuote : null
      }
      if (!live || !priceUsable(live)) {
        throw new Error("There is no live XRP price right now, so paying in XRP is switched off. Pay with USDC or RLUSD on the XRP Ledger, or another option.")
      }
      const quote = xrpQuote({ usd: fee.amount, price: live.price, bufferPercent: payConfig().xrpBufferPercent ?? 1 })
      plan = feePaymentPlan({ account: session.account, memo, drops: quote.drops })
      intent = xrpIntent({ memo, quote, source: live.source, at: live.at })
      instruction = "Pay " + quote.xrp + " XRP (" + formatUsd(fee.amount) + " at $" + live.price.toFixed(4) + " per XRP, locked) on XRPL Mainnet to " + plan.tx.Destination + ". Memo: " + memo + "."
    } else {
      const tokenId = optionId.replace(/^xrpl-/, "")
      plan = tokenPaymentPlan({ account: session.account, memo, tokenId })
      intent = tokenIntent({ token: plan.token, memo })
      instruction = "Pay " + fee.amount + " " + plan.token.symbol + " (issuer " + plan.token.issuer + ") on XRPL Mainnet to " + plan.tx.Destination + ". Memo: " + memo + "."
    }
    intent.sender = session.account
    const current = loadOrder()
    current.paymentIntent = intent
    saveOrder(current)
    await requestSignature({
      purpose: "fee",
      label: "Service fee",
      instruction,
      networkId: plan.networkId,
      tx: plan.tx,
    })
    render()
  } catch (error) {
    if (/redirect|authorize/i.test(error?.message || "")) return
    const card = body.querySelector("#pay-card")
    card?.prepend(statusBox("bad", "Payment", error.message))
  }
}

function paidCard(order) {
  const summary = summaryText(order)
  const payment = order.payment
  const awaiting = isAwaiting(order)
  return el("section", { class: "card" }, [
    awaiting
      ? statusBox("wait", "Payment submitted, awaiting the owner's confirmation", (payment.coin || "Payment") + ". Transaction: " + payment.hash + ". Setup is open now. The owner confirms this payment on the blockchain. If it cannot be found, you will be contacted at your email.")
      : statusBox("ok", "Payment verified on the ledger", (payment.delivered ? payment.delivered + ". " : "") + "Transaction: " + payment.hash),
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

async function applyFeeResult() {
  const result = loadSignResult()
  const order = loadOrder()
  if (!result || result.purpose !== "fee" || !order || order.payment || verifying) return
  if (result.status !== "validated" || result.engineResult !== "tesSUCCESS") return
  verifying = true
  verifyError = ""
  repaintPay()
  try {
    const intent = order.paymentIntent
    if (!intent) throw new Error("This payment was not started from this order, so it was not counted. Contact us with the transaction hash " + result.hash + ".")
    const client = await getClient("mainnet")
    const response = await client.request({ command: "tx", transaction: result.hash })
    const check = checkFeePayment(response.result, intent, { sender: intent.sender })
    const latest = loadOrder()
    if (!latest || latest.id !== order.id) return
    if (check.ok) {
      latest.payment = {
        method: intent.method,
        status: "verified",
        engineResult: "tesSUCCESS",
        hash: result.hash,
        delivered: check.delivered,
        at: new Date().toISOString(),
      }
      saveOrder(latest)
      clearSignResult()
    } else {
      saveSignResult({ purpose: "fee", status: "failed", engineResult: "Not accepted", message: check.reason, hash: result.hash })
    }
  } catch (error) {
    verifyError = error?.message || "The ledger could not be read. Reload this page to check again."
  } finally {
    verifying = false
    render()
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
    "Payment: " + paymentLine(order),
  ].join("\n")
}

function paymentLine(order) {
  const payment = order.payment
  if (!payment) return "(not paid)"
  const status = payment.status === "awaiting" ? "submitted, awaiting the owner's confirmation" : "verified on the ledger"
  return (payment.coin || payment.method) + ", " + status + ", transaction " + payment.hash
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
  return "The package fee is the " + foundingRateLabel() + ", kept by West Star Launch. It includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata. You pick how to pay after you save the order."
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
