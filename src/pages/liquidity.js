import { liquidityLesson } from "../../content/liquidity.js"
import { isPaid } from "../lib/payment.js"
import { siteConfig } from "../../site.config.js"
import { dropsToXrp, normalizeIssuedValue, xrpToDrops } from "../lib/amount.js"
import { encodeCurrencyCode } from "../lib/currency.js"
import { getClient } from "../lib/ledger.js"
import { getNetworkId, loadOrder, loadPending, loadSignResult } from "../lib/storage.js"
import { addressError, classifyAddressInput } from "../lib/address.js"
import { buildAmmCreate, buildAmmDeposit, buildAmmWithdraw, tradingFeeFromPercent } from "../lib/transactions.js"
import { fetchReserves, readAccount, readTrustLine, verifyAmm } from "../lib/verify.js"
import { requestSignature } from "../lib/sign.js"
import { el, field, statusBox, txPreview } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { mountWallet } from "../ui/wallet.js"
import { kycBlocks, kycGateAction } from "../ui/kyc-gate-ui.js"
import { calculatorCard } from "../ui/calculator.js"

const main = mountPage("liquidity")
setPageMeta({
  title: `${liquidityLesson.title} · ${siteConfig.siteName}`,
  description: "How XRPL AMM liquidity, LP tokens, trading fees, and impermanent loss work, then the transactions you sign yourself.",
})

const walletHost = el("div")
const toolHost = el("div")
main.append(
  el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, liquidityLesson.kicker),
    el("h1", {}, liquidityLesson.title),
    el("p", { class: "lede" }, liquidityLesson.lede),
    el("p", {}, el("a", { href: "./swap.html" }, "West Star Swap: Live Pools and My AMM Pools")),
  ]),
  ...liquidityLesson.sections.map((section) => el("section", { class: "card", id: section.id }, [
    el("h2", {}, section.heading),
    ...section.paragraphs.map((paragraph) => el("p", {}, paragraph)),
  ])),
  el("section", { class: "card", id: "swap-pools-link" }, [
    el("h2", {}, "Live Pools on West Star Swap"),
    el("p", {}, "See live AMM pools on the XRP Ledger, check your own pools under My AMM Pools, and add or withdraw liquidity from the Swap page."),
    el("a", { class: "text-link", href: "./swap.html" }, "Open Live Pools & My AMM Pools on West Star Swap"),
  ]),
  calculatorCard(),
  walletHost,
  toolHost,
)

let session = null
let position = null
let positionError = ""
mountWallet(walletHost, (next) => {
  session = next
  refreshPosition().then(paintTool)
}, { gatePage: "liquidity" })

paintTool()
window.addEventListener("wgd-sign", (event) => {
  const purpose = event.detail?.purpose || event.detail?.result?.purpose
  if (!["ammCreate", "ammDeposit", "ammWithdraw"].includes(purpose)) return
  if (event.detail?.phase === "done") refreshPosition().then(paintTool)
  else paintTool()
})

