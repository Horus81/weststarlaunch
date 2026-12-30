// XPR Network tab of swap.html: WebAuth wallet connect, live Metal X swaps and the Metal X pools view.
import { el, fill } from "../ui/dom.js"
import { xprTokenBadge } from "../lib/wallet-xpr.js"
import { whenXprIssuerVerified } from "../ui/xpr-issuer-badges.js"
import { KYC_CONFIG, TOKEN_VERIFICATION_BADGES } from "../../content/kyc.js"
import { checkWalletVerification, fetchWalletVerification, gateAllows, verifyPageUrl } from "../lib/kyc-gate.js"
import {
  DEFAULT_PROTOCOL_FEE, XPR_TOKEN_NAMES, assetString, buildSwapTransfer, fetchMetalXPools, fetchProtocolFee,
  fetchXprBalances, formatUnits, parseAmountToUnits, poolSummary, quoteMetalXSwap, reachableTokens, tokensFromPools,
  tradablePools, unitsToNumber,
} from "../lib/metalx.js"
import {
  connectWebAuth, disconnectWebAuth, loadWebAuthAccount, restoreWebAuth, saveWebAuthAccount, transactWebAuth,
  webAuthAccount, xprExplorerTxUrl,
} from "../lib/webauth.js"

const SLIPPAGES = [0.5, 1, 2]
const PREFERRED_ORDER = ["XPR", "XUSDC", "XMD", "LOAN", "METAL", "XBTC", "XETH", "XUSDT"]

const x = {
  view: "swap", // "swap" | "pools"
  pools: [],
  protocolFee: DEFAULT_PROTOCOL_FEE,
  status: "idle", // idle | loading | ready | error
  error: "",
  updatedAt: 0,
  from: "XPR",
  to: "XUSDC",
  amount: "1000",
  slippage: 1,
  customSlippage: "",
  wallet: null, // { account, permission }
  walletBusy: false,
  walletNote: "",
  restored: false,
  balances: [],
  balancesFor: "",
  sending: false,
  result: null, // { kind, text, txid }
}

let host = null
let loadPromise = null

function tokens() {
  return tokensFromPools(tradablePools(x.pools))
}

function tokenList() {
  const list = [...tokens().values()]
  return list.sort((a, b) => {
    const ia = PREFERRED_ORDER.indexOf(a.symbol)
    const ib = PREFERRED_ORDER.indexOf(b.symbol)
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
    return a.symbol.localeCompare(b.symbol)
  })
}

function fmt(units, precision, maxFrac = precision) {
  const text = formatUnits(units, precision)
  const n = Number(text)
  if (!Number.isFinite(n)) return text
  return n.toLocaleString("en-US", { maximumFractionDigits: Math.min(precision, maxFrac) })
}

function fmtNum(n, digits = 6) {
  if (!Number.isFinite(n)) return "–"
  if (n !== 0 && Math.abs(n) < 0.000001) return n.toExponential(4)
  return n.toLocaleString("en-US", { maximumFractionDigits: digits })
}

function currentQuote() {
  const map = tokens()
  const from = map.get(x.from)
  if (!from || x.status !== "ready") return { quote: null, error: "" }
  const units = parseAmountToUnits(x.amount, from.precision)
  if (units === null) return { quote: null, error: x.amount.trim() ? "Enter a valid amount with up to " + from.precision + " decimals." : "" }
  if (units === 0n) return { quote: null, error: "" }
  const quote = quoteMetalXSwap(x.pools, x.from, x.to, units, x.slippage, x.protocolFee)
  return { quote, error: quote ? "" : "No live Metal X route from " + x.from + " to " + x.to + "." }
}

