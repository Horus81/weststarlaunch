import "../styles/swap.css"
import {
  CUSTOM_TOKEN, PHASE2_FEATURES, PRESET_AMOUNTS, SLIPPAGE_PRESETS, SWAP_TOKENS, WSTAR, XAMAN_API_KEY,
} from "../../content/swap.js"
import { siteConfig } from "../../site.config.js"
import { el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { encodeCurrencyCode, decodeCurrencyCode } from "../lib/currency.js"
import { isValidClassicAddress } from "xrpl"
import { isUuid } from "../lib/order.js"
import { activeServerName, xrplRequest } from "../lib/swap-net.js"
import { quoteSwap } from "../lib/swap-quote.js"
import {
  amountToNumber, assetKey, formatAmount, formatPercent, isXrp, minReceived, parseAmountInput, parseSlippage, sameAsset,
} from "../lib/swap-math.js"
import { buildSwapPayment, buildTrustLine } from "../lib/swap-tx.js"

const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement("meta"))
robots.setAttribute("name", "robots")
robots.setAttribute("content", "noindex, nofollow")

const main = mountPage("swap")
setPageMeta({
  title: "Swap (Private Preview) · " + siteConfig.siteName,
  description: "Private preview of the West Star Launch non-custodial XRPL swap page.",
})

const xamanReady = isUuid(XAMAN_API_KEY)

// ---- state -------------------------------------------------------------------------------------
const state = {
  tab: "xrpl",
  from: SWAP_TOKENS[0],
  to: SWAP_TOKENS[1],
  custom: { from: null, to: null },
  amount: "10",
  slippage: 1,
  customSlippage: "",
  quote: null,
  quoting: false,
  quoteError: "",
  quoteSeq: 0,
  wallet: null,
  walletNote: "",
  balances: null,
  trust: {},
  sign: null,
  // Token Info card: the token in the spotlight, and whether the visitor picked it by hand.
  infoId: SWAP_TOKENS[1].id,
  infoPinned: false,
}

// ---- small UI helpers ---------------------------------------------------------------------------
function badge(token, size = "") {
  const accent = token.accent || "#d6def5"
  const id = token.id || "custom"
  if (token.logo) {
    return el("span", {
      class: "tok-badge has-logo " + size + " tok-" + id,
      style: "--accent:" + accent,
      ariaHidden: true,
    }, el("img", { class: "tok-logo", src: "./" + token.logo, alt: "", decoding: "async", draggable: "false" }))
  }
  return el("span", {
    class: "tok-badge " + size + " tok-" + id,
    style: "--accent:" + accent,
    ariaHidden: true,
  }, token.glyph || token.symbol.slice(0, 1))
}

function tokenLabel(token) {
  return token.id === "custom" ? (token.symbol || "Custom") : token.symbol
}

function shortAddr(address) {
  return address ? address.slice(0, 6) + "…" + address.slice(-5) : ""
}

function pairClass() {
  return "pair-" + state.from.id + "-" + state.to.id
}

const STABLE_IDS = new Set(["rlusd", "usdc"])

/** A short label that gives each kind of pair its own identity. */
function pairKind(from, to) {
  if (from.id === "custom" || to.id === "custom") return { label: "Custom token pair", cls: "kind-custom" }
  if (STABLE_IDS.has(from.id) && STABLE_IDS.has(to.id)) return { label: "Stablecoin pair", cls: "kind-stable" }
  if (from.id === "wstar" || to.id === "wstar") return { label: "WSTAR pair", cls: "kind-wstar" }
  const other = from.id === "xrp" ? to : to.id === "xrp" ? from : null
  if (other) {
    if (STABLE_IDS.has(other.id)) return { label: "XRP / stablecoin", cls: "kind-stable" }
    return { label: "XRP / " + other.symbol, cls: "kind-" + other.id }
  }
  return { label: "Token pair", cls: "kind-token" }
}

// ---- header pieces ------------------------------------------------------------------------------
function previewPill() {
  return el("div", { class: "preview-row" }, [
    el("span", { class: "preview-pill" }, [el("span", { class: "preview-dot", ariaHidden: true }), "Private Preview — Unlisted"]),
  ])
}

function tabs() {
  const tab = (id, label, sub) => el("button", {
    type: "button",
    class: "swap-tab" + (state.tab === id ? " active" : "") + (id === "xpr" ? " phase2" : ""),
    role: "tab",
    ariaSelected: state.tab === id ? "true" : "false",
    onClick: () => { state.tab = id; render() },
  }, [el("span", { class: "swap-tab-label" }, label), el("span", { class: "swap-tab-sub" }, sub)])
  return el("div", { class: "swap-tabs", role: "tablist", ariaLabel: "Network" }, [
    tab("xrpl", "XRP Ledger (XRPL)", "Live quotes"),
    tab("xpr", "XPR Network / Metal", "Phase 2"),
  ])
}

