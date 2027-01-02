import "../styles/card-waitlist.css"
import { cardCallout } from "../ui/card-callout.js"
// XPR Network mode of the West Star Wallet page (wallet.html?chain=xpr).
import { cardBackgroundCss, cardArtworkName } from "../lib/card-background.js"
import { shimmerLogo, cardShimmer } from "../ui/token-shimmer.js"
// Read-only view of an XPR Network account: WebAuth / Anchor connect, account lookup, overview,
// token cards with logos and full-card backgrounds, Metal X LP positions, price charts, activity.
import { copyText, el, field, fill, statusBox } from "../ui/dom.js"
import { startBanner } from "../ui/start-banner.js"
import {
  connectWebAuth, disconnectWebAuth, loadWebAuthAccount, restoreWebAuth, saveWebAuthAccount,
} from "../lib/webauth.js"
import { cssLogoUrl, monogramText, safeLogoUrl } from "../lib/wallet-logos.js"
import {
  TIMEFRAMES, chartPctText, chartPriceText, chartUsdText, chartView, emptyChartMessage, walletChartSvg,
} from "../lib/wallet-chart.js"
import {
  ammToggleLabel, centralTimeText, isValidXprAccountName, loadTokenRegistry, loadXprChart, loadXprWallet, parseXprAccountInput,
  tokenKey, xprExplorerAccountUrl, xprRegistryBadge, xprTokenBadge, xprTokenLinks, xprTokenLogo, xprTokenName, xprTokenPrice,
} from "../lib/wallet-xpr.js"
import { fetchWalletVerification } from "../lib/kyc-gate.js"
import { whenXprIssuerVerified } from "../ui/xpr-issuer-badges.js"

const state = {
  connected: "",
  connectedPermission: "",
  checked: false,
  connecting: false,
  connectError: "",
  view: "",
  viewError: "",
  data: null,
  loading: false,
  loadError: "",
  seq: 0,
}
const expandedPools = new Set()
const expandedCharts = new Set()
const chartTimeframes = new Map()
const chartStates = new Map()
const brokenLogos = new Set()
const logoSizes = new Map()
let chartGradientSeq = 0
let main = null
let switcher = () => null
let active = false
let started = false

const accountInput = el("input", {
  id: "xpr-view-account", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
  placeholder: "e.g. youraccount", inputmode: "text",
})

function activeAccount() {
  return state.view || state.connected || ""
}

export function xprActiveAccount() {
  return activeAccount()
}

