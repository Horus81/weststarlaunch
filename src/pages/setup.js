import { learnPage } from "../../content/learn.js"
import { isOwnerOrder, isPaid } from "../lib/payment.js"
import { xpmarketLogoNote, xpmarketSite } from "../../content/faq.js"
import { siteConfig } from "../../site.config.js"
import { addressError, classifyAddressInput } from "../lib/address.js"
import { getClient } from "../lib/ledger.js"
import { clearPending, getNetworkId, loadOrder, loadPending, loadSignResult, lockWordMatches, pendingIsStale, saveOrder } from "../lib/storage.js"
import { NETWORKS } from "../lib/network.js"
import { ensureWatch, requestSignature } from "../lib/sign.js"
import { setupSteps } from "../lib/steps.js"
import { buildLedgerToml } from "../lib/toml.js"
import { fetchReserves } from "../lib/verify.js"
import { fundingGuide } from "../lib/reserves.js"
import { LSF_ALLOW_TRUST_LINE_CLAWBACK, LSF_ALLOW_TRUST_LINE_LOCKING } from "../lib/transactions.js"
import { verifyAccountFlag, verifyBlackhole, verifyDefaultRipple, verifySupply, verifyTrustLine } from "../lib/verify.js"
import { copyText, el, statusBox, txPreview } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { mountWallet } from "../ui/wallet.js"
import { kycBlocks, kycGateAction } from "../ui/kyc-gate-ui.js"
import {
  BLACKHOLE_REGULAR_KEY, XRPL_SERVICES_URL, blackholeComplete, disableMasterUnlocked, isLockStep, lockStepState,
} from "../lib/blackhole.js"

const main = mountPage("setup")
setPageMeta({
  title: `Setup · ${siteConfig.siteName}`,
  description: `Guided XRPL token setup. You sign each step in your own wallet.`,
})

const walletHost = el("div")
const reserveHost = el("div")
const accountHost = el("div")
const stepsHost = el("div")
const tomlHost = el("div")
main.append(walletHost, intro(), reserveHost, accountHost, stepsHost, tomlHost)

let session = null
let checks = {}
let reserveError = ""
let accountNote = ""
let stepErrors = {}
let openingStep = ""
let lockChecked = false
let lockWord = ""
let ledgerCheck = { busy: false, at: 0, error: "" }
mountWallet(walletHost, (next) => {
  session = next
  paintAccounts()
  paintSteps()
}, { gatePage: "setup" })

paintReserves()
paintAccounts()
paintSteps()
paintToml()
loadReserves()

window.addEventListener("wgd-sign", async (event) => {
  const purpose = event.detail?.purpose || event.detail?.result?.purpose
  if (!["clawback", "accountset", "locking", "trustset", "supply", "regularKey", "disableMaster"].includes(purpose)) return
  if (event.detail?.phase === "done" && event.detail.result?.status === "validated") {
    await loadChecks()
  }
  paintSteps()
  paintToml()
})

function intro() {
  return el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, "Setup"),
    el("h1", {}, "XRPL token setup"),
    el("p", {}, "Two accounts, both in your Xaman app. The issuer creates the token. The distribution account holds the supply. Each step is a separate signature."),
  ])
}