function trustBanner() {
  return el("div", { class: "trust-banner" }, [
    el("span", { class: "trust-icon", ariaHidden: true }, "⛨"),
    el("p", {}, [
      el("strong", {}, "Non-custodial. "),
      "West Star Launch never holds your funds or your keys. Every trust line and every swap is signed directly in your own Xaman wallet and settles on the XRP Ledger.",
    ]),
  ])
}

function featuredWstar() {
  const live = Boolean(WSTAR.live)
  return el("section", { class: "card featured-wstar" + (live ? " live" : ""), style: "--accent:" + WSTAR.accent }, [
    el("div", { class: "featured-row" }, [
      badge({ ...WSTAR, id: "wstar" }, "lg"),
      el("div", { class: "featured-text" }, [
        el("p", { class: "kicker" }, "Featured platform token"),
        el("h2", {}, [WSTAR.symbol + " ", el("span", { class: "featured-name" }, "(" + WSTAR.name + ")")]),
        el("p", { class: "hint" }, ["Issuer ", el("span", { class: "mono" }, WSTAR.issuer)]),
      ]),
      el("span", { class: "status-pill" + (live ? " live" : "") }, live ? "Live" : "Coming Soon"),
    ]),
    el("p", { class: "featured-note" }, live
      ? "WSTAR is live. Pick it in the token list to get a quote."
      : "WSTAR is the upcoming West Star Launch platform token. It will be tradable here once it is minted."),
    live ? el("div", { class: "actions" }, [
      el("button", { type: "button", class: "btn ghost", onClick: () => { selectToken("to", wstarToken()); } }, "Swap to WSTAR"),
    ]) : null,
  ])
}

function wstarToken() {
  return { ...WSTAR, id: "wstar", native: false }
}

// ---- token selection ----------------------------------------------------------------------------
function selectableTokens() {
  const list = [...SWAP_TOKENS]
  if (WSTAR.live) list.push(wstarToken())
  list.push(CUSTOM_TOKEN)
  return list
}

function selectToken(side, token) {
  const other = side === "from" ? "to" : "from"
  if (token.id !== "custom" && state[other].id !== "custom" && sameAsset(token, state[other])) {
    state[other] = state[side]
  }
  state[side] = token
  state.infoId = token.id
  state.infoPinned = false
  state.quote = null
  render()
  refreshQuote()
  refreshWalletLines()
}

function tokenPicker(side) {
  const current = state[side]
  const select = el("select", {
    class: "tok-select",
    id: "tok-" + side,
    ariaLabel: side === "from" ? "Token you pay" : "Token you receive",
    onChange: (event) => {
      const id = event.currentTarget.value
      const token = selectableTokens().find((item) => item.id === id)
      if (!token) return
      if (id === "custom") selectToken(side, { ...CUSTOM_TOKEN, currency: "", issuer: "", ready: false })
      else selectToken(side, token)
    },
  }, selectableTokens().map((token) => el("option", { value: token.id, selected: token.id === current.id, title: token.symbol + " · " + token.name }, token.id === "custom" ? "Custom…" : token.symbol)))
  return el("div", { class: "tok-pick", style: "--accent:" + (current.accent || "#d6def5"), title: current.symbol + " · " + current.name }, [badge(current), select])
}

function customFields(side) {
  const token = state[side]
  if (token.id !== "custom") return null
  const currency = el("input", { type: "text", id: "custom-currency-" + side, value: token.input || "", placeholder: "Ticker or 40-character code", autocomplete: "off", spellcheck: "false" })
  const issuer = el("input", { type: "text", id: "custom-issuer-" + side, value: token.issuer || "", placeholder: "Issuer address (starts with r)", autocomplete: "off", spellcheck: "false" })
  const error = el("p", { class: "form-error", role: "alert" }, token.error || "")
  const apply = () => {
    const encoded = encodeCurrencyCode(currency.value)
    if (!encoded.ok) { error.textContent = encoded.error; return }
    const iss = issuer.value.trim()
    if (!isValidClassicAddress(iss)) { error.textContent = "Enter the token's issuer address. It starts with r."; return }
    state[side] = { ...CUSTOM_TOKEN, input: currency.value.trim(), currency: encoded.code, issuer: iss, symbol: decodeCurrencyCode(encoded.code), ready: true }
    state.infoId = "custom"
    state.infoPinned = false
    render()
    refreshQuote()
    refreshWalletLines()
  }
  return el("div", { class: "custom-fields" }, [
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Custom currency"), currency]),
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Issuer"), issuer]),
    el("button", { type: "button", class: "btn ghost", onClick: apply }, "Use this token"),
    error,
    token.ready ? el("p", { class: "hint" }, "Using " + token.symbol + " issued by " + shortAddr(token.issuer) + ".") : null,
  ])
}