// ---- data -----------------------------------------------------------------------------------------
export function loadXprData(force = false) {
  if (loadPromise && !force) return loadPromise
  x.status = x.pools.length ? x.status : "loading"
  paintAll()
  loadPromise = Promise.all([fetchMetalXPools(), fetchProtocolFee()])
    .then(([pools, fee]) => {
      x.pools = pools
      x.protocolFee = fee
      x.status = "ready"
      x.error = ""
      x.updatedAt = Date.now()
      const live = tokens()
      if (!live.has(x.from)) x.from = live.has("XPR") ? "XPR" : [...live.keys()][0]
      if (!live.has(x.to) || x.to === x.from) x.to = reachableTokens(pools, x.from)[0] || x.to
    })
    .catch((error) => {
      x.status = x.pools.length ? "ready" : "error"
      x.error = "Could not read Metal X pools from XPR Network Mainnet: " + (error?.message || error)
    })
    .finally(() => {
      loadPromise = null
      paintAll()
      if (x.wallet?.account) refreshBalances()
    })
  return loadPromise
}

async function refreshBalances() {
  const account = x.wallet?.account
  if (!account || x.status !== "ready") return
  const list = tokenList()
  const balances = await fetchXprBalances(account, list)
  if (x.wallet?.account !== account) return
  x.balances = balances
  x.balancesFor = account
  paintWallet()
  paintSwap()
}

async function restoreOnce() {
  if (x.restored) return
  x.restored = true
  if (!loadWebAuthAccount()) return
  try {
    const session = await restoreWebAuth("mainnet")
    if (session?.account) {
      x.wallet = { account: session.account, permission: session.permission || "active" }
      saveWebAuthAccount(session.account)
      paintAll()
      refreshBalances()
    }
  } catch {}
}

async function connect(switching = false) {
  x.walletBusy = true
  x.walletNote = switching ? "Choose the XPR account in WebAuth…" : "Opening WebAuth…"
  x.result = null
  paintWallet()
  try {
    if (switching && x.wallet) {
      await disconnectWebAuth()
      x.wallet = null
      x.balances = []
      saveWebAuthAccount("")
    }
    const session = await connectWebAuth("mainnet")
    x.wallet = { account: session.account, permission: session.permission || "active" }
    saveWebAuthAccount(session.account)
    x.walletNote = ""
  } catch (error) {
    x.walletNote = "WebAuth did not connect: " + (error?.message || "the request was closed") + "."
  } finally {
    x.walletBusy = false
    paintAll()
    refreshBalances()
  }
}

async function disconnect() {
  x.walletBusy = true
  paintWallet()
  try {
    await disconnectWebAuth()
  } catch {}
  x.wallet = null
  x.balances = []
  x.walletNote = "WebAuth disconnected."
  x.walletBusy = false
  x.result = null
  saveWebAuthAccount("")
  paintAll()
}

function balanceOf(symbol) {
  return x.balances.find((b) => b.symbol === symbol) || null
}

// ---- gate -----------------------------------------------------------------------------------------
function xprGate() {
  return gateAllows(x.wallet?.account ? "@" + x.wallet.account : "")
}

function gateBanner() {
  if (!KYC_CONFIG.requireKycGate) return null
  const account = x.wallet?.account
  if (account) {
    const check = checkWalletVerification("@" + account)
    if (check.verified) {
      return el("div", { class: "kyc-gate verified", id: "xpr-kyc-gate", role: "status" }, [
        el("span", { class: "kyc-gate-icon", ariaHidden: true }, "✓"),
        el("p", {}, [el("strong", {}, check.statusLabel + ". "), "@" + account + " is cleared to swap on Metal X."]),
        el("a", { class: "kyc-gate-link", href: verifyPageUrl("@" + account) }, "Verification details →"),
      ])
    }
    return el("div", { class: "kyc-gate blocked", id: "xpr-kyc-gate", role: "status" }, [
      el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
      el("p", {}, [el("strong", {}, "KYC / KYB Verification Required to Trade or Create Pools. "), "@" + account + " has not passed the Gates of Lera verification yet."]),
      el("a", { class: "kyc-gate-link", href: verifyPageUrl("@" + account) }, "Verify Wallet →"),
    ])
  }
  return el("div", { class: "kyc-gate", id: "xpr-kyc-gate", role: "status" }, [
    el("span", { class: "kyc-gate-icon", ariaHidden: true }, "⛨"),
    el("p", {}, "KYC / KYB Verification Required to Trade or Create Pools"),
    el("a", { class: "kyc-gate-link", href: verifyPageUrl("") }, "Verify Wallet →"),
  ])
}

