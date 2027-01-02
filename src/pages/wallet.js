import "../styles/card-waitlist.css"
import { cardCallout } from "../ui/card-callout.js"
import { siteConfig } from "../../site.config.js"
import { cardBackgroundCss, cardArtworkName } from "../lib/card-background.js"
import { shimmerLogo, cardShimmer } from "../ui/token-shimmer.js"
import { copyText, el, field, fill, statusBox } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { startBanner } from "../ui/start-banner.js"
import { connectProvider, disconnectProvider, readSession } from "../lib/sign.js"
import { xamanKeyReady } from "../lib/xaman.js"
import { getClient } from "../lib/ledger.js"
import { xrplRequest } from "../lib/swap-net.js"
import { getNetworkId, loadWallet } from "../lib/storage.js"
import { NETWORKS } from "../lib/network.js"
import {
  USD_REFERENCE_POOLS, accountBadges, currencyLabel, ecosystemToken, escrowSummary, explorerAccountUrl, explorerTxUrl,
  formatNumber, isLpLine, lpPosition, lpPositionLines, offerSummary, parseViewAddress, reserveBreakdown,
  reservesFromServerInfo, shortAddress, summarizeTransaction, tokenLines, tokenXrpPriceFromAmm, xrpUsdFromStablePool,
  formatShare, ammToggleLabel, groupPositionsByToken, tokenKey,
} from "../lib/wallet-dashboard.js"
import {
  cachedRemoteLogo, cssLogoUrl, fetchRemoteLogo, knownLogo, logoKey, monogramText,
} from "../lib/wallet-logos.js"
import {
  cachedTokenMeta, fetchTokenMeta, knownTokenLinks, linksFromXrplMeta, mergeTokenLinks, verifiedBadge, wstarTokenBadge,
} from "../lib/wallet-links.js"
import { checkWalletVerification, fetchWalletVerification } from "../lib/kyc-gate.js"
import {
  TIMEFRAMES, WALLET_CHART_CACHE_MS, chartPctText, chartPriceText, chartUsdText, chartView, emptyChartMessage,
  loadWalletChart, walletChartSvg,
} from "../lib/wallet-chart.js"
import { chainFromSearch } from "../lib/wallet-xpr.js"
import { createTrustlineController } from "../ui/trustline-ui.js"
import { isIssuedXrplToken, trustLimitFor, trustlineKey } from "../lib/trustline.js"
import { isTrustPage, listedTrustTokens, parseTrustlineLink, trustlinePath } from "../lib/trustline-link.js"
import { SWAP_TOKENS, WSTAR } from "../../content/swap.js"
import { mergeTokenPools, poolManagerUrl, poolQueryKey, publicPoolEntry, tokenPoolQueries } from "../lib/wallet-amm.js"

const dedicatedTrustPage = isTrustPage(location.pathname)
const LINKED_XRPL_TOKENS = listedTrustTokens(SWAP_TOKENS, [WSTAR])

function currentTrustLink() {
  return parseTrustlineLink(location.search, location.pathname, LINKED_XRPL_TOKENS)
}

const main = mountPage("wallet")

// ---- XRPL | XPR Network switcher -----------------------------------------------------------------
let chain = currentTrustLink() ? "xrpl" : chainFromSearch(location.search)
let xprModule = null
let xprLoading = null

function chainSwitcher() {
  const tab = (id, label, sub) => el("button", {
    type: "button",
    class: "wallet-chain-tab" + (chain === id ? " active" : ""),
    role: "tab",
    id: "wallet-chain-" + id,
    ariaSelected: chain === id ? "true" : "false",
    "data-chain": id,
    onClick: () => switchChain(id),
  }, [el("span", { class: "wallet-chain-label" }, label), el("span", { class: "wallet-chain-sub" }, sub)])
  return el("div", { class: "wallet-chain-switch", role: "tablist", ariaLabel: "Wallet network" }, [
    tab("xrpl", "XRPL", "XRP Ledger"),
    tab("xpr", "XPR Network", "Metal X · WebAuth"),
  ])
}

function setChainUrl(next) {
  try {
    const url = new URL(location.href)
    if (next === "xpr") {
      url.searchParams.set("chain", "xpr")
      url.searchParams.delete("address")
      const account = xprModule?.xprActiveAccount?.()
      if (account) url.searchParams.set("account", account)
    } else {
      url.searchParams.delete("chain")
      url.searchParams.delete("account")
      if (state.viewAddress) url.searchParams.set("address", state.viewAddress)
    }
    history.replaceState(null, "", url.pathname + url.search + url.hash)
  } catch {}
}

function switchChain(next) {
  if (next === chain) return
  chain = next
  setChainUrl(next)
  if (next === "xpr") showXpr()
  else {
    xprModule?.hideXprWallet?.()
    render()
  }
}

function showXpr() {
  if (xprModule) {
    xprModule.showXprWallet({ main, switcher: chainSwitcher })
    return
  }
  fill(main, [startBanner(), chainSwitcher(), el("section", { class: "card" }, [statusBox("wait", "Loading XPR Network wallet…", "")])])
  if (!xprLoading) xprLoading = import("./wallet-xpr.js")
  xprLoading.then((mod) => {
    xprModule = mod
    if (chain === "xpr") mod.showXprWallet({ main, switcher: chainSwitcher })
  }).catch(() => {
    xprLoading = null
    if (chain === "xpr") fill(main, [startBanner(), chainSwitcher(), el("section", { class: "card" }, [statusBox("bad", "Could not load the XPR Network wallet", "Refresh the page to try again.")])])
  })
}
setPageMeta({
  title: "West Star Wallet · " + siteConfig.siteName,
  description: "Your read-only West Star Wallet: XRP and reserves, tokens, AMM liquidity, escrows, offers, and recent activity, live from the XRP Ledger.",
})

const PROVIDER_LABELS = { xaman: "Xaman", gemwallet: "GemWallet", crossmark: "Crossmark" }

const state = {
  session: null,
  sessionChecked: false,
  viewAddress: "",
  viewError: "",
  data: null,
  loading: false,
  loadError: "",
  seq: 0,
  connectError: "",
  connecting: false,
}
let showAllIssued = false
// Token keys whose AMM pool panel is expanded.
const expandedPools = new Set()
// Card keys whose price chart panel is expanded, and the timeframe picked on each card.
const expandedCharts = new Set()
const chartTimeframes = new Map()
// key -> { status: "loading" | "ready" | "error", data, error, at, networkId }
const chartStates = new Map()
let chartGradientSeq = 0

const addressInput = el("input", {
  id: "wallet-view-address", type: "text", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
  placeholder: "r...", inputmode: "text",
})

function activeAddress() {
  return state.viewAddress || state.session?.account || ""
}

// ---- ledger reads ------------------------------------------------------------------------------
async function request(client, command, params) {
  const response = await client.request({ command, ...params })
  return response.result
}

async function requestAll(client, command, params, key) {
  const out = []
  let marker
  for (let page = 0; page < 20; page += 1) {
    const result = await request(client, command, { ...params, ...(marker ? { marker } : {}) })
    out.push(...(result[key] || []))
    marker = result.marker
    if (!marker) break
  }
  return out
}

async function safe(promise) {
  try {
    return await promise
  } catch (error) {
    return { __error: error?.data?.error || error?.message || "failed" }
  }
}

// account_lines lists the counterparty. A negative balance means this account is the token issuer.
function issuerOfLine(line, address) {
  return Number(line.balance) < 0 ? address : line.account
}
// Price lookups use the same issuer rule as the holdings list.
function issuerForPrice(line, address, issuedCurrencies) {
  if (Number(line.balance) < 0) return address
  if (Number(line.balance) === 0 && issuedCurrencies.has(String(line.currency).toUpperCase())) return address
  return line.account
}