// ---- formatting ---------------------------------------------------------------------------------
function fmt(n, maxFrac = 4) {
  if (!Number.isFinite(n)) return "—"
  if (n !== 0 && Math.abs(n) < 0.000001) return n.toExponential(4)
  return n.toLocaleString("en-US", { maximumFractionDigits: maxFrac })
}
function fmtToken(n, precision = 4) {
  return fmt(n, Math.min(Math.max(precision, 0), 8))
}
function usd(n) {
  if (!Number.isFinite(n)) return "—"
  if (n > 0 && n < 0.01) return "≈ $" + n.toLocaleString("en-US", { maximumSignificantDigits: 3 })
  return "≈ $" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
function bytes(n) {
  if (!Number.isFinite(n)) return "—"
  if (n >= 1048576) return (n / 1048576).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " MB"
  if (n >= 1024) return (n / 1024).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " KB"
  return n.toLocaleString("en-US") + " B"
}
function pct(n) {
  return n == null ? "" : " (" + n.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "% used)"
}
function copyButton(text, label = "Copy") {
  return el("button", { type: "button", class: "btn ghost wallet-mini", ariaLabel: label + " " + text, onClick: (event) => copyText(text, event.currentTarget) }, label)
}

const METALX_LENDING_URL = "https://app.metalx.com/lending"
const METAL_PAY_URL = "https://www.metalpay.com/"

function metalServiceButtons() {
  return el("div", { class: "wallet-metal-links" }, [
    extLink(METALX_LENDING_URL, "Metal X Lending ↗", "btn ghost wallet-metal-link"),
    extLink(METAL_PAY_URL, "Metal Pay ↗", "btn ghost wallet-metal-link"),
  ])
}

function extLink(href, label, cls = "text-link") {
  return el("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, label)
}
function sectionHead(title, links = []) {
  return el("div", { class: "wallet-section-head" }, [
    el("h2", {}, title),
    links.length ? el("div", { class: "wallet-links" }, links) : null,
  ])
}

// ---- logos ----------------------------------------------------------------------------------------
function absolute(url) {
  try { return new URL(url, location.href).toString() } catch { return url }
}
function logoFor(contract, symbol, registry) {
  const raw = safeLogoUrl(xprTokenLogo(contract, symbol, registry))
  if (!raw) return ""
  const url = absolute(raw)
  return brokenLogos.has(url) ? "" : url
}
function markBroken(url) {
  if (!url || brokenLogos.has(url)) return
  brokenLogos.add(url)
  render()
}
function logoBadge(url, symbol, extraClass = "") {
  const mono = () => shimmerLogo(el("span", { class: "wallet-token-mono " + extraClass, ariaHidden: true }, monogramText(symbol)), symbol)
  if (!url) return mono()
  const img = el("img", { class: "wallet-token-logo " + extraClass, src: url, alt: "", decoding: "async", loading: "lazy", draggable: "false", referrerpolicy: "no-referrer" })
  img.addEventListener("error", () => markBroken(url))
  return shimmerLogo(img, symbol)
}
const LOW_RES_PX = 200
function checkLogoSize(url) {
  if (cardArtworkName(url)) return
  if (!url || logoSizes.has(url) || /\.svg(\?|$)/i.test(url)) return
  logoSizes.set(url, null)
  const probe = new Image()
  probe.referrerPolicy = "no-referrer"
  probe.onload = () => {
    const size = Math.min(probe.naturalWidth || 0, probe.naturalHeight || 0)
    logoSizes.set(url, size)
    if (size > 0 && size < LOW_RES_PX) render()
  }
  probe.onerror = () => {}
  probe.src = url
}
function isLowResLogo(url) {
  if (cardArtworkName(url)) return false
  const size = logoSizes.get(url)
  return typeof size === "number" && size > 0 && size < LOW_RES_PX
}
function cardBackground(logo, bg) {
  if (!bg) return [cardShimmer()]
  checkLogoSize(logo)
  const low = isLowResLogo(logo)
  return [
    low ? el("span", { class: "token-card-bg blur", ariaHidden: true }) : null,
    el("span", { class: "token-card-bg" + (low ? " crisp-center" : ""), ariaHidden: true }),
    el("span", { class: "token-card-scrim", ariaHidden: true }),
    cardShimmer(),
  ]
}

// ---- badges and links -----------------------------------------------------------------------------
function registryBadgeEl(badge, short = false) {
  if (!badge) return null
  return el("span", { class: "wallet-badge verified" + (badge.tone === "blue" ? " blue" : ""), title: badge.note, "data-verified": badge.status }, short ? badge.short : badge.label)
}
function tokenVerificationEl(contract, symbol, meta = null) {
  if (meta?.blacklisted) return null
  const badge = xprTokenBadge(contract, symbol)
  if (badge) return registryBadgeEl(badge, true)
  if (!isValidXprAccountName(contract)) return null
  // Hidden until the live Didit bridge confirms this token's issuer.
  const node = el("span", { class: "wallet-badge verified", hidden: "" })
  const watching = whenXprIssuerVerified(contract, () => {
    const live = xprTokenBadge(contract, symbol)
    if (!live) return
    node.className = "wallet-badge verified" + (live.tone === "blue" ? " blue" : "")
    node.title = live.note
    node.setAttribute("data-verified", live.status)
    node.textContent = live.short
    node.removeAttribute("hidden")
  })
  return watching ? node : null
}
function onChainKycBadgeEl(kyc) {
  if (!kyc?.verified) return null
  const providers = (kyc.providers || []).map((p) => p.provider).filter(Boolean)
  const note = providers.length
    ? "XPR Network on-chain KYC recorded by " + providers.join(", ") + " (eosio.proton usersinfo)."
    : "XPR Network marks this account as verified (eosio.proton usersinfo)."
  return el("span", { class: "wallet-badge verified", title: note, "data-verified": "xpr-onchain-kyc" }, "XPR KYC ✓")
}
function linkPills(links) {
  if (!links.length) return null
  return el("div", { class: "wallet-links-row", ariaLabel: "Token links" }, links.map((link) =>
    el("a", { class: "wallet-link-pill", href: link.url, target: "_blank", rel: "noopener noreferrer", title: link.url }, link.label + " ↗")))
}

// ---- sections -------------------------------------------------------------------------------------
function renderConnectCard() {
  const actions = []
  if (state.connected) {
    actions.push(el("button", { type: "button", class: "btn ghost", onClick: disconnect }, "Disconnect on this site"))
    if (state.view && state.view !== state.connected) {
      actions.push(el("button", { type: "button", class: "btn primary", onClick: () => showConnected() }, "Back to my connected account"))
    }
  } else {
    actions.push(el("button", { type: "button", class: "btn primary", disabled: state.connecting, onClick: connect }, state.connecting ? "Waiting for WebAuth…" : "Connect WebAuth / Anchor"))
  }
  const clearButton = state.view
    ? el("button", { type: "button", class: "btn ghost", onClick: () => { accountInput.value = ""; showConnected() } }, "Clear lookup")
    : null
  return el("section", { class: "card wallet-connect", id: "xpr-connect" }, [
    el("h2", {}, "Your XPR Network account"),
    !state.checked
      ? statusBox("wait", "Checking for a connected WebAuth account…", "")
      : state.connected
        ? statusBox("ok", "Connected with WebAuth / Anchor", "@" + state.connected + (state.connectedPermission ? " · " + state.connectedPermission : ""))
        : statusBox("wait", "Not connected", "Connect WebAuth or Anchor to load your account automatically, or look up any public XPR account below."),
    state.connectError ? statusBox("bad", "Could not connect", state.connectError) : null,
    el("div", { class: "actions wallet-actions" }, actions),
    el("form", { class: "wallet-view-form", onSubmit: (event) => { event.preventDefault(); submitView() } }, [
      field("View any XPR account (read-only)", accountInput, "Type any public XPR Network account name, with or without @, like @youraccount. No sign-in needed. Never paste a private key or recovery words."),
      state.viewError ? el("p", { class: "form-error", role: "alert" }, state.viewError) : null,
      el("div", { class: "actions wallet-actions" }, [el("button", { type: "button", class: "btn primary", onClick: submitView }, "View account"), clearButton]),
    ]),
  ])
}

function renderOverview(data) {
  const viewing = state.view && state.view === data.account
  const connected = state.connected === data.account
  const label = connected && !viewing ? "Your connected account" : viewing ? "Viewing account (read-only)" : "Account"
  const r = data.resources
  const kyc = data.kyc
  const badges = [registryBadgeEl(data.registryBadge), onChainKycBadgeEl(kyc)].filter(Boolean)
  const providers = (kyc?.providers || []).map((p) => p.provider + (p.date ? " on " + centralTimeText(p.date).replace(/, \d+:\d+ [AP]M CT$/, "") : ""))
  return el("section", { class: "card", id: "xpr-overview" }, [
    sectionHead("Account Overview"),
    el("p", { class: "kicker" }, label + " · XPR Network Mainnet"),
    el("p", { class: "wallet-address mono", id: "xpr-account" }, "@" + data.account),
    kyc?.profileName ? el("p", { class: "hint", id: "xpr-profile-name" }, "Profile name: " + kyc.profileName) : null,
    badges.length ? el("p", { class: "wallet-verified-line", id: "xpr-verified" }, badges) : null,
    el("div", { class: "actions wallet-actions" }, [
      copyButton(data.account, "Copy account"),
      el("button", { type: "button", class: "btn ghost", onClick: () => refresh() }, "Refresh"),
      extLink(xprExplorerAccountUrl(data.account), "View on XPR explorer ↗", "btn ghost"),
      metalServiceButtons(),
    ]),
    el("dl", { class: "wallet-stats", id: "xpr-balance-stats" }, [
      el("dt", {}, "Liquid XPR"), el("dd", {}, fmt(data.liquid) + " XPR"),
      el("dt", {}, "Staked XPR"), el("dd", {}, fmt(data.staked) + " XPR"),
      data.refund?.total ? el("dt", {}, "Unstaking (refund pending)") : null,
      data.refund?.total ? el("dd", {}, fmt(data.refund.total) + " XPR") : null,
      el("dt", {}, "Total XPR"), el("dd", {}, fmt(data.liquid + data.staked + (data.refund?.total || 0)) + " XPR"),
      el("dt", {}, "Est. value (USD)"), el("dd", {}, data.usd ? usd((data.liquid + data.staked + (data.refund?.total || 0)) * data.usd.rate) : "—"),
    ]),
    el("h3", {}, "Resources"),
    el("dl", { class: "wallet-stats small", id: "xpr-resources" }, [
      el("dt", {}, "RAM"), el("dd", {}, bytes(r.ramUsed) + " of " + bytes(r.ramQuota) + (r.ramQuota > 0 ? " (" + ((r.ramUsed / r.ramQuota) * 100).toFixed(1) + "% used)" : "")),
      el("dt", {}, "CPU"), el("dd", {}, (r.cpuUsedUs / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " ms of " + (r.cpuMaxUs / 1000).toLocaleString("en-US", { maximumFractionDigits: 2 }) + " ms" + pct(r.cpuPercent)),
      el("dt", {}, "NET"), el("dd", {}, bytes(r.netUsedBytes) + " of " + bytes(r.netMaxBytes) + pct(r.netPercent)),
    ]),
    el("h3", {}, "Verification"),
    badges.length
      ? el("ul", { class: "plain hint wallet-badge-notes" }, [
          data.registryBadge ? el("li", {}, [el("strong", {}, data.registryBadge.label + ": "), "listed in the West Star Launch verified accounts (Gates of Lera)."]) : null,
          kyc?.verified ? el("li", {}, [el("strong", {}, "XPR KYC ✓: "), providers.length ? "XPR Network on-chain KYC recorded by " + providers.join(", ") + "." : "XPR Network marks this account as verified."]) : null,
        ])
      : el("p", { class: "hint" }, "No West Star Launch or XPR Network KYC verification is recorded for this account."),
    el("p", { class: "hint" }, "Account created " + (data.info?.created ? centralTimeText(Date.parse(data.info.created + "Z") / 1000) : "—") + ". Updated " + data.loadedAt.toLocaleTimeString("en-US") + " from XPR Network Mainnet."),
  ])
}

function tokenCardShell(contract, symbol, data, children, extra = {}) {
  const logo = logoFor(contract, symbol, data.registry)
  const bg = cardBackgroundCss(logo)
  return el("article", {
    class: "wallet-row token-card" + (bg ? " has-logo-bg" : "") + (extra.cls ? " " + extra.cls : ""),
    "data-token": symbol,
    "data-contract": contract,
    "data-logo": logo || "none",
    "data-logo-bg": bg ? "true" : "false",
    "data-logo-lowres": bg && isLowResLogo(logo) ? "true" : null,
    style: bg ? "--token-logo: " + bg : null,
  }, [...cardBackground(logo, bg), ...children])
}

function poolsFor(data, contract, symbol) {
  return data.lpByToken?.get(tokenKey(contract, symbol)) || []
}

function xprCard(data) {
  const logo = logoFor("eosio.token", "XPR", data.registry)
  const total = data.liquid + data.staked + (data.refund?.total || 0)
  const pools = poolsFor(data, "eosio.token", "XPR")
  const key = tokenKey("eosio.token", "XPR")
  return tokenCardShell("eosio.token", "XPR", data, [
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, "XPR"),
      el("strong", { class: "wallet-symbol" }, "XPR"),
      el("span", { class: "wallet-badge info" }, "Native XPR Network coin"),
      tokenVerificationEl("eosio.token", "XPR", data.registry?.get(key)),
    ]),
    linkPills(xprTokenLinks("eosio.token", "XPR", data.registry)),
    el("p", { class: "wallet-balance" }, fmt(total) + " XPR"),
    el("dl", { class: "wallet-stats small" }, [
      el("dt", {}, "Liquid XPR"), el("dd", {}, fmt(data.liquid) + " XPR"),
      el("dt", {}, "Staked XPR"), el("dd", {}, fmt(data.staked) + " XPR"),
      el("dt", {}, "Est. value (USD)"), el("dd", {}, data.usd ? usd(total * data.usd.rate) : "—"),
    ]),
    data.usd ? el("p", { class: "hint" }, "USD estimate uses the live Metal X " + data.usd.stable + "/XPR pool (1 XPR ≈ $" + data.usd.rate.toFixed(6) + ", " + data.usd.stable + " treated as $1).") : null,
    tokenActions(pools, key, "XPR", { symbol: "XPR", contract: "eosio.token" }),
    ammPanel(pools, key, data),
    chartPanel(key, "XPR", { symbol: "XPR", contract: "eosio.token" }),
  ], { cls: "xrp-card" })
}