function paintReserves(reserves) {
  if (reserveError) {
    reserveHost.replaceChildren(el("section", { class: "card" }, [
      el("h2", {}, "XRP reserve"),
      statusBox("bad", "Could not read the ledger", reserveError),
      el("button", { type: "button", class: "btn ghost", onClick: loadReserves }, "Try again"),
    ]))
    return
  }
  if (!reserves) {
    reserveHost.replaceChildren(el("section", { class: "card" }, [
      el("h2", {}, "XRP reserve"),
      el("p", {}, "Reading the current reserve from the ledger…"),
    ]))
    return
  }
  const guide = fundingGuide(reserves, "0")
  const network = NETWORKS[getNetworkId()]
  reserveHost.replaceChildren(el("section", { class: "card" }, [
    el("h2", {}, "XRP reserve"),
    el("p", {}, `On ${network.label}, the XRP Ledger currently requires these reserves. They come from the ledger, not from a fixed guess.`),
    el("dl", { class: "stats" }, [
      stat("Base reserve", `${reserves.baseXrp} XRP`),
      stat("Owner reserve", `${reserves.ownerXrp} XRP each`),
      stat("Issuer, plan on", `${guide.issuerMin} XRP`),
      stat("Distribution, plan on", `${guide.distributionMin} XRP`),
    ]),
    el("p", { class: "hint" }, `Each account must keep the base reserve. Each trust line or similar item adds an owner reserve, charged to whichever account owns it. The distribution plan includes two of those (the token trust line, and later the LP token) plus ${guide.bufferXrp} XRP of margin. XRP you put in a pool is extra. You cannot spend the reserve itself.`),
    el("p", { class: "hint" }, ["Deciding how many tokens to pair with how much XRP? Try the ", el("a", { href: "./liquidity.html#calculator" }, "starting price calculator"), "."]),
  ]))
}

function stat(label, value) {
  return [el("dt", {}, label), el("dd", {}, value)]
}

async function loadReserves() {
  reserveError = ""
  paintReserves(null)
  try {
    const client = await getClient(getNetworkId())
    paintReserves(await fetchReserves(client))
    await loadChecks()
    paintAccounts()
    paintSteps()
  } catch (error) {
    reserveError = error.message || "The ledger did not respond."
    paintReserves(null)
  }
}

function paintAccounts() {
  const order = loadOrder()
  if (!order) {
    accountHost.replaceChildren(el("section", { class: "card" }, [
      el("h2", {}, "Start with an order"),
      el("p", {}, "The ticker and supply come from the order. Save that first, then come back with the two public addresses."),
      el("a", { class: "btn primary", href: "./order.html" }, "Go to the order"),
    ]))
    return
  }
  if (order.service === "xpr") {
    accountHost.replaceChildren(el("section", { class: "card" }, [
      el("h2", {}, "This order is the XPR service"),
      el("p", {}, "The XRPL token steps are for an XRPL launch. This order is XPR Network and Metal X coaching."),
      el("a", { class: "btn primary", href: "./xpr.html" }, "Open the XPR guide"),
    ]))
    stepsHost.replaceChildren()
    tomlHost.replaceChildren()
    return
  }
  accountHost.replaceChildren(el("section", { class: "card" }, [
    el("h2", {}, "The two accounts"),
    el("p", {}, "Copy each public address from Xaman. If you paste secret numbers, the field clears and nothing is saved."),
    addressField("Issuer", "issuer", order.issuer),
    addressField("Distribution", "distribution", order.distribution),
    session ? el("div", { class: "actions" }, [
      el("button", { type: "button", class: "btn ghost", onClick: () => useConnected("issuer") }, "Use connected account as issuer"),
      el("button", { type: "button", class: "btn ghost", onClick: () => useConnected("distribution") }, "Use connected account as holder"),
    ]) : null,
    accountNote ? statusBox(accountNote.kind, "Address", accountNote.text) : null,
    isOwnerOrder(order, session)
      ? statusBox("ok", "Owner wallet", "Owner wallet — customer fee waived.")
      : order.payment ? null : statusBox("wait", "Fee", "You can read the steps now. Signing opens after the fee is verified, or after you submit a manual payment transaction id."),
    getNetworkId() !== order.network ? statusBox("bad", "Network", `This order is on ${NETWORKS[order.network].label}. The toggle does not match.`) : null,
  ]))
}

function addressField(label, key, value) {
  return el("label", { class: "field" }, [
    el("span", { class: "field-label" }, label),
    el("input", {
      type: "text",
      value: value || "",
      spellcheck: "false",
      autocapitalize: "off",
      autocomplete: "off",
      placeholder: "r…",
      onInput: (event) => onAddress(key, event.target),
    }),
  ])
}