async function loadAccount(address, networkId) {
  const client = await getClient(networkId)
  const base = { account: address, ledger_index: "validated" }
  const info = await safe(request(client, "account_info", base))
  if (info.__error) {
    if (info.__error === "actNotFound") return { address, networkId, notFound: true }
    throw new Error("The XRP Ledger did not answer (" + info.__error + "). Try Refresh in a moment.")
  }
  const [serverInfo, lines, objects, txResult] = await Promise.all([
    safe(request(client, "server_info", {})),
    safe(requestAll(client, "account_lines", { ...base, limit: 400 }, "lines")),
    safe(requestAll(client, "account_objects", { ...base, limit: 400 }, "account_objects")),
    safe(request(client, "account_tx", { account: address, limit: 15, ledger_index_min: -1, ledger_index_max: -1, api_version: 2 })),
  ])

  const reserves = reservesFromServerInfo(serverInfo.__error ? null : serverInfo)
  const breakdown = reserveBreakdown(info.account_data.Balance, info.account_data.OwnerCount, reserves)
  const allLines = Array.isArray(lines) ? lines : []
  const allObjects = Array.isArray(objects) ? objects : []

  // AMM liquidity positions
  const lpLines = lpPositionLines(allLines)
  const positions = await Promise.all(lpLines.map(async (line) => {
    const amm = await safe(request(client, "amm_info", { amm_account: line.account, ledger_index: "validated" }))
    return { line, position: amm.__error ? null : lpPosition(line, amm) }
  }))

  // Token holdings and live XRP price from each token/XRP AMM pool
  // When this account issued a token, its trust line balance is negative (or zero) and line.account is the holder.
  // If any line of a currency is negative, this account issues that currency, so its zero-balance lines are holders too.
  const issuedCurrencies = new Set(tokenLines(allLines).filter((line) => Number(line.balance) < 0).map((line) => String(line.currency).toUpperCase()))
  const issuedHere = (line) => Number(line.balance) < 0 || (Number(line.balance) === 0 && issuedCurrencies.has(String(line.currency).toUpperCase()))
  const tokens = tokenLines(allLines).map((line) => ({ ...line, issuerAddress: issuedHere(line) ? address : line.account, issuedByThisAccount: issuedHere(line) }))
  tokens.sort((a, b) => Number(a.issuedByThisAccount) - Number(b.issuedByThisAccount) || Math.abs(Number(b.balance)) - Math.abs(Number(a.balance)))
  const priced = await Promise.all(tokens.map(async (line) => {
    const amm = await safe(request(client, "amm_info", {
      asset: { currency: "XRP" },
      asset2: { currency: line.currency, issuer: issuerForPrice(line, address, issuedCurrencies) },
      ledger_index: "validated",
    }))
    const price = amm.__error ? null : tokenXrpPriceFromAmm(amm, line.currency, issuerForPrice(line, address, issuedCurrencies))
    return { line, price, amm: amm.__error ? null : amm, ammError: amm.__error || "" }
  }))

  // Live XRP/USD from a stablecoin/XRP AMM pool (Mainnet only)
  let usd = null
  if (networkId === "mainnet") {
    for (const ref of USD_REFERENCE_POOLS) {
      const amm = await safe(request(client, "amm_info", {
        asset: { currency: "XRP" },
        asset2: { currency: ref.currency, issuer: ref.issuer },
        ledger_index: "validated",
      }))
      const rate = amm.__error ? null : xrpUsdFromStablePool(amm)
      if (rate) {
        usd = { rate, symbol: ref.symbol }
        break
      }
    }
  }

  const now = Date.now() / 1000
  const escrows = allObjects.filter((o) => o.LedgerEntryType === "Escrow").map((o) => escrowSummary(o, address, now)).filter(Boolean)
  escrows.sort((a, b) => (a.finishAfter ?? Infinity) - (b.finishAfter ?? Infinity))
  const offers = allObjects.filter((o) => o.LedgerEntryType === "Offer").map((o) => offerSummary(o, address)).filter(Boolean)
  const txs = txResult.__error ? null : (txResult.transactions || []).map((entry) => summarizeTransaction(entry, address))

  return {
    address,
    networkId,
    info,
    breakdown,
    linesError: Array.isArray(lines) ? "" : lines.__error,
    objectsError: Array.isArray(objects) ? "" : objects.__error,
    tokens: priced,
    lpLineCount: (allLines.filter(isLpLine)).length,
    positions,
    usd,
    escrows,
    offers,
    txs,
    loadedAt: new Date(),
  }
}


// ---- token logos -------------------------------------------------------------------------------
// Logos that failed to load as images fall back to the monogram and the plain card background.
const brokenLogos = new Set()

function logoFor(currency, issuer, native = false) {
  const local = knownLogo(currency, issuer, native)
  const url = local || cachedRemoteLogo(currency, issuer) || ""
  if (!url || brokenLogos.has(url)) return ""
  // Make site logos absolute from the page URL, so CSS backgrounds (resolved against the stylesheet
  // folder) and <img> tags both load the same file.
  try {
    return new URL(url, location.href).toString()
  } catch {
    return url
  }
}

function assetLogo(asset) {
  if (!asset) return ""
  return asset.native ? logoFor("XRP", "", true) : logoFor(asset.currency, asset.issuer)
}

function markBroken(url) {
  if (!url || brokenLogos.has(url)) return
  brokenLogos.add(url)
  render()
}

// Small round logo beside the ticker, or a circular monogram when there is no logo.
function logoBadge(url, symbol, extraClass = "") {
  const mono = () => shimmerLogo(el("span", { class: "wallet-token-mono " + extraClass, ariaHidden: true }, monogramText(symbol)), symbol)
  if (!url) return mono()
  const img = el("img", { class: "wallet-token-logo " + extraClass, src: url, alt: "", decoding: "async", loading: "lazy", draggable: "false" })
  img.addEventListener("error", () => markBroken(url))
  return shimmerLogo(img, symbol)
}


// ---- verified badges and token links -------------------------------------------------------------
// Green checkmark badge from the Gates of Lera verified-wallets registry (content/kyc.js).
function verifiedBadgeEl(address, short = false, currency = "") {
  const isWstar = short && address === WSTAR.issuer && String(currency || "").toUpperCase() === WSTAR.currency
  const wstar = isWstar ? wstarTokenBadge(address) : null
  const badge = wstar || verifiedBadge(address)
  if (wstar) {
    return el("span", {
      class: "wallet-badge verified",
      title: wstar.note,
      "data-verified": wstar.status,
      "data-creator-badge": address,
      "data-creator-currency": currency,
      "data-short": "true",
    }, wstar.short)
  }
  if (!badge) {
    if (short && SWAP_TOKENS.some((token) => token.creatorWallet && token.issuer === address)) {
      return el("span", { hidden: true, style: "display:none", "data-creator-badge": address, "data-short": short ? "true" : "false" })
    }
    return null
  }
  return el("span", { class: "wallet-badge verified" + (badge.tone === "blue" ? " blue" : ""), title: badge.note, "data-verified": badge.status }, short ? badge.short : badge.label)
}

function linksFor(currency, issuer, native = false) {
  const remote = native ? [] : linksFromXrplMeta(cachedTokenMeta(currency, issuer))
  return mergeTokenLinks(knownTokenLinks(currency, issuer, native), remote)
}

function tokenLinkPills(links) {
  if (!links.length) return null
  return el("div", { class: "wallet-links-row", ariaLabel: "Token links" }, links.map((link) =>
    el("a", { class: "wallet-link-pill", href: link.url, target: "_blank", rel: "noopener noreferrer", title: link.url }, link.label + " ↗")))
}

// Look up logos for tokens that are not shipped with the site, then repaint once.
async function resolveRemoteLogos(data) {
  if (!data || data.notFound) return
  const wanted = new Map()
  for (const { line } of data.tokens || []) {
    if (!knownLogo(line.currency, line.issuerAddress) && cachedRemoteLogo(line.currency, line.issuerAddress) === undefined) {
      wanted.set(logoKey(line.currency, line.issuerAddress), [line.currency, line.issuerAddress])
    }
  }
  for (const { position } of data.positions || []) {
    for (const asset of [position?.a, position?.b]) {
      if (!asset || asset.native) continue
      if (!knownLogo(asset.currency, asset.issuer) && cachedRemoteLogo(asset.currency, asset.issuer) === undefined) {
        wanted.set(logoKey(asset.currency, asset.issuer), [asset.currency, asset.issuer])
      }
    }
  }
  const metaWanted = new Map()
  const considerMeta = (currency, issuer) => {
    if (!currency || !issuer || currency === "XRP") return
    if (cachedTokenMeta(currency, issuer) === undefined) metaWanted.set(logoKey(currency, issuer), [currency, issuer])
  }
  for (const { line } of data.tokens || []) considerMeta(line.currency, line.issuerAddress)
  for (const { position } of data.positions || []) {
    for (const asset of [position?.a, position?.b]) if (asset && !asset.native) considerMeta(asset.currency, asset.issuer)
  }
  if (!wanted.size && !metaWanted.size) return
  await Promise.all([
    ...[...wanted.values()].slice(0, 40).map(([currency, issuer]) => fetchRemoteLogo(currency, issuer)),
    ...[...metaWanted.values()].slice(0, 40).map(([currency, issuer]) => fetchTokenMeta(currency, issuer)),
  ])
  if (state.data === data) render()
}