function paintTool() {
  const order = loadOrder()
  const paid = isPaid(order)
  toolHost.replaceChildren(el("section", { class: "card" }, [
    el("h2", {}, "Sign the pool"),
    el("p", {}, "Use the distribution account: it should hold the token and the XRP you are adding. The issuer needs Default Ripple on before the first signature will succeed."),
    paid ? null : statusBox("wait", "Fee", "The lesson is free to read. The signatures below open after the service fee is paid."),
    field("Issuer address", textInput("lp-issuer", order?.issuer || "")),
    field("Ticker or 40-character code", textInput("lp-ticker", order?.tickerInput || order?.currencyCode || "")),
    field("Token amount", textInput("lp-token", "", { inputmode: "decimal" })),
    field("XRP amount", textInput("lp-xrp", "", { inputmode: "decimal" })),
    field("Trading fee, percent", textInput("lp-fee", "0.5", { inputmode: "decimal" }), "0.5 means half of one percent. The ledger allows 0 through 1. Traders pay this into the pool. It is not a promised return."),
    el("p", { class: "form-error", id: "lp-error", role: "alert" }),
    positionView(),
    el("div", { id: "lp-preview" }),
    el("div", { class: "actions" }, [
      el("button", { type: "button", class: "btn ghost", onClick: () => refreshPosition().then(paintPosition) }, "Check the ledger"),
      ...(kycBlocks(session?.account) ? [kycGateAction(session.account, "create or manage pools")] : [
        el("button", { type: "button", class: "btn primary", disabled: !paid, onClick: () => sendPool("create") }, "Sign AMMCreate"),
        el("button", { type: "button", class: "btn primary", disabled: !paid, onClick: () => sendPool("deposit") }, "Sign AMMDeposit"),
        el("button", { type: "button", class: "btn ghost", disabled: !paid, onClick: () => sendPool("withdraw") }, "Optional: sign AMMWithdraw"),
      ]),
    ]),
    ...["ammCreate", "ammDeposit", "ammWithdraw"].flatMap(signatureBits),
  ]))
  toolHost.querySelector("#lp-issuer")?.addEventListener("input", (event) => {
    if (classifyAddressInput(event.target.value).rejectedSecret) event.target.value = ""
  })
  for (const id of ["lp-issuer", "lp-ticker", "lp-token", "lp-xrp", "lp-fee"]) {
    toolHost.querySelector(`#${id}`)?.addEventListener("input", paintPreview)
  }
  paintPreview()
}

function paintPosition() {
  const slot = toolHost.querySelector("#lp-preview")
  if (!slot) return
  const nodes = []
  if (positionError) nodes.push(statusBox("bad", "Ledger", positionError))
  if (position?.reserves) {
    nodes.push(el("p", { class: "hint" }, `Reserve on this network: ${position.reserves.baseXrp} XRP base, ${position.reserves.ownerXrp} XRP per owned item.`))
  }
  if (position?.spendable) nodes.push(el("p", {}, `About ${position.spendable} XRP is free above the reserve on the connected account.`))
  if (position?.line) nodes.push(el("p", {}, `Token balance on that account: ${position.line.balance}.`))
  if (position?.amm?.ok) nodes.push(el("p", {}, `A pool already exists. Its trading fee is ${position.amm.tradingFee} (ledger units, where 1000 means 1%).`))
  const built = tryBuild()
  if (built?.error) nodes.push(el("p", { class: "hint" }, built.error))
  if (built?.txs) {
    nodes.push(txPreview(built.txs.create))
  }
  slot.replaceChildren(...nodes)
}

function positionView() {
  return el("div", { id: "lp-position" })
}

function paintPreview() {
  paintPosition()
}

async function refreshPosition() {
  positionError = ""
  const built = tryBuild()
  if (!session?.account || !built?.currency || !built?.issuer) {
    position = null
    paintPosition()
    return
  }
  try {
    const client = await getClient(getNetworkId())
    const reserves = await fetchReserves(client)
    const info = await readAccount(client, session.account)
    const line = await readTrustLine(client, {
      distribution: session.account,
      issuer: built.issuer,
      currency: built.currency.code,
    })
    let amm = { ok: false }
    try {
      amm = await verifyAmm(client, { currency: built.currency.code, issuer: built.issuer })
    } catch {
      amm = { ok: false }
    }
    position = {
      reserves,
      spendable: spendableXrp(info.account_data.Balance, info.account_data.OwnerCount || 0, reserves),
      line,
      amm,
    }
  } catch (error) {
    position = null
    positionError = error.message
  }
  paintPosition()
}

