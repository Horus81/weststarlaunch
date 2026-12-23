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
import {
  DEFAULT_FEE_PERCENT, FEE_PRESETS, WITHDRAW_PRESETS, amountForInput, buildAmmCreate, buildAmmDepositSingle, buildAmmDepositTwoAsset,
  buildAmmWithdrawAll, buildAmmWithdrawPartial, feePercentToTradingFee, issueOf, lpBalanceFromLines, lpForPercent, parseAmmInfo,
  parsePoolAmount, poolSharePercent, proportionalAmount, reserveIncFromServerState, tradingFeeToPercent, validatePair, withdrawEstimate,
} from "../lib/swap-pools.js"
import { KYC_CONFIG } from "../../content/kyc.js"
import { checkWalletVerification, gateAllows, tokenVerificationBadge, verifyPageUrl } from "../lib/kyc-gate.js"
import {
  WSTAR_DISTRIBUTION, WSTAR_TRANCHES, buildEscrowCreateTx, buildEscrowFinishTx, cleanAmount, dateToLocalInput, dateToRippleTime,
  escrowReady, issuerAllowsLocking, localInputToDate, parseEscrowObject, percentOfBalance, rippleTimeToDate, trancheStatus,
  unixToRippleTime, xrpToDrops,
} from "../lib/escrow.js"
import {
  assetLabel, compactAmount, formatSharePercent, isXrpWstar, lpLinesFromAccountLines, myPoolRow, poolRowFromAmmInfo,
  sortLivePools, sortMyPools,
} from "../lib/pool-board.js"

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
  work: "swap", // "swap" | "pools" | "escrows"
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
      ? "WSTAR is live on the XRP Ledger with a fixed supply of 10,000,000. Its issuer is permanently blackholed. Pick it in the token list to get a quote."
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
      if (state.work === "pools") await refreshPoolWallet().then(paintPools)
      if (state.work === "escrows") await refreshEscrows()
      if (state.work === "pools") await refreshMyPools()
    } else {
      state.walletNote = "Xaman did not return an account. Try connecting again."
    }
  } catch (error) {
    state.walletNote = error?.message || "Xaman could not connect."
  }
  paintWallet()
  paintAction()
}

// Disconnect this Xaman session on the site, the same way setup.html does, so another wallet can connect.
async function disconnectWallet() {
  state.walletNote = "Disconnecting…"
  paintWallet()
  try {
    const [{ disconnectProvider }, { clearPending }] = await Promise.all([import("../lib/sign.js"), import("../lib/storage.js")])
    clearPending()
    await disconnectProvider()
  } catch (error) {
    state.walletNote = error?.message || ""
  }
  state.wallet = null
  state.balances = null
  state.trust = {}
  state.sign = null
  pool.lines = null
  pool.lpBalance = null
  escrow.objects = []
  escrow.parsed = []
  escrow.incoming = []
  escrow.status = "idle"
  escrow.loadedFor = ""
  board.mine = []
  board.mineStatus = "idle"
  board.mineFor = ""
  if (!/could not|did not/i.test(state.walletNote || "")) state.walletNote = "Disconnected. Connect with Xaman to use a different wallet."
  render()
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
      if (state.work === "pools") refreshMyPools()
    }
  } catch {}
}