// Raster logos smaller than this (in pixels) look blocky when stretched across a card background.
const LOW_RES_PX = 200
const logoSizes = new Map()
function checkLogoSize(url) {
  if (cardArtworkName(url)) return
  if (!url || logoSizes.has(url) || /\.svg(\?|$)/i.test(url)) return
  logoSizes.set(url, null)
  const probe = new Image()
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

// Background layers for a token card: the logo artwork, plus a soft blurred copy underneath when the
// logo is a small raster, and the dark readability scrim on top.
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

// ---- rendering helpers -------------------------------------------------------------------------
function copyButton(text, label = "Copy") {
  return el("button", { type: "button", class: "btn ghost wallet-mini", ariaLabel: label + " " + text, onClick: (event) => copyText(text, event.currentTarget) }, label)
}

function extLink(href, label, cls = "text-link") {
  return el("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, label)
}

function usdText(xrpValue, usd) {
  if (!usd || !Number.isFinite(xrpValue)) return ""
  return "≈ $" + (xrpValue * usd.rate).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function sectionHead(title, links = []) {
  return el("div", { class: "wallet-section-head" }, [
    el("h2", {}, title),
    links.length ? el("div", { class: "wallet-links" }, links) : null,
  ])
}

// ---- sections ----------------------------------------------------------------------------------
function renderConnectCard() {
  const network = NETWORKS[getNetworkId()]
  const session = state.session
  const mismatch = session?.networkId && session.networkId !== network.id
  const actions = []
  if (session) {
    actions.push(el("button", { type: "button", class: "btn ghost", onClick: disconnect }, "Disconnect on this site"))
    if (state.viewAddress && state.viewAddress !== session.account) {
      actions.push(el("button", { type: "button", class: "btn primary", onClick: () => showConnected() }, "Back to my connected wallet"))
    }
  } else {
    actions.push(el("button", {
      type: "button", class: "btn primary", disabled: !xamanKeyReady() || state.connecting,
      onClick: () => connect("xaman"),
    }, state.connecting ? "Waiting for Xaman…" : "Connect Xaman"))
    actions.push(el("button", { type: "button", class: "btn ghost", disabled: state.connecting, onClick: () => connect("gemwallet") }, "GemWallet"))
    actions.push(el("button", { type: "button", class: "btn ghost", disabled: state.connecting, onClick: () => connect("crossmark") }, "Crossmark"))
  }

  const viewButton = el("button", { type: "button", class: "btn primary", onClick: submitView }, "View address")
  const clearButton = state.viewAddress
    ? el("button", { type: "button", class: "btn ghost", onClick: () => { addressInput.value = ""; showConnected() } }, "Clear lookup")
    : null

  return el("section", { class: "card wallet-connect", id: "wallet-connect" }, [
    el("h2", {}, "Your wallet"),
    !state.sessionChecked
      ? statusBox("wait", "Checking for a connected wallet…", "")
      : session
        ? statusBox("ok", "Connected with " + (PROVIDER_LABELS[session.provider] || "your wallet"), session.account)
        : statusBox("wait", "Not connected", "Connect Xaman to load your wallet automatically, or look up any public address below."),
    mismatch ? statusBox("bad", "Different network", "Your wallet says " + session.networkId + ". The toggle above is " + network.label + ".") : null,
    state.connectError ? statusBox("bad", "Could not connect", state.connectError) : null,
    el("div", { class: "actions wallet-actions" }, actions),
    el("form", { class: "wallet-view-form", onSubmit: (event) => { event.preventDefault(); submitView() } }, [
      field("View any address (read-only)", addressInput, "Paste any public r-address, like an issuer or distribution wallet. No sign-in needed. Never paste a secret seed or secret numbers."),
      state.viewError ? el("p", { class: "form-error", role: "alert" }, state.viewError) : null,
      el("div", { class: "actions wallet-actions" }, [viewButton, clearButton]),
    ]),
  ])
}

function renderOverview(data) {
  const networkId = data.networkId
  const b = data.breakdown
  const accountData = data.info.account_data
  const badges = accountBadges(accountData, data.info.account_flags)
  const viewing = state.viewAddress && state.viewAddress === data.address
  const connected = state.session?.account === data.address
  const label = connected && !viewing ? "Your connected wallet" : viewing ? "Viewing address (read-only)" : "Account"
  return el("section", { class: "card", id: "wallet-overview" }, [
    sectionHead("Account Overview"),
    el("p", { class: "kicker" }, label + " · " + NETWORKS[networkId].label),
    el("p", { class: "wallet-address mono", id: "wallet-address" }, data.address),
    verifiedBadgeEl(data.address) ? el("p", { class: "wallet-verified-line", id: "wallet-verified" }, verifiedBadgeEl(data.address)) : null,
    el("div", { class: "actions wallet-actions" }, [
      copyButton(data.address, "Copy address"),
      el("button", { type: "button", class: "btn ghost", onClick: () => refresh() }, "Refresh"),
      extLink(explorerAccountUrl(data.address, networkId), "View on XRPL explorer ↗", "btn ghost"),
    ]),
    el("dl", { class: "wallet-stats", id: "wallet-xrp-stats" }, [
      el("dt", {}, "XRP balance"), el("dd", {}, formatNumber(b.totalXrp) + " XRP"),
      el("dt", {}, "Owned objects"), el("dd", {}, String(b.ownerCount)),
    ]),
    el("p", { class: "hint" }, ["Spendable XRP, locked reserve, and USD value are in the ", el("a", { href: "#wallet-tokens" }, "XRP card under Token Holdings"), "."]),
    el("h3", {}, "Account status"),
    badges.length
      ? el("ul", { class: "wallet-badges", id: "wallet-badges" }, badges.map((badge) => el("li", { class: "wallet-badge " + badge.tone, title: badge.note }, badge.label)))
      : el("p", { class: "hint", id: "wallet-badges" }, "No special account flags are set."),
    badges.length ? el("ul", { class: "plain hint wallet-badge-notes" }, badges.map((badge) => el("li", {}, [el("strong", {}, badge.label + ": "), badge.note]))) : null,
    accountData.Domain ? el("p", { class: "hint" }, "Domain on the ledger: " + decodeDomain(accountData.Domain)) : null,
    el("p", { class: "hint" }, "Updated " + data.loadedAt.toLocaleTimeString("en-US") + " from validated ledger " + (data.info.ledger_index ?? "") + "."),
  ])
}

function decodeDomain(hex) {
  try {
    const bytes = String(hex).match(/.{1,2}/g) || []
    return new TextDecoder().decode(new Uint8Array(bytes.map((byte) => parseInt(byte, 16))))
  } catch {
    return hex
  }
}


// Dedicated XRP card at the top of Token Holdings.
function xrpCard(data) {
  const b = data.breakdown
  const logo = logoFor("XRP", "", true)
  const bg = cardBackgroundCss(logo)
  return el("article", {
    class: "wallet-row token-card xrp-card" + (bg ? " has-logo-bg" : ""),
    id: "wallet-xrp-card",
    "data-token": "XRP",
    "data-logo": logo || "none",
    "data-logo-bg": bg ? "true" : "false",
    style: bg ? "--token-logo: " + bg : null,
  }, [
    ...cardBackground(logo, bg),
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, "XRP"),
      el("strong", { class: "wallet-symbol" }, "XRP"),
      el("span", { class: "wallet-badge info" }, "Native XRPL asset"),
    ]),
    tokenLinkPills(linksFor("XRP", "", true)),
    el("p", { class: "wallet-balance" }, formatNumber(b.totalXrp) + " XRP"),
    el("dl", { class: "wallet-stats small" }, [
      el("dt", {}, "Total XRP"), el("dd", {}, formatNumber(b.totalXrp) + " XRP"),
      el("dt", {}, "Spendable XRP"), el("dd", {}, formatNumber(b.spendableXrp) + " XRP"),
      el("dt", {}, "Locked reserve"), el("dd", {}, formatNumber(b.lockedXrp) + " XRP"),
      el("dt", {}, "Est. value (USD)"), el("dd", {}, data.usd ? usdText(b.totalXrp, data.usd) : "—"),
    ]),
    el("p", { class: "hint" }, "Locked reserve = base reserve " + formatNumber(b.baseXrp) + " XRP + " + formatNumber(b.ownerXrp) +
      " XRP × " + b.ownerCount + " owned object" + (b.ownerCount === 1 ? "" : "s") + ". Spendable XRP is the total minus that reserve."),
    data.usd ? el("p", { class: "hint" }, "USD estimate uses the live " + data.usd.symbol + "/XRP AMM rate (1 XRP ≈ $" + data.usd.rate.toFixed(4) + ").") : null,
    el("div", { class: "actions wallet-actions" }, [
      el("a", { class: "btn ghost", href: "./swap.html" }, "Swap"),
      chartToggle("XRP", "XRP"),
    ]),
    chartPanel("XRP", "XRP", { currency: "XRP", native: true }),
  ])
}

