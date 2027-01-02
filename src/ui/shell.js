import "@fontsource/cinzel/latin-500.css"
import "@fontsource/cinzel/latin-600.css"
import "@fontsource/outfit/latin-400.css"
import "@fontsource/outfit/latin-500.css"
import "@fontsource/outfit/latin-600.css"
import "../styles/main.css"
import { startSiteGlow } from "./site-glow.js"
import { siteConfig } from "../../site.config.js"
import { setupGaps } from "../lib/gaps.js"
import { NETWORKS } from "../lib/network.js"
import { getNetworkId, loadPending, setNetworkId } from "../lib/storage.js"
import { safeMediaSrc } from "../lib/order.js"
import { applyTheme } from "./theme.js"
import { el } from "./dom.js"
import { contactBlock } from "./contact.js"
import { bootPwa, createInstallControl } from "../lib/pwa.js"

const NAV = [
  ["index.html", "Home", "home"],
  ["start.html", "Get Started", "start"],
  ["order.html", "Order", "order"],
  ["setup.html", "XRPL setup", "setup"],
  ["wallet.html", "Wallet", "wallet"],
  ["liquidity.html", "Liquidity", "liquidity"],
  ["swap.html", "Swap", "swap"],
  ["verify.html", "Verify", "verify"],
  ["xpr.html", "XPR / Metal X", "xpr"],
  ["card.html", "West Star Card", "card"],
  ["learn.html", "Learn", "learn"],
  ["story.html", "Our Story", "story"],
  ["faq.html", "FAQ", "faq"],
].filter((item) => item[2] !== "story" || siteConfig.showOurStory)

export function mountPage(active) {
  applyTheme(siteConfig)
  bootPwa()
  const app = document.querySelector("#app")
  const main = el("main", { id: "main", tabindex: "-1" })
  const sign = el("div", { id: "sign-banner", class: "sign-banner", hidden: true })
  app.replaceChildren(...[
    el("a", { class: "skip", href: "#main" }, "Skip to content"),
    renderBanner(),
    renderHeader(active),
    el("div", { class: "star-rule", ariaHidden: true }),
    sign,
    active === "wallet" ? renderWalletInstall() : null,
    main,
    renderFooter(active),
  ].filter(Boolean))
  window.addEventListener("wgd-sign", (event) => showSignBanner(sign, event.detail))
  if (loadPending()) {
    import("../lib/sign.js").then((mod) => mod.ensureWatch())
    const pending = loadPending()
    if (pending) showSignBanner(sign, { phase: "waiting", ...pending })
  }
  startSiteGlow()
  return main
}

export function setPageMeta({ title, description }) {
  document.title = title
  setMeta("description", description)
  setMeta("og:title", title, "property")
  setMeta("og:description", description, "property")
  setMeta("og:site_name", siteConfig.siteName, "property")
}

function renderBanner() {
  const network = NETWORKS[getNetworkId()]
  return el("div", { class: `banner ${network.id}`, role: "status" }, network.banner)
}

function renderHeader(active) {
  const networkId = getNetworkId()
  return el("header", { class: "site-header" }, [
    el("div", { class: "brand-row" }, [
      el("a", { class: "brand", href: "./index.html" }, [
        logoMark(),
        el("span", { class: "brand-text" }, [
          el("span", { class: "wordmark" }, siteConfig.logo.wordmark),
          el("span", { class: "wordmark-sub" }, siteConfig.logo.mark),
        ]),
      ]),
      el("div", { class: `net-toggle ${networkId}`, role: "group", ariaLabel: "Network" }, [
        netButton("testnet", networkId),
        netButton("mainnet", networkId),
      ]),
    ]),
    el("nav", { class: "nav", ariaLabel: "Pages" }, NAV.map(([href, label, id]) => el("a", {
      href: `./${href}`,
      ariaCurrent: id === active ? "page" : null,
    }, label))),
  ])
}

function netButton(id, current) {
  return el("button", {
    type: "button",
    ariaPressed: id === current,
    onClick: () => switchNetwork(id),
  }, NETWORKS[id].label)
}

function switchNetwork(id) {
  if (id === getNetworkId()) return
  if (id === "mainnet") {
    const ok = window.confirm("Switch to Mainnet? You will use real XRP. Transactions cannot be reversed.")
    if (!ok) return
  }
  setNetworkId(id)
  location.reload()
}

function logoMark() {
  const src = safeMediaSrc(siteConfig.logo.imageUrl)
  if (src) return el("img", { class: "brand-image", src, alt: "" })
  return el("span", { class: "brand-mark", ariaHidden: true }, siteConfig.logo.monogram)
}

function renderWalletInstall() {
  return el("div", { class: "wallet-install-row" }, [createInstallControl({ variant: "wallet" })])
}

function renderFooter(active) {
  const gaps = setupGaps()
  return el("footer", { class: "site-footer" }, [
    el("nav", { ariaLabel: "Footer" }, NAV.map(([href, label]) => el("a", { href: `./${href}` }, label))),
    createInstallControl({ variant: "footer" }),
    contactBlock(),
    (import.meta.env?.DEV || active === "owner") && gaps.length
      ? el("p", { class: "setup-note" }, `Still to fill in site.config.js: ${gaps.join(", ")}.`)
      : null,
    siteConfig.tribute ? el("p", { class: "tribute" }, siteConfig.tribute) : null,
    el("p", { class: "disclaimer" }, siteConfig.disclaimer),
  ])
}

function showSignBanner(node, detail) {
  if (!detail) return
  node.hidden = false
  const label = detail.label || detail.purpose || "Signature"
  if (detail.phase === "done") {
    const result = detail.result || {}
    const ok = result.status === "validated"
    node.className = `sign-banner ${ok ? "ok" : "bad"}`
    node.replaceChildren(el("p", {}, ok
      ? `${label} validated (${result.engineResult}).`
      : `${label}: ${result.message || result.engineResult || result.status}`))
    return
  }
  node.className = "sign-banner"
  node.replaceChildren(el("p", {}, `${label} is waiting for your wallet.`))
}

function setMeta(name, content, attr = "name") {
  let node = document.querySelector(`meta[${attr}="${name}"]`)
  if (!node) {
    node = document.createElement("meta")
    node.setAttribute(attr, name)
    document.head.append(node)
  }
  node.setAttribute("content", content)
}