// ---- amounts ------------------------------------------------------------------------------------
function presetList(token) {
  if (isXrp(token)) return PRESET_AMOUNTS.xrp
  if (token.id === "rlusd" || token.id === "usdc") return PRESET_AMOUNTS.stable
  return PRESET_AMOUNTS.token
}

function amountInput() {
  return el("input", {
    type: "text",
    inputmode: "decimal",
    id: "swap-amount",
    class: "swap-amount",
    value: state.amount,
    placeholder: "0",
    autocomplete: "off",
    ariaLabel: "Amount to pay",
    onInput: (event) => {
      state.amount = event.currentTarget.value
      scheduleQuote()
    },
  })
}

let quoteTimer = null
function scheduleQuote() {
  clearTimeout(quoteTimer)
  state.quoting = true
  paintQuote()
  quoteTimer = setTimeout(refreshQuote, 450)
}

function ready(token) {
  return token.id !== "custom" || token.ready
}

async function refreshQuote() {
  clearTimeout(quoteTimer)
  const seq = ++state.quoteSeq
  const parsed = parseAmountInput(state.amount)
  if (!ready(state.from) || !ready(state.to)) {
    state.quoting = false
    state.quote = null
    state.quoteError = "Fill in the custom token's currency and issuer."
    paintQuote()
    return
  }
  if (!parsed.ok) {
    state.quoting = false
    state.quote = null
    state.quoteError = parsed.empty ? "" : parsed.error
    paintQuote()
    return
  }
  state.quoting = true
  state.quoteError = ""
  paintQuote()
  try {
    const quote = await quoteSwap({ from: state.from, to: state.to, amountIn: parsed.value })
    if (seq !== state.quoteSeq) return
    state.quote = quote
  } catch (error) {
    if (seq !== state.quoteSeq) return
    state.quote = null
    state.quoteError = "Could not read the XRP Ledger just now. " + (error?.message || "")
  }
  state.quoting = false
  paintQuote()
  paintAction()
}

function flip() {
  const from = state.from
  state.from = state.to
  state.to = from
  if (!state.infoPinned) state.infoId = defaultInfoId()
  if (state.quote?.ok) state.amount = trimNumber(state.quote.amountOut)
  state.quote = null
  render()
  refreshQuote()
}

function trimNumber(value) {
  if (!Number.isFinite(value)) return ""
  return Number(value.toPrecision(8)).toString()
}

// ---- quote panel --------------------------------------------------------------------------------
function routeView(quote) {
  const nodes = []
  quote.route.forEach((asset, index) => {
    if (index) nodes.push(el("span", { class: "route-arrow", ariaHidden: true }, "→"))
    nodes.push(el("span", { class: "route-hop" }, [badge({ ...asset, id: asset.id || "custom" }, "xs"), el("span", {}, asset.symbol || asset.name || "?")]))
  })
  return el("span", { class: "route-line" }, nodes)
}

function sourceView(source) {
  const nodes = []
  String(source).split(" → ").forEach((part, index) => {
    if (index) nodes.push(el("span", { class: "route-arrow", ariaHidden: true }, "→"))
    for (const kind of part.split(" + ")) {
      nodes.push(el("span", { class: "src-chip " + (kind.trim() === "AMM" ? "src-amm" : "src-book") }, kind.trim()))
    }
  })
  return el("span", { class: "route-line" }, nodes)
}

function quotePanel() {
  return el("div", { class: "quote-panel", id: "quote-panel", ariaLive: "polite" })
}

// Long estimates (millions of tokens) shrink so they never break across lines.
function setReceive(node, text) {
  node.textContent = text
  node.classList.toggle("len-lg", text.length > 10 && text.length <= 14)
  node.classList.toggle("len-xl", text.length > 14)
}

function paintQuote() {
  const host = document.getElementById("quote-panel")
  if (!host) return
  const receive = document.getElementById("receive-amount")
  const quote = state.quote
  if (state.quoting) {
    if (receive) setReceive(receive, "…")
    fill(host, [el("p", { class: "hint" }, "Reading live order books and AMM pools…")])
    return
  }
  if (!quote) {
    if (receive) setReceive(receive, "0")
    fill(host, [state.quoteError ? el("p", { class: "form-error" }, state.quoteError) : el("p", { class: "hint" }, "Enter an amount to see a live quote.")])
    return
  }
  if (!quote.ok) {
    if (receive) setReceive(receive, "0")
    fill(host, [el("div", { class: "status wait" }, [el("strong", {}, "No quote"), el("p", {}, quote.message)])])
    return
  }
  if (receive) setReceive(receive, formatAmount(quote.amountOut))
  const min = minReceived(quote.amountOut, state.slippage)
  const fromSym = tokenLabel(state.from)
  const toSym = tokenLabel(state.to)
  const impact = quote.priceImpact
  const row = (label, value, cls = "") => el("div", { class: "quote-row " + cls }, [el("span", {}, label), el("span", { class: "quote-value" }, value)])
  fill(host, [
    row("Rate", "1 " + fromSym + " ≈ " + formatAmount(quote.rate, 8) + " " + toSym),
    row("Route", routeView(quote)),
    row("Source", sourceView(quote.source)),
    row("Price impact", formatPercent(impact), impact != null && impact > 5 ? "warn" : ""),
    row("Slippage tolerance", state.slippage + "%"),
    row("Minimum received", formatAmount(min) + " " + toSym),
    el("p", { class: "hint" }, "Live from XRPL Mainnet via " + (activeServerName() || "a public server") + " at " + quote.at.toLocaleTimeString() + ". Estimates change as others trade."),
    el("button", { type: "button", class: "btn ghost small", onClick: refreshQuote }, "Refresh quote"),
  ])
}

