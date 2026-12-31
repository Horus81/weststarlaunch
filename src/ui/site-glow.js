// Applies the shared token colors and shimmer to every page, including content rendered later.
import "../styles/token-glow.css"
import { el } from "./dom.js"
import {
  CUSTOM_TOKEN_GLOW, DEFAULT_TOKEN_GLOW, TOKEN_GLOW_LOGOS,
  knownGlowToken, tokenFromLogo, tokenFromTrustline, tokenGlowColor,
} from "../lib/token-glow.js"

const LOGOS = ".tok-badge, .phase2-glyph, .wallet-logo-shimmer, .token-glow-logo"
const BADGES = [
  ".verify-badge", ".wallet-badge", ".wallet-link-pill", ".status-pill", ".pool-pill",
  ".start-badge", ".preview-pill", ".didit-preview-pill", ".info-pill", ".info-tag",
  ".chip", ".src-chip", ".trustline-btn", ".tok-pick", ".trustline-token-list .btn",
  ".owner-hub-jumps a", ".token-glow-chip", ".info-link",
].join(", ")
const CONTEXTS = "[data-glow-token], [data-token], .legend-list > li, .legend-btn, .token-info, .featured-wstar, .phase2-item, .tok-pick, .info-pill"

const hostInfo = new WeakMap()
const observed = new Set()
let sequence = 0
let started = false
let queued = false
let fullScan = true
const roots = new Set()

function identity(symbol) {
  const token = knownGlowToken(symbol)
  return {
    token: token || String(symbol || "custom"),
    color: token ? tokenGlowColor(token) : CUSTOM_TOKEN_GLOW,
  }
}

function logoIdentity(node) {
  if (node.classList.contains("phase2-glyph")) {
    const item = node.closest(".phase2-item")
    const cls = item ? [...item.classList].find((c) => c.startsWith("p2-")) : ""
    return identity(knownGlowToken(cls ? cls.slice(3) : ""))
  }
  if (node.classList.contains("tok-badge")) {
    const cls = [...node.classList].find((c) => c.startsWith("tok-") && c !== "tok-badge" && c !== "tok-logo")
    const id = cls ? cls.slice(4) : ""
    if (id === "custom") return { token: "", color: CUSTOM_TOKEN_GLOW }
    const token = knownGlowToken(id)
    if (token) return identity(token)
    return identity(node.getAttribute("data-glow-token") || node.getAttribute("data-glow-symbol"))
  }
  if (node.hasAttribute("data-glow-symbol")) return identity(node.getAttribute("data-glow-symbol"))
  if (node.hasAttribute("data-glow-token")) return identity(node.getAttribute("data-glow-token"))
  const img = node.querySelector("img")
  const fromImage = img ? tokenFromLogo(img.getAttribute("src")) : ""
  if (fromImage) return identity(fromImage)
  const card = node.closest("[data-token]")
  return identity(card ? card.getAttribute("data-token") : "")
}

function contextIdentity(node) {
  if (node.hasAttribute("data-glow-token")) return identity(node.getAttribute("data-glow-token"))
  if (node.hasAttribute("data-token")) return identity(node.getAttribute("data-token"))
  if (node.classList.contains("featured-wstar")) return identity("WSTAR")
  if (node.classList.contains("phase2-item")) {
    const cls = [...node.classList].find((c) => c.startsWith("p2-"))
    return identity(cls ? cls.slice(3) : "")
  }
  const logo = node.classList.contains("token-info")
    ? node.querySelector(".info-hero .tok-badge")
    : node.querySelector(LOGOS)
  return logo ? logoIdentity(logo) : null
}

function words(text) {
  return String(text || "").split(/[^A-Za-z0-9]+/).filter(Boolean)
}

function tokensIn(text) {
  const found = []
  for (const word of words(text)) {
    const token = knownGlowToken(word)
    if (token && !found.includes(token)) found.push(token)
  }
  return found
}

function badgeIdentity(node) {
  if (node.classList.contains("trustline-btn")) {
    const exact = tokenFromTrustline(node.getAttribute("data-trustline"))
    if (exact) return identity(exact)
    const label = node.getAttribute("aria-label") || ""
    const at = label.lastIndexOf(" for ")
    if (at >= 0) return identity(label.slice(at + 5))
  }
  if (node.closest(".trustline-token-list")) {
    const token = knownGlowToken(node.textContent)
    if (token) return identity(token)
  }
  if (node.classList.contains("chip")) {
    const token = knownGlowToken(node.textContent.trim())
    return token ? identity(token) : null
  }
  for (let current = node; current && current !== document.body; current = current.parentElement) {
    if (current.matches(CONTEXTS)) {
      const found = contextIdentity(current)
      if (found) return found
    }
    if (current.id === "main") break
  }
  return null
}

function transparent(color) {
  if (!color || color === "transparent") return true
  if (color.startsWith("rgba(")) return Number(color.slice(5, -1).split(",")[3]) === 0
  if (color.includes("/")) return Number(color.split("/")[1].replace(")", "").trim()) === 0
  return false
}