function onAddress(key, input) {
  const result = classifyAddressInput(input.value)
  if (result.rejectedSecret) {
    input.value = ""
    accountNote = { kind: "bad", text: addressError(result) }
    paintAccounts()
    return
  }
  accountNote = result.ok || result.empty ? null : { kind: "bad", text: addressError(result) }
  const order = loadOrder()
  if (!order) return
  if (result.ok) order[key] = result.address
  else if (result.empty) order[key] = ""
  else return
  if (order.issuer && order.issuer === order.distribution) {
    accountNote = { kind: "bad", text: "The issuer and the distribution account have to be different." }
  }
  saveOrder(order)
  loadChecks().then(() => {
    paintSteps()
    paintToml()
  })
}

function useConnected(key) {
  const order = loadOrder()
  if (!order || !session?.account) return
  const result = classifyAddressInput(session.account)
  if (!result.ok) {
    accountNote = { kind: "bad", text: addressError(result) }
    paintAccounts()
    return
  }
  order[key] = result.address
  saveOrder(order)
  accountNote = null
  paintAccounts()
  loadChecks().then(() => {
    paintSteps()
    paintToml()
  })
}

async function loadChecks() {
  const order = loadOrder()
  checks = {}
  if (pendingIsStale(loadPending())) clearPending()
  if (!order?.issuer || !order?.distribution || !order?.currencyCode) return
  try {
    const client = await getClient(order.network || getNetworkId())
    const [ripple, trust, supply, hole, clawback, locking] = await Promise.all([
      verifyDefaultRipple(client, order).catch((error) => ({ ok: false, error: error.message })),
      verifyTrustLine(client, order).catch((error) => ({ ok: false, error: error.message })),
      verifySupply(client, order).catch((error) => ({ ok: false, error: error.message })),
      verifyBlackhole(client, order.issuer).catch((error) => ({ ok: false, error: error.message })),
      verifyAccountFlag(client, order.issuer, LSF_ALLOW_TRUST_LINE_CLAWBACK).catch((error) => ({ ok: false, error: error.message })),
      verifyAccountFlag(client, order.issuer, LSF_ALLOW_TRUST_LINE_LOCKING).catch((error) => ({ ok: false, error: error.message })),
    ])
    checks = { accountset: ripple, trustset: trust, supply, clawback, locking, regularKey: { ok: hole.keyOk, error: hole.error }, disableMaster: hole }
  } catch (error) {
    checks = { error: error.message }
  }
  clearFinishedPending()
}

// Drop a waiting request that expired, or whose step is already validated on the ledger,
// so it can never keep the other signing buttons locked.
function clearFinishedPending() {
  const pending = loadPending()
  if (!pending) return
  if (pendingIsStale(pending) || checks[pending.purpose]?.ok) clearPending()
}

function catchUp() {
  clearFinishedPending()
  ensureWatch()
  return loadChecks().then(() => {
    if (loadOrder()?.blackhole) ledgerCheck = { ...ledgerCheck, at: Date.now(), error: checks.error || "" }
    paintSteps()
  })
}