function slippagePicker() {
  const isPreset = SLIPPAGE_PRESETS.includes(state.slippage) && !state.customSlippage
  const custom = el("input", {
    type: "text",
    inputmode: "decimal",
    id: "slip-custom",
    class: "slip-custom",
    value: state.customSlippage,
    placeholder: "Custom %",
    ariaLabel: "Custom slippage percent",
    onChange: (event) => {
      const parsed = parseSlippage(event.currentTarget.value)
      if (!parsed.ok) {
        state.slippageError = event.currentTarget.value ? parsed.error : ""
        if (!event.currentTarget.value) state.customSlippage = ""
        render()
        return
      }
      state.customSlippage = event.currentTarget.value
      state.slippage = parsed.value
      state.slippageError = ""
      render()
    },
  })
  return el("div", { class: "slippage" }, [
    el("span", { class: "field-label" }, "Slippage tolerance"),
    el("div", { class: "slip-options" }, [
      ...SLIPPAGE_PRESETS.map((value) => el("button", {
        type: "button",
        class: "chip" + (isPreset && state.slippage === value ? " active" : ""),
        ariaPressed: isPreset && state.slippage === value,
        onClick: () => { state.slippage = value; state.customSlippage = ""; state.slippageError = ""; render() },
      }, value + "%")),
      custom,
    ]),
    state.slippageError ? el("p", { class: "form-error" }, state.slippageError) : null,
  ])
}

// ---- wallet -------------------------------------------------------------------------------------
async function connectWallet() {
  if (!xamanReady) {
    state.walletNote = "Live quotes are active now. Wallet signing activates as soon as the public Xaman API key is added."
    paintWallet()
    return
  }
  state.walletNote = "Opening Xaman…"
  paintWallet()
  try {
    const { connectXaman, readXamanSession } = await import("../lib/xaman.js")
    await connectXaman()
    const session = await readXamanSession()
    if (session?.account) {
      state.wallet = session
      state.walletNote = ""
      await refreshWalletLines()
    } else {
      state.walletNote = "Xaman did not return an account. Try connecting again."
    }
  } catch (error) {
    state.walletNote = error?.message || "Xaman could not connect."
  }
  paintWallet()
  paintAction()
}

async function restoreWallet() {
  if (!xamanReady) return
  try {
    const { readXamanSession } = await import("../lib/xaman.js")
    const session = await readXamanSession()
    if (session?.account) {
      state.wallet = session
      render()
      refreshWalletLines()
    }
  } catch {}
}

async function refreshWalletLines() {
  if (!state.wallet?.account) return
  try {
    const info = await xrplRequest("account_info", { account: state.wallet.account, ledger_index: "validated" })
    const lines = await xrplRequest("account_lines", { account: state.wallet.account, ledger_index: "validated", limit: 400 })
    state.balances = {
      xrp: info.account_data ? Number(info.account_data.Balance) / 1e6 : null,
      lines: lines.lines || [],
    }
    const trust = {}
    for (const token of [state.from, state.to]) {
      if (isXrp(token) || !ready(token)) continue
      const line = (lines.lines || []).find((item) => String(item.currency).toUpperCase() === String(token.currency).toUpperCase() && item.account === token.issuer)
      trust[assetKey(token)] = line ? { has: Number(line.limit) > 0, balance: Number(line.balance) } : { has: false, balance: 0 }
    }
    state.trust = trust
  } catch (error) {
    state.walletNote = "Could not read balances: " + (error?.message || "")
  }
  paintWallet()
  paintAction()
}

function tokenBalanceText(token) {
  if (!state.balances) return ""
  if (isXrp(token)) return state.balances.xrp == null ? "" : "Balance: " + formatAmount(state.balances.xrp) + " XRP"
  if (!ready(token)) return ""
  const info = state.trust[assetKey(token)]
  if (!info) return ""
  return info.has ? "Balance: " + formatAmount(info.balance) + " " + tokenLabel(token) : "No trust line yet"
}