// ---- wallet card ----------------------------------------------------------------------------------
function walletCard() {
  return el("section", { class: "card wallet-card xpr-wallet-card", id: "xpr-wallet-card" })
}

function paintWallet() {
  const card = document.getElementById("xpr-wallet-card")
  if (!card) return
  const nodes = [
    el("h2", {}, "WebAuth wallet"),
    el("p", { class: "hint" }, "XPR Network Mainnet · non-custodial. You approve every swap in your own WebAuth wallet."),
  ]
  if (x.wallet?.account) {
    nodes.push(el("div", { class: "wallet-line", id: "xpr-account" }, [
      el("span", { class: "wallet-dot", ariaHidden: true }), "Connected: ", el("span", { class: "mono" }, "@" + x.wallet.account),
      x.wallet.permission ? el("span", { class: "hint" }, " (" + x.wallet.permission + ")") : null,
    ]))
    if (KYC_CONFIG.requireKycGate) {
      const check = checkWalletVerification("@" + x.wallet.account)
      nodes.push(el("p", { class: "wallet-verify " + (check.verified ? "ok" : "pending") }, [
        el("span", { class: "verify-badge tone-" + (check.verified ? "green" : "amber") }, check.verified ? "✓ " + check.statusLabel : "KYC / KYB not verified"),
        check.verified ? null : el("a", { class: "kyc-gate-link", href: verifyPageUrl("@" + x.wallet.account) }, "Verify Wallet →"),
      ]))
    }
    if (x.balancesFor === x.wallet.account && x.balances.length) {
      const held = x.balances.filter((b) => b.units > 0n || b.symbol === "XPR")
      nodes.push(el("ul", { class: "xpr-balances", id: "xpr-balances" }, held.map((b) => el("li", {}, [
        el("span", {}, b.symbol), el("span", { class: "mono" }, b.quantity === null ? "unavailable" : fmt(b.units, b.precision)),
      ]))))
    } else {
      nodes.push(el("p", { class: "hint" }, "Reading balances from XPR Network…"))
    }
    nodes.push(el("div", { class: "actions wallet-actions" }, [
      el("button", { type: "button", class: "btn ghost", id: "xpr-switch", disabled: x.walletBusy, onClick: () => connect(true) }, "Switch Account"),
      el("button", { type: "button", class: "btn ghost wallet-disconnect", id: "xpr-disconnect", disabled: x.walletBusy, onClick: disconnect }, "Disconnect"),
    ]))
  } else {
    nodes.push(
      el("p", {}, "Connect WebAuth to see your XPR Network balances and to sign Metal X swaps."),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "btn primary", id: "xpr-connect", disabled: x.walletBusy, onClick: () => connect(false) }, x.walletBusy ? "Opening WebAuth…" : "Connect WebAuth"),
      ]),
    )
  }
  if (x.walletNote) nodes.push(el("div", { class: "status wait", role: "status" }, [el("p", {}, x.walletNote)]))
  fill(card, nodes)
}