function decisionCard(order) {
  return el("section", { class: "card", id: "decisions" }, [
    el("h2", {}, "Before the trust line"),
    el("fieldset", { class: "choice" }, [
      el("legend", {}, "Clawback"),
      flagChoice(order, "clawback", "no", "Don't enable", !order.clawback),
      flagChoice(order, "clawback", "yes", "Enable", Boolean(order.clawback)),
      el("p", { class: "hint" }, learnPage.clawback.choice),
      el("p", {}, learnPage.clawback.prompt),
      el("a", { href: "./learn.html#clawback" }, "Read the clawback guide"),
      el("p", { class: "hint" }, "You sign this in Xaman before any trust line. It cannot be turned off. On the practice Testnet this site uses, clawback was not turned on when last checked, so that signature is expected to fail there."),
    ]),
    el("fieldset", { class: "choice" }, [
      el("legend", {}, "Allow Trust Line Locking"),
      flagChoice(order, "locking", "no", "Don't enable", !order.trustLineLocking),
      flagChoice(order, "locking", "yes", "Enable, so tokens can be escrowed", Boolean(order.trustLineLocking)),
      el("p", { class: "hint" }, "Needed before a holder can lock your token in an escrow. You can turn it off later. Escrows already open can still be finished."),
      el("a", { href: "./learn.html#escrow" }, "Read the escrow guide"),
    ]),
    order.clawback && order.blackhole
      ? el("p", { class: "hint" }, "If you later lock the issuer, nobody can sign from it, so a clawback cannot be sent after that lock.")
      : null,
  ])
}

function flagChoice(order, name, value, label, checked) {
  return el("label", { class: "radio" }, [
    el("input", {
      type: "radio",
      name,
      value,
      checked,
      onChange: () => {
        if (name === "clawback") order.clawback = value === "yes"
        if (name === "locking") order.trustLineLocking = value === "yes"
        saveOrder(order)
        paintSteps()
      },
    }),
    el("span", {}, label),
  ])
}

function paintSteps() {
  const order = loadOrder()
  if (order?.service === "xpr") {
    stepsHost.replaceChildren()
    return
  }
  if (!order?.issuer || !order?.distribution || order.issuer === order.distribution || !order.currencyCode) {
    stepsHost.replaceChildren(el("section", { class: "card" }, [
      el("h2", {}, "The signatures"),
      el("ol", { class: "plain" }, [
        el("li", {}, "Issuer, before any trust line: choose clawback and Allow Trust Line Locking. Both start off."),
        el("li", {}, "Issuer: turn on Default Ripple. Transfer fee and tick size stay at the defaults."),
        el("li", {}, "Distribution: trust the issuer for the full supply."),
        el("li", {}, "Issuer: send the full supply to the distribution account."),
        el("li", {}, "Optional: lock the issuer. That takes two more signatures and cannot be undone."),
      ]),
    ]))
    return
  }
  const steps = setupSteps(order)
  const paid = isPaid(order, session)
  const networkOk = getNetworkId() === order.network
  const ordinary = steps.filter((step) => step.id !== "regularKey" && step.id !== "disableMaster")
  const locking = steps.filter((step) => step.id === "regularKey" || step.id === "disableMaster")
  stepsHost.replaceChildren(el("section", { class: "stack" }, [
    pendingNotice(),
    decisionCard(order),
    el("div", { class: "card" }, [
      el("h2", {}, order.tokenName || "Your token"),
      el("p", {}, `${order.tickerInput} · ledger code ${order.currencyCode} · supply ${order.supply}`),
      el("label", { class: "radio" }, [
        el("input", {
          type: "checkbox",
          checked: Boolean(order.blackhole),
          onChange: (event) => {
            order.blackhole = event.target.checked
            saveOrder(order)
            paintSteps()
          },
        }),
        el("span", {}, "Show the permanent lock. It is not signed until you confirm it below."),
      ]),
    ]),
    ...ordinary.map((step) => stepCard(step, order, { paid, networkOk })),
    order.blackhole ? blackholeWarning() : null,
    ...locking.map((step) => stepCard(step, order, { paid, networkOk })),
  ]))
}