function walletCard() {
  return el("section", { class: "card wallet-card", id: "wallet-card" })
}

function paintWallet() {
  const host = document.getElementById("wallet-card")
  if (!host) return
  const nodes = [el("h2", {}, "Your wallet")]
  if (state.wallet?.account) {
    nodes.push(
      el("div", { class: "wallet-line" }, [el("span", { class: "wallet-dot", ariaHidden: true }), "Connected: ", el("span", { class: "mono" }, state.wallet.account)]),
      el("p", { class: "hint" }, state.balances?.xrp != null ? "XRP balance: " + formatAmount(state.balances.xrp) + " XRP" : "Reading balances…"),
    )
    for (const token of [state.from, state.to]) {
      const text = tokenBalanceText(token)
      if (text) nodes.push(el("p", { class: "hint" }, tokenLabel(token) + " · " + text))
    }
  } else {
    nodes.push(
      el("p", {}, "Connect Xaman to see your balances and to sign trust lines and swaps in your own wallet."),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "btn primary", onClick: connectWallet }, "Connect with Xaman"),
      ]),
    )
    if (!xamanReady && !state.walletNote) nodes.push(el("p", { class: "hint" }, "Xaman sign-in is not turned on for this preview yet."))
  }
  if (state.walletNote) nodes.push(el("div", { class: "status wait", role: "status" }, [el("p", {}, state.walletNote)]))
  fill(host, nodes)
}

// ---- actions ------------------------------------------------------------------------------------
function missingTrust() {
  if (!state.wallet?.account) return []
  return [state.from, state.to].filter((token) => !isXrp(token) && ready(token) && state.trust[assetKey(token)] && !state.trust[assetKey(token)].has)
}

function actionArea() {
  return el("div", { id: "swap-action" })
}

function paintAction() {
  const host = document.getElementById("swap-action")
  if (!host) return
  const nodes = []
  const missing = missingTrust()
  for (const token of missing) {
    nodes.push(el("button", {
      type: "button",
      class: "btn ghost wide",
      onClick: () => signTrustLine(token),
    }, "Add " + tokenLabel(token) + " trust line in Xaman"))
  }
  const canSwap = Boolean(state.quote?.ok) && !state.quoting && missing.length === 0
  nodes.push(el("button", {
    type: "button",
    class: "btn primary wide swap-submit",
    disabled: !canSwap,
    onClick: swapNow,
  }, !state.wallet?.account ? "Connect Xaman to swap" : missing.length ? "Add the trust line first" : "Swap"))
  if (!state.wallet?.account && !xamanReady) {
    nodes.push(el("p", { class: "hint center" }, "Live quotes are active now. Wallet signing activates as soon as the public Xaman API key is added."))
  }
  if (state.sign) nodes.push(signStatus())
  fill(host, nodes)
}

async function swapNow() {
  if (!state.wallet?.account) {
    await connectWallet()
    return
  }
  const quote = state.quote
  if (!quote?.ok) return
  const tx = buildSwapPayment({
    account: state.wallet.account,
    from: state.from,
    to: state.to,
    amountIn: quote.amountIn,
    minOut: minReceived(quote.amountOut, state.slippage),
    hops: quote.hops,
  })
  await signTx(tx, "Swap", "Swap " + formatAmount(quote.amountIn) + " " + tokenLabel(state.from) + " for at least " + formatAmount(minReceived(quote.amountOut, state.slippage)) + " " + tokenLabel(state.to) + " on XRPL Mainnet.")
}

async function signTrustLine(token) {
  const tx = buildTrustLine({ account: state.wallet.account, token })
  await signTx(tx, "Trust line", "Add a trust line for " + tokenLabel(token) + " from " + token.issuer + ".")
}

let watcher = null
async function signTx(tx, label, instruction) {
  state.sign = { label, phase: "creating", message: "Creating the Xaman request…" }
  paintAction()
  try {
    const { createXamanPayload, readXamanPayload } = await import("../lib/xaman.js")
    const created = await createXamanPayload({ tx, instruction, identifier: "swap", networkId: "mainnet" })
    state.sign = { label, phase: "waiting", message: "Open Xaman and approve the request.", ...created }
    paintAction()
    clearInterval(watcher)
    const started = Date.now()
    watcher = setInterval(async () => {
      if (Date.now() - started > 10 * 60 * 1000) {
        clearInterval(watcher)
        state.sign = { label, phase: "bad", message: "The Xaman request timed out. Try again." }
        paintAction()
        return
      }
      try {
        const payload = await readXamanPayload(created.uuid)
        if (payload?.meta?.expired || payload?.meta?.cancelled || (payload?.meta?.resolved && payload.meta.signed === false)) {
          clearInterval(watcher)
          state.sign = { label, phase: "bad", message: "The request was declined or expired in Xaman. Nothing was submitted." }
          paintAction()
          return
        }
        const hash = payload?.response?.txid
        if (payload?.meta?.signed && hash) {
          clearInterval(watcher)
          state.sign = { label, phase: "submitted", message: "Signed. Waiting for the ledger to validate…", hash }
          paintAction()
          await waitForTx(hash, label)
        }
      } catch {}
    }, 2000)
  } catch (error) {
    state.sign = { label, phase: "bad", message: error?.message || "Xaman could not create the request." }
    paintAction()
  }
}