// ---- Set Trustline -----------------------------------------------------------------------------
// Signs a holder TrustSet in the connected wallet (Xaman, GemWallet or Crossmark). No KYC gate:
// a trust line only lets a wallet receive a token.
const trustlines = createTrustlineController({
  getSession: () => state.session,
  connect: (provider) => connect(provider),
  providers: ["xaman", "gemwallet", "crossmark"],
  networkId: () => getNetworkId(),
  readLines: async (account) => {
    const client = await getClient(getNetworkId())
    const all = []
    let marker
    for (let page = 0; page < 20; page += 1) {
      const response = await client.request({ command: "account_lines", account, ledger_index: "validated", limit: 400, ...(marker ? { marker } : {}) })
      all.push(...(response.result?.lines || []))
      marker = response.result?.marker
      if (!marker) break
    }
    return all
  },
  onSuccess: () => refresh(),
  rerender: () => render(),
})

// ---- Public AMM pools --------------------------------------------------------------------------
// The AMM option used to appear only for pools in which the viewed account owned LP tokens.
// Every token card now also shows the token's live public pools.
const publicPoolCache = new Map()
let publicPoolTimer = null

function ensurePublicPool(networkId, query) {
  const key = poolQueryKey(networkId, query)
  if (publicPoolCache.has(key)) return publicPoolCache.get(key)
  const entry = { status: "loading", result: null, at: Date.now() }
  publicPoolCache.set(key, entry)
  const params = { ...query, ledger_index: "validated" }
  const load = networkId === "mainnet"
    ? xrplRequest("amm_info", params)
    : getClient(networkId).then((client) => request(client, "amm_info", params))
  load.then((result) => {
    if (result?.error && result.error !== "actNotFound") throw new Error(result.error)
    entry.status = "ready"
    entry.result = result?.error ? null : result
  }).catch(() => {
    entry.status = "error"
  }).finally(() => {
    if (entry.status === "ready" && entry.result && !publicPoolTimer) {
      publicPoolTimer = setTimeout(() => {
        publicPoolTimer = null
        if (chain !== "xpr") render()
      }, 80)
    }
  })
  return entry
}

function cardPools(owned, currency, issuer, data) {
  const token = { currency, issuer }
  const networkId = data?.networkId || getNetworkId()
  const found = []
  for (const query of tokenPoolQueries(token)) {
    const entry = ensurePublicPool(networkId, query)
    if (entry.status === "ready" && entry.result) {
      const pool = publicPoolEntry(entry.result, token)
      if (pool) found.push(pool)
    }
  }
  return mergeTokenPools(owned || [], found, data?.positions || [])
}

// XRPL issued tokens listed on West Star Launch, so anyone can set a trust line before holding them.
const LISTED_XRPL_TOKENS = [...SWAP_TOKENS, { ...WSTAR, id: "wstar" }].filter((token) => isIssuedXrplToken(token))

function listedTokenCard(token) {
  const data = state.data && !state.data.notFound ? state.data : null
  const key = tokenKey(token.currency, token.issuer)
  const owned = data ? groupPositionsByToken(data.positions).byToken.get(key) || [] : []
  const pools = cardPools(owned, token.currency, token.issuer, data)
  const logo = logoFor(token.currency, token.issuer)
  const bg = cardBackgroundCss(logo)
  return el("article", {
    class: "wallet-row token-card listed-token" + (bg ? " has-logo-bg" : ""),
    "data-token": token.symbol,
    "data-listed-token": "true",
    style: bg ? "--token-logo: " + bg : null,
  }, [
    ...cardBackground(logo, bg),
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, token.symbol),
      el("strong", { class: "wallet-symbol" }, token.symbol),
      ecosystemToken(token.currency, token.issuer) ? el("span", { class: "wallet-badge eco" }, "West Star Launch ecosystem") : null,
      verifiedBadgeEl(token.issuer, true, token.currency),
    ]),
    token.name ? el("p", { class: "hint" }, token.name) : null,
    el("p", { class: "wallet-issuer" }, ["Issuer ", el("span", { class: "mono" }, shortAddress(token.issuer)), " ", copyButton(token.issuer, "Copy")]),
    tokenActions(pools, key, token.symbol, chartTargetFor(token.currency, token.issuer)),
    trustlines.control({ currency: token.currency, issuer: token.issuer, symbol: token.symbol }),
    ammPanel(pools, key),
    chartPanel(tokenKey(token.currency, token.issuer), token.symbol, chartTargetFor(token.currency, token.issuer)),
  ])
}

function renderListedTokens(data) {
  const shown = new Set()
  if (data?.tokens) {
    for (const { line } of data.tokens) if (!line.issuedByThisAccount) shown.add(trustlineKey(line.currency, line.issuerAddress))
    for (const [key, pools] of groupPositionsByToken(data.positions).byToken) {
      if (data.tokens.some(({ line }) => tokenKey(line.currency, line.issuerAddress) === key)) continue
      for (const { position } of pools) {
        for (const side of [position?.a, position?.b]) {
          if (side && !side.native && tokenKey(side.currency, side.issuer) === key) shown.add(trustlineKey(side.currency, side.issuer))
        }
      }
    }
  }
  const list = LISTED_XRPL_TOKENS.filter((token) => !shown.has(trustlineKey(token.currency, token.issuer)))
  if (!list.length) return null
  return el("section", { class: "card", id: "wallet-trustlines" }, [
    el("h2", {}, "XRPL tokens: set a trust line"),
    el("p", { class: "hint" }, "A trust line lets your wallet hold a token. Tap Set Trustline on a token and approve it in your own wallet. Each trust line uses a small amount of XRP reserve."),
    ...list.map((token) => listedTokenCard(token)),
  ])
}

function renderTokens(data) {
  const rows = data.tokens
  const grouped = groupPositionsByToken(data.positions)
  const poolsFor = (currency, issuer) => grouped.byToken.get(tokenKey(currency, issuer)) || []
  const body = [xrpCard(data)]
  if (data.linesError) body.push(statusBox("bad", "Could not load trust lines", "The ledger did not answer. Tap Refresh."))
  else if (!rows.length) body.push(el("p", { class: "hint" }, "This account has no token trust lines."))
  const held = rows.filter(({ line }) => !line.issuedByThisAccount)
  const issued = rows.filter(({ line }) => line.issuedByThisAccount)
  if (!data.linesError && rows.length && !held.length) body.push(el("p", { class: "hint" }, "This account holds no tokens from other issuers."))
  for (const { line, price } of held) body.push(tokenRow(line, price, data, false, poolsFor(line.currency, line.issuerAddress)))
  // AMM positions whose token has no trust line on this account still get their own token card.
  const shownKeys = new Set(rows.map(({ line }) => tokenKey(line.currency, line.issuerAddress)))
  const poolOnly = [...grouped.byToken.entries()].filter(([key]) => !shownKeys.has(key))
  for (const [key, pools] of poolOnly) body.push(poolOnlyCard(key, pools, data))
  if (grouped.unplaced.length) {
    body.push(el("h3", {}, "Other AMM liquidity positions"))
    body.push(el("p", { class: "hint" }, "These pool details could not be matched to a token right now. Tap Refresh."))
    for (const entry of grouped.unplaced) body.push(poolEntry(entry))
  }
  if (issued.length) {
    body.push(el("h3", {}, "Issued by this account (" + issued.length + " holder trust line" + (issued.length === 1 ? "" : "s") + ")"))
    body.push(el("p", { class: "hint" }, "This account is the issuer of these tokens. Each line is one holder, and the amount is what that holder holds."))
    const shown = issued.slice(0, showAllIssued ? issued.length : 10)
    for (const { line, price } of shown) body.push(tokenRow(line, price, data, true))
    if (issued.length > 10) {
      body.push(el("div", { class: "actions wallet-actions" }, [
        el("button", { type: "button", class: "btn ghost", onClick: () => { showAllIssued = !showAllIssued; render() } }, showAllIssued ? "Show fewer" : "Show all " + issued.length + " holder lines"),
      ]))
    }
  }
  return el("section", { class: "card", id: "wallet-tokens" }, [
    sectionHead("Token Holdings", [el("a", { class: "text-link", href: "./swap.html" }, "West Star Swap →")]),
    el("p", { class: "hint" }, "XRP plus every token trust line on this account, live from the ledger. Values are spot estimates from live AMM pools and ignore trading fees and slippage."),
    ...body,
  ])
}