// ---- token verification ---------------------------------------------------------------------------
function swapTokenVerification(token, id = null, showIssuer = false) {
  if (!token) return null
  // Metal X routing in this page is keyed by symbol. Do not mark a selected token verified if
  // another tradable pool uses the same symbol from a different contract.
  const ambiguous = id != null && tradablePools(x.pools).some((pool) =>
    [pool.a, pool.b].some((side) => side.symbol === token.symbol && side.contract !== token.contract))
  const resolve = () => ambiguous ? null : xprTokenBadge(token.contract, token.symbol)
  const node = el("span", { class: "verify-badge" })
  const apply = () => {
    const badge = resolve()
    const info = badge || TOKEN_VERIFICATION_BADGES["community-unverified"]
    node.className = "verify-badge tone-" + info.tone
    node.textContent = info.label
    node.title = ambiguous ? "More than one contract uses this token symbol. Check the token contract before you trade."
      : badge ? badge.note : "This token has not been verified. Check the token contract before you trade."
    node.setAttribute("data-verified", badge ? badge.status : "community-unverified")
  }
  apply()
  if (!ambiguous && !resolve()) whenXprIssuerVerified(token.contract, apply)
  return el("div", { class: "info-verify xpr-token-verify", id, "data-contract": token.contract, "data-token": token.symbol }, [
    showIssuer ? el("strong", {}, token.symbol) : null,
    node,
    showIssuer ? el("span", { class: "mono hint" }, token.contract) : null,
  ])
}

// ---- swap card ------------------------------------------------------------------------------------
function tokenSelect(id, value, options, onChange) {
  const select = el("select", { class: "xpr-select", id, ariaLabel: id === "xpr-from" ? "You pay" : "You receive", onChange: (e) => onChange(e.target.value) },
    options.map((t) => el("option", { value: t.symbol, selected: t.symbol === value }, t.symbol + (XPR_TOKEN_NAMES[t.symbol] && XPR_TOKEN_NAMES[t.symbol] !== t.symbol ? " · " + XPR_TOKEN_NAMES[t.symbol] : ""))))
  select.value = value
  return select
}

function setFrom(symbol) {
  x.from = symbol
  const reach = reachableTokens(x.pools, symbol)
  if (x.to === symbol || !reach.includes(x.to)) x.to = reach.includes("XUSDC") ? "XUSDC" : reach.includes("XPR") ? "XPR" : reach[0] || x.to
  x.result = null
  paintSwap()
}

function setTo(symbol) {
  x.to = symbol
  x.result = null
  paintSwap()
}

function flip() {
  const f = x.from
  x.from = x.to
  x.to = f
  x.result = null
  paintSwap()
}

function slippageValue() {
  return x.slippage
}

async function submitSwap() {
  const { quote } = currentQuote()
  if (!quote || !x.wallet?.account || !xprGate().allowed || x.sending) return
  const token = tokens().get(x.from)
  const bal = balanceOf(x.from)
  if (bal && bal.quantity !== null && bal.units < quote.amountIn) {
    x.result = { kind: "bad", text: "Your @" + x.wallet.account + " balance of " + x.from + " is too low for this swap." }
    paintSwap()
    return
  }
  let action
  try {
    action = buildSwapTransfer({ account: x.wallet.account, permission: x.wallet.permission || "active", token, amountUnits: quote.amountIn, pools: quote.pools, minOut: quote.minOut })
  } catch (error) {
    x.result = { kind: "bad", text: error.message }
    paintSwap()
    return
  }
  x.sending = true
  x.result = { kind: "wait", text: "Approve the swap in WebAuth: " + action.data.quantity + " → " + x.to + ", memo " + action.data.memo }
  paintSwap()
  try {
    if (!webAuthAccount()) {
      const session = await restoreWebAuth("mainnet")
      if (!session?.account) throw new Error("WebAuth session expired. Connect WebAuth again.")
    }
    const { transactionId } = await transactWebAuth([action])
    x.result = { kind: "ok", text: "Swap submitted to XPR Network.", txid: transactionId }
    loadXprData(true)
  } catch (error) {
    x.result = { kind: "bad", text: "Swap not completed: " + (error?.message || "the request was declined") + "." }
  } finally {
    x.sending = false
    paintSwap()
    refreshBalances()
  }
}