async function waitForTx(hash, label) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const result = await xrplRequest("tx", { transaction: hash })
      if (result.validated) {
        const code = result.meta?.TransactionResult || ""
        state.sign = { label, phase: code === "tesSUCCESS" ? "ok" : "bad", message: code === "tesSUCCESS" ? "Validated on the XRP Ledger." : "The ledger returned " + code + ".", hash }
        paintAction()
        refreshWalletLines()
        refreshQuote()
        return
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  state.sign = { label, phase: "submitted", message: "Still waiting for validation. Check the explorer link.", hash }
  paintAction()
}

function signStatus() {
  const sign = state.sign
  const kind = sign.phase === "ok" ? "ok" : sign.phase === "bad" ? "bad" : "wait"
  return el("div", { class: "status " + kind, role: "status" }, [
    el("strong", {}, sign.label),
    el("p", {}, sign.message),
    sign.phase === "waiting" && sign.qr ? el("img", { class: "qr", src: sign.qr, alt: "QR code for the Xaman request" }) : null,
    sign.phase === "waiting" && sign.openUrl ? el("a", { class: "btn ghost", href: sign.openUrl }, "Open in Xaman") : null,
    sign.hash ? el("p", {}, el("a", { href: "https://livenet.xrpl.org/transactions/" + sign.hash, rel: "noopener noreferrer", target: "_blank" }, "View on the XRPL explorer")) : null,
  ])
}

// ---- swap card ----------------------------------------------------------------------------------
function swapCard() {
  const receive = el("div", { class: "receive-amount", id: "receive-amount" }, "0")
  const kind = pairKind(state.from, state.to)
  const accents = "--from-accent:" + (state.from.accent || "#d6def5") + ";--to-accent:" + (state.to.accent || "#d6def5")
  return el("section", { class: "card swap-card " + pairClass() + " " + kind.cls, id: "swap-card", style: accents }, [
    el("div", { class: "pair-strip" }, [
      el("span", { class: "pair-icons" }, [
        el("button", { type: "button", class: "pair-icon-btn", ariaLabel: "Show " + tokenLabel(state.from) + " info", title: "Show " + tokenLabel(state.from) + " info", onClick: () => spotlight(state.from.id, true) }, badge(state.from)),
        el("button", { type: "button", class: "pair-icon-btn overlap", ariaLabel: "Show " + tokenLabel(state.to) + " info", title: "Show " + tokenLabel(state.to) + " info", onClick: () => spotlight(state.to.id, true) }, badge(state.to, "overlap")),
      ]),
      el("span", { class: "pair-titles" }, [
        el("span", { class: "pair-name" }, [
          el("button", { type: "button", class: "pair-name-btn pair-from", title: "Show " + tokenLabel(state.from) + " info", onClick: () => spotlight(state.from.id, true) }, tokenLabel(state.from)),
          el("span", { class: "pair-arrow" }, " / "),
          el("button", { type: "button", class: "pair-name-btn pair-to", title: "Show " + tokenLabel(state.to) + " info", onClick: () => spotlight(state.to.id, true) }, tokenLabel(state.to)),
        ]),
        el("span", { class: "pair-sub" }, (state.from.name || "") + "  →  " + (state.to.name || "")),
      ]),
      el("span", { class: "pair-kind" }, kind.label),
    ]),
    el("div", { class: "swap-side", style: "--accent:" + (state.from.accent || "#d6def5") }, [
      el("div", { class: "swap-side-head" }, [el("span", { class: "field-label" }, "You pay"), state.wallet ? el("span", { class: "hint" }, tokenBalanceText(state.from)) : null]),
      el("div", { class: "swap-side-row" }, [amountInput(), tokenPicker("from")]),
      el("div", { class: "presets" }, presetList(state.from).map((value) => el("button", {
        type: "button",
        class: "chip",
        onClick: () => { state.amount = value; render(); refreshQuote() },
      }, Number(value).toLocaleString("en-US")))),
      customFields("from"),
    ]),
    el("div", { class: "flip-row" }, [
      el("button", { type: "button", class: "flip-btn", ariaLabel: "Swap direction", title: "Swap direction", onClick: flip }, "⇅"),
    ]),
    el("div", { class: "swap-side", style: "--accent:" + (state.to.accent || "#d6def5") }, [
      el("div", { class: "swap-side-head" }, [el("span", { class: "field-label" }, "You receive (estimated)"), state.wallet ? el("span", { class: "hint" }, tokenBalanceText(state.to)) : null]),
      el("div", { class: "swap-side-row" }, [receive, tokenPicker("to")]),
      customFields("to"),
    ]),
    slippagePicker(),
    quotePanel(),
    actionArea(),
    el("p", { class: "hint center" }, "Swaps use a self-payment on the XRP Ledger with a maximum spend and a minimum to receive. If the price moves past your slippage, the swap fails and nothing is traded."),
  ])
}