async function sendPool(kind) {
  const order = loadOrder()
  const errorNode = toolHost.querySelector("#lp-error")
  if (!isPaid(order)) {
    errorNode.textContent = "Pay the service fee before signing a pool transaction."
    return
  }
  if (getNetworkId() !== order.network) {
    errorNode.textContent = "The network toggle does not match the order."
    return
  }
  const built = tryBuild()
  if (!built?.txs) {
    errorNode.textContent = built?.error || "Check the amounts."
    return
  }
  if (!session?.account) {
    errorNode.textContent = "Connect the distribution account first."
    return
  }
  const map = {
    create: ["ammCreate", "Create the pool", built.txs.create, `Create a ${built.currency.ticker}/XRP pool. You keep the LP tokens. This is not a promise of profit.`],
    deposit: ["ammDeposit", "Deposit to the pool", built.txs.deposit, "Add both assets to your pool, in proportion. You receive more LP tokens."],
    withdraw: ["ammWithdraw", "Withdraw from the pool", built.txs.withdraw, "Withdraw both assets from your pool, in proportion. You may not get the same amounts you put in."],
  }
  const [purpose, label, tx, instruction] = map[kind]
  errorNode.textContent = ""
  try {
    await requestSignature({ purpose, label, tx, instruction, networkId: order.network })
    paintTool()
  } catch (error) {
    errorNode.textContent = error.message
  }
}

function tryBuild() {
  const issuerRaw = valueOf("lp-issuer")
  const ticker = valueOf("lp-ticker")
  const token = valueOf("lp-token")
  const xrp = valueOf("lp-xrp")
  const fee = valueOf("lp-fee")
  if (!issuerRaw && !ticker && !token && !xrp) return {}
  const issuer = classifyAddressInput(issuerRaw)
  if (!issuer.ok) return { error: addressError(issuer) }
  const currency = encodeCurrencyCode(ticker)
  if (!currency.ok) return { error: currency.error }
  if (!token || !xrp) return { currency, issuer: issuer.address }
  if (!session?.account) return { currency, issuer: issuer.address, error: "Connect the account that will sign." }
  let tokenValue = ""
  let xrpDrops = ""
  let tradingFee = 0
  try {
    tokenValue = normalizeIssuedValue(token)
    xrpDrops = xrpToDrops(xrp)
    tradingFee = tradingFeeFromPercent(fee || "0")
  } catch (error) {
    return { currency, issuer: issuer.address, error: error.message }
  }
  if (position?.spendable && BigInt(xrpDrops) > BigInt(xrpToDrops(position.spendable, { allowZero: true }))) {
    return { currency, issuer: issuer.address, error: "That XRP amount is above the estimate of what this account can spend without touching its reserve." }
  }
  const common = {
    account: session.account,
    currency: currency.code,
    issuer: issuer.address,
    tokenValue,
    xrpDrops,
  }
  return {
    currency,
    issuer: issuer.address,
    txs: {
      create: buildAmmCreate({ ...common, tradingFee }),
      deposit: buildAmmDeposit(common),
      withdraw: buildAmmWithdraw(common),
    },
  }
}

function spendableXrp(balanceDrops, ownerCount, reserves) {
  const reserve = BigInt(xrpToDrops(reserves.baseXrp, { allowZero: true }))
    + BigInt(ownerCount) * BigInt(xrpToDrops(reserves.ownerXrp, { allowZero: true }))
  const balance = BigInt(balanceDrops)
  return dropsToXrp(balance > reserve ? balance - reserve : 0n)
}

function signatureBits(purpose) {
  const pending = loadPending()
  const result = loadSignResult()
  const nodes = []
  if (pending?.purpose === purpose) {
    nodes.push(statusBox("wait", pending.label || "Waiting", "Approve the request in your wallet."))
    if (pending.openUrl) nodes.push(el("a", { class: "btn primary", href: pending.openUrl }, "Open in Xaman"))
    if (pending.qr) nodes.push(el("img", { class: "qr", src: pending.qr, alt: "QR code for the Xaman request" }))
  }
  if (result?.purpose === purpose) {
    const ok = result.status === "validated" && result.engineResult === "tesSUCCESS"
    nodes.push(statusBox(ok ? "ok" : "bad", result.engineResult || result.status, result.message || result.hash || ""))
  }
  return nodes
}

function textInput(id, value, attrs = {}) {
  return el("input", {
    id,
    type: "text",
    value,
    spellcheck: "false",
    autocapitalize: "off",
    autocomplete: "off",
    ...attrs,
  })
}

function valueOf(id) {
  return toolHost.querySelector(`#${id}`)?.value.trim() || ""
}