function tokenRow(line, price, data, issuedByThisAccount, pools = []) {
    pools = cardPools(pools, line.currency, line.issuerAddress, data)
    const balance = issuedByThisAccount ? Math.abs(Number(line.balance)) : Number(line.balance)
    const eco = ecosystemToken(line.currency, line.issuerAddress)
    const symbol = eco ? eco.symbol : currencyLabel(line.currency)
    const valueXrp = price && balance > 0 ? balance * price.priceXrp : null
    const logo = logoFor(line.currency, line.issuerAddress)
    const bg = cardBackgroundCss(logo)
    return el("article", {
      class: "wallet-row token-card" + (eco ? " ecosystem" : "") + (bg ? " has-logo-bg" : ""),
      "data-token": symbol,
      "data-logo": logo || "none",
      "data-logo-bg": bg ? "true" : "false",
      "data-logo-lowres": bg && isLowResLogo(logo) ? "true" : null,
      style: bg ? "--token-logo: " + bg : null,
    }, [
      ...cardBackground(logo, bg),
      el("div", { class: "wallet-row-top" }, [
        logoBadge(logo, symbol),
        el("strong", { class: "wallet-symbol" }, symbol),
        eco ? el("span", { class: "wallet-badge eco" }, "West Star Launch ecosystem") : null,
        verifiedBadgeEl(line.issuerAddress, true, line.currency),
      ]),
      tokenLinkPills(linksFor(line.currency, line.issuerAddress)),
      eco ? el("p", { class: "hint" }, eco.name) : null,
      el("p", { class: "wallet-balance" }, formatNumber(balance) + " " + symbol),
      issuedByThisAccount
        ? el("p", { class: "wallet-issuer" }, ["Holder ", el("span", { class: "mono" }, shortAddress(line.account)), " ", copyButton(line.account, "Copy")])
        : el("p", { class: "wallet-issuer" }, ["Issuer ", el("span", { class: "mono" }, shortAddress(line.issuerAddress)), " ", copyButton(line.issuerAddress, "Copy")]),
      el("dl", { class: "wallet-stats small" }, [
        el("dt", {}, "Est. value (XRP)"),
        el("dd", {}, valueXrp == null ? "—" : "≈ " + formatNumber(valueXrp) + " XRP"),
        el("dt", {}, "Est. value (USD)"),
        el("dd", {}, valueXrp != null && data.usd ? usdText(valueXrp, data.usd) : "—"),
      ]),
      price
        ? el("p", { class: "hint" }, "Live on-chain AMM estimate: 1 " + symbol + " ≈ " + formatNumber(price.priceXrp, 8) + " XRP in the " + symbol + "/XRP pool.")
        : el("p", { class: "hint" }, "No " + symbol + "/XRP AMM pool found, so there is no live price."),
      tokenActions(pools, tokenKey(line.currency, line.issuerAddress), symbol, chartTargetFor(line.currency, line.issuerAddress)),
      issuedByThisAccount ? null : trustlines.control({ currency: line.currency, issuer: line.issuerAddress, symbol }),
      ammPanel(pools, tokenKey(line.currency, line.issuerAddress)),
      chartPanel(tokenKey(line.currency, line.issuerAddress), symbol, chartTargetFor(line.currency, line.issuerAddress)),
    ])
}

// Swap button, a Chart toggle, plus an AMM Pools toggle when this token has a public pool or liquidity positions.
function tokenActions(pools, key, symbol = "", chartTarget = null) {
  const open = expandedPools.has(key)
  return el("div", { class: "actions wallet-actions" }, [
    el("a", { class: "btn ghost", href: "./swap.html" }, "Swap"),
    chartTarget ? chartToggle(key, symbol) : null,
    pools.length ? el("button", {
      type: "button",
      class: "btn ghost wallet-amm-toggle" + (open ? " open" : ""),
      ariaExpanded: open ? "true" : "false",
      onClick: () => {
        if (open) expandedPools.delete(key)
        else expandedPools.add(key)
        render()
      },
    }, [ammToggleLabel(pools.length) + " ", el("span", { class: "wallet-chevron", ariaHidden: true }, open ? "▴" : "▾")]) : null,
  ])
}

function ammPanel(pools, key) {
  if (!pools.length || !expandedPools.has(key)) return null
  return el("div", { class: "wallet-amm-panel", "data-amm-panel": key }, [
    el("h4", {}, pools.every((entry) => !entry.publicPool)
      ? (pools.length === 1 ? "Your AMM pool" : "Your AMM pools")
      : (pools.length === 1 ? "AMM pool" : "AMM pools")),
    ...pools.map((entry) => poolEntry(entry)),
  ])
}

function poolEntry({ line, position, publicPool = false }) {
  if (!position) {
    return el("div", { class: "wallet-pool" }, [
      el("strong", {}, "LP tokens in pool " + shortAddress(line.account)),
      el("p", {}, formatNumber(line.balance) + " LP tokens"),
      el("p", { class: "hint" }, "The pool details could not be loaded right now. Tap Refresh."),
    ])
  }
  const symA = position.a.native ? "XRP" : currencyLabel(position.a.currency)
  const symB = position.b.native ? "XRP" : currencyLabel(position.b.currency)
  const logoA = assetLogo(position.a)
  const logoB = assetLogo(position.b)
  return el("div", { class: "wallet-pool", "data-pool": position.poolAccount }, [
    el("div", { class: "wallet-row-top" }, [
      el("span", { class: "wallet-pair-logos", ariaHidden: true }, [
        logoBadge(logoA, symA, "pair"),
        logoBadge(logoB, symB, "pair overlap"),
      ]),
      el("strong", { class: "wallet-symbol" }, symA + " / " + symB + " pool"),
    ]),
    el("p", { class: "wallet-issuer" }, ["Pool ", el("span", { class: "mono" }, shortAddress(position.poolAccount)), " ", copyButton(position.poolAccount, "Copy")]),
    el("dl", { class: "wallet-stats small" }, [
      ...(publicPool ? [] : [
        el("dt", {}, "Your pool share"), el("dd", {}, formatShare(position.sharePercent)),
        el("dt", {}, "Your " + symA), el("dd", {}, formatNumber(position.amountA) + " " + symA),
        el("dt", {}, "Your " + symB), el("dd", {}, formatNumber(position.amountB) + " " + symB),
        el("dt", {}, "Your LP tokens"), el("dd", {}, formatNumber(position.lpBalance)),
      ]),
      el("dt", {}, "Pool " + symA), el("dd", {}, formatNumber(position.a.value) + " " + symA),
      el("dt", {}, "Pool " + symB), el("dd", {}, formatNumber(position.b.value) + " " + symB),
      el("dt", {}, "Trading fee"), el("dd", {}, position.feeText),
    ]),
    publicPool ? el("p", { class: "hint" }, state.data?.address
      ? "This account has not added liquidity to this pool."
      : "Connect a wallet to add liquidity to this pool.") : null,
    el("div", { class: "actions wallet-actions" }, [
      publicPool
        ? el("a", { class: "btn ghost", href: (state.data?.networkId || getNetworkId()) === "mainnet" ? poolManagerUrl(position) : "./liquidity.html" }, "Add Liquidity")
        : el("a", { class: "btn ghost", href: "./liquidity.html" }, "Manage Liquidity"),
    ]),
  ])
}


// A token card for a token the account only holds through AMM LP tokens (no direct trust line).
function poolOnlyCard(key, pools, data) {
  const target = null
  let asset = null
  for (const { position } of pools) {
    for (const side of [position?.a, position?.b]) {
      if (side && !side.native && tokenKey(side.currency, side.issuer) === key) asset = side
    }
  }
  const currency = asset?.currency || key.split(":")[0]
  const issuer = asset?.issuer || key.slice(key.indexOf(":") + 1)
  const eco = ecosystemToken(currency, issuer)
  const symbol = eco ? eco.symbol : currencyLabel(currency)
  const logo = logoFor(currency, issuer)
  const bg = cardBackgroundCss(logo)
  return el("article", {
    class: "wallet-row token-card" + (eco ? " ecosystem" : "") + (bg ? " has-logo-bg" : ""),
    "data-token": symbol,
    "data-pool-only": "true",
    "data-logo": logo || "none",
    "data-logo-bg": bg ? "true" : "false",
    style: bg ? "--token-logo: " + bg : null,
  }, [
    ...cardBackground(logo, bg),
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, symbol),
      el("strong", { class: "wallet-symbol" }, symbol),
      eco ? el("span", { class: "wallet-badge eco" }, "West Star Launch ecosystem") : null,
      verifiedBadgeEl(issuer, true, currency),
    ]),
    tokenLinkPills(linksFor(currency, issuer)),
    el("p", { class: "wallet-balance" }, "0 " + symbol),
    el("p", { class: "hint" }, "Held only through AMM liquidity pools (no direct " + symbol + " trust line balance)."),
    el("p", { class: "wallet-issuer" }, ["Issuer ", el("span", { class: "mono" }, shortAddress(issuer)), " ", copyButton(issuer, "Copy")]),
    tokenActions(cardPools(pools, currency, issuer, data), key, symbol, chartTargetFor(currency, issuer)),
    trustlines.control({ currency, issuer, symbol }),
    ammPanel(cardPools(pools, currency, issuer, data), key),
    chartPanel(key, symbol, chartTargetFor(currency, issuer)),
  ])
}