function phase2Panel() {
  return el("section", { class: "card phase2-panel", id: "phase2" }, [
    el("p", { class: "kicker" }, "Coming in Phase 2"),
    el("h2", {}, "XPR Network / Metal"),
    el("p", {}, "Phase 2 will bring swaps on XPR Network through the Metal ecosystem. It is a preview only for now. Phase 1, on the XRP Ledger with Xaman, is live for quotes."),
    el("div", { class: "phase2-grid" }, PHASE2_FEATURES.map((item) => el("article", { class: "phase2-item p2-" + item.id, style: "--accent:" + item.accent }, [
      el("span", { class: "phase2-glyph" + (item.logo ? " has-logo" : ""), ariaHidden: true }, item.logo
        ? el("img", { class: "phase2-logo", src: "./" + item.logo, alt: "", decoding: "async", draggable: "false" })
        : item.glyph),
      el("span", { class: "phase2-tag" }, item.role),
      el("h3", {}, item.name),
      el("p", {}, item.text),
    ]))),
    el("span", { class: "status-pill" }, "Coming in Phase 2"),
  ])
}


// ---- token info card ----------------------------------------------------------------------------
function infoTokens() {
  return [...SWAP_TOKENS, { ...WSTAR, id: "wstar" }, CUSTOM_TOKEN]
}

function findInfoToken(id) {
  if (id === "custom") {
    const picked = [state.from, state.to].find((token) => token.id === "custom" && token.ready)
    return picked || CUSTOM_TOKEN
  }
  return infoTokens().find((token) => token.id === id) || null
}

/** Default spotlight: the "You receive" token, unless it is XRP and "You pay" is not. */
function defaultInfoId() {
  if (state.to.id === "xrp" && state.from.id !== "xrp") return state.from.id
  return state.to.id
}

function spotlightToken() {
  if (!state.infoPinned && ![state.from.id, state.to.id].includes(state.infoId)) state.infoId = defaultInfoId()
  return findInfoToken(state.infoId) || findInfoToken(defaultInfoId()) || SWAP_TOKENS[0]
}

function spotlight(id, pinned = true) {
  state.infoId = id
  state.infoPinned = pinned
  render()
  if (window.matchMedia("(max-width: 899px)").matches) {
    document.getElementById("token-info")?.scrollIntoView({ behavior: "smooth", block: "start" })
  }
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text)
    button.textContent = "Copied"
  } catch {
    button.textContent = "Copy failed"
  }
  setTimeout(() => { button.textContent = "Copy" }, 1600)
}