function stepCard(step, order, { paid, networkOk }) {
  if (isLockStep(step.id)) return lockStepCard(step, order, { paid, networkOk })
  const check = checks[step.id] || {}
  const done = check.ok
  const locked = step.id === "regularKey" || step.id === "disableMaster"
  const keyReady = checks.regularKey?.ok
  const can = paid && networkOk && !done && (!locked || armed()) && (step.id !== "disableMaster" || keyReady)
  let reason = ""
  if (!paid) reason = "The fee is not paid yet."
  else if (!networkOk) reason = "Switch the network toggle to match the order."
  else if (locked && !armed()) reason = "Confirm the warning before this signature is offered."
  else if (step.id === "disableMaster" && !keyReady) reason = "The regular-key step has to validate first."
  return el("article", { class: "card step-card" }, [
    el("h2", {}, step.title),
    el("p", {}, step.explanation),
    el("p", { class: "hint" }, `Sign with the ${step.role} account ${step.account}.`),
    done ? statusBox("ok", "Validated on the ledger", check.balance ? `Balance ${check.balance}` : "The ledger check matches this step.") : null,
    check.error ? statusBox("bad", "Ledger", check.error) : null,
    !done && stepErrors[step.id] ? statusBox("bad", step.title, stepErrors[step.id]) : null,
    !done && reason ? el("p", { class: "hint" }, reason) : null,
    ...signatureBits(step.id),
    !done ? txPreview(step.transaction) : null,
    !done && kycBlocks(session?.account) ? kycGateAction(session.account, "sign setup steps") : !done ? el("button", {
      type: "button",
      class: locked ? "btn danger" : "btn primary",
      disabled: !can || Boolean(openingStep),
      onClick: () => signStep(step, order),
    }, openingStep === step.id ? "Opening Xaman…" : `Sign: ${step.title}`) : null,
  ])
}

// Set Regular Key and Disable Master Key cannot be signed from a third-party website in Xaman,
// so these two steps guide the customer through XRP Tools on xrpl.services and verify on the ledger.
function lockStepCard(step, order, { paid, networkOk }) {
  const state = lockStepState(step.id, checks)
  const done = state.done
  const keyReady = disableMasterUnlocked(checks)
  const isMaster = step.id === "disableMaster"
  let reason = ""
  if (!paid) reason = "The fee is not paid yet."
  else if (!networkOk) reason = "Switch the network toggle to match the order."
  else if (!armed()) reason = "Tick the box and type BLACKHOLE in the warning above to show these instructions."
  else if (isMaster && !keyReady && !done) reason = "Finish Set Regular Key first, then tap Verify on Ledger. Disabling the master key before the regular key is set would lock you out of the issuer."
  const showGuide = !done && paid && networkOk && armed() && (!isMaster || keyReady)
  const nodes = [
    el("h2", {}, step.title),
    el("p", {}, step.explanation),
    el("p", { class: "hint" }, "Issuer account " + step.account + "."),
    done ? statusBox("ok", state.label, state.text) : null,
    !done && checks[step.id]?.error ? statusBox("bad", "Ledger", checks[step.id].error) : null,
    !done && reason ? el("p", { class: "hint" }, reason) : null,
  ]
  if (showGuide) {
    nodes.push(
      statusBox("wait", "Done in XRP Tools, not in Xaman from this page",
        "For your safety, Xaman does not let outside websites send these two account-security transactions. Xaman's own help directs you to XRP Tools at xrpl.services instead. You still approve it in your own Xaman app."),
    )
    if (!isMaster) {
      nodes.push(
        el("p", {}, "The lock address (copy it, then paste it into XRP Tools):"),
        el("div", { class: "lock-address" }, [
          el("code", { class: "mono", id: "lock-address" }, BLACKHOLE_REGULAR_KEY),
          el("button", { type: "button", class: "btn copy", onClick: (event) => copyText(BLACKHOLE_REGULAR_KEY, event.currentTarget) }, "Copy lock address"),
        ]),
        el("ol", { class: "plain lock-steps" }, [
          el("li", {}, "Open XRP Tools with the button below."),
          el("li", {}, ["Tap ", el("strong", {}, "Sign in with Xaman"), " and sign in with the issuer account ", el("span", { class: "mono" }, step.account), "."]),
          el("li", {}, ["Open ", el("strong", {}, "Set Regular Key"), "."]),
          el("li", {}, ["Paste ", el("span", { class: "mono" }, BLACKHOLE_REGULAR_KEY), " as the regular key."]),
          el("li", {}, "Tap sign and approve it in Xaman."),
          el("li", {}, "Come back to this page. It checks the ledger by itself, or tap Verify on Ledger."),
        ]),
      )
    } else {
      nodes.push(
        statusBox("ok", "Set Regular Key is done", "The issuer's regular key is the lock address, so it is safe to disable the master key."),
        el("ol", { class: "plain lock-steps" }, [
          el("li", {}, "Open XRP Tools with the button below."),
          el("li", {}, ["Tap ", el("strong", {}, "Sign in with Xaman"), " and sign in with the issuer account ", el("span", { class: "mono" }, step.account), "."]),
          el("li", {}, ["Open ", el("strong", {}, "Account Set"), "."]),
          el("li", {}, ["Choose ", el("strong", {}, "Disable Master Key"), "."]),
          el("li", {}, "Tap sign and approve it in Xaman."),
          el("li", {}, "Come back to this page. It checks the ledger by itself, or tap Verify on Ledger."),
        ]),
        el("p", {}, "This is permanent. After it validates, nobody, including you, can ever sign for the issuer again."),
      )
    }
    nodes.push(el("div", { class: "actions lock-actions" }, [
      el("a", {
        class: isMaster ? "btn danger" : "btn primary",
        href: XRPL_SERVICES_URL,
        target: "_blank",
        rel: "noopener noreferrer",
      }, isMaster ? "Open XRP Tools: Account Set" : "Open XRP Tools: Set Regular Key"),
      verifyLedgerButton(),
    ]))
  } else if (!done) {
    nodes.push(el("div", { class: "actions lock-actions" }, [verifyLedgerButton()]))
  }
  nodes.push(ledgerCheckNote())
  if (blackholeComplete(checks) && isMaster) {
    nodes.push(statusBox("ok", "Issuer permanently blackholed",
      "The regular key is " + BLACKHOLE_REGULAR_KEY + " and the master key is disabled. Nobody can sign for the issuer again. Tokens already issued keep working."))
  }
  return el("article", { class: "card step-card lock-card", id: "lock-" + step.id }, nodes)
}