// ---- price charts (lazy: nothing is fetched until Chart is tapped) ---------------------------------
function chartTargetFor(currency, issuer) {
  return { currency, issuer, native: false }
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
    onClick: () => toggleChart(key, symbol),
  }, [chartIcon(), " Chart ", el("span", { class: "wallet-chevron", ariaHidden: true }, open ? "▴" : "▾")])
}

function toggleChart(key, symbol) {
  if (expandedCharts.has(key)) {
    expandedCharts.delete(key)
    render()
    return
  }
  expandedCharts.add(key)
  render()
  const card = document.querySelector('[data-chart-panel="' + CSS.escape(key) + '"]')
  card?.scrollIntoView({ block: "nearest", behavior: "smooth" })
}

async function ensureChart(key, symbol, target, force = false) {
  const networkId = state.data?.networkId || getNetworkId()
  const existing = chartStates.get(key)
  if (!force && existing && existing.networkId === networkId) {
    if (existing.status === "loading") return
    if (existing.status === "ready" && Date.now() - existing.at < WALLET_CHART_CACHE_MS) return
    if (existing.status === "error") return
  }
  const entry = { status: "loading", data: null, error: "", at: Date.now(), networkId }
  chartStates.set(key, entry)
  try {
    // Mainnet chart reads use the same multi-server request helper as the swap.html charts
    // (retries and falls back across public servers). Testnet uses the page's own connection.
    let ask
    if (networkId === "mainnet") {
      ask = async (command, params) => {
        const result = await xrplRequest(command, params, { timeoutMs: 20000 })
        if (result?.error) { const err = new Error(String(result.error)); err.data = { error: result.error }; throw err }
        return result
      }
    } else {
      const client = await getClient(networkId)
      ask = (command, params) => request(client, command, params)
    }
    const data = await loadWalletChart(ask, target, symbol)
    if (chartStates.get(key) !== entry) return
    entry.status = "ready"
    entry.data = data
    entry.at = Date.now()
  } catch (error) {
    if (chartStates.get(key) !== entry) return
    entry.status = "error"
    entry.error = "Could not read price history from the XRP Ledger just now."
  }
  if (expandedCharts.has(key)) render()
}