function quoteDetails(quote) {
  const to = tokens().get(x.to)
  const rows = [
    ["Route", quote.pools.join(" → ")],
    ["Rate", "1 " + x.from + " ≈ " + fmtNum(quote.executionPrice, 8) + " " + x.to],
    ["Spot price", "1 " + x.from + " ≈ " + fmtNum(quote.spotPrice, 8) + " " + x.to],
    ["Price impact", quote.priceImpact.toFixed(2) + "%"],
    ["Pool fee", quote.feePercent.toFixed(2) + "%"],
    ["Minimum received", fmt(quote.minOut, quote.outPrecision) + " " + x.to],
    ["Slippage tolerance", slippageValue() + "%"],
    ["Swap memo", quote.pools.join(">") + "," + quote.minOut.toString()],
  ]
  return el("dl", { class: "xpr-quote", id: "xpr-quote" }, rows.flatMap(([k, v]) => [
    el("dt", {}, k), el("dd", { class: k === "Swap memo" ? "mono" : "", "data-field": k }, v),
  ]).concat(to ? [] : []))
}

function actionArea(quote) {
  if (!x.wallet?.account) {
    return el("div", { class: "actions" }, [el("button", { type: "button", class: "btn primary wide", id: "xpr-swap-connect", disabled: x.walletBusy, onClick: () => connect(false) }, "Connect WebAuth to swap")])
  }
  if (KYC_CONFIG.requireKycGate && !xprGate().allowed) {
    return el("div", { class: "kyc-gate-action" }, [
      el("a", { class: "btn primary wide kyc-verify-btn", id: "xpr-verify", href: verifyPageUrl("@" + x.wallet.account) }, "Verify wallet (KYC / KYB) to swap"),
      el("p", { class: "hint center" }, "This XPR account has not passed KYC or KYB yet, so swaps are locked until verification is complete."),
    ])
  }
  const bal = balanceOf(x.from)
  const low = quote && bal && bal.quantity !== null && bal.units < quote.amountIn
  return el("div", { class: "actions" }, [
    el("button", { type: "button", class: "btn primary wide", id: "xpr-swap-submit", disabled: !quote || x.sending || Boolean(low), onClick: submitSwap },
      x.sending ? "Waiting for WebAuth…" : low ? "Insufficient " + x.from + " balance" : "Swap with WebAuth"),
  ])
}

function swapCard() {
  return el("section", { class: "card swap-card xpr-swap-card", id: "xpr-swap-card" })
}