function verifyLedgerButton() {
  return el("button", {
    type: "button",
    class: "btn ghost verify-ledger",
    disabled: ledgerCheck.busy,
    onClick: () => verifyOnLedger(),
  }, ledgerCheck.busy ? "Checking the ledger…" : "Verify on Ledger")
}

function ledgerCheckNote() {
  if (ledgerCheck.error) return el("p", { class: "hint" }, "Could not read the ledger: " + ledgerCheck.error)
  if (!ledgerCheck.at) return null
  return el("p", { class: "hint" }, "Ledger checked at " + new Date(ledgerCheck.at).toLocaleTimeString() + ".")
}

async function verifyOnLedger() {
  if (ledgerCheck.busy) return
  ledgerCheck = { ...ledgerCheck, busy: true, error: "" }
  paintSteps()
  await loadChecks()
  ledgerCheck = { busy: false, at: Date.now(), error: checks.error || "" }
  paintSteps()
  paintToml()
}

function blackholeWarning() {
  return el("section", { class: "card danger-card", id: "blackhole" }, [
    el("h2", {}, "This cannot be undone"),
    el("p", {}, "Locking the issuer is permanent. After both signatures validate, nobody — including you — can sign from that account again. You cannot issue more tokens, freeze balances, or change its settings."),
    el("p", {}, "Tokens already in the distribution account keep working. The lock address is rrrrrrrrrrrrrrrrrrrrBZbvji. Nobody has its key."),
    el("label", { class: "radio" }, [
      el("input", {
        type: "checkbox",
        checked: lockChecked,
        onChange: (event) => {
          lockChecked = event.target.checked
          paintSteps()
        },
      }),
      el("span", {}, "I understand the issuer account will be locked forever."),
    ]),
    el("label", { class: "field" }, [
      el("span", { class: "field-label" }, "Type BLACKHOLE to show the lock instructions"),
      el("input", {
        type: "text",
        value: lockWord,
        autocomplete: "off",
        spellcheck: "false",
        onInput: (event) => {
          const was = armed()
          lockWord = event.target.value
          if (was !== armed()) paintSteps()
        },
      }),
    ]),
  ])
}