function linkButton(href, label, kind) {
  if (!href || !/^https:\/\//.test(href)) return null
  return el("a", { class: "info-link info-link-" + kind, href, target: "_blank", rel: "noopener noreferrer" }, [
    el("span", { class: "info-link-icon", ariaHidden: true }, kind === "x" ? "𝕏" : kind === "toml" ? "≡" : "↗"),
    label,
  ])
}

function xHandle(url) {
  const match = /^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/.exec(url || "")
  return match ? "@" + match[1] : ""
}

function infoSwitch() {
  const ids = []
  for (const token of [state.from, state.to]) if (!ids.includes(token.id)) ids.push(token.id)
  if (ids.length < 2) return null
  return el("div", { class: "info-switch", role: "group", ariaLabel: "Show token info for" }, ids.map((id) => {
    const token = findInfoToken(id) || CUSTOM_TOKEN
    return el("button", {
      type: "button",
      class: "info-pill" + (state.infoId === id ? " active" : ""),
      style: "--accent:" + (token.accent || "#d6def5"),
      ariaPressed: state.infoId === id,
      onClick: () => spotlight(id, true),
    }, [badge(token, "xs"), tokenLabel(token)])
  }))
}

function tokenInfoCard() {
  const token = spotlightToken()
  const accent = token.accent || "#d6def5"
  const info = token.info || {}
  const isCustom = token.id === "custom"
  const category = isCustom ? "Custom Token" : info.category || "XRPL Token"
  const official = token.id === "xrp" || STABLE_IDS.has(token.id)
  const links = [
    linkButton(info.website, official ? "Official Website" : "Company Website", "web"),
    linkButton(info.githubSite, "GitHub / Project Site", "site"),
    linkButton(info.xUrl, xHandle(info.xUrl) ? "X · " + xHandle(info.xUrl) : "X (Twitter)", "x"),
    linkButton(info.toml, "xrp-ledger.toml", "toml"),
  ].filter(Boolean)

  const issuerRow = token.native
    ? el("p", { class: "info-issuer-none" }, "Native coin of the XRP Ledger — no issuer.")
    : token.issuer
      ? el("div", { class: "info-issuer" }, [
        el("span", { class: "info-label" }, "Issuer"),
        el("code", { class: "mono info-address" }, token.issuer),
        el("div", { class: "info-issuer-actions" }, [
          el("button", { type: "button", class: "info-copy", onClick: (event) => copyText(token.issuer, event.currentTarget) }, "Copy"),
          el("a", { class: "info-explorer", href: "https://xrpscan.com/account/" + encodeURIComponent(token.issuer), target: "_blank", rel: "noopener noreferrer" }, "View on XRPSCAN ↗"),
        ]),
      ])
      : el("p", { class: "info-issuer-none" }, "Enter a custom token's currency and issuer to see its details.")

  const description = isCustom
    ? "A token you entered yourself. Check its issuer address on an XRPL explorer before you trade."
    : info.description || ""

  return el("section", {
    class: "card token-info info-" + token.id,
    id: "token-info",
    style: "--accent:" + accent,
    ariaLive: "polite",
  }, [
    el("div", { class: "info-head" }, [
      el("p", { class: "kicker" }, "Token Info"),
      infoSwitch(),
    ]),
    el("div", { class: "info-hero" }, [
      badge(token, "lg"),
      el("div", { class: "info-title" }, [
        el("h2", {}, [token.symbol, token.id === "wstar" && !WSTAR.live ? el("span", { class: "status-pill small" }, "Coming Soon") : null]),
        el("p", { class: "info-name" }, token.name || ""),
      ]),
      el("span", { class: "info-tag" }, category),
    ]),
    description ? el("p", { class: "info-desc" }, description) : null,
    issuerRow,
    links.length ? el("div", { class: "info-links" }, links) : el("p", { class: "hint info-nolinks" }, isCustom ? "" : "No website or X account is listed for this token yet."),
    el("p", { class: "hint info-tip" }, "Pick a token in the swap, or tap one in “Tokens on this page”, to see its info here."),
  ])
}

function tokenLegend() {
  const tokens = [...SWAP_TOKENS, { ...WSTAR, id: "wstar" }, CUSTOM_TOKEN]
  const active = spotlightToken().id
  return el("section", { class: "card legend" }, [
    el("h2", {}, "Tokens on this page"),
    el("p", { class: "hint legend-hint" }, "Tap a token to show its info."),
    el("ul", { class: "legend-list" }, tokens.map((token) => el("li", { class: token.id === active ? "active" : "" }, [
      el("button", {
        type: "button",
        class: "legend-btn",
        style: "--accent:" + (token.accent || "#d6def5"),
        ariaPressed: token.id === active,
        dataInfo: token.id,
        onClick: () => spotlight(token.id, true),
      }, [
        badge(token, "sm"),
        el("span", { class: "legend-text" }, [el("strong", {}, token.symbol), " · " + token.name]),
        token.issuer ? el("span", { class: "mono hint" }, shortAddr(token.issuer)) : null,
        token.id === "wstar" && !WSTAR.live ? el("span", { class: "status-pill small" }, "Coming Soon") : null,
        el("span", { class: "legend-info", ariaHidden: true }, "ⓘ"),
      ]),
    ]))),
  ])
}

// ---- render -------------------------------------------------------------------------------------
function render() {
  const nodes = [
    previewPill(),
    el("section", { class: "page-intro swap-intro" }, [
      el("p", { class: "kicker" }, "Swap"),
      el("h1", {}, "Swap tokens"),
      el("p", { class: "lede" }, "Live quotes from the XRP Ledger's order books and AMM pools. You sign every step in your own wallet."),
    ]),
    tabs(),
    trustBanner(),
  ]
  if (state.tab === "xrpl") {
    nodes.push(featuredWstar(), el("div", { class: "swap-layout" }, [swapCard(), el("div", { class: "swap-aside" }, [tokenInfoCard(), walletCard(), tokenLegend()])]))
  } else {
    nodes.push(phase2Panel())
  }
  fill(main, nodes)
  if (state.tab === "xrpl") {
    paintQuote()
    paintWallet()
    paintAction()
  }
}

render()
restoreWallet()
if (state.tab === "xrpl") refreshQuote()
setInterval(() => {
  if (state.tab === "xrpl" && !state.quoting && document.visibilityState !== "hidden") refreshQuote()
}, 20000)