function paintSwap() {
  const card = document.getElementById("xpr-swap-card")
  if (!card) return
  const nodes = [el("div", { class: "xpr-card-head" }, [el("h2", {}, "Metal X Swap"), el("span", { class: "status-pill live" }, "Live · XPR Network Mainnet")])]
  if (x.status === "loading" || x.status === "idle") {
    nodes.push(el("p", { class: "hint", id: "xpr-loading" }, "Reading live Metal X pools from XPR Network Mainnet…"))
    fill(card, nodes)
    return
  }
  if (x.status === "error") {
    nodes.push(el("div", { class: "status bad" }, [el("p", {}, x.error), el("button", { type: "button", class: "btn ghost small", onClick: () => loadXprData(true) }, "Try again")]))
    fill(card, nodes)
    return
  }
  const list = tokenList()
  const reach = reachableTokens(x.pools, x.from)
  const toOptions = list.filter((t) => reach.includes(t.symbol))
  const fromBal = x.wallet?.account ? balanceOf(x.from) : null
  const toBal = x.wallet?.account ? balanceOf(x.to) : null
  const { quote, error } = currentQuote()

  nodes.push(
    el("div", { class: "xpr-leg" }, [
      el("div", { class: "xpr-leg-top" }, [el("span", { class: "field-label" }, "You pay"), fromBal && fromBal.quantity !== null ? el("button", { type: "button", class: "linklike xpr-max", onClick: () => { x.amount = fromBal.quantity; x.result = null; paintSwap() } }, "Balance: " + fmt(fromBal.units, fromBal.precision) + " " + x.from) : null]),
      el("div", { class: "xpr-leg-row" }, [
        el("input", { class: "xpr-amount", id: "xpr-amount", type: "text", inputmode: "decimal", autocomplete: "off", value: x.amount, ariaLabel: "Amount to pay", onInput: (e) => { x.amount = e.target.value; x.result = null; paintQuoteOnly() } }),
        tokenSelect("xpr-from", x.from, list, setFrom),
      ]),
      swapTokenVerification(tokens().get(x.from), "xpr-from-verify", true),
    ]),
    el("div", { class: "xpr-flip-row" }, [el("button", { type: "button", class: "xpr-flip", id: "xpr-flip", ariaLabel: "Switch tokens", title: "Switch tokens", onClick: flip }, "⇅")]),
    el("div", { class: "xpr-leg" }, [
      el("div", { class: "xpr-leg-top" }, [el("span", { class: "field-label" }, "You receive (estimated)"), toBal && toBal.quantity !== null ? el("span", { class: "hint" }, "Balance: " + fmt(toBal.units, toBal.precision) + " " + x.to) : null]),
      el("div", { class: "xpr-leg-row" }, [
        el("output", { class: "xpr-amount xpr-out", id: "xpr-out", for: "xpr-amount" }, quote ? fmt(quote.amountOut, quote.outPrecision) : "0"),
        tokenSelect("xpr-to", x.to, toOptions.length ? toOptions : list, setTo),
      ]),
      swapTokenVerification(tokens().get(x.to), "xpr-to-verify", true),
    ]),
    el("div", { class: "xpr-slip", id: "xpr-slip" }, [
      el("span", { class: "field-label" }, "Slippage"),
      ...SLIPPAGES.map((s) => el("button", { type: "button", class: "chip" + (x.slippage === s && !x.customSlippage ? " active" : ""), ariaPressed: x.slippage === s, onClick: () => { x.slippage = s; x.customSlippage = ""; paintSwap() } }, s + "%")),
      el("input", { class: "xpr-slip-custom", id: "xpr-slip-custom", type: "text", inputmode: "decimal", placeholder: "Custom %", ariaLabel: "Custom slippage percent", value: x.customSlippage, onInput: (e) => {
        x.customSlippage = e.target.value
        const n = Number(e.target.value)
        if (Number.isFinite(n) && n > 0 && n <= 50) x.slippage = n
        paintQuoteOnly()
      } }),
    ]),
  )
  const quoteHost = el("div", { id: "xpr-quote-host" })
  nodes.push(quoteHost)
  if (error) nodes.push(el("div", { class: "status wait" }, el("p", {}, error)))
  if (quote && quote.priceImpact > 5) nodes.push(el("div", { class: "status wait" }, el("p", {}, "High price impact: this trade moves the pool price by about " + quote.priceImpact.toFixed(2) + "%.")))
  nodes.push(actionArea(quote))
  if (x.result) {
    nodes.push(el("div", { class: "status " + x.result.kind, id: "xpr-result", role: "status" }, [
      el("p", {}, x.result.text),
      x.result.txid ? el("a", { href: xprExplorerTxUrl(x.result.txid), target: "_blank", rel: "noopener" }, "View transaction " + x.result.txid.slice(0, 12) + "… →") : null,
    ]))
  }
  nodes.push(el("p", { class: "hint center" }, "Swaps send your tokens to the Metal X contract proton.swaps with a memo naming the pool and the minimum you accept. If the price moves past your slippage, the swap fails and your tokens are returned."))
  fill(card, nodes)
  fill(quoteHost, quote ? [quoteDetails(quote)] : [])
}

/** Update only the quote output and details so typing keeps focus. */
function paintQuoteOnly() {
  const out = document.getElementById("xpr-out")
  const hostQ = document.getElementById("xpr-quote-host")
  if (!out || !hostQ) { paintSwap(); return }
  const { quote } = currentQuote()
  out.textContent = quote ? fmt(quote.amountOut, quote.outPrecision) : "0"
  fill(hostQ, quote ? [quoteDetails(quote)] : [])
  const btn = document.getElementById("xpr-swap-submit")
  if (btn) btn.disabled = !quote || x.sending
}