function tokenCard(token, data, poolOnly = false) {
  const { contract, symbol } = token
  const key = tokenKey(contract, symbol)
  const pools = poolsFor(data, contract, symbol)
  const price = data.poolsKnown ? xprTokenPrice(data.pools, symbol, contract, data.usd) : null
  const name = xprTokenName(contract, symbol, data.registry)
  const logo = logoFor(contract, symbol, data.registry)
  const balance = poolOnly ? 0 : token.amount
  const valueUsd = price && price.usd != null && balance > 0 ? balance * price.usd : null
  const valueXpr = price && price.xpr != null && balance > 0 ? balance * price.xpr : null
  const meta = data.registry?.get(key)
  return tokenCardShell(contract, symbol, data, [
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, symbol),
      el("strong", { class: "wallet-symbol" }, symbol),
      tokenVerificationEl(contract, symbol, meta),
      meta?.blacklisted ? el("span", { class: "wallet-badge bad", title: "The XPR Network token registry has blacklisted this token." }, "Blacklisted") : null,
    ]),
    linkPills(xprTokenLinks(contract, symbol, data.registry)),
    name && name !== symbol ? el("p", { class: "hint" }, name) : null,
    el("p", { class: "wallet-balance" }, fmtToken(balance, token.precision) + " " + symbol),
    poolOnly ? el("p", { class: "hint" }, "Held only through Metal X liquidity pool LP tokens.") : null,
    el("p", { class: "wallet-issuer" }, ["Contract ", el("span", { class: "mono" }, contract), " ", copyButton(contract, "Copy")]),
    el("dl", { class: "wallet-stats small" }, [
      el("dt", {}, "Est. value (XPR)"), el("dd", {}, valueXpr == null ? "—" : "≈ " + fmt(valueXpr) + " XPR"),
      el("dt", {}, "Est. value (USD)"), el("dd", {}, valueUsd == null ? "—" : usd(valueUsd)),
    ]),
    price
      ? el("p", { class: "hint" }, "Live Metal X pool estimate: 1 " + symbol + " ≈ " + (price.xpr != null ? fmt(price.xpr, 6) + " XPR" : price.usd != null ? "$" + fmt(price.usd, 6) : "—") + " (" + price.via + ").")
      : el("p", { class: "hint" }, data.poolsKnown ? "No live Metal X pool price for " + symbol + ", so there is no value estimate." : "Metal X pools could not be read right now."),
    tokenActions(pools, key, symbol, { symbol, contract }),
    ammPanel(pools, key, data),
    chartPanel(key, symbol, { symbol, contract }),
  ], { cls: poolOnly ? "pool-only" : "" })
}