function armed() {
  return lockChecked && lockWordMatches(lockWord)
}

async function signStep(step, order) {
  if ((step.id === "regularKey" || step.id === "disableMaster") && !armed()) return
  if (openingStep) return
  delete stepErrors[step.id]
  openingStep = step.id
  paintSteps()
  try {
    await requestSignature({
      purpose: step.id,
      label: step.title,
      tx: step.transaction,
      instruction: step.instruction,
      networkId: order.network,
    })
  } catch (error) {
    stepErrors[step.id] = error?.message || "Xaman could not open the signature request. Try again."
  } finally {
    openingStep = ""
    paintSteps()
  }
}

function pendingNotice() {
  const pending = loadPending()
  if (!pending) return null
  return el("section", { class: "card", id: "pending-notice" }, [
    statusBox("wait", "Waiting for Xaman", (pending.label || "A signature request") + " is waiting for approval in Xaman. You can still sign another step if this request is stuck."),
    pending.openUrl ? el("a", { class: "btn primary", href: pending.openUrl }, "Open in Xaman") : null,
    el("button", {
      type: "button",
      class: "btn ghost",
      onClick: () => {
        clearPending()
        paintSteps()
      },
    }, "Clear waiting request"),
  ])
}

function signatureBits(purpose) {
  const pending = loadPending()
  const result = loadSignResult()
  const nodes = []
  if (pending?.purpose === purpose) {
    nodes.push(statusBox("wait", "Waiting for the ledger", "Approve it in your wallet. This stays here until the result is validated or it fails."))
    if (pending.openUrl) nodes.push(el("a", { class: "btn primary", href: pending.openUrl }, "Open in Xaman"))
    if (pending.qr) nodes.push(el("img", { class: "qr", src: pending.qr, alt: "QR code for the Xaman request" }))
  }
  if (result?.purpose === purpose && result.status !== "validated") {
    nodes.push(statusBox("bad", result.engineResult || "Not validated", result.message || "The transaction did not validate."))
  }
  return nodes
}

function paintToml() {
  const order = loadOrder()
  if (!order?.issuer || !order?.distribution || !order?.currencyCode || order.service === "xpr") {
    tomlHost.replaceChildren()
    return
  }
  const toml = buildLedgerToml({
    domain: order.domain,
    issuer: order.issuer,
    distribution: order.distribution,
    currencyCode: order.currencyCode,
    ticker: order.tickerInput,
    tokenName: order.tokenName,
    networkId: order.network,
    logoUrl: order.logoUrl,
  })
  tomlHost.replaceChildren(el("section", { class: "card", id: "toml-card" }, [
    el("h2", {}, "xrp-ledger.toml"),
    el("p", {}, "Optional. Publish this on the domain you set, at /.well-known/xrp-ledger.toml, over HTTPS. The issuer's Domain field has to match that host before wallets treat it as verified."),
    el("div", { id: "xpmarket-note" }, [
      el("p", {}, xpmarketLogoNote),
      el("p", {}, el("a", { href: xpmarketSite, rel: "noopener noreferrer" }, "XPMarket")),
    ]),
    el("pre", { class: "toml" }, toml),
    el("button", { type: "button", class: "btn ghost", onClick: (event) => copyText(toml, event.currentTarget) }, "Copy the file"),
  ]))
}

// Returning from Xaman on a phone: catch up on the ledger and restart the watcher if it was paused.
ensureWatch()
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") catchUp()
})
window.addEventListener("pageshow", (event) => {
  if (event.persisted) catchUp()
})