function chartPanel(key, symbol, target) {
  if (!expandedCharts.has(key)) return null
  const entry = chartStates.get(key)
  const networkId = state.data?.networkId || getNetworkId()
  // Errors wait for "Try again" so a failing server is not hammered on every re-render.
  const usable = entry && entry.networkId === networkId && (entry.status !== "ready" || Date.now() - entry.at < WALLET_CHART_CACHE_MS)
  if (!usable) {
    // Start the fetch after this render finishes; the panel shows a loading state meanwhile.
    setTimeout(() => ensureChart(key, symbol, target), 0)
  }
  const tf = chartTimeframes.get(key) || "1D"
  const nodes = [
    el("div", { class: "wallet-chart-head" }, [
      el("h4", {}, symbol + " price chart"),
      el("span", { class: "hint" }, entry?.data?.pairLabel || ""),
    ]),
  ]
  if (!usable || entry.status === "loading") {
    nodes.push(el("p", { class: "hint", role: "status" }, "Reading price history from XRPL Mainnet…"), el("div", { class: "wallet-chart-skeleton", ariaHidden: true }))
  } else if (entry.status === "error") {
    nodes.push(el("div", { class: "status bad" }, [
      el("p", {}, entry.error),
      el("button", { type: "button", class: "btn ghost small", onClick: () => { chartStates.delete(key); ensureChart(key, symbol, target, true); render() } }, "Try again"),
    ]))
  } else {
    const data = entry.data
    const view = chartView(data, tf)
    if (view.kind !== "ready" && view.kind !== "nowindow") {
      nodes.push(el("p", { class: "hint wallet-chart-empty", "data-chart-empty": view.kind }, emptyChartMessage(view.kind, symbol, data.pairLabel)))
      if (view.kind === "nohistory") nodes.push(el("p", { class: "hint" }, "The chart appears once this pool has validated trades on the ledger."))
    } else {
      const usd = chartUsdText(view.current, data.quoteSymbol, data.usdPerXrp)
      nodes.push(el("div", { class: "chart-price-row" }, [
        el("div", {}, [
          el("div", { class: "chart-price" }, [chartPriceText(view.current), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)]),
          usd ? el("span", { class: "hint" }, usd) : null,
        ]),
        view.kind === "ready" ? el("span", { class: "chart-change " + (view.change == null ? "flat" : view.change >= 0 ? "up" : "down") }, chartPctText(view.change) + " " + tf) : null,
      ]))
      nodes.push(el("div", { class: "chart-tfs", role: "tablist", ariaLabel: symbol + " chart timeframe" }, TIMEFRAMES.map((item) => el("button", {
        type: "button",
        class: "chip chart-tf wallet-chart-tf" + (tf === item.id ? " active" : ""),
        role: "tab",
        ariaSelected: tf === item.id ? "true" : "false",
        onClick: () => { chartTimeframes.set(key, item.id); render() },
      }, item.label))))
      if (view.kind === "ready") {
        chartGradientSeq += 1
        nodes.push(walletChartSvg(view.points, tf, view.up, "wallet-chart-grad-" + chartGradientSeq, symbol + " price chart, " + tf))
        if (view.liveOnly) nodes.push(el("p", { class: "hint wallet-chart-empty" }, "No trades in the recent on-chain history, so only the live pool price is shown."))
      } else {
        nodes.push(el("p", { class: "hint wallet-chart-empty", "data-chart-empty": "nowindow" }, emptyChartMessage("nowindow", symbol, data.pairLabel)))
      }
      nodes.push(el("div", { class: "chart-metrics" }, [
        el("div", {}, [el("span", { class: "hint" }, "Period High"), el("strong", {}, view.high != null ? [chartPriceText(view.high), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
        el("div", {}, [el("span", { class: "hint" }, "Period Low"), el("strong", {}, view.low != null ? [chartPriceText(view.low), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
        el("div", {}, [el("span", { class: "hint" }, data.truncated ? "Highest (recent history)" : "All-Time High"), el("strong", {}, view.ath ? [chartPriceText(view.ath.price), el("span", { class: "chart-unit" }, " " + data.quoteSymbol)] : "–")]),
      ]))
      nodes.push(el("p", { class: "hint chart-source" }, (data.source || "Live XRPL AMM history") + " · " + (data.series || []).length + " price points" + (data.quoteSymbol === "USD" && data.quoteNote ? " · " + data.quoteNote + " treated as $1" : "")))
    }
  }
  return el("div", { class: "wallet-chart-panel", "data-chart-panel": key }, nodes)
}



function renderEscrowsOffers(data) {
  const body = []
  if (data.objectsError) body.push(statusBox("bad", "Could not load escrows and offers", "The ledger did not answer. Tap Refresh."))
  body.push(el("h3", {}, "Escrows (" + data.escrows.length + ")"))
  if (!data.escrows.length && !data.objectsError) body.push(el("p", { class: "hint" }, "No active escrows."))
  for (const escrow of data.escrows) {
    const symbol = escrow.symbol
    body.push(el("article", { class: "wallet-row", "data-escrow": escrow.sequence ?? "" }, [
      el("div", { class: "wallet-row-top" }, [
        el("strong", { class: "wallet-symbol" }, escrow.amountText),
        escrow.selfEscrow ? el("span", { class: "wallet-badge info" }, "Self-escrow") : null,
        escrow.owner !== data.address ? el("span", { class: "wallet-badge info" }, "Token escrow from another account") : null,
      ]),
      escrow.owner !== data.address ? el("p", { class: "hint" }, ["Created by ", el("span", { class: "mono" }, shortAddress(escrow.owner)), ". The ledger lists token escrows on the token issuer's account too."]) : null,
      el("dl", { class: "wallet-stats small" }, [
        el("dt", {}, "Destination"), el("dd", {}, [el("span", { class: "mono" }, shortAddress(escrow.destination)), escrow.selfEscrow ? " (itself)" : ""]),
        escrow.issuer && !escrow.amount?.mpt ? el("dt", {}, symbol + " issuer") : null,
        escrow.issuer && !escrow.amount?.mpt ? el("dd", { class: "mono" }, shortAddress(escrow.issuer)) : null,
        el("dt", {}, "Unlocks"), el("dd", {}, escrow.finishText),
        escrow.cancelText ? el("dt", {}, "Cancel after") : null,
        escrow.cancelText ? el("dd", {}, escrow.cancelText) : null,
        escrow.sequence != null ? el("dt", {}, "Escrow sequence") : null,
        escrow.sequence != null ? el("dd", {}, String(escrow.sequence)) : null,
        el("dt", {}, "Status"), el("dd", { class: escrow.ready ? "wallet-ready" : "" }, escrow.status),
      ]),
      escrow.condition ? el("p", { class: "hint" }, "This escrow also has a crypto-condition.") : null,
    ]))
  }
  body.push(el("h3", {}, "Open DEX offers (" + data.offers.length + ")"))
  if (!data.offers.length && !data.objectsError) body.push(el("p", { class: "hint" }, "No open DEX offers."))
  for (const offer of data.offers) {
    body.push(el("article", { class: "wallet-row" }, [
      el("dl", { class: "wallet-stats small" }, [
        el("dt", {}, "Offering (sells)"), el("dd", {}, offer.getsText),
        el("dt", {}, "Asking (wants)"), el("dd", {}, offer.paysText),
        el("dt", {}, "Implied price"), el("dd", {}, offer.priceText),
        offer.expirationText ? el("dt", {}, "Expires") : null,
        offer.expirationText ? el("dd", {}, offer.expirationText) : null,
      ]),
    ]))
  }
  return el("section", { class: "card", id: "wallet-escrows" }, [
    sectionHead("Active Escrows & Open DEX Offers"),
    ...body,
  ])
}

function renderActivity(data) {
  const body = []
  if (data.txs == null) body.push(statusBox("bad", "Could not load recent activity", "The ledger did not answer. Tap Refresh."))
  else if (!data.txs.length) body.push(el("p", { class: "hint" }, "No transactions found for this account."))
  else {
    body.push(el("ul", { class: "wallet-activity" }, data.txs.map((tx) => el("li", { class: "wallet-tx" }, [
      el("div", { class: "wallet-row-top" }, [
        el("strong", {}, tx.type),
        el("span", { class: "wallet-badge " + (tx.success ? "ok" : "bad") }, tx.result || "unknown"),
      ]),
      el("p", {}, tx.summary),
      el("p", { class: "hint" }, [
        tx.dateText + " · ",
        tx.hash ? extLink(explorerTxUrl(tx.hash, data.networkId), "Explorer ↗") : null,
      ]),
    ]))))
  }
  return el("section", { class: "card", id: "wallet-activity" }, [
    sectionHead("Recent Account Activity"),
    el("p", { class: "hint" }, "The last 15 validated transactions on this account."),
    ...body,
  ])
}

// ---- Trust line deep link ----------------------------------------------------------------------
let trustScrollDone = ""
let trustScrollUntil = 0
let trustScrollTimer = null

function scrollToTrustLink() {
  const link = currentTrustLink()
  if (!link || chain !== "xrpl") return
  const target = document.getElementById("trustline-link-card")
  if (!target) return
  const key = location.search
  if (trustScrollDone !== key) {
    trustScrollDone = key
    trustScrollUntil = Date.now() + 3000
  }
  if (Date.now() > trustScrollUntil) return
  clearTimeout(trustScrollTimer)
  trustScrollTimer = setTimeout(() => {
    if (Date.now() > trustScrollUntil || chain !== "xrpl") return
    const current = document.getElementById("trustline-link-card")
    if (!current) return
    const banner = document.querySelector(".banner")
    const offset = (banner ? banner.getBoundingClientRect().height : 0) + 12
    const top = Math.max(0, window.scrollY + current.getBoundingClientRect().top - offset)
    if (Math.abs(window.scrollY - top) > 2) window.scrollTo({ top, behavior: "instant" })
  }, 30)
}

function renderTrustLink(link) {
  const token = link.token
  if (!token) {
    return el("article", { class: "wallet-row token-card trustline-link-card", id: "trustline-link-card", tabindex: "-1" }, [
      el("h1", {}, link.status === "unknown" ? "Token not found" : "Choose a token"),
      el("p", {}, link.status === "unknown"
        ? "This link does not name a listed XRPL token. Choose one below to set a trust line."
        : "Choose an XRPL token below to set a trust line."),
      el("div", { class: "actions trustline-token-list" }, LINKED_XRPL_TOKENS.map((item) =>
        el("a", { class: "btn ghost", href: trustlinePath(item) }, item.symbol))),
    ])
  }
  const logo = logoFor(token.currency, token.issuer)
  const bg = cardBackgroundCss(logo)
  const session = state.session
  return el("article", {
    class: "wallet-row token-card trustline-link-card" + (bg ? " has-logo-bg" : ""),
    id: "trustline-link-card",
    tabindex: "-1",
    "data-token": token.symbol,
    "data-trustline-link": token.symbol,
    "aria-labelledby": "trustline-link-title",
    style: bg ? "--token-logo: " + bg : null,
  }, [
    ...cardBackground(logo, bg),
    el("p", { class: "kicker" }, "XRP Ledger · " + NETWORKS[getNetworkId()].label),
    el("div", { class: "wallet-row-top" }, [
      logoBadge(logo, token.symbol),
      el("h1", { id: "trustline-link-title" }, "Add " + token.symbol + " to your wallet"),
    ]),
    token.name ? el("p", { class: "hint" }, token.name) : null,
    verifiedBadgeEl(token.issuer, true, token.currency),
    el("p", {}, "A trust line lets your wallet hold " + token.symbol + ". Setting one uses a small amount of XRP reserve and a network fee."),
    el("p", { class: "wallet-issuer trustline-full-address" }, ["Issuer ", el("span", { class: "mono" }, token.issuer)]),
    el("p", { class: "wallet-issuer" }, "Trust line limit: " + Number(trustLimitFor({ currency: token.currency, issuer: token.issuer })).toLocaleString("en-US") + " " + token.symbol),
    session?.account
      ? el("p", { class: "wallet-issuer trustline-full-address" }, [
          "Connected wallet (" + (PROVIDER_LABELS[session.provider] || session.provider) + "): ",
          el("span", { class: "mono" }, shortAddress(session.account)),
        ])
      : null,
    getNetworkId() !== "mainnet"
      ? statusBox("bad", "Testnet selected", token.symbol + " is listed on Mainnet. Switch to Mainnet using the toggle at the top of this page before setting this trust line.")
      : trustlines.control({ currency: token.currency, issuer: token.issuer, symbol: token.symbol }, { featured: true }),
  ])
}

function render() {
  const link = currentTrustLink()
  if (dedicatedTrustPage && link) {
    fill(main, [
      el("section", { class: "trustline-link-page" }, [
        renderTrustLink(link),
        link.token
          ? el("section", { class: "card" }, [
              el("h2", {}, "Other XRPL tokens"),
              el("div", { class: "actions trustline-token-list" }, LINKED_XRPL_TOKENS.filter((item) => item !== link.token).map((item) =>
                el("a", { class: "btn ghost", href: trustlinePath(item) }, item.symbol))),
            ])
          : null,
        el("p", { class: "trustline-link-nav" }, [
          el("a", { href: "./wallet.html" }, "Open West Star Wallet"),
          state.session ? " · " : null,
          state.session ? el("button", { type: "button", class: "text-link trustline-disconnect", onClick: disconnect }, "Disconnect wallet") : null,
          " · ",
          el("a", { href: "./start.html" }, "New to XRPL? Get started"),
        ]),
      ]),
    ])
    document.title = (link.token ? "Set " + link.token.symbol + " trust line" : "Set a trust line") + " · " + siteConfig.siteName
    scrollToTrustLink()
    return
  }
  if (chain === "xpr") {
    if (xprModule) xprModule.showXprWallet({ main, switcher: chainSwitcher })
    return
  }
  const address = activeAddress()
  const nodes = [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "West Star Wallet"),
      el("h1", {}, "Your wallet, right here on West Star Launch"),
      el("p", { class: "wallet-readonly", role: "note" }, "Read-only ledger view — West Star Launch never sees your keys. Xaman only opens when you sign a transaction."),
      el("p", {}, "See your XRP and reserves, tokens, AMM liquidity, escrows, open offers, and recent activity, all live from the XRP Ledger. If you already connected Xaman on another West Star Launch page, your wallet loads here automatically."),
    ]),
    startBanner(),
    chainSwitcher(),
    renderConnectCard(),
  ]
  if (!address) {
    if (state.sessionChecked) nodes.push(el("section", { class: "card" }, [el("p", {}, "Connect a wallet or enter a public address to see the dashboard.")]))
    nodes.push(renderListedTokens(null))
  } else if (state.loading && !state.data) {
    nodes.push(el("section", { class: "card" }, [statusBox("wait", "Loading live ledger data…", shortAddress(address))]))
  } else if (state.loadError) {
    nodes.push(el("section", { class: "card" }, [
      statusBox("bad", "Could not load this account", state.loadError),
      el("div", { class: "actions wallet-actions" }, [el("button", { type: "button", class: "btn ghost", onClick: () => refresh() }, "Refresh")]),
    ]))
  } else if (state.data?.notFound) {
    nodes.push(el("section", { class: "card", id: "wallet-overview" }, [
      el("p", { class: "wallet-address mono" }, state.data.address),
      statusBox("wait", "Not activated on " + NETWORKS[state.data.networkId].label, "The ledger has no account for this address on this network. It may not be funded yet, or it may live on the other network (check the toggle above)."),
    ]), renderListedTokens(null))
  } else if (state.data) {
    if (state.loading) nodes.push(el("p", { class: "hint", role: "status" }, "Refreshing…"))
    nodes.push(renderOverview(state.data), renderTokens(state.data), renderListedTokens(state.data), renderEscrowsOffers(state.data), renderActivity(state.data))
    if (state.data.usd) {
      nodes.push(el("p", { class: "hint" }, "USD values are approximate: 1 XRP ≈ $" + state.data.usd.rate.toFixed(4) + " from the live " + state.data.usd.symbol + "/XRP AMM pool on Mainnet (" + state.data.usd.symbol + " treated as $1)."))
    }
  }
  nodes.push(cardCallout())
  if (link) {
    // Always show the linked token first, even while the wallet loads or when the token is already held.
    nodes.unshift(renderTrustLink(link))
  }
  fill(main, nodes)
  if (link) scrollToTrustLink()
}

// ---- actions -----------------------------------------------------------------------------------
setInterval(() => { if (chain !== "xpr") syncLiveBadge(activeAddress()) }, 5000)
// Ask the live Didit bridge whether this wallet is verified, then repaint its badge.
let liveBadgeFor = ""
let liveBadgeAt = 0
async function syncLiveBadge(address) {
  if (!address) return
  if (address === liveBadgeFor && (verifiedBadge(address) || Date.now() - liveBadgeAt < 30000)) return
  liveBadgeFor = address
  liveBadgeAt = Date.now()
  if (verifiedBadge(address)) return
  const result = await fetchWalletVerification(address)
  if (result?.verified && activeAddress() === address) render()
}

// Token cards whose issuer is black-holed follow their creator wallet's live verification.
async function syncCreatorBadges() {
  const creators = [...new Set([WSTAR, ...SWAP_TOKENS].map((token) => token.creatorWallet).filter(Boolean))]
  await Promise.all(creators.map(async (creator) => {
    if (creator === WSTAR.creatorWallet || !checkWalletVerification(creator).verified) await fetchWalletVerification(creator)
  }))
  for (const slot of document.querySelectorAll("[data-creator-badge]")) {
    const currency = slot.getAttribute("data-creator-currency") || ""
    const badge = verifiedBadgeEl(slot.getAttribute("data-creator-badge"), slot.getAttribute("data-short") === "true", currency)
    if (badge && badge !== slot && currency) {
      if (badge.getAttribute("data-verified") !== slot.getAttribute("data-verified")) slot.replaceWith(badge)
    } else if (badge && badge !== slot && !badge.hasAttribute("data-creator-badge")) slot.replaceWith(badge)
  }
}
syncCreatorBadges()
setInterval(() => {
  if (document.visibilityState !== "hidden") syncCreatorBadges()
}, 30000)

async function refresh() {
  const address = activeAddress()
  if (dedicatedTrustPage) {
    // The trust line page only needs the signing wallet; its control reads that wallet's trust lines.
    state.seq += 1
    render()
    return
  }
  syncLiveBadge(address)
  const networkId = getNetworkId()
  const seq = ++state.seq
  if (!address) {
    publicPoolCache.clear()
    state.data = null
    state.loading = false
    render()
    return
  }
  state.loading = true
  state.loadError = ""
  render()
  try {
    const data = await loadAccount(address, networkId)
    if (seq !== state.seq) return
    publicPoolCache.clear()
    // Reuse the XRP pool lookups already made for token prices.
    for (const { line, amm, ammError } of data.tokens || []) {
      const queries = tokenPoolQueries({ currency: line.currency, issuer: line.issuerAddress })
      if (queries.length && (!ammError || ammError === "actNotFound")) {
        publicPoolCache.set(poolQueryKey(networkId, queries[0]), { status: "ready", result: amm, at: Date.now() })
      }
    }
    state.data = data
    resolveRemoteLogos(data)
  } catch (error) {
    if (seq !== state.seq) return
    state.data = null
    state.loadError = error?.message || "The XRP Ledger did not answer."
  }
  state.loading = false
  render()
}

function setUrlAddress(address) {
  try {
    const url = new URL(location.href)
    if (address) url.searchParams.set("address", address)
    else url.searchParams.delete("address")
    history.replaceState(null, "", url.pathname + url.search + url.hash)
  } catch {}
}

function submitView() {
  const parsed = parseViewAddress(addressInput.value)
  if (!parsed.ok) {
    state.viewError = parsed.error
    if (parsed.rejectedSecret) addressInput.value = ""
    render()
    document.getElementById("wallet-view-address")?.focus()
    return
  }
  state.viewError = ""
  state.viewAddress = parsed.address
  addressInput.value = parsed.address
  state.data = null
  setUrlAddress(parsed.address)
  refresh()
}

function showConnected() {
  state.viewAddress = ""
  state.viewError = ""
  state.data = null
  setUrlAddress("")
  refresh()
}

async function connect(provider) {
  state.connecting = true
  state.connectError = ""
  render()
  try {
    const session = await connectProvider(provider)
    state.session = session?.account ? session : null
    state.viewAddress = ""
    setUrlAddress("")
  } catch (error) {
    if (!/redirect|authorize/i.test(error?.message || "")) state.connectError = error?.message || "The wallet did not connect."
  }
  state.connecting = false
  state.sessionChecked = true
  state.data = null
  refresh()
}

async function disconnect() {
  await disconnectProvider()
  state.session = null
  state.data = null
  refresh()
}

if (currentTrustLink()) {
  try { history.scrollRestoration = "manual" } catch {}
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(event, () => { trustScrollUntil = 0 }, { passive: true })
  }
  window.addEventListener("load", () => scrollToTrustLink())
  window.addEventListener("popstate", () => {
    if (currentTrustLink()) chain = "xrpl"
    trustScrollDone = ""
    render()
  })
}

if (chain === "xpr") showXpr()
else render()

const initial = new URLSearchParams(location.search).get("address")
if (initial) {
  const parsed = parseViewAddress(initial)
  if (parsed.ok) {
    state.viewAddress = parsed.address
    addressInput.value = parsed.address
  } else {
    state.viewError = parsed.error
    setUrlAddress("")
  }
}

// GemWallet / Crossmark sessions are saved in this site's storage and can be read right away.
const storedWallet = loadWallet()
if (storedWallet?.account && storedWallet.provider !== "xaman") state.session = storedWallet

// Start the read-only lookup right away instead of waiting on the Xaman session check.
if (state.viewAddress || state.session) refresh()

// The Xaman SDK's session check can stay pending when no Xaman wallet is signed in, so never let it
// block the page: after a few seconds show "Not connected", and still pick up the session if it
// answers later. A wallet already connected through Xaman on another page answers quickly.
let sessionSettled = false
function applySession(found, checked) {
  const before = activeAddress()
  if (found?.account) state.session = found
  else if (checked && state.session?.provider === "xaman") state.session = null
  if (checked) state.sessionChecked = true
  if (activeAddress() !== before || checked) refresh()
  else render()
}
const sessionTimer = setTimeout(() => {
  if (!sessionSettled) applySession(null, true)
}, 4000)
readSession().then((found) => {
  sessionSettled = true
  clearTimeout(sessionTimer)
  applySession(found?.account ? found : null, true)
}).catch(() => {
  sessionSettled = true
  clearTimeout(sessionTimer)
  applySession(null, true)
})
