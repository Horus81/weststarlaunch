// West Star Launch installable app (PWA) helper.
// - Registers the lightweight service worker (/sw.js) in production builds.
// - Builds the "Install App" button used in the site footer and at the top of West Star Wallet.
// - Hides the button when the site is already running as an installed app.
// - Android / desktop Chrome / Edge: uses the native install sheet (beforeinstallprompt).
// - iPhone / iPad: shows the Share -> Add to Home Screen steps.
// - Other browsers: shows a short one-line tip.

export const IOS_INSTALL_TEXT = "On iPhone: tap the Share button at the bottom of Safari, then tap Add to Home Screen."
export const OTHER_INSTALL_TEXT = "To install, use your browser's install icon in the address bar or menu, or on a phone use Add to Home Screen."

let deferredPrompt = null
let installed = false
let listening = false
const controls = new Set()

export function isStandalone(win = globalThis.window) {
  if (!win) return false
  try {
    if (win.navigator?.standalone === true) return true
    const mm = win.matchMedia
    if (typeof mm === "function") {
      for (const mode of ["standalone", "minimal-ui"]) {
        if (mm.call(win, "(display-mode: " + mode + ")")?.matches) return true
      }
    }
    if (String(win.document?.referrer || "").startsWith("android-app://")) return true
  } catch {}
  return false
}

export function isIos(nav = globalThis.navigator) {
  if (!nav) return false
  const ua = String(nav.userAgent || "")
  if (/iPhone|iPad|iPod/i.test(ua)) return true
  // iPadOS 13+ reports itself as a Mac, but it has a touch screen.
  return nav.platform === "MacIntel" && Number(nav.maxTouchPoints || 0) > 1
}

// What tapping Install App should do right now.
export function installAction({ standalone = false, hasPrompt = false, ios = false } = {}) {
  if (standalone) return "hidden"
  if (hasPrompt) return "prompt"
  if (ios) return "ios-help"
  return "tip"
}

export function canInstallPrompt() {
  return Boolean(deferredPrompt)
}

function notify() {
  for (const control of controls) control.refresh()
}

function listen() {
  if (listening || typeof window === "undefined") return
  listening = true
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferredPrompt = event
    notify()
  })
  window.addEventListener("appinstalled", () => {
    installed = true
    deferredPrompt = null
    notify()
  })
  try {
    window.matchMedia?.("(display-mode: standalone)")?.addEventListener?.("change", notify)
  } catch {}
}

const FORM_PAGES = new Set([
  "/setup.html",
  "/order.html",
  "/liquidity.html",
  "/verify.html",
  "/client-toml.html",
  "/owner-toml.html",
])

export function isFormPage(pathname = typeof window !== "undefined" ? window.location.pathname : "") {
  return FORM_PAGES.has(String(pathname || "").toLowerCase())
}

export function registerServiceWorker() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return
  if (!("serviceWorker" in navigator)) return
  if (!import.meta.env?.PROD) return
  let refreshing = false
  const hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || refreshing || isFormPage()) return
    refreshing = true
    window.location.reload()
  })
  const register = () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") reg.update().catch(() => {})
        })
      })
      .catch(() => {})
  }
  if (document.readyState === "complete") register()
  else window.addEventListener("load", register, { once: true })
}

let booted = false
export function bootPwa() {
  if (booted) return
  booted = true
  listen()
  registerServiceWorker()
}

function make(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text != null) node.textContent = text
  return node
}

// Builds an Install App control. variant: "footer" | "wallet".
export function createInstallControl({ variant = "footer" } = {}) {
  listen()
  const root = make("div", "pwa-install pwa-install-" + variant)
  root.hidden = true

  const button = make("button", variant === "wallet" ? "pwa-install-btn pwa-install-pill" : "btn ghost pwa-install-btn")
  button.type = "button"
  button.setAttribute("aria-expanded", "false")
  const icon = make("span", "pwa-install-icon", "\u2913")
  icon.setAttribute("aria-hidden", "true")
  button.append(icon, make("span", "", "Install App"))

  const panel = make("div", "pwa-install-panel")
  panel.hidden = true
  panel.setAttribute("role", "status")
  const panelText = make("p", "pwa-install-text")
  const dismiss = make("button", "pwa-install-dismiss", "Got it")
  dismiss.type = "button"
  panel.append(panelText, dismiss)
  root.append(button, panel)

  const control = {
    root,
    refresh() {
      const hide = installed || isStandalone()
      root.hidden = hide
      if (hide) closePanel()
    },
  }

  function closePanel() {
    panel.hidden = true
    button.setAttribute("aria-expanded", "false")
  }

  function openPanel(kind) {
    panelText.replaceChildren()
    if (kind === "ios-help") {
      panelText.append(
        "On iPhone: tap the ",
        strong("Share"),
        " button at the bottom of Safari, then tap ",
        strong("Add to Home Screen"),
        ".",
      )
    } else {
      panelText.textContent = OTHER_INSTALL_TEXT
    }
    panel.hidden = false
    button.setAttribute("aria-expanded", "true")
  }

  function strong(text) {
    return make("strong", "", text)
  }

  button.addEventListener("click", async () => {
    const action = installAction({
      standalone: installed || isStandalone(),
      hasPrompt: Boolean(deferredPrompt),
      ios: isIos(),
    })
    if (action === "hidden") {
      control.refresh()
      return
    }
    if (action === "prompt") {
      const promptEvent = deferredPrompt
      deferredPrompt = null
      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        if (choice?.outcome === "accepted") installed = true
      } catch {}
      notify()
      return
    }
    if (!panel.hidden) closePanel()
    else openPanel(action)
  })

  dismiss.addEventListener("click", () => {
    closePanel()
    button.focus?.()
  })

  controls.add(control)
  control.refresh()
  return root
}