function addClass(node, name, enabled = true) {
  if (node.classList.contains(name) !== enabled) node.classList.toggle(name, enabled)
}

function setAttr(node, name, value) {
  if (value) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value)
  } else if (node.hasAttribute(name)) node.removeAttribute(name)
}

function setStyle(node, name, value) {
  if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value)
}

function overlay(className) {
  return el("span", { class: className, ariaHidden: true, "data-glow-overlay": "true" })
}

function addOverlays(node) {
  if ([...node.children].some((child) => child.classList.contains("token-glow-pulse") || child.classList.contains("token-logo-pulse"))) return
  const sweep = overlay("token-glow-sweep")
  sweep.append(el("span", { class: "token-glow-light" }))
  node.append(overlay("token-glow-pulse"), sweep)
}

function tokenLogo(symbol) {
  const token = knownGlowToken(symbol)
  const src = token ? TOKEN_GLOW_LOGOS[token] : ""
  const logo = el("span", {
    class: "token-glow-logo",
    ariaHidden: true,
    "data-glow-symbol": symbol,
  }, src ? el("img", { src, alt: "", decoding: "async", draggable: "false" }) : String(symbol || "?").slice(0, 2))
  return logo
}

function paymentTokens(text) {
  const value = String(text || "")
  if (value.includes("Metal Dollar") || value.includes("XMD")) return ["XMD", "XUSDT"]
  const head = value.split(" on ")[0]
  return tokensIn(head).slice(0, 1)
}

function addMissingLogos(root) {
  const select = (selector) => [
    ...(root.matches?.(selector) ? [root] : []),
    ...root.querySelectorAll(selector),
  ]

  for (const row of select(".xpr-token-verify")) {
    if (row.querySelector(".token-glow-logo")) continue
    const symbol = row.getAttribute("data-token") || ""
    if (symbol) row.prepend(tokenLogo(symbol))
  }

  for (const option of select(".pay-option > h3, .pay-list > li > strong")) {
    const container = option.parentElement
    if (!container || container.querySelector(":scope > .token-payment-chips")) continue
    const symbols = paymentTokens(option.textContent)
    if (!symbols.length) continue
    const chips = el("span", { class: "token-payment-chips" }, symbols.map((symbol) =>
      el("span", { class: "token-glow-chip", "data-glow-token": symbol }, [tokenLogo(symbol), symbol === "MCCOYCOIN" ? "McCoyCoin" : symbol])))
    if (option.tagName === "H3") option.after(chips)
    else option.before(chips)
  }

  for (const img of select("img")) {
    if (img.closest(LOGOS) || img.classList.contains("brand-image")) continue
    const token = tokenFromLogo(img.getAttribute("src"))
    if (!token || !img.parentElement) continue
    const wrapper = el("span", { class: "wallet-logo-shimmer", "data-glow-symbol": token })
    img.replaceWith(wrapper)
    wrapper.append(img)
  }
}

let visibility = null

function watch(node) {
  if (!visibility || observed.has(node)) return
  observed.add(node)
  visibility.observe(node)
}