async function refreshWalletLines() {
  if (!state.wallet?.account) return
  try {
    const info = await xrplRequest("account_info", { account: state.wallet.account, ledger_index: "validated" })
    const lines = await xrplRequest("account_lines", { account: state.wallet.account, ledger_index: "validated", limit: 400 })
    if (!state.wallet?.account || info?.account_data?.Account && info.account_data.Account !== state.wallet.account) return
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
  if (state.work === "escrows") paintEscrows()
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
    if (KYC_CONFIG.requireKycGate) {
      const check = checkWalletVerification(state.wallet.account)
      nodes.push(el("p", { class: "wallet-verify " + (check.verified ? "ok" : "pending") }, [
        el("span", { class: "verify-badge tone-" + (check.verified ? "green" : "amber") }, check.verified ? "✓ " + check.statusLabel : "KYC / KYB not verified"),
        check.verified ? null : el("a", { class: "kyc-gate-link", href: verifyPageUrl(state.wallet.account) }, "Verify Wallet →"),
      ]))
    }
    for (const token of [state.from, state.to]) {
      const text = tokenBalanceText(token)
      if (text) nodes.push(el("p", { class: "hint" }, tokenLabel(token) + " · " + text))
    }
    nodes.push(el("div", { class: "actions wallet-actions" }, [
      el("button", { type: "button", class: "btn ghost wallet-disconnect", id: "wallet-disconnect", onClick: disconnectWallet }, "Disconnect / Switch Wallet"),
    ]))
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

// ---- KYC / KYB verification gate -----------------------------------------------------------------
function walletGate() {
  return gateAllows(state.wallet?.account || "")
}

function walletBlocked() {
  const gate = walletGate()
  return Boolean(state.wallet?.account) && !gate.allowed
}

function kycGateBanner() {
  if (!KYC_CONFIG.requireKycGate) return null
  const account = state.wallet?.account
  if (account) {
    const check = checkWalletVerification(account)
    if (check.verified) {
      return el("div", { class: "kyc-gate verified", id: "kyc-gate", role: "status" }, [
        el("span", { class: "kyc-gate-icon", ariaHidden: true }, "✓"),
        el("p", {}, [el("strong", {}, check.statusLabel + ". "), "This wallet is cleared to swap and manage pools."]),
        el("a", { class: "kyc-gate-link", href: verifyPageUrl(account) }, "Verification details →"),
      ])
    }
    return el("div", { class: "kyc-gate blocked", id: "kyc-gate", role: "status" }, [
      el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
      el("p", {}, [el("strong", {}, "KYC / KYB Verification Required to Trade or Create Pools. "), "This wallet is not verified yet."]),
      el("a", { class: "kyc-gate-link", href: verifyPageUrl(account) }, "Verify Wallet →"),
    ])
  }
  return el("div", { class: "kyc-gate", id: "kyc-gate", role: "status" }, [
    el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
    el("p", {}, "KYC / KYB Verification Required to Trade or Create Pools"),
    el("a", { class: "kyc-gate-link", href: verifyPageUrl("") }, "Verify Wallet →"),
  ])
}

function kycGateAction(label) {
  const account = state.wallet?.account || ""
  return el("div", { class: "kyc-gate-action" }, [
    el("a", { class: "btn primary wide kyc-verify-btn", href: verifyPageUrl(account) }, "Verify wallet (KYC / KYB) to " + label),
    el("p", { class: "hint center" }, "This wallet has not passed KYC or KYB yet, so platform actions are locked until verification is complete."),
  ])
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
  if (walletBlocked()) {
    nodes.push(kycGateAction("swap"))
    if (state.sign) nodes.push(signStatus())
    fill(host, nodes)
    return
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
  if (walletBlocked()) {
    location.href = verifyPageUrl(state.wallet.account)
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
async function signTx(tx, label, instruction, scope = "swap") {
  state.sign = { label, phase: "creating", message: scope === "escrow" ? "Opening Xaman…" : "Creating the Xaman request…", scope }
  paintSign()
  try {
    const { createXamanPayload, readXamanPayload } = await import("../lib/xaman.js")
    const created = await createXamanPayload({ tx, instruction, identifier: "swap", networkId: "mainnet" })
    state.sign = { label, phase: "waiting", message: "Open Xaman and approve the request.", scope, ...created }
    paintSign()
    clearInterval(watcher)
    const started = Date.now()
    watcher = setInterval(async () => {
      if (Date.now() - started > 10 * 60 * 1000) {
        clearInterval(watcher)
        state.sign = { label, phase: "bad", message: "The Xaman request timed out. Try again.", scope }
        paintSign()
        return
      }
      try {
        const payload = await readXamanPayload(created.uuid)
        if (payload?.meta?.expired || payload?.meta?.cancelled || (payload?.meta?.resolved && payload.meta.signed === false)) {
          clearInterval(watcher)
          state.sign = { label, phase: "bad", message: "The request was declined or expired in Xaman. Nothing was submitted.", scope }
          paintSign()
          return
        }
        const hash = payload?.response?.txid
        if (payload?.meta?.signed && hash) {
          clearInterval(watcher)
          state.sign = { label, phase: "submitted", message: "Signed. Waiting for the ledger to validate…", hash, scope }
          paintSign()
          await waitForTx(hash, label)
        }
      } catch {}
    }, 2000)
  } catch (error) {
    state.sign = { label, phase: "bad", message: error?.message || "Xaman could not create the request.", scope }
    paintSign()
  }
}

async function waitForTx(hash, label) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const result = await xrplRequest("tx", { transaction: hash })
      if (result.validated) {
        const code = result.meta?.TransactionResult || ""
        state.sign = { label, phase: code === "tesSUCCESS" ? "ok" : "bad", message: code === "tesSUCCESS" ? "Validated on the XRP Ledger." : "The ledger returned " + code + ".", hash, scope }
        paintSign()
        refreshWalletLines()
        if (scope === "pools") refreshPool()
        else if (scope === "escrow") { refreshEscrows(); escrow.trancheNote = "" }
        if (scope === "pools") refreshPoolsTab()
        else refreshQuote()
        return
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  state.sign = { label, phase: "submitted", message: "Still waiting for validation. Check the explorer link.", hash, scope }
  paintSign()
}

function paintSign() {
  if (state.sign?.scope === "pools") paintPoolSummary()
  else if (state.sign?.scope === "escrow") { paintEscrowSummary(); if (state.sign?.label === "Finish Escrow") paintEscrows() }
  else paintAction()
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
    el("span", { class: "info-link-icon", ariaHidden: true }, kind === "x" ? "𝕏" : "↗"),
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

function verificationBadgeRow(token) {
  const badgeInfo = tokenVerificationBadge(token)
  return el("div", { class: "info-verify", id: "info-verify" }, [
    el("span", { class: "info-label" }, "Verification"),
    el("span", { class: "verify-badge tone-" + badgeInfo.tone, title: badgeInfo.note }, badgeInfo.label),
    badgeInfo.key === "kyb-pending" ? el("a", { class: "kyc-gate-link", href: "./verify.html?type=kyb" }, "About KYB →") : null,
  ])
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
    verificationBadgeRow(token),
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


// ---- Pools tab ----------------------------------------------------------------------------------
const pool = {
  a: SWAP_TOKENS[0],
  b: { ...WSTAR, id: "wstar", native: false },
  status: "idle", // idle | loading | exists | none | error | invalid
  data: null,
  error: "",
  seq: 0,
  loadedKey: "",
  reserveInc: null,
  lpBalance: null,
  lines: null,
  action: "add", // add | withdraw
  depositMode: "both", // both | single
  singleSide: "a",
  aAmount: "",
  bAmount: "",
  fee: String(DEFAULT_FEE_PERCENT),
  singleAmount: "",
  lpAmount: "",
  lpPercent: null,
  busy: false,
}

function wstarPoolToken() {
  return { ...WSTAR, id: "wstar", native: false, currency: pool.wstarCurrency || WSTAR.currency || "" }
}

function poolTokens() {
  const list = [...SWAP_TOKENS, wstarPoolToken()]
  list.push(CUSTOM_TOKEN)
  return list
}

function poolKey() {
  return assetKey(pool.a) + "|" + assetKey(pool.b) + "|" + (pool.a.ready === false) + (pool.b.ready === false)
}

async function detectWstarCurrency() {
  if (WSTAR.currency) pool.wstarCurrency = WSTAR.currency
  try {
    const balances = await xrplRequest("gateway_balances", { account: WSTAR.issuer, ledger_index: "validated" })
    const codes = Object.keys(balances.obligations || {})
    if (codes.length) {
      pool.wstarCurrency = codes[0]
      pool.wstarIssued = true
    } else {
      const lines = await xrplRequest("account_lines", { account: WSTAR.issuer, ledger_index: "validated", limit: 50 })
      const found = (lines.lines || []).map((line) => line.currency)
      if (found.length) { pool.wstarCurrency = found[0]; pool.wstarIssued = true }
      else { pool.wstarCurrency = encodeCurrencyCode("WSTAR").code; pool.wstarIssued = false }
    }
  } catch {
    pool.wstarCurrency = pool.wstarCurrency || encodeCurrencyCode("WSTAR").code
  }
  for (const side of ["a", "b"]) if (pool[side].id === "wstar") pool[side] = wstarPoolToken()
  return pool.wstarCurrency
}

async function loadReserveInc() {
  if (pool.reserveInc) return pool.reserveInc
  try {
    const result = await xrplRequest("server_state", {})
    pool.reserveInc = reserveIncFromServerState(result)
  } catch {
    pool.reserveInc = null
  }
  return pool.reserveInc
}

async function refreshPool({ keepStatus = false } = {}) {
  const seq = ++pool.seq
  if ([pool.a.id, pool.b.id].includes("wstar") && !pool.wstarCurrency) {
    pool.status = "loading"
    paintPools()
    await detectWstarCurrency()
    if (seq !== pool.seq) return
  }
  const check = validatePair(pool.a, pool.b)
  if (!check.ok) {
    pool.status = "invalid"
    pool.error = check.error
    pool.data = null
    paintPools()
    return
  }
  if (!keepStatus) pool.status = "loading"
  paintPools()
  try {
    const result = await xrplRequest("amm_info", { asset: issueOf(pool.a), asset2: issueOf(pool.b), ledger_index: "validated" })
    if (seq !== pool.seq) return
    const parsed = parseAmmInfo(result, pool.a, pool.b)
    if (!parsed.ok) {
      pool.status = "error"
      pool.error = parsed.error
    } else if (!parsed.exists) {
      pool.status = "none"
      pool.data = null
      await loadReserveInc()
    } else {
      pool.status = "exists"
      pool.data = parsed
    }
    pool.loadedKey = poolKey()
    await refreshPoolWallet()
  } catch (error) {
    if (seq !== pool.seq) return
    pool.status = "error"
    pool.error = "Could not read the XRP Ledger just now. " + (error?.message || "")
  }
  paintPools()
}

async function refreshPoolWallet() {
  if (!state.wallet?.account) { pool.lpBalance = null; return }
  try {
    const account = state.wallet.account
    const lines = await xrplRequest("account_lines", { account, ledger_index: "validated", limit: 400 })
    if (state.wallet?.account !== account) return
    pool.lines = lines.lines || []
    pool.lpBalance = pool.data ? lpBalanceFromLines(pool.lines, pool.data) : 0
  } catch {
    pool.lines = null
  }
}

function poolTrustMissing(token) {
  if (isXrp(token) || !state.wallet?.account || !pool.lines) return false
  const line = pool.lines.find((item) => item.account === token.issuer && String(item.currency).toUpperCase() === String(token.currency).toUpperCase())
  return !line || !(Number(line.limit) > 0)
}

function setWork(work) {
  state.work = work
  render()
  if (work === "pools") { refreshPool(); refreshPoolsTab() }
  else if (work === "escrows") { refreshEscrows(); refreshWalletLines() }
  else refreshQuote()
}

function workToggle() {
  const tab = (id, label) => el("button", {
    type: "button",
    class: "work-tab" + (state.work === id ? " active" : ""),
    role: "tab",
    ariaSelected: state.work === id ? "true" : "false",
    onClick: () => setWork(id),
  }, label)
  return el("div", { class: "work-toggle", role: "tablist", ariaLabel: "Swap, Pools or Escrows" }, [tab("swap", "Swap"), tab("pools", "Pools"), tab("escrows", "Escrows")])
}

function poolPicker(side) {
  const current = pool[side]
  const select = el("select", {
    class: "tok-select",
    id: "pool-" + side,
    ariaLabel: side === "a" ? "Pool asset A" : "Pool asset B",
    onChange: (event) => {
      const id = event.currentTarget.value
      const token = poolTokens().find((item) => item.id === id)
      if (!token) return
      pool[side] = id === "custom" ? { ...CUSTOM_TOKEN, currency: "", issuer: "", ready: false } : token
      pool.aAmount = ""; pool.bAmount = ""; pool.singleAmount = ""; pool.lpAmount = ""; pool.lpPercent = null
      render()
      refreshPool()
    },
  }, poolTokens().map((token) => el("option", {
    value: token.id,
    selected: token.id === current.id,
  }, token.id === "custom" ? "Custom…" : token.id === "wstar" && !WSTAR.live ? "WSTAR (Coming Soon)" : token.symbol)))
  return el("div", { class: "tok-pick", style: "--accent:" + (current.accent || "#d6def5") }, [badge(current), select])
}

function poolCustomFields(side) {
  const token = pool[side]
  if (token.id !== "custom") return null
  const currency = el("input", { type: "text", id: "pool-custom-currency-" + side, value: token.input || "", placeholder: "Ticker or 40-character code", autocomplete: "off", spellcheck: "false" })
  const issuer = el("input", { type: "text", id: "pool-custom-issuer-" + side, value: token.issuer || "", placeholder: "Issuer address (starts with r)", autocomplete: "off", spellcheck: "false" })
  const error = el("p", { class: "form-error", role: "alert" }, token.error || "")
  const apply = () => {
    const encoded = encodeCurrencyCode(currency.value)
    if (!encoded.ok) { error.textContent = encoded.error; return }
    const iss = issuer.value.trim()
    if (!isValidClassicAddress(iss)) { error.textContent = "Enter the token's issuer address. It starts with r."; return }
    pool[side] = { ...CUSTOM_TOKEN, input: currency.value.trim(), currency: encoded.code, issuer: iss, symbol: decodeCurrencyCode(encoded.code), ready: true }
    render()
    refreshPool()
  }
  return el("div", { class: "custom-fields" }, [
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Custom currency"), currency]),
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Issuer"), issuer]),
    el("button", { type: "button", class: "btn ghost", onClick: apply }, "Use this token"),
    error,
  ])
}

function poolAmountField(id, label, token, value, onChange, extra = null) {
  const input = el("input", {
    type: "text", inputmode: "decimal", id, class: "pool-input", value, placeholder: "0", autocomplete: "off",
    onInput: (event) => { onChange(event.currentTarget.value); paintPoolSummary() },
  })
  return el("div", { class: "pool-amount", style: "--accent:" + (token.accent || "#d6def5") }, [
    el("div", { class: "pool-amount-head" }, [el("label", { class: "field-label", for: id }, label), extra]),
    el("div", { class: "pool-amount-row" }, [input, el("span", { class: "pool-amount-token" }, [badge(token, "sm"), tokenLabel(token)])]),
  ])
}

function dropsText(drops) {
  if (drops == null) return "reading…"
  return formatAmount(Number(drops) / 1e6) + " XRP"
}

function summaryRows(rows) {
  return el("div", { class: "quote-panel pool-summary", id: "pool-summary" }, rows.filter(Boolean).map(([label, value, cls]) => el("div", { class: "quote-row" + (cls ? " " + cls : "") }, [
    el("span", {}, label), el("span", { class: "quote-value" }, value),
  ])))
}

function poolOverview() {
  const data = pool.data
  const a = pool.a
  const b = pool.b
  const rows = [
    [tokenLabel(a) + " reserve", formatAmount(data.reserveA) + " " + tokenLabel(a)],
    [tokenLabel(b) + " reserve", formatAmount(data.reserveB) + " " + tokenLabel(b)],
    ["Price", "1 " + tokenLabel(a) + " = " + formatAmount(data.priceBinA) + " " + tokenLabel(b)],
    ["", "1 " + tokenLabel(b) + " = " + formatAmount(data.priceAinB) + " " + tokenLabel(a)],
    ["Trading fee", formatPercent(tradingFeeToPercent(data.tradingFee))],
  ]
  if (state.wallet?.account) {
    rows.push(["Your LP tokens", pool.lpBalance == null ? "reading…" : formatAmount(pool.lpBalance)])
    rows.push(["Your pool share", pool.lpBalance == null ? "reading…" : formatPercent(poolSharePercent(pool.lpBalance, data.lpSupply))])
  }
  return el("section", { class: "pool-overview", id: "pool-overview" }, [
    el("div", { class: "pool-status-row" }, [
      el("span", { class: "pool-pill live" }, [el("span", { class: "preview-dot live", ariaHidden: true }), "Live AMM pool"]),
      el("button", { type: "button", class: "btn ghost small", onClick: () => refreshPool() }, "Refresh"),
    ]),
    summaryRows(rows),
    data.account ? el("p", { class: "hint" }, ["Pool account ", el("a", { class: "mono", href: "https://xrpscan.com/account/" + data.account, target: "_blank", rel: "noopener noreferrer" }, shortAddr(data.account))]) : null,
  ])
}

function trustWarnings(tokens) {
  if (!state.wallet?.account) return null
  const missing = tokens.filter((token) => poolTrustMissing(token))
  if (!missing.length) return null
  return el("div", { class: "status wait pool-trust", role: "status" }, [
    el("p", {}, "Your wallet has no " + missing.map(tokenLabel).join(" or ") + " trust line yet. The ledger needs one before you can hold or deposit that token."),
    el("div", { class: "actions" }, missing.map((token) => el("button", { type: "button", class: "btn ghost small", onClick: () => poolSignTrust(token) }, "Add " + tokenLabel(token) + " trust line in Xaman"))),
  ])
}

function poolSubmitButton(label, onClick, enabled) {
  if (!state.wallet?.account) {
    return el("button", { type: "button", class: "btn primary wide", onClick: connectWallet }, "Connect Xaman to continue")
  }
  if (walletBlocked()) return kycGateAction("use pools")
  return el("button", { type: "button", class: "btn primary wide", disabled: !enabled, onClick }, label)
}

function createForm() {
  return el("section", { class: "pool-form", id: "pool-create" }, [
    el("div", { class: "pool-status-row" }, [
      el("span", { class: "pool-pill none" }, "No AMM pool exists yet for this pair"),
      el("button", { type: "button", class: "btn ghost small", onClick: () => refreshPool() }, "Refresh"),
    ]),
    pool.a.id === "wstar" || pool.b.id === "wstar"
      ? el("p", { class: "hint" }, pool.wstarIssued === false
        ? "WSTAR is not on the ledger yet. Once it is minted, come back here to create the " + tokenLabel(pool.a) + " / " + tokenLabel(pool.b) + " pool."
        : "WSTAR is live with a fixed supply of 10,000,000. Enter the starting amounts to create the " + tokenLabel(pool.a) + " / " + tokenLabel(pool.b) + " pool.")
      : null,
    el("h3", {}, "Create Pool"),
    poolAmountField("pool-create-a", "Deposit " + tokenLabel(pool.a), pool.a, pool.aAmount, (value) => { pool.aAmount = value }),
    poolAmountField("pool-create-b", "Deposit " + tokenLabel(pool.b), pool.b, pool.bAmount, (value) => { pool.bAmount = value }),
    feePicker(),
    el("div", { id: "pool-summary-host" }),
    trustWarnings([pool.a, pool.b]),
    el("div", { id: "pool-submit-host" }),
    el("p", { class: "hint center" }, "Creating a pool burns the XRPL network fee shown above. West Star Launch charges no platform fee."),
  ])
}

function feePicker() {
  const input = el("input", {
    type: "text", inputmode: "decimal", id: "pool-fee", class: "slip-custom", value: pool.fee, ariaLabel: "Trading fee percent",
    onInput: (event) => { pool.fee = event.currentTarget.value; paintPoolSummary() },
  })
  return el("div", { class: "slippage pool-fee" }, [
    el("span", { class: "field-label" }, "Trading fee (0% – 1%)"),
    el("div", { class: "slip-options" }, [
      ...FEE_PRESETS.map((value) => el("button", {
        type: "button",
        class: "chip" + (Number(pool.fee) === value ? " active" : ""),
        onClick: () => { pool.fee = String(value); render() },
      }, value.toFixed(2) + "%")),
      input, el("span", { class: "hint" }, "%"),
    ]),
  ])
}

function existingForms() {
  const sub = (id, label) => el("button", {
    type: "button",
    class: "work-tab small" + (pool.action === id ? " active" : ""),
    ariaPressed: pool.action === id,
    onClick: () => { pool.action = id; render() },
  }, label)
  return el("section", { class: "pool-form", id: "pool-manage" }, [
    el("div", { class: "work-toggle sub", role: "tablist", ariaLabel: "Add or withdraw liquidity" }, [sub("add", "Add"), sub("withdraw", "Withdraw")]),
    pool.action === "add" ? addForm() : withdrawForm(),
  ])
}

function addForm() {
  const mode = (id, label) => el("button", {
    type: "button",
    class: "chip" + (pool.depositMode === id ? " active" : ""),
    onClick: () => { pool.depositMode = id; pool.aAmount = ""; pool.bAmount = ""; pool.singleAmount = ""; render() },
  }, label)
  const nodes = [
    el("h3", {}, "Add Liquidity"),
    el("div", { class: "slip-options" }, [mode("both", "Both Assets"), mode("single", "Single Asset")]),
  ]
  if (pool.depositMode === "both") {
    nodes.push(
      poolAmountField("pool-add-a", tokenLabel(pool.a) + " amount", pool.a, pool.aAmount, (value) => {
        pool.aAmount = value
        const parsed = parsePoolAmount(pool.a, value)
        pool.bAmount = parsed.ok && pool.data ? amountForInput(pool.b, proportionalAmount(parsed.value, pool.data.reserveA, pool.data.reserveB)) : ""
        const other = document.getElementById("pool-add-b")
        if (other) other.value = pool.bAmount
      }),
      poolAmountField("pool-add-b", tokenLabel(pool.b) + " amount", pool.b, pool.bAmount, (value) => {
        pool.bAmount = value
        const parsed = parsePoolAmount(pool.b, value)
        pool.aAmount = parsed.ok && pool.data ? amountForInput(pool.a, proportionalAmount(parsed.value, pool.data.reserveB, pool.data.reserveA)) : ""
        const other = document.getElementById("pool-add-a")
        if (other) other.value = pool.aAmount
      }),
      el("p", { class: "hint" }, "Both assets go in at the pool's current ratio. Typing one side fills in the other."),
    )
  } else {
    const token = pool.singleSide === "a" ? pool.a : pool.b
    const side = (id, label) => el("button", { type: "button", class: "chip" + (pool.singleSide === id ? " active" : ""), onClick: () => { pool.singleSide = id; pool.singleAmount = ""; render() } }, label)
    nodes.push(
      el("div", { class: "slip-options" }, [side("a", tokenLabel(pool.a) + " only"), side("b", tokenLabel(pool.b) + " only")]),
      poolAmountField("pool-add-single", tokenLabel(token) + " amount", token, pool.singleAmount, (value) => { pool.singleAmount = value }),
      el("p", { class: "hint" }, "A single-asset deposit shifts the pool's balance, so the pool charges a fee that is taken from the LP tokens you receive."),
    )
  }
  nodes.push(
    el("div", { id: "pool-summary-host" }),
    trustWarnings([pool.a, pool.b]),
    el("div", { id: "pool-submit-host" }),
  )
  return el("div", {}, nodes)
}

function withdrawForm() {
  const balance = pool.lpBalance || 0
  const nodes = [el("h3", {}, "Withdraw Liquidity")]
  if (!state.wallet?.account) {
    nodes.push(el("p", { class: "hint" }, "Connect Xaman to see your LP tokens and withdraw."))
  } else {
    nodes.push(el("p", { class: "hint" }, "Your LP tokens: " + (pool.lpBalance == null ? "reading…" : formatAmount(balance)) + (balance > 0 ? " (" + formatPercent(poolSharePercent(balance, pool.data.lpSupply)) + " of the pool)" : "")))
  }
  nodes.push(
    el("div", { class: "slip-options" }, WITHDRAW_PRESETS.map((percent) => el("button", {
      type: "button",
      class: "chip" + (pool.lpPercent === percent ? " active" : ""),
      disabled: !(balance > 0),
      onClick: () => { pool.lpPercent = percent; pool.lpAmount = lpForPercent(balance, percent); render() },
    }, percent + "%"))),
    poolAmountField("pool-withdraw-lp", "LP tokens to withdraw", { symbol: "LP", accent: "#e7d7a8", glyph: "L" }, pool.lpAmount, (value) => { pool.lpAmount = value; pool.lpPercent = null }),
    el("div", { id: "pool-summary-host" }),
    el("div", { id: "pool-submit-host" }),
  )
  return el("div", {}, nodes)
}

function poolPlan() {
  // Returns { rows, tx, label, instruction, enabled, error }
  const a = pool.a
  const b = pool.b
  try {
    if (pool.status === "none") {
      const pa = parsePoolAmount(a, pool.aAmount)
      const pb = parsePoolAmount(b, pool.bAmount)
      const fee = feePercentToTradingFee(pool.fee)
      const rows = [
        ["Initial " + tokenLabel(a), pa.ok ? formatAmount(pa.value) + " " + tokenLabel(a) : "–"],
        ["Initial " + tokenLabel(b), pb.ok ? formatAmount(pb.value) + " " + tokenLabel(b) : "–"],
        ["Starting price", pa.ok && pb.ok ? "1 " + tokenLabel(a) + " = " + formatAmount(pb.value / pa.value) + " " + tokenLabel(b) : "–"],
        ["Trading fee", fee.ok ? formatPercent(tradingFeeToPercent(fee.value)) : "–", fee.ok ? "" : "warn"],
        ["XRPL network fee (burned)", dropsText(pool.reserveInc)],
        ["West Star platform fee", "None"],
      ]
      if (!pa.ok || !pb.ok || !fee.ok || !pool.reserveInc) {
        return { rows, enabled: false, error: !fee.ok ? fee.error : "" }
      }
      const tx = buildAmmCreate({ account: state.wallet?.account || "rXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX", a, b, amountA: pool.aAmount, amountB: pool.bAmount, feePercent: pool.fee, reserveIncDrops: pool.reserveInc })
      return { rows, tx, enabled: true, label: "Create Pool", instruction: "Create the " + tokenLabel(a) + " / " + tokenLabel(b) + " AMM pool with " + formatAmount(pa.value) + " " + tokenLabel(a) + " and " + formatAmount(pb.value) + " " + tokenLabel(b) + "." }
    }
    if (pool.status !== "exists") return { rows: [], enabled: false }
    if (pool.action === "add") {
      if (pool.depositMode === "both") {
        const pa = parsePoolAmount(a, pool.aAmount)
        const pb = parsePoolAmount(b, pool.bAmount)
        const rows = [
          ["Deposit " + tokenLabel(a), pa.ok ? "up to " + formatAmount(pa.value) + " " + tokenLabel(a) : "–"],
          ["Deposit " + tokenLabel(b), pb.ok ? "up to " + formatAmount(pb.value) + " " + tokenLabel(b) : "–"],
          ["Mode", "Both assets, proportional (no pool fee)"],
        ]
        if (!pa.ok || !pb.ok) return { rows, enabled: false }
        const tx = buildAmmDepositTwoAsset({ account: state.wallet?.account || "rX", a, b, amountA: pool.aAmount, amountB: pool.bAmount })
        return { rows, tx, enabled: true, label: "Add Liquidity", instruction: "Add up to " + formatAmount(pa.value) + " " + tokenLabel(a) + " and " + formatAmount(pb.value) + " " + tokenLabel(b) + " to the pool." }
      }
      const token = pool.singleSide === "a" ? a : b
      const ps = parsePoolAmount(token, pool.singleAmount)
      const rows = [
        ["Deposit", ps.ok ? formatAmount(ps.value) + " " + tokenLabel(token) : "–"],
        ["Mode", "Single asset (pool fee applies)"],
      ]
      if (!ps.ok) return { rows, enabled: false }
      const tx = buildAmmDepositSingle({ account: state.wallet?.account || "rX", a, b, token, amount: pool.singleAmount })
      return { rows, tx, enabled: true, label: "Add Liquidity", instruction: "Add " + formatAmount(ps.value) + " " + tokenLabel(token) + " to the pool." }
    }
    const balance = pool.lpBalance || 0
    const all = pool.lpPercent === 100 || (balance > 0 && Number(pool.lpAmount) >= balance)
    const lp = parsePoolAmount({ currency: pool.data.lpCurrency, issuer: pool.data.lpIssuer }, pool.lpAmount)
    const lpValue = lp.ok ? lp.value : 0
    const est = withdrawEstimate(pool.data, all ? balance : lpValue)
    const rows = [
      ["LP tokens to redeem", all ? "All (" + formatAmount(balance) + ")" : lp.ok ? formatAmount(lpValue) : "–"],
      ["Estimated " + tokenLabel(a), est.a ? formatAmount(est.a) + " " + tokenLabel(a) : "–"],
      ["Estimated " + tokenLabel(b), est.b ? formatAmount(est.b) + " " + tokenLabel(b) : "–"],
      ["Mode", all ? "Withdraw all LP tokens, both assets" : "Partial withdrawal, both assets"],
    ]
    if (!(balance > 0)) return { rows, enabled: false, error: state.wallet?.account ? "This wallet has no LP tokens in this pool." : "" }
    if (!all && (!lp.ok || lpValue > balance)) return { rows, enabled: false, error: lp.ok && lpValue > balance ? "That is more LP tokens than this wallet holds." : "" }
    const tx = all
      ? buildAmmWithdrawAll({ account: state.wallet?.account || "rX", a, b })
      : buildAmmWithdrawPartial({ account: state.wallet?.account || "rX", a, b, pool: pool.data, lpAmount: pool.lpAmount })
    return { rows, tx, enabled: true, label: "Withdraw Liquidity", instruction: all ? "Withdraw all of your liquidity from the " + tokenLabel(a) + " / " + tokenLabel(b) + " pool." : "Withdraw " + formatAmount(lpValue) + " LP tokens from the " + tokenLabel(a) + " / " + tokenLabel(b) + " pool." }
  } catch (error) {
    return { rows: [], enabled: false, error: error?.message || "Check the amounts." }
  }
}

function paintPoolSummary() {
  const host = document.getElementById("pool-summary-host")
  const submit = document.getElementById("pool-submit-host")
  if (!host || !submit) return
  const plan = poolPlan()
  fill(host, [summaryRows(plan.rows), plan.error ? el("p", { class: "form-error", role: "alert" }, plan.error) : null])
  const verb = pool.status === "none" ? "Create Pool" : pool.action === "add" ? "Add Liquidity" : "Withdraw Liquidity"
  fill(submit, [
    poolSubmitButton(verb + " in Xaman", () => poolSign(plan), plan.enabled && Boolean(plan.tx)),
    state.sign && state.sign.scope === "pools" ? signStatus() : null,
  ])
}

async function poolSign(plan) {
  if (!state.wallet?.account || !plan?.tx) return
  if (walletBlocked()) {
    location.href = verifyPageUrl(state.wallet.account)
    return
  }
  state.sign = null
  await signTx(plan.tx, plan.label, plan.instruction, "pools")
}

async function poolSignTrust(token) {
  const tx = buildTrustLine({ account: state.wallet.account, token })
  await signTx(tx, "Trust line", "Add a trust line for " + tokenLabel(token) + " from " + token.issuer + ".", "pools")
}

function poolsCard() {
  const accents = "--from-accent:" + (pool.a.accent || "#d6def5") + ";--to-accent:" + (pool.b.accent || "#d6def5")
  const nodes = [
    el("div", { class: "pair-strip" }, [
      el("span", { class: "pair-icons", ariaHidden: true }, [badge(pool.a), badge(pool.b, "overlap")]),
      el("span", { class: "pair-titles" }, [
        el("span", { class: "pair-name" }, [el("span", { class: "pair-from" }, tokenLabel(pool.a)), el("span", { class: "pair-arrow" }, " / "), el("span", { class: "pair-to" }, tokenLabel(pool.b))]),
        el("span", { class: "pair-sub" }, (pool.a.name || "") + "  +  " + (pool.b.name || "")),
      ]),
      el("span", { class: "pair-kind" }, "Liquidity pool"),
    ]),
    el("div", { class: "pool-pair" }, [
      el("div", { class: "pool-pair-side" }, [el("span", { class: "field-label" }, "Asset A"), poolPicker("a"), poolCustomFields("a")]),
      el("div", { class: "pool-pair-side" }, [el("span", { class: "field-label" }, "Asset B"), poolPicker("b"), poolCustomFields("b")]),
    ]),
  ]
  if (pool.status === "loading" || pool.status === "idle") nodes.push(el("p", { class: "hint", id: "pool-loading" }, "Reading the live pool from XRPL Mainnet…"))
  else if (pool.status === "invalid") nodes.push(el("div", { class: "status wait" }, el("p", {}, pool.error)))
  else if (pool.status === "error") nodes.push(el("div", { class: "status bad" }, [el("p", {}, pool.error), el("button", { type: "button", class: "btn ghost small", onClick: () => refreshPool() }, "Try again")]))
  else if (pool.status === "exists") nodes.push(poolOverview(), existingForms())
  else if (pool.status === "none") nodes.push(createForm())
  nodes.push(el("p", { class: "hint center" }, "Pools are non-custodial. Every pool transaction is signed in your own Xaman wallet and settles on the XRP Ledger."))
  return el("section", { class: "card swap-card pools-card", id: "pools-card", style: accents }, nodes)
}

function paintPools() {
  const host = document.getElementById("pools-card")
  if (!host) { if (state.work === "pools" && state.tab === "xrpl") render(); return }
  host.replaceWith(poolsCard())
  paintPoolSummary()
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
    kycGateBanner(),
  ]
  if (state.tab === "xrpl") {
    nodes.push(featuredWstar(), el("div", { class: "swap-layout" }, [
      el("div", { class: "swap-main" }, [workToggle(), state.work === "pools" ? poolsCard() : state.work === "escrows" ? escrowsCard() : swapCard(), state.work === "pools" ? poolBoards() : null]),
      el("div", { class: "swap-aside" }, [tokenInfoCard(), walletCard(), tokenLegend()]),
    ]))
  } else {
    nodes.push(phase2Panel())
  }
  fill(main, nodes)
  if (state.tab === "xrpl") {
    paintWallet()
    if (state.work === "pools") paintPoolSummary()
    else if (state.work === "escrows") paintEscrowSummary()
    else {
      paintQuote()
      paintAction()
    }
  }
}



// ---- Live Pools board and My AMM Pools ------------------------------------------------------------
const board = {
  live: [],
  liveStatus: "idle", // idle | loading | ready | error
  liveError: "",
  liveAt: 0,
  liveSeq: 0,
  mine: [],
  mineStatus: "idle", // idle | loading | ready | error
  mineError: "",
  mineFor: "",
  mineSeq: 0,
  mineFailed: 0,
}

function knownBoardTokens() {
  return [...SWAP_TOKENS, { ...WSTAR, id: "wstar", native: false }]
}

function livePoolPairs() {
  const known = knownBoardTokens()
  const byId = (id) => known.find((t) => t.id === id)
  const xrp = byId("xrp")
  const pairs = ["wstar", "mccoy", "rch", "slhi", "mch", "rlusd", "usdc"].map((id) => [xrp, byId(id)])
  pairs.push([byId("mccoy"), byId("usdc")], [byId("mccoy"), byId("rlusd")], [byId("rch"), byId("usdc")], [byId("rch"), byId("rlusd")])
  return pairs.filter(([a, b]) => a && b)
}

async function refreshLivePools() {
  const seq = ++board.liveSeq
  if (board.liveStatus !== "ready") board.liveStatus = "loading"
  paintBoard()
  const known = knownBoardTokens()
  const results = await Promise.allSettled(livePoolPairs().map(([a, b]) => xrplRequest("amm_info", { asset: issueOf(a), asset2: issueOf(b), ledger_index: "validated" })))
  if (seq !== board.liveSeq) return
  const rows = []
  let failed = 0
  for (const result of results) {
    if (result.status !== "fulfilled") { failed += 1; continue }
    if (result.value?.error && result.value.error !== "actNotFound") { failed += 1; continue }
    const row = poolRowFromAmmInfo(result.value, known)
    if (row && row.reserveA > 0 && row.reserveB > 0) rows.push(row)
  }
  if (!rows.length && failed === results.length) {
    board.liveStatus = "error"
    board.liveError = "Could not read pools from the XRP Ledger just now."
  } else {
    board.live = sortLivePools(rows)
    board.liveStatus = "ready"
    board.liveError = failed ? failed + " pool lookup" + (failed === 1 ? "" : "s") + " did not answer. Tap Refresh to try again." : ""
    board.liveAt = Date.now()
  }
  paintBoard()
}

async function refreshMyPools() {
  const account = state.wallet?.account
  if (!account) {
    board.mine = []
    board.mineStatus = "idle"
    board.mineFor = ""
    paintBoard()
    return
  }
  const seq = ++board.mineSeq
  if (board.mineFor !== account) { board.mineStatus = "loading"; board.mine = [] }
  paintBoard()
  try {
    const lines = []
    let marker
    do {
      const result = await xrplRequest("account_lines", { account, ledger_index: "validated", limit: 400, ...(marker ? { marker } : {}) })
      lines.push(...(result.lines || []))
      marker = result.marker
    } while (marker)
    const lpLines = lpLinesFromAccountLines(lines)
    const known = knownBoardTokens()
    const lookups = await Promise.allSettled(lpLines.map((line) => xrplRequest("amm_info", { amm_account: line.account, ledger_index: "validated" })))
    if (seq !== board.mineSeq || state.wallet?.account !== account) return
    const rows = []
    let failed = 0
    lookups.forEach((lookup, index) => {
      const row = lookup.status === "fulfilled" ? myPoolRow(lpLines[index], lookup.value, known) : null
      if (row) rows.push(row)
      else failed += 1
    })
    board.mine = sortMyPools(rows)
    board.mineFailed = failed
    board.mineStatus = "ready"
    board.mineFor = account
    board.mineError = ""
  } catch (error) {
    if (seq !== board.mineSeq) return
    board.mineStatus = "error"
    board.mineError = "Could not read this wallet's AMM positions just now. " + (error?.message || "")
  }
  paintBoard()
}

function refreshPoolsTab() {
  refreshLivePools()
  refreshMyPools()
}

// Use a pool's asset in the manager: known tokens as they are, others as a ready custom token.
function managerToken(asset) {
  if (asset.native) return SWAP_TOKENS.find((t) => t.id === "xrp")
  if (asset.known) {
    if (asset.id === "wstar") return wstarPoolToken()
    return SWAP_TOKENS.find((t) => t.id === asset.id) || asset
  }
  return { ...CUSTOM_TOKEN, input: asset.input, currency: asset.currency, issuer: asset.issuer, symbol: asset.symbol, ready: true }
}

function manageBoardPool(row) {
  pool.a = managerToken(row.a)
  pool.b = managerToken(row.b)
  pool.aAmount = ""; pool.bAmount = ""; pool.singleAmount = ""; pool.lpAmount = ""; pool.lpPercent = null
  pool.action = "add"
  render()
  refreshPool()
  document.getElementById("pools-card")?.scrollIntoView({ behavior: "smooth", block: "start" })
}

function swapBoardPool(row) {
  const from = managerToken(row.a)
  const to = managerToken(row.b)
  state.work = "swap"
  state.from = from
  state.to = to
  state.infoId = to.id === "custom" ? state.infoId : to.id
  state.quote = null
  render()
  refreshQuote()
  refreshWalletLines()
  document.getElementById("swap-card")?.scrollIntoView({ behavior: "smooth", block: "start" })
}

function boardPairIcons(row) {
  return el("span", { class: "pair-icons board-icons", ariaHidden: true }, [badge(row.a, "sm"), badge(row.b, "sm overlap")])
}

function boardActions(row) {
  return el("div", { class: "board-actions" }, [
    el("button", { type: "button", class: "btn ghost small", onClick: () => manageBoardPool(row) }, "Manage"),
    el("button", { type: "button", class: "btn ghost small", onClick: () => swapBoardPool(row) }, "Swap"),
  ])
}

function spotText(row) {
  if (!(row.priceBinA > 0) || !(row.priceAinB > 0)) return "–"
  return "1 " + assetLabel(row.a) + " = " + formatAmount(row.priceBinA) + " " + assetLabel(row.b)
}

function livePoolRow(row) {
  return el("article", { class: "board-row" + (isXrpWstar(row) ? " featured" : "") }, [
    el("div", { class: "board-head" }, [
      boardPairIcons(row),
      el("strong", { class: "board-pair" }, row.label),
      el("span", { class: "pool-pill none" }, "Fee " + formatPercent(row.feePercent)),
    ]),
    el("div", { class: "board-grid" }, [
      el("span", { class: "hint" }, "Reserves"),
      el("span", {}, compactAmount(row.reserveA) + " " + assetLabel(row.a) + "  /  " + compactAmount(row.reserveB) + " " + assetLabel(row.b)),
      el("span", { class: "hint" }, "Price"),
      el("span", {}, [spotText(row), el("span", { class: "hint" }, "  ·  1 " + assetLabel(row.b) + " = " + formatAmount(row.priceAinB) + " " + assetLabel(row.a))]),
    ]),
    boardActions(row),
  ])
}

function myPoolRowView(row) {
  return el("article", { class: "board-row mine" }, [
    el("div", { class: "board-head" }, [
      boardPairIcons(row),
      el("strong", { class: "board-pair" }, row.label),
      el("span", { class: "pool-pill live" }, "Your share " + formatSharePercent(row.sharePercent)),
    ]),
    el("div", { class: "board-grid" }, [
      el("span", { class: "hint" }, "Your amounts"),
      el("span", {}, formatAmount(row.amountA) + " " + assetLabel(row.a) + "  +  " + formatAmount(row.amountB) + " " + assetLabel(row.b)),
      el("span", { class: "hint" }, "Pool reserves"),
      el("span", {}, compactAmount(row.reserveA) + " " + assetLabel(row.a) + "  /  " + compactAmount(row.reserveB) + " " + assetLabel(row.b)),
      el("span", { class: "hint" }, "Trading fee"),
      el("span", {}, formatPercent(row.feePercent)),
    ]),
    boardActions(row),
  ])
}

function skeletonRows() {
  return el("div", { class: "board-skeleton", ariaHidden: true }, [el("div", { class: "skeleton" }), el("div", { class: "skeleton" }), el("div", { class: "skeleton" })])
}

function myPoolsSection() {
  const connected = Boolean(state.wallet?.account)
  const count = board.mineStatus === "ready" ? " (" + board.mine.length + ")" : ""
  const nodes = [
    el("div", { class: "pool-status-row" }, [
      el("h3", {}, "My AMM Pools" + count),
      connected ? el("button", { type: "button", class: "btn ghost small", onClick: () => refreshMyPools() }, "Refresh") : null,
    ]),
  ]
  if (!connected) nodes.push(el("p", { class: "hint" }, "Connect Xaman to see all your AMM liquidity positions automatically."))
  else if (board.mineStatus === "loading" || board.mineStatus === "idle") nodes.push(el("p", { class: "hint" }, "Scanning this wallet for AMM positions…"), skeletonRows())
  else if (board.mineStatus === "error") nodes.push(el("div", { class: "status bad" }, [el("p", {}, board.mineError)]))
  else if (!board.mine.length) nodes.push(el("p", { class: "hint" }, "No active AMM positions found for this wallet yet."))
  else {
    for (const row of board.mine) nodes.push(myPoolRowView(row))
    if (board.mineFailed) nodes.push(el("p", { class: "hint" }, board.mineFailed + " LP token" + (board.mineFailed === 1 ? "" : "s") + " could not be matched to a live pool."))
  }
  return el("section", { class: "card board-card", id: "my-pools" }, nodes)
}

function livePoolsSection() {
  const count = board.liveStatus === "ready" ? " (" + board.live.length + ")" : ""
  const nodes = [
    el("div", { class: "pool-status-row" }, [
      el("h3", {}, "Live Pools" + count),
      el("button", { type: "button", class: "btn ghost small", onClick: () => refreshLivePools() }, "Refresh"),
    ]),
    el("p", { class: "hint" }, "Live AMM pools on XRPL Mainnet for West Star Launch ecosystem tokens."),
  ]
  if (board.liveStatus === "loading" || board.liveStatus === "idle") nodes.push(el("p", { class: "hint" }, "Reading live pools from XRPL Mainnet…"), skeletonRows())
  else if (board.liveStatus === "error") nodes.push(el("div", { class: "status bad" }, [el("p", {}, board.liveError), el("button", { type: "button", class: "btn ghost small", onClick: () => refreshLivePools() }, "Try again")]))
  else if (!board.live.length) nodes.push(el("p", { class: "hint" }, "No live ecosystem pools found."))
  else {
    for (const row of board.live) nodes.push(livePoolRow(row))
    if (board.liveError) nodes.push(el("p", { class: "hint" }, board.liveError))
  }
  return el("section", { class: "card board-card", id: "live-pools" }, nodes)
}

function poolBoards() {
  return el("div", { class: "pool-boards", id: "pool-boards" }, [myPoolsSection(), livePoolsSection()])
}

function paintBoard() {
  const host = document.getElementById("pool-boards")
  if (!host) return
  host.replaceWith(poolBoards())
}

// ---- escrows ------------------------------------------------------------------------------------
const escrow = {
  tokenId: "wstar",
  custom: { ...CUSTOM_TOKEN, currency: "", issuer: "", ready: false },
  amount: "",
  destMode: "self", // "self" | "other"
  destination: "",
  unlock: "", // datetime-local, local time
  issuerLock: {}, // issuer -> true | false | "error"
  objects: [],
  parsed: [],
  incoming: [],
  status: "idle", // idle | loading | ready | error
  error: "",
  loadedFor: "",
  seq: 0,
  trancheNote: "",
}

function escrowTokens() {
  return [...SWAP_TOKENS, wstarPoolToken()]
}

function escrowToken() {
  if (escrow.tokenId === "custom") return escrow.custom
  return escrowTokens().find((item) => item.id === escrow.tokenId) || wstarPoolToken()
}

function escrowIsDistribution() {
  return state.wallet?.account === WSTAR_DISTRIBUTION
}

function escrowBalance(token) {
  if (!state.wallet?.account || !state.balances) return null
  if (isXrp(token)) return state.balances.xrp
  if (!token.currency || !token.issuer) return null
  const line = (state.balances.lines || []).find((item) => String(item.currency).toUpperCase() === String(token.currency).toUpperCase() && item.account === token.issuer)
  return line ? Math.max(0, Number(line.balance)) : 0
}

function escrowSymbolFor(currency, issuer) {
  const all = [...SWAP_TOKENS, WSTAR]
  const found = all.find((item) => item.issuer === issuer && (String(item.currency).toUpperCase() === String(currency).toUpperCase()))
  if (found) return found.symbol
  try { return decodeCurrencyCode(currency) } catch { return currency }
}

async function checkIssuerLocking(issuer) {
  if (!issuer || escrow.issuerLock[issuer] === true || escrow.issuerLock[issuer] === false) return
  try {
    const info = await xrplRequest("account_info", { account: issuer, ledger_index: "validated" })
    escrow.issuerLock[issuer] = issuerAllowsLocking(info)
  } catch {
    escrow.issuerLock[issuer] = "error"
  }
  paintEscrows()
}

async function refreshEscrows() {
  const account = state.wallet?.account
  if (!account) {
    escrow.objects = []
    escrow.parsed = []
    escrow.incoming = []
    escrow.status = "idle"
    escrow.loadedFor = ""
    paintEscrows()
    return
  }
  const seq = ++escrow.seq
  if (escrow.loadedFor !== account) escrow.status = "loading"
  paintEscrows()
  try {
    const owned = []
    let marker
    do {
      const result = await xrplRequest("account_objects", { account, type: "escrow", ledger_index: "validated", limit: 400, ...(marker ? { marker } : {}) })
      owned.push(...(result.account_objects || []))
      marker = result.marker
    } while (marker)
    // Escrows other accounts created for this wallet show up here too; keep only the ones this wallet created.
    const mine = owned.filter((item) => item.Account === account)
    const incoming = owned.filter((item) => item.Account !== account)
    // Older servers may leave out Sequence; it is the Sequence of the EscrowCreate in PreviousTxnID.
    for (const item of mine.concat(incoming)) {
      if (item.Sequence == null && item.PreviousTxnID) {
        try {
          const tx = await xrplRequest("tx", { transaction: item.PreviousTxnID, api_version: 2 })
          const seqNo = tx?.tx_json?.Sequence ?? tx?.Sequence
          if (tx?.TransactionType === "EscrowCreate" || tx?.tx_json?.TransactionType === "EscrowCreate") item.Sequence = seqNo
        } catch {}
      }
    }
    if (seq !== escrow.seq || state.wallet?.account !== account) return
    escrow.objects = owned
    const byUnlock = (x, y) => (x.finishAfter ?? Infinity) - (y.finishAfter ?? Infinity)
    escrow.parsed = mine.map((item) => parseEscrowObject(item, { symbolFor: escrowSymbolFor })).filter(Boolean).sort(byUnlock)
    escrow.incoming = incoming.map((item) => parseEscrowObject(item, { symbolFor: escrowSymbolFor })).filter(Boolean).sort(byUnlock)
    escrow.status = "ready"
    escrow.error = ""
    escrow.loadedFor = account
  } catch (error) {
    if (seq !== escrow.seq) return
    escrow.status = "error"
    escrow.error = "Could not read escrows from the XRP Ledger just now. " + (error?.message || "")
  }
  paintEscrows()
}

function escrowDestination() {
  if (escrow.destMode === "other") return escrow.destination.trim()
  return state.wallet?.account || ""
}

function escrowUnlockDate() {
  return localInputToDate(escrow.unlock)
}

function escrowPlan() {
  const token = escrowToken()
  const account = state.wallet?.account || ""
  const destination = escrowDestination()
  const date = escrowUnlockDate()
  const finishAfter = date ? dateToRippleTime(date) : null
  let error = ""
  const amount = cleanAmount(escrow.amount)
  if (token.id === "custom" && !token.ready) error = "Enter the custom token's currency and issuer."
  else if (!amount) error = escrow.amount ? "Enter an amount greater than zero." : ""
  else if (isXrp(token) && !xrpToDrops(amount)) error = "XRP amounts can have at most 6 decimals."
  if (!error && escrow.destMode === "other" && !isValidClassicAddress(destination)) error = "Enter the destination's XRPL address. It starts with r."
  if (!error && !date) error = escrow.amount ? "Choose the unlock date and time." : ""
  if (!error && date && date.getTime() <= Date.now() + 60000) error = "The unlock time has to be in the future."
  const balance = escrowBalance(token)
  if (!error && amount && balance != null && Number(amount) > balance) error = "This wallet only has " + formatAmount(balance) + " " + tokenLabel(token) + "."
  const locking = isXrp(token) || !token.issuer ? null : escrow.issuerLock[token.issuer]
  if (!error && locking === false) error = "The " + tokenLabel(token) + " issuer has not turned on Allow Trust Line Locking, so the ledger will reject a token escrow."
  let tx = null
  if (!error && amount && finishAfter && (account || true)) {
    try {
      tx = buildEscrowCreateTx({ account: account || "rXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX", destination: destination || account || "rXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX", token, amount, finishAfter })
    } catch (e) {
      error = e.message
    }
  }
  return { token, amount, destination, date, finishAfter, error, tx, balance, locking }
}

function formatLocal(date) {
  return date.toLocaleString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" })
}

function formatUtc(date) {
  return date.toISOString().replace(".000Z", "Z")
}

function escrowTokenPicker() {
  const current = escrowToken()
  const select = el("select", {
    class: "tok-select", id: "escrow-token", ariaLabel: "Token to lock",
    onChange: (event) => {
      escrow.tokenId = event.currentTarget.value
      escrow.amount = ""
      escrow.trancheNote = ""
      render()
    },
  }, escrowTokens().map((token) => el("option", { value: token.id, selected: token.id === current.id }, token.symbol))
    .concat([el("option", { value: "custom", selected: current.id === "custom" }, "Custom…")]))
  return el("div", { class: "tok-pick", style: "--accent:" + (current.accent || "#d6def5") }, [badge(current), select])
}

function escrowCustomFields() {
  if (escrow.tokenId !== "custom") return null
  const token = escrow.custom
  const currency = el("input", { type: "text", id: "escrow-custom-currency", value: token.input || "", placeholder: "Ticker or 40-character code", autocomplete: "off", spellcheck: "false" })
  const issuer = el("input", { type: "text", id: "escrow-custom-issuer", value: token.issuer || "", placeholder: "Issuer address (starts with r)", autocomplete: "off", spellcheck: "false" })
  const error = el("p", { class: "form-error", role: "alert" }, token.error || "")
  const apply = () => {
    const encoded = encodeCurrencyCode(currency.value)
    if (!encoded.ok) { error.textContent = encoded.error; return }
    const iss = issuer.value.trim()
    if (!isValidClassicAddress(iss)) { error.textContent = "Enter the token's issuer address. It starts with r."; return }
    escrow.custom = { ...CUSTOM_TOKEN, input: currency.value.trim(), currency: encoded.code, issuer: iss, symbol: decodeCurrencyCode(encoded.code), ready: true }
    render()
  }
  return el("div", { class: "pool-custom" }, [
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Custom currency"), currency]),
    el("label", { class: "field" }, [el("span", { class: "field-label" }, "Custom issuer"), issuer]),
    error,
    el("button", { type: "button", class: "btn ghost small", onClick: apply }, "Use this token"),
  ])
}

function fillTranche(tranche) {
  escrow.tokenId = "wstar"
  escrow.amount = tranche.amount
  escrow.destMode = "self"
  escrow.unlock = dateToLocalInput(new Date(tranche.unlockIso))
  escrow.trancheNote = "Tranche " + tranche.n + " is filled in: 750,000 WSTAR unlocking " + tranche.label + ". Check the details, then tap Create Escrow in Xaman."
  render()
  document.getElementById("escrow-create")?.scrollIntoView({ behavior: "smooth", block: "start" })
}

function trancheChecklist() {
  const connected = Boolean(state.wallet?.account)
  const isDist = escrowIsDistribution()
  const rows = trancheStatus(isDist ? escrow.parsed : [])
  const lockedCount = rows.filter((row) => row.locked).length
  return el("section", { class: "escrow-tranches", id: "escrow-tranches" }, [
    el("div", { class: "pool-status-row" }, [
      el("h3", {}, "Owner WSTAR 4-Tranche Schedule"),
      isDist && escrow.status === "ready" ? el("span", { class: "pool-pill " + (lockedCount === 4 ? "live" : "none") }, lockedCount + " of 4 locked") : null,
    ]),
    el("p", { class: "hint" }, "3,000,000 WSTAR total, locked from WSTAR Distribution " + WSTAR_DISTRIBUTION + " back to itself, in four timed escrows."),
    !isDist ? el("p", { class: "hint" }, connected ? "Connect WSTAR Distribution to sign these tranches and see which are locked on the ledger." : "Connect WSTAR Distribution to sign these tranches and see which are locked on the ledger.") : null,
    el("ol", { class: "tranche-list" }, rows.map((row) => el("li", { class: "tranche" + (row.locked ? " locked" : ""), id: "tranche-" + row.n }, [
      el("div", { class: "tranche-main" }, [
        el("strong", {}, "Tranche " + row.n),
        el("span", {}, formatAmount(Number(row.amount)) + " WSTAR"),
        el("span", { class: "hint" }, "Unlock " + row.label),
        el("span", { class: "hint mono" }, row.unlockIso + " · Ripple time " + row.finishAfter),
      ]),
      el("div", { class: "tranche-side" }, [
        row.locked
          ? el("span", { class: "pool-pill live" }, "Locked on Ledger")
          : el("button", { type: "button", class: "btn ghost small", onClick: () => fillTranche(row) }, "Fill Tranche " + row.n),
      ]),
    ]))),
  ])
}

function escrowCreateForm() {
  const plan = escrowPlan()
  const token = plan.token
  const balance = plan.balance
  const pct = (p) => el("button", {
    type: "button", class: "chip",
    disabled: balance == null || !(balance > 0),
    onClick: () => {
      let base = balance
      if (isXrp(token)) base = Math.max(0, balance - 1.5)
      escrow.amount = percentOfBalance(base, p, isXrp(token) ? 6 : 6)
      render()
    },
  }, p + "%")
  const destChoice = (mode, label) => el("label", { class: "radio" }, [
    el("input", { type: "radio", name: "escrow-dest", checked: escrow.destMode === mode, onChange: () => { escrow.destMode = mode; render() } }),
    el("span", {}, label),
  ])
  const nodes = [
    el("h3", { id: "escrow-create" }, "Create Timed Escrow"),
    el("div", { class: "escrow-token-row" }, [
      el("span", { class: "field-label" }, "Token"),
      escrowTokenPicker(),
      el("span", { class: "hint" }, state.wallet?.account ? (balance == null ? "Reading balance…" : "Balance: " + formatAmount(balance) + " " + tokenLabel(token)) : "Connect Xaman to see your balance."),
    ]),
    escrowCustomFields(),
  ]
  if (!isXrp(token) && token.issuer) {
    if (plan.locking === false) nodes.push(el("div", { class: "status bad", role: "alert" }, [el("strong", {}, "Token escrow not available"), el("p", {}, "The " + tokenLabel(token) + " issuer " + token.issuer + " has not turned on Allow Trust Line Locking. The ledger only allows token escrows when the issuer has that setting.")]))
    else if (plan.locking === true) nodes.push(el("p", { class: "hint escrow-lock-ok" }, "✓ The " + tokenLabel(token) + " issuer allows token escrows (Allow Trust Line Locking is on)."))
    else if (plan.locking === "error") nodes.push(el("p", { class: "hint" }, "Could not check the issuer's Allow Trust Line Locking setting."))
    else if (token.id !== "custom" || token.ready) nodes.push(el("p", { class: "hint" }, "Checking the issuer's escrow setting…"))
  }
  nodes.push(
    el("div", { class: "pool-amount", style: "--accent:" + (token.accent || "#d6def5") }, [
      el("div", { class: "pool-amount-head" }, [el("label", { class: "field-label", for: "escrow-amount" }, "Amount")]),
      el("div", { class: "pool-amount-row" }, [
        el("input", { type: "text", inputmode: "decimal", id: "escrow-amount", class: "pool-input", value: escrow.amount, placeholder: "0", autocomplete: "off", onInput: (event) => { escrow.amount = event.currentTarget.value; escrow.trancheNote = ""; paintEscrowSummary() } }),
        el("span", { class: "pool-amount-token" }, [badge(token, "sm"), tokenLabel(token)]),
      ]),
      el("div", { class: "slip-options escrow-pct" }, [pct(25), pct(50), pct(75)]),
    ]),
    el("div", { class: "escrow-dest" }, [
      el("span", { class: "field-label" }, "Destination"),
      destChoice("self", "Lock back to my own wallet" + (state.wallet?.account ? " (" + shortAddr(state.wallet.account) + ")" : "")),
      destChoice("other", "Send to another XRPL address"),
      escrow.destMode === "other" ? el("input", { type: "text", id: "escrow-destination", value: escrow.destination, placeholder: "Destination address (starts with r)", autocomplete: "off", spellcheck: "false", onInput: (event) => { escrow.destination = event.currentTarget.value; paintEscrowSummary() } }) : null,
    ]),
    el("label", { class: "field" }, [
      el("span", { class: "field-label" }, "Unlock date & time (your local time)"),
      el("input", { type: "datetime-local", id: "escrow-unlock", value: escrow.unlock, onInput: (event) => { escrow.unlock = event.currentTarget.value; paintEscrowSummary() }, onChange: (event) => { escrow.unlock = event.currentTarget.value; paintEscrowSummary() } }),
    ]),
    el("p", { class: "hint" }, "Once signed, the tokens stay locked on the XRP Ledger until the unlock date. They cannot be canceled early, and must be claimed with Finish Escrow after that date."),
    escrow.trancheNote ? el("div", { class: "status wait", role: "status" }, el("p", {}, escrow.trancheNote)) : null,
    el("div", { id: "escrow-summary-host" }),
    el("div", { id: "escrow-submit-host" }),
  )
  return el("section", { class: "pool-form escrow-form" }, nodes)
}

function paintEscrowSummary() {
  const host = document.getElementById("escrow-summary-host")
  const submit = document.getElementById("escrow-submit-host")
  if (!host || !submit) return
  const plan = escrowPlan()
  const rows = []
  if (plan.amount) rows.push(["Amount", formatAmount(Number(plan.amount)) + " " + tokenLabel(plan.token)])
  if (plan.destination) rows.push(["Destination", plan.destination])
  if (plan.date) {
    rows.push(["Unlocks (your time)", formatLocal(plan.date)])
    rows.push(["Unlocks (UTC)", formatUtc(plan.date)])
    rows.push(["Ripple time (FinishAfter)", String(plan.finishAfter)])
  }
  rows.push(["Cancel after", "None (strict time-lock)"])
  fill(host, [summaryRows(rows), plan.error ? el("p", { class: "form-error", role: "alert" }, plan.error) : null])
  const ready = Boolean(plan.tx) && !plan.error && Boolean(plan.amount)
  let button
  if (!state.wallet?.account) button = el("button", { type: "button", class: "btn primary wide", onClick: connectWallet }, "Connect Xaman to continue")
  else if (walletBlocked()) button = kycGateAction("create escrows")
  else button = el("button", { type: "button", class: "btn primary wide", disabled: !ready, onClick: () => escrowSignCreate(plan) }, "Create Escrow in Xaman")
  fill(submit, [button, state.sign && state.sign.scope === "escrow" ? signStatus() : null])
}

async function escrowSignCreate(plan) {
  if (!state.wallet?.account || !plan?.tx) return
  if (walletBlocked()) { location.href = verifyPageUrl(state.wallet.account); return }
  const tx = { ...plan.tx, Account: state.wallet.account }
  if (escrow.destMode !== "other") tx.Destination = state.wallet.account
  state.sign = null
  await signTx(tx, "Create Escrow", "Lock " + formatAmount(Number(plan.amount)) + " " + tokenLabel(plan.token) + " in a timed escrow until " + formatLocal(plan.date) + ".", "escrow")
}

async function escrowSignFinish(item) {
  if (!state.wallet?.account) return
  if (walletBlocked()) { location.href = verifyPageUrl(state.wallet.account); return }
  try {
    const tx = buildEscrowFinishTx({ account: state.wallet.account, owner: item.owner, offerSequence: item.sequence })
    await signTx(tx, "Finish Escrow", "Release " + formatAmount(item.value) + " " + item.symbol + " from escrow to " + item.destination + ".", "escrow")
  } catch (error) {
    state.sign = { label: "Finish Escrow", phase: "bad", message: error?.message || "Could not build the release.", scope: "escrow" }
    paintEscrows()
  }
}

function escrowRow(item, { incoming = false } = {}) {
  const nowRipple = unixToRippleTime(Date.now() / 1000)
  const ready = escrowReady(item, nowRipple)
  const unlock = item.finishAfter != null ? rippleTimeToDate(item.finishAfter) : null
  const status = ready ? "Ready to Release" : "Locked"
  const nodes = [
    el("div", { class: "escrow-row-head" }, [
      el("strong", {}, formatAmount(item.value) + " " + item.symbol),
      el("span", { class: "pool-pill " + (ready ? "live" : "none") }, status),
    ]),
    el("div", { class: "escrow-row-grid" }, [
      el("span", { class: "hint" }, "Unlocks"), el("span", {}, unlock ? formatLocal(unlock) : "No time lock"),
      el("span", { class: "hint" }, incoming ? "From" : "Destination"), el("span", { class: "mono" }, incoming ? item.owner : item.destination),
      el("span", { class: "hint" }, "OfferSequence"), el("span", {}, item.sequence == null ? "unknown" : String(item.sequence)),
    ]),
  ]
  if (item.cancelAfter != null) nodes.push(el("p", { class: "hint" }, "Can be canceled after " + formatLocal(rippleTimeToDate(item.cancelAfter)) + "."))
  if (item.condition) nodes.push(el("p", { class: "hint" }, "This escrow also needs a crypto-condition fulfillment, which this page does not add."))
  if (ready && item.sequence != null && !item.condition) {
    if (!state.wallet?.account) nodes.push(el("p", { class: "hint" }, "Connect Xaman to release it."))
    else if (walletBlocked()) nodes.push(kycGateAction("release escrows"))
    else nodes.push(el("button", { type: "button", class: "btn primary", onClick: () => escrowSignFinish(item) }, "Release Escrow in Xaman"))
  } else if (!ready && unlock) {
    nodes.push(el("p", { class: "hint" }, "Release opens after the unlock time."))
  }
  return el("article", { class: "escrow-row" }, nodes)
}

function escrowListPanel() {
  const nodes = [
    el("div", { class: "pool-status-row" }, [
      el("h3", {}, "Active Escrows on Ledger"),
      el("button", { type: "button", class: "btn ghost small", onClick: () => { refreshEscrows(); refreshWalletLines() } }, "Refresh"),
    ]),
  ]
  if (!state.wallet?.account) nodes.push(el("p", { class: "hint" }, "Connect Xaman to see the escrows this wallet created."))
  else if (escrow.status === "loading" || escrow.status === "idle") nodes.push(el("p", { class: "hint" }, "Reading escrows from XRPL Mainnet…"))
  else if (escrow.status === "error") nodes.push(el("div", { class: "status bad" }, [el("p", {}, escrow.error)]))
  else {
    if (!escrow.parsed.length) nodes.push(el("p", { class: "hint" }, "This wallet has no active escrows."))
    for (const item of escrow.parsed) nodes.push(escrowRow(item))
    if (escrow.incoming.length) {
      nodes.push(el("h4", {}, "Escrows sent to this wallet by others"))
      for (const item of escrow.incoming) nodes.push(escrowRow(item, { incoming: true }))
    }
  }
  if (state.sign && state.sign.scope === "escrow" && state.sign.label === "Finish Escrow") nodes.push(signStatus())
  return el("section", { class: "pool-form escrow-list", id: "escrow-list" }, nodes)
}

function escrowsCard() {
  const token = escrowToken()
  if (!isXrp(token) && token.issuer && escrow.issuerLock[token.issuer] === undefined) checkIssuerLocking(token.issuer)
  const card = el("section", { class: "card swap-card pools-card escrows-card", id: "escrows-card" }, [
    trancheChecklist(),
    escrowCreateForm(),
    escrowListPanel(),
    el("p", { class: "hint center" }, "Escrows are non-custodial. Every escrow is signed in your own Xaman wallet and settles on the XRP Ledger."),
  ])
  setTimeout(() => paintEscrowSummary(), 0)
  return card
}

function paintEscrows() {
  const host = document.getElementById("escrows-card")
  if (!host) { if (state.work === "escrows" && state.tab === "xrpl") render(); return }
  host.replaceWith(escrowsCard())
}

render()
restoreWallet()
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.work === "escrows" && state.tab === "xrpl") {
    refreshEscrows()
    refreshWalletLines()
  }
})
if (state.tab === "xrpl") refreshQuote()
setInterval(() => {
  if (state.tab === "xrpl" && state.work === "swap" && !state.quoting && document.visibilityState !== "hidden") refreshQuote()
}, 20000)