// ---- pools view -----------------------------------------------------------------------------------
function poolsCard() {
  return el("section", { class: "card xpr-pools-card", id: "xpr-pools-card" })
}

function selectPool(pool, reverse = false) {
  x.from = reverse ? pool.b.symbol : pool.a.symbol
  x.to = reverse ? pool.a.symbol : pool.b.symbol
  x.view = "swap"
  x.result = null
  paintAll()
}

function paintPools() {
  const card = document.getElementById("xpr-pools-card")
  if (!card) return
  const nodes = [el("div", { class: "xpr-card-head" }, [
    el("h2", {}, "Live Metal X Pools"),
    el("button", { type: "button", class: "btn ghost small", id: "xpr-pools-refresh", onClick: () => loadXprData(true) }, "Refresh"),
  ])]
  if (x.status !== "ready") {
    nodes.push(el("p", { class: "hint" }, x.status === "error" ? x.error : "Reading live Metal X pools from XPR Network Mainnet…"))
    fill(card, nodes)
    return
  }
  const live = tradablePools(x.pools).sort((p, q) => poolWeight(q) - poolWeight(p))
  nodes.push(el("p", { class: "hint", id: "xpr-pools-count" }, live.length + " active pools with liquidity, read from the proton.swaps pools table." + (x.updatedAt ? " Updated " + new Date(x.updatedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + "." : "")))
  nodes.push(el("div", { class: "xpr-pool-list", id: "xpr-pool-list" }, live.map((pool) => {
    const s = poolSummary(pool, x.protocolFee)
    return el("article", { class: "xpr-pool", "data-pool": pool.id }, [
      el("div", { class: "xpr-pool-title" }, [el("strong", {}, pool.a.symbol + " / " + pool.b.symbol), el("span", { class: "mono hint" }, pool.id)]),
      el("div", { class: "xpr-pool-reserves" }, [
        el("span", {}, fmt(pool.a.units, pool.a.precision, 4) + " " + pool.a.symbol),
        el("span", {}, fmt(pool.b.units, pool.b.precision, 4) + " " + pool.b.symbol),
      ]),
      el("div", { class: "xpr-pool-verify" }, [swapTokenVerification(pool.a, null, true), swapTokenVerification(pool.b, null, true)]),
      el("div", { class: "xpr-pool-meta" }, [
        el("span", {}, "1 " + pool.a.symbol + " ≈ " + fmtNum(s.priceBperA, 8) + " " + pool.b.symbol),
        el("span", {}, "Fee " + s.feePercent.toFixed(2) + "%"),
      ]),
      el("div", { class: "actions" }, [
        el("button", { type: "button", class: "btn ghost small xpr-pool-swap", onClick: () => selectPool(pool) }, "Swap " + pool.a.symbol + " → " + pool.b.symbol),
        el("button", { type: "button", class: "btn ghost small xpr-pool-swap", onClick: () => selectPool(pool, true) }, "Swap " + pool.b.symbol + " → " + pool.a.symbol),
      ]),
    ])
  })))
  const skipped = x.pools.filter((p) => !live.includes(p))
  if (skipped.length) {
    nodes.push(el("p", { class: "hint" }, "Not listed for swaps: " + skipped.map((p) => p.id + (!p.active ? " (paused)" : p.amplifier ? " (stable-swap curve)" : " (no liquidity)")).join(", ") + "."))
  }
  fill(card, nodes)
}

function poolWeight(pool) {
  // Rough ordering: prefer pools holding XPR or XUSDC with large reserves.
  const score = (side) => (side.symbol === "XPR" ? unitsToNumber(side.units, side.precision) / 1000 : ["XUSDC", "XMD", "XUSDT"].includes(side.symbol) ? unitsToNumber(side.units, side.precision) : 0)
  return score(pool.a) + score(pool.b)
}

// ---- layout ---------------------------------------------------------------------------------------
function viewToggle() {
  const b = (id, label) => el("button", { type: "button", class: "chip xpr-view" + (x.view === id ? " active" : ""), id: "xpr-view-" + id, ariaPressed: x.view === id, onClick: () => { x.view = id; paintAll() } }, label)
  return el("div", { class: "xpr-views", role: "group", ariaLabel: "XPR Network view" }, [b("swap", "Metal X Swap"), b("pools", "Metal X Pools")])
}

// Ask the live Didit bridge whether the connected XPR account is verified, then repaint the gate.
let liveCheckedAccount = ""
let liveCheckedAt = 0
let liveWatchStarted = false
async function syncLiveVerification() {
  const account = x.wallet?.account || ""
  if (!account || !KYC_CONFIG.requireKycGate) return
  // Re-check a wallet that is still unverified about every 30 s, so it unlocks soon after Didit approves it.
  const recentlyChecked = account === liveCheckedAccount && (checkWalletVerification("@" + account).verified || Date.now() - liveCheckedAt < 30000)
  if (recentlyChecked) return
  liveCheckedAccount = account
  liveCheckedAt = Date.now()
  const before = checkWalletVerification("@" + account).verified
  const result = await fetchWalletVerification("@" + account)
  if (x.wallet?.account !== account) return
  if (Boolean(result?.verified) !== Boolean(before)) paintAll()
}

function paintAll() {
  if (!liveWatchStarted) {
    liveWatchStarted = true
    setInterval(syncLiveVerification, 1500)
  }
  if (!host || !document.getElementById("xpr-layout")) return
  const banner = document.getElementById("xpr-kyc-gate")
  if (banner) banner.replaceWith(gateBanner() || el("span", { id: "xpr-kyc-gate", hidden: true }))
  paintWallet()
  if (x.view === "swap") {
    const pools = document.getElementById("xpr-pools-card")
    if (pools) pools.replaceWith(swapCard())
    paintSwap()
  } else {
    const swap = document.getElementById("xpr-swap-card")
    if (swap) swap.replaceWith(poolsCard())
    paintPools()
  }
  const toggle = document.querySelector(".xpr-views")
  if (toggle) toggle.replaceWith(viewToggle())
}

/** Nodes for the XPR Network tab. */
export function xprTabNodes(mainEl) {
  host = mainEl
  const banner = gateBanner()
  const layout = el("div", { class: "swap-layout xpr-layout", id: "xpr-layout" }, [
    el("div", { class: "swap-main" }, [viewToggle(), x.view === "swap" ? swapCard() : poolsCard()]),
    el("div", { class: "swap-aside" }, [walletCard(), ecosystemCard()]),
  ])
  setTimeout(() => {
    if (x.view === "swap") paintSwap()
    else paintPools()
    paintWallet()
    if (x.status !== "ready") loadXprData()
    restoreOnce()
  }, 0)
  return [banner, layout]
}

function ecosystemCard() {
  return el("section", { class: "card xpr-about" }, [
    el("h2", {}, "About Metal X swaps"),
    el("p", { class: "hint" }, "Metal X is the exchange on XPR Network. Its AMM contract proton.swaps holds the liquidity pools. Quotes use the live pool reserves, the pool fee and the protocol fee."),
    el("p", { class: "hint" }, "Accounts that stake large amounts of XPR get fee discounts, so they can receive slightly more than quoted."),
    el("a", { class: "kyc-gate-link", href: "https://explorer.xprnetwork.org/account/proton.swaps", target: "_blank", rel: "noopener" }, "proton.swaps on the XPR explorer →"),
  ])
}

export function xprState() {
  return x
}

export function isXprReady() {
  return x.status === "ready"
}

// keep assetString referenced for debugging of quantities in tests of the UI module bundle
void assetString