function decorate(root) {
  if (!root || root.nodeType !== 1 || !root.isConnected) return
  if (root.closest("[data-glow-overlay], .token-logo-pulse, .token-logo-sweep, .token-card-shimmer")) return
  addMissingLogos(root)

  const candidates = new Set()
  const collect = () => {
    if (root.matches(".token-card, " + LOGOS + ", " + BADGES)) candidates.add(root)
    for (const node of root.querySelectorAll(".token-card, " + LOGOS + ", " + BADGES)) candidates.add(node)
    // Other small named badges and pills on individual pages use the same generic pulse.
    for (const node of root.querySelectorAll('[class*="-badge"], [class*="-pill"], [class*="-chip"], [class*="-tag"]')) {
      if (candidates.has(node) || node.tagName === "IMG") continue
      if ([...node.classList].some((c) => /(?:^|-)(badge|pill|chip|tag)$/.test(c))) candidates.add(node)
    }
  }
  collect()

  // Read layout and computed styles before writing, to avoid repeated layout work.
  const jobs = []
  for (const node of candidates) {
    if (node.closest("[data-glow-overlay]")) continue
    const card = node.classList.contains("token-card")
    const logo = !card && node.matches(LOGOS)
    let info = hostInfo.get(node)
    const found = card
      ? identity(node.getAttribute("data-token") || "")
      : logo ? logoIdentity(node) : badgeIdentity(node)

    if (!info) {
      const style = getComputedStyle(node)
      if (!card && !logo && !node.matches(BADGES)) {
        if (style.borderTopStyle === "none" || parseFloat(style.borderTopWidth) === 0) continue
      }
      const generic = !transparent(style.borderTopColor) && parseFloat(style.borderTopWidth) > 0
        ? style.borderTopColor
        : !transparent(style.color) ? style.color : DEFAULT_TOKEN_GLOW
      info = {
        delay: (-0.53 * (sequence++ % 6)).toFixed(2) + "s",
        generic,
        position: style.position,
        display: style.display,
        top: parseFloat(style.borderTopWidth) || 0,
        right: parseFloat(style.borderRightWidth) || 0,
        bottom: parseFloat(style.borderBottomWidth) || 0,
        left: parseFloat(style.borderLeftWidth) || 0,
      }
      hostInfo.set(node, info)
    }
    // Generic active/inactive chips can change color; preserve whichever color they currently use.
    if (!card && !logo && !found && hostInfo.has(node)) {
      const style = getComputedStyle(node)
      const ownWasColored = node.classList.contains("token-glow-colored")
      if (!ownWasColored) {
        info.generic = !transparent(style.borderTopColor) && parseFloat(style.borderTopWidth) > 0
          ? style.borderTopColor
          : !transparent(style.color) ? style.color : DEFAULT_TOKEN_GLOW
      }
    }
    jobs.push({ node, card, logo, found, info })
  }

  for (const { node, card, logo, found, info } of jobs) {
    setStyle(node, "--token-glow", found ? found.color : info.generic)
    setStyle(node, "--token-glow-delay", info.delay)
    setAttr(node, "data-token-color", found ? found.token || "custom" : "")
    addClass(node, "token-glow-colored", Boolean(found))
    if (card) {
      watch(node)
      continue
    }
    addClass(node, "token-glow")
    addClass(node, logo ? "token-glow-round" : "token-glow-badge")
    if (!node.classList.contains("wallet-logo-shimmer")) {
      if (info.position === "static") {
        setStyle(node, "position", "relative")
        setAttr(node, "data-glow-position", "true")
      }
      if (info.display === "inline" && !logo) addClass(node, "token-glow-inline")
      setStyle(node, "--glow-top", -info.top + "px")
      setStyle(node, "--glow-right", -info.right + "px")
      setStyle(node, "--glow-bottom", -info.bottom + "px")
      setStyle(node, "--glow-left", -info.left + "px")
    }
    addOverlays(node)
    watch(node)
  }
}

/** Compare badge content without the decorative overlays and attributes added here. */
export function glowlessHtml(node) {
  const copy = node.cloneNode(true)
  for (const item of [copy, ...copy.querySelectorAll("*")]) {
    if (item.hasAttribute("data-glow-overlay")) {
      item.remove()
      continue
    }
    for (const cls of ["token-glow", "token-glow-round", "token-glow-badge", "token-glow-colored", "token-glow-paused", "token-glow-inline"]) {
      item.classList.remove(cls)
    }
    item.removeAttribute("data-token-color")
    for (const prop of ["--token-glow", "--token-glow-delay", "--glow-top", "--glow-right", "--glow-bottom", "--glow-left"]) {
      item.style.removeProperty(prop)
    }
    if (item.hasAttribute("data-glow-position")) {
      item.style.removeProperty("position")
      item.removeAttribute("data-glow-position")
    }
    if (item.hasAttribute("style") && item.style.cssText === "") item.removeAttribute("style")
  }
  return copy.innerHTML
}

function isOverlay(node) {
  return node.nodeType === 1 && node.hasAttribute("data-glow-overlay")
}

function flush() {
  queued = false
  if (fullScan) {
    fullScan = false
    roots.clear()
    decorate(document.body)
  } else {
    const list = [...roots]
    roots.clear()
    const outer = list.filter((node) => node.isConnected && !list.some((other) => other !== node && other.contains(node)))
    if (outer.length > 40) decorate(document.body)
    else for (const node of outer) decorate(node)
  }
  for (const node of observed) {
    if (!node.isConnected) {
      visibility?.unobserve(node)
      observed.delete(node)
    }
  }
}

function schedule() {
  if (queued) return
  queued = true
  requestAnimationFrame(flush)
}

export function startSiteGlow() {
  if (started || typeof MutationObserver === "undefined") return
  started = true
  if (typeof IntersectionObserver !== "undefined") {
    visibility = new IntersectionObserver((entries) => {
      for (const entry of entries) addClass(entry.target, "token-glow-paused", !entry.isIntersecting)
    }, { rootMargin: "120px" })
  }
  const observer = new MutationObserver((mutations) => {
    let changed = false
    for (const mutation of mutations) {
      const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement
      if (!target || target.closest("[data-glow-overlay]")) continue
      if (mutation.type === "childList") {
        const added = [...mutation.addedNodes]
        const removed = [...mutation.removedNodes]
        if ([...added, ...removed].every(isOverlay)) continue
        roots.add(target)
        changed = true
      } else if (mutation.type === "attributes") {
        // Only restore decoration; our own class changes are idempotent.
        if (mutation.attributeName === "class" || mutation.attributeName === "src"
          || mutation.attributeName === "data-token" || mutation.attributeName === "data-glow-token") {
          roots.add(target)
          changed = true
        }
      }
    }
    if (changed) schedule()
  })
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["class", "src", "data-token", "data-glow-token"],
  })
  schedule()
}