const SVG_NS = "http://www.w3.org/2000/svg"
function chartIcon() {
  const svg = document.createElementNS(SVG_NS, "svg")
  svg.setAttribute("class", "wallet-chart-icon")
  svg.setAttribute("viewBox", "0 0 16 16")
  svg.setAttribute("width", "14")
  svg.setAttribute("height", "14")
  svg.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(SVG_NS, "path")
  path.setAttribute("d", "M1.5 12.5 L5.5 8 L8.5 10.5 L14.5 3.5")
  path.setAttribute("fill", "none")
  path.setAttribute("stroke", "currentColor")
  path.setAttribute("stroke-width", "1.8")
  path.setAttribute("stroke-linecap", "round")
  path.setAttribute("stroke-linejoin", "round")
  svg.append(path)
  return svg
}

function chartToggle(key, symbol) {
  const open = expandedCharts.has(key)
  return el("button", {
    type: "button",
    class: "btn ghost wallet-chart-toggle" + (open ? " open" : ""),
    ariaExpanded: open ? "true" : "false",
    ariaLabel: (open ? "Hide" : "Show") + " the " + symbol + " price chart",
    "data-chart-toggle": key,
    onClick: () => {
      if (open) expandedCharts.delete(key)
      else expandedCharts.add(key)
      render()
      if (!open) document.querySelector('[data-chart-panel="' + CSS.escape(key) + '"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" })
    },
  }, [chartIcon(), " Chart ", el("span", { class: "wallet-chevron", ariaHidden: true }, open ? "▴" : "▾")])
}

function tokenActions(pools, key, symbol, target) {
  const open = expandedPools.has(key)
  return el("div", { class: "actions wallet-actions" }, [
    el("a", { class: "btn ghost", href: "./swap.html" }, "Swap"),
    chartToggle(key, symbol),
    pools.length ? el("button", {
      type: "button",
      class: "btn ghost wallet-amm-toggle" + (open ? " open" : ""),
      ariaExpanded: open ? "true" : "false",
      "data-amm-toggle": key,
      onClick: () => {
        if (open) expandedPools.delete(key)
        else expandedPools.add(key)
        render()
      },
    }, [ammToggleLabel(pools.length) + " ", el("span", { class: "wallet-chevron", ariaHidden: true }, open ? "▴" : "▾")]) : null,
  ])
}

function ammPanel(pools, key, data) {
  if (!pools.length || !expandedPools.has(key)) return null
  return el("div", { class: "wallet-amm-panel", "data-amm-panel": key }, [
    el("h4", {}, pools.length === 1 ? "Your Metal X liquidity pool" : "Your Metal X liquidity pools"),
    ...pools.map((p) => poolEntry(p, data)),
  ])
}

function poolEntry(p, data) {
  if (p.unmatched) {
    return el("div", { class: "wallet-pool" }, [el("strong", {}, p.lpSymbol + " LP tokens"), el("p", {}, fmt(p.lpAmount, 8) + " " + p.lpSymbol), el("p", { class: "hint" }, "The pool details could not be matched right now.")])
  }
  const logoA = logoFor(p.a.contract, p.a.symbol, data.registry)
  const logoB = logoFor(p.b.contract, p.b.symbol, data.registry)
  const share = p.sharePercent == null ? "—" : p.sharePercent.toLocaleString("en-US", { maximumFractionDigits: p.sharePercent < 0.01 ? 6 : 4 }) + "%"
  return el("div", { class: "wallet-pool", "data-pool": p.poolId }, [
    el("div", { class: "wallet-row-top" }, [
      el("span", { class: "wallet-pair-logos", ariaHidden: true }, [logoBadge(logoA, p.a.symbol, "pair"), logoBadge(logoB, p.b.symbol, "pair overlap")]),
      el("strong", { class: "wallet-symbol" }, p.a.symbol + " / " + p.b.symbol + " pool"),
      el("span", { class: "wallet-badge info" }, p.where === "farm" ? "Staked in Metal X farm" : "In wallet"),
    ]),
    el("p", { class: "wallet-issuer" }, ["Metal X pool ", el("span", { class: "mono" }, p.poolId), " · LP token ", el("span", { class: "mono" }, p.lpSymbol)]),
    el("dl", { class: "wallet-stats small" }, [
      el("dt", {}, "Your pool share"), el("dd", {}, share),
      el("dt", {}, "Your " + p.a.symbol), el("dd", {}, p.a.amount == null ? "—" : fmt(p.a.amount, 6) + " " + p.a.symbol),
      el("dt", {}, "Your " + p.b.symbol), el("dd", {}, p.b.amount == null ? "—" : fmt(p.b.amount, 6) + " " + p.b.symbol),
      el("dt", {}, "Your LP tokens"), el("dd", {}, fmt(p.lpAmount, 8) + " " + p.lpSymbol),
      el("dt", {}, "Pool " + p.a.symbol), el("dd", {}, fmt(p.a.poolAmount, 4) + " " + p.a.symbol),
      el("dt", {}, "Pool " + p.b.symbol), el("dd", {}, fmt(p.b.poolAmount, 4) + " " + p.b.symbol),
      el("dt", {}, "Trading fee"), el("dd", {}, p.feePercent == null ? "—" : p.feePercent.toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%"),
    ]),
  ])
}

const CHART_CACHE_MS = 60000
async function ensureChart(key, target, force = false) {
  const existing = chartStates.get(key)
  if (!force && existing) {
    if (existing.status === "loading") return
    if (existing.status === "ready" && Date.now() - existing.at < CHART_CACHE_MS) return
    if (existing.status === "error") return
  }
  const entry = { status: "loading", data: null, error: "", at: Date.now() }
  chartStates.set(key, entry)
  try {
    const data = state.data
    const pools = data?.pools || []
    const chart = await loadXprChart(pools, target.symbol, target.contract, data?.usd || null)
    if (chartStates.get(key) !== entry) return
    entry.status = "ready"
    entry.data = chart
    entry.at = Date.now()
  } catch {
    if (chartStates.get(key) !== entry) return
    entry.status = "error"
    entry.error = "Could not read price history from XPR Network just now."
  }
  if (expandedCharts.has(key) && active) render()
}

function chartPanel(key, symbol, target) {
  if (!expandedCharts.has(key)) return null
  const entry = chartStates.get(key)
  const usable = entry && (entry.status !== "ready" || Date.now() - entry.at < CHART_CACHE_MS)
  if (!usable && state.data?.poolsKnown) setTimeout(() => ensureChart(key, target), 0)
  const tf = chartTimeframes.get(key) || "1D"
  const nodes = [
    el("div", { class: "wallet-chart-head" }, [
      el("h4", {}, symbol + " price chart"),
      el("span", { class: "hint" }, entry?.data?.pairLabel || ""),
    ]),
  ]
  if (!state.data?.poolsKnown) {
    nodes.push(el("p", { class: "hint wallet-chart-empty" }, "Metal X pools could not be read right now, so the chart is unavailable. Tap Refresh."))
  } else if (!usable || entry.status === "loading") {
    nodes.push(el("p", { class: "hint", role: "status" }, "Reading price history from XPR Network…"), el("div", { class: "wallet-chart-skeleton", ariaHidden: true }))
  } else if (entry.status === "error") {
    nodes.push(el("div", { class: "status bad" }, [
      el("p", {}, entry.error),
      el("button", { type: "button", class: "btn ghost small", onClick: () => { chartStates.delete(key); ensureChart(key, target, true); render() } }, "Try again"),
    ]))
  } else {
    const data = entry.data
    const view = chartView(data, tf)
    if (view.kind !== "ready" && view.kind !== "nowindow") {
      const message = view.kind === "nopool"
        ? "No Metal X pool was found for " + symbol + ", so there is no on-chain price history to chart yet."
        : emptyChartMessage(view.kind, symbol, data.pairLabel)
      nodes.push(el("p", { class: "hint wallet-chart-empty", "data-chart-empty": view.kind }, message))
    } else {
      const usdText = chartUsdText(view.current, data.quoteSymbol, data.usdPerXrp)
      nodes.push(el("div", { class: "chart-price-row" }, [
        el("div", {}, [
          el("div", { class: "chart-price" }, [chartPriceText(view.current), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)]),
          usdText ? el("span", { class: "hint" }, usdText) : null,
        ]),
        view.kind === "ready" ? el("span", { class: "chart-change " + (view.change == null ? "flat" : view.change >= 0 ? "up" : "down") }, chartPctText(view.change) + " " + tf) : null,
      ]))
      nodes.push(el("div", { class: "chart-tfs", role: "tablist", ariaLabel: symbol + " chart timeframe" }, TIMEFRAMES.map((item) => el("button", {
        type: "button",
        class: "chip chart-tf wallet-chart-tf" + (tf === item.id ? " active" : ""),
        role: "tab",
        "data-tf": item.id,
        ariaSelected: tf === item.id ? "true" : "false",
        onClick: () => { chartTimeframes.set(key, item.id); render() },
      }, item.label))))
      if (view.kind === "ready") {
        chartGradientSeq += 1
        nodes.push(walletChartSvg(view.points, tf, view.up, "xpr-chart-grad-" + chartGradientSeq, symbol + " price chart, " + tf))
        if (view.liveOnly) nodes.push(el("p", { class: "hint wallet-chart-empty" }, "No pool changes were found in the on-chain history, so only the live pool price is shown."))
      } else {
        nodes.push(el("p", { class: "hint wallet-chart-empty", "data-chart-empty": "nowindow" }, emptyChartMessage("nowindow", symbol, data.pairLabel)))
      }
      nodes.push(el("div", { class: "chart-metrics" }, [
        el("div", {}, [el("span", { class: "hint" }, "Period High"), el("strong", {}, view.high != null ? [chartPriceText(view.high), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
        el("div", {}, [el("span", { class: "hint" }, "Period Low"), el("strong", {}, view.low != null ? [chartPriceText(view.low), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
        el("div", {}, [el("span", { class: "hint" }, data.sampled ? "Highest (2-year history)" : "Highest (loaded history)"), el("strong", {}, view.ath ? [chartPriceText(view.ath.price), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
      ]))
      nodes.push(el("p", { class: "hint chart-source" }, (data.source || "Live Metal X pool history on XPR Network") + " · " + (data.series || []).length + " price points" + (data.quoteSymbol === "USD" && data.quoteNote ? " · " + data.quoteNote + " treated as $1" : "")))
    }
  }
  return el("div", { class: "wallet-chart-panel", "data-chart-panel": key }, nodes)
}

function renderTokens(data) {
  const body = [xprCard(data)]
  if (!data.balancesKnown) body.push(statusBox("bad", "Could not load token balances", "The XPR balance service did not answer. Tap Refresh."))
  const tokens = [...data.tokens].sort((a, b) => {
    const pa = xprTokenPrice(data.pools, a.symbol, a.contract, data.usd)
    const pb = xprTokenPrice(data.pools, b.symbol, b.contract, data.usd)
    const va = pa?.usd != null ? a.amount * pa.usd : -1
    const vb = pb?.usd != null ? b.amount * pb.usd : -1
    return vb - va || a.symbol.localeCompare(b.symbol)
  })
  if (data.balancesKnown && !tokens.length) body.push(el("p", { class: "hint" }, "This account holds no other XPR Network tokens right now."))
  const shown = new Set([tokenKey("eosio.token", "XPR")])
  for (const token of tokens) {
    shown.add(tokenKey(token.contract, token.symbol))
    body.push(tokenCard(token, data))
  }
  for (const [key, pools] of data.lpByToken || []) {
    if (shown.has(key)) continue
    shown.add(key)
    const side = pools.flatMap((p) => [p.a, p.b]).find((s) => tokenKey(s.contract, s.symbol) === key)
    if (side) body.push(tokenCard({ contract: side.contract, symbol: side.symbol, amount: 0, precision: 4 }, data, true))
  }
  if (data.unmatchedLp?.length) {
    body.push(el("h3", {}, "Other LP tokens"))
    for (const p of data.unmatchedLp) body.push(poolEntry(p, data))
  }
  return el("section", { class: "card", id: "xpr-tokens" }, [
    sectionHead("Token Holdings", [el("a", { class: "text-link", href: "./swap.html" }, "West Star Swap →"), metalServiceButtons()]),
    el("p", { class: "hint" }, "XPR plus every XPR Network token with a balance on this account, live from XPR Network. Values are spot estimates from live Metal X pools and ignore trading fees and slippage."),
    ...body,
  ])
}

function renderActivity(data) {
  const body = []
  if (data.activity == null) body.push(statusBox("wait", "Recent activity unavailable", data.activityError || "The XPR Network history service did not answer. Tap Refresh."))
  else if (!data.activity.length) body.push(el("p", { class: "hint" }, "No activity found for this account."))
  else {
    body.push(el("ul", { class: "wallet-activity" }, data.activity.map((tx) => el("li", { class: "wallet-tx" }, [
      el("div", { class: "wallet-row-top" }, [
        el("strong", {}, tx.type),
        el("span", { class: "wallet-badge ok" }, "validated"),
      ]),
      el("p", {}, tx.summary),
      el("p", { class: "hint" }, [tx.dateText + " · ", tx.explorer ? extLink(tx.explorer, "Explorer ↗") : null]),
    ]))))
  }
  return el("section", { class: "card", id: "xpr-activity" }, [
    sectionHead("Recent Account Activity"),
    el("p", { class: "hint" }, "The last 15 validated XPR Network transactions on this account, with times in Central time."),
    ...body,
  ])
}

export function renderXprWallet() {
  if (!main) return
  const account = activeAccount()
  const nodes = [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "West Star Wallet · XPR Network"),
      el("h1", {}, "Your XPR Network wallet, right here on West Star Launch"),
      el("p", { class: "wallet-readonly", role: "note" }, "Read-only ledger view — West Star Launch never sees your keys. WebAuth/Anchor only opens when you sign a transaction."),
      el("p", {}, "See your XPR and staked XPR, resources, tokens, Metal X liquidity pools, price charts, and recent activity, all live from XPR Network."),
    ]),
    startBanner(),
    switcher(),
    renderConnectCard(),
  ]
  const data = state.data
  if (!account) {
    if (state.checked) nodes.push(el("section", { class: "card" }, [el("p", {}, "Connect WebAuth / Anchor or enter a public XPR account to see the dashboard.")]))
  } else if (state.loading && !data) {
    nodes.push(el("section", { class: "card" }, [statusBox("wait", "Loading live XPR Network data…", "@" + account)]))
  } else if (state.loadError) {
    nodes.push(el("section", { class: "card" }, [
      statusBox("bad", "Could not load this account", state.loadError),
      el("div", { class: "actions wallet-actions" }, [el("button", { type: "button", class: "btn ghost", onClick: () => refresh() }, "Refresh")]),
    ]))
  } else if (data?.notFound) {
    nodes.push(el("section", { class: "card", id: "xpr-overview" }, [
      el("p", { class: "wallet-address mono" }, "@" + data.account),
      statusBox("wait", "Account not found on XPR Network Mainnet", "XPR Network has no account with this name."),
    ]))
  } else if (data) {
    if (state.loading) nodes.push(el("p", { class: "hint", role: "status" }, "Refreshing…"))
    nodes.push(renderOverview(data), renderTokens(data), renderActivity(data))
    if (data.usd) nodes.push(el("p", { class: "hint" }, "USD values are approximate: 1 XPR ≈ $" + data.usd.rate.toFixed(6) + " from the live Metal X " + data.usd.stable + "/XPR pool (" + data.usd.stable + " treated as $1)."))
  }
  nodes.push(cardCallout())
  fill(main, nodes)
}

function render() {
  if (active) renderXprWallet()
}

// ---- actions ----------------------------------------------------------------------------------------
setInterval(() => { if (active) syncLiveBadge(activeAccount()) }, 5000)
// Ask the live Didit bridge whether this account is verified, then repaint its badge.
let liveBadgeFor = ""
let liveBadgeAt = 0
async function syncLiveBadge(account) {
  if (!account) return
  if (account === liveBadgeFor && (xprRegistryBadge(account) || Date.now() - liveBadgeAt < 30000)) return
  liveBadgeFor = account
  liveBadgeAt = Date.now()
  if (xprRegistryBadge(account)) return
  const result = await fetchWalletVerification("@" + account)
  if (result?.verified && activeAccount() === account) {
    if (state.data && state.data.account === account) state.data.registryBadge = xprRegistryBadge(account)
    render()
  }
}

async function refresh() {
  const account = activeAccount()
  syncLiveBadge(account)
  const seq = ++state.seq
  if (!account) {
    state.data = null
    state.loading = false
    render()
    return
  }
  state.loading = true
  state.loadError = ""
  render()
  try {
    const data = await loadXprWallet(account)
    if (seq !== state.seq) return
    state.data = data
    if (data && !data.registry) {
      // Registry may still be loading or failed once; retry and repaint logos when it arrives.
      loadTokenRegistry().then((registry) => {
        if (state.data === data && registry) { data.registry = registry; render() }
      }).catch(() => {})
    }
  } catch (error) {
    if (seq !== state.seq) return
    state.data = null
    state.loadError = "XPR Network did not answer (" + (error?.message || "network error") + "). Try Refresh in a moment."
  }
  state.loading = false
  render()
}

function setUrl(account) {
  try {
    const url = new URL(location.href)
    url.searchParams.set("chain", "xpr")
    url.searchParams.delete("address")
    if (account) url.searchParams.set("account", account)
    else url.searchParams.delete("account")
    history.replaceState(null, "", url.pathname + url.search + url.hash)
  } catch {}
}

function submitView() {
  const parsed = parseXprAccountInput(accountInput.value)
  if (!parsed.ok) {
    state.viewError = parsed.error
    if (parsed.rejectedSecret) accountInput.value = ""
    render()
    document.getElementById("xpr-view-account")?.focus()
    return
  }
  state.viewError = ""
  state.view = parsed.account
  accountInput.value = "@" + parsed.account
  state.data = null
  setUrl(parsed.account)
  refresh()
}

function showConnected() {
  state.view = ""
  state.viewError = ""
  state.data = null
  setUrl("")
  refresh()
}

async function connect() {
  state.connecting = true
  state.connectError = ""
  render()
  try {
    const session = await connectWebAuth("mainnet")
    if (session?.account) {
      state.connected = session.account
      state.connectedPermission = session.permission || ""
      saveWebAuthAccount(session.account)
      state.view = ""
      setUrl("")
    }
  } catch (error) {
    state.connectError = error?.message || "WebAuth did not connect."
  }
  state.connecting = false
  state.checked = true
  state.data = null
  refresh()
}

async function disconnect() {
  await disconnectWebAuth().catch(() => {})
  state.connected = ""
  state.connectedPermission = ""
  saveWebAuthAccount("")
  state.data = null
  refresh()
}

function start() {
  started = true
  const params = new URLSearchParams(location.search)
  const initial = params.get("account")
  if (initial) {
    const parsed = parseXprAccountInput(initial)
    if (parsed.ok) {
      state.view = parsed.account
      accountInput.value = "@" + parsed.account
    } else {
      state.viewError = parsed.error
    }
  }
  const saved = loadWebAuthAccount()
  if (saved) state.connected = saved
  render()
  if (state.view || state.connected) refresh()
  // Restore a live WebAuth session if the SDK still has one; never block the page on it.
  let settled = false
  const timer = setTimeout(() => { if (!settled) { state.checked = true; render() } }, 5000)
  restoreWebAuth("mainnet").then((session) => {
    settled = true
    clearTimeout(timer)
    state.checked = true
    if (session?.account) {
      const before = activeAccount()
      state.connected = session.account
      state.connectedPermission = session.permission || ""
      saveWebAuthAccount(session.account)
      if (activeAccount() !== before) { state.data = null; refresh(); return }
    }
    render()
  }).catch(() => {
    settled = true
    clearTimeout(timer)
    state.checked = true
    render()
  })
}

/** Show XPR mode. options.main is the page <main>; options.switcher returns the chain switcher node. */
export function showXprWallet(options) {
  main = options.main
  switcher = options.switcher || (() => null)
  active = true
  if (!started) start()
  else render()
}

export function hideXprWallet() {
  active = false
}
