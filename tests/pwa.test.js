import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import { siteConfig } from "../site.config.js"
import { IOS_INSTALL_TEXT, OTHER_INSTALL_TEXT, installAction, isIos, isStandalone } from "../src/lib/pwa.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (rel) => readFileSync(path.join(root, rel), "utf8")
const PAGES = ["index.html", "order.html", "setup.html", "liquidity.html", "xpr.html", "learn.html",
  "story.html", "faq.html", "swap.html", "verify.html", "owner-toml.html", "client-toml.html", "owner-hub.html", "wallet.html", "start.html", "card.html"]
const NOINDEX = ["owner-hub.html", "client-toml.html", "owner-toml.html"]

function pngSize(rel) {
  const buf = readFileSync(path.join(root, rel))
  assert.equal(buf.subarray(1, 4).toString("ascii"), "PNG", rel + " is a PNG")
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] }
}

function ensureBuilt() {
  const dist = path.join(root, "dist")
  const wallet = path.join(dist, "wallet.html")
  const fresh = existsSync(wallet) && existsSync(path.join(dist, "manifest.webmanifest")) &&
    readFileSync(wallet, "utf8").includes('rel="manifest"') &&
    statSync(wallet).mtimeMs >= statSync(path.join(root, "vite.config.js")).mtimeMs
  if (!fresh) execFileSync("npm", ["run", "build"], { cwd: root, stdio: "pipe" })
}

describe("PWA manifest", () => {
  const manifest = JSON.parse(read("public/manifest.webmanifest"))

  it("is valid JSON with the required install fields", () => {
    assert.equal(manifest.name, "West Star Launch")
    assert.equal(manifest.short_name, "West Star")
    assert.equal(manifest.description, "Non-custodial XRPL & XPR Network wallet, swap, and verified small-business token launchpad.")
    assert.equal(manifest.start_url, "/wallet.html")
    assert.equal(manifest.scope, "/")
    assert.equal(manifest.display, "standalone")
    assert.equal(manifest.orientation, "portrait-primary")
  })

  it("matches the site background color", () => {
    assert.equal(manifest.background_color, siteConfig.colors.background)
    assert.equal(manifest.theme_color, siteConfig.colors.background)
    assert.match(read("src/styles/main.css"), new RegExp("--bg:\\s*" + siteConfig.colors.background))
  })

  it("lists 192, 512 and maskable 512 icons that exist on disk at the right size", () => {
    const byKey = Object.fromEntries(manifest.icons.map((icon) => [icon.src + "|" + icon.purpose, icon]))
    assert.ok(byKey["/icons/icon-192.png|any"])
    assert.ok(byKey["/icons/icon-512.png|any"])
    assert.ok(byKey["/icons/icon-maskable-512.png|maskable"])
    for (const icon of manifest.icons) {
      assert.equal(icon.type, "image/png")
      const size = pngSize("public" + icon.src)
      assert.equal(icon.sizes, size.width + "x" + size.height)
    }
    assert.deepEqual([pngSize("public/icons/icon-192.png").width, pngSize("public/icons/icon-192.png").height], [192, 192])
    assert.deepEqual([pngSize("public/icons/icon-512.png").width, pngSize("public/icons/icon-512.png").height], [512, 512])
    assert.deepEqual([pngSize("public/icons/icon-maskable-512.png").width, pngSize("public/icons/icon-maskable-512.png").height], [512, 512])
  })

  it("ships an opaque 180x180 Apple touch icon (no alpha, so iOS never draws a black box)", () => {
    const size = pngSize("public/icons/apple-touch-icon.png")
    assert.deepEqual([size.width, size.height], [180, 180])
    assert.equal(size.colorType, 2, "RGB without alpha")
    for (const rel of ["public/icons/icon-192.png", "public/icons/icon-512.png", "public/icons/icon-maskable-512.png"]) {
      assert.equal(pngSize(rel).colorType, 2, rel + " has a solid background")
    }
  })
})

describe("PWA service worker", () => {
  const source = read("public/sw.js")

  function loadWorker() {
    const handlers = {}
    const self = {
      location: { origin: "https://weststarlaunch.com" },
      addEventListener: (type, fn) => { handlers[type] = fn },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    }
    const context = vm.createContext({
      self, URL, Response, Headers, fetch: async () => { throw new Error("offline") },
      caches: { keys: async () => [], open: async () => ({ match: async () => undefined, put: async () => {}, delete: async () => {} }), delete: async () => {} },
    })
    vm.runInContext(source, context)
    return handlers
  }

  function dispatch(handlers, { method = "GET", url, mode = "cors", destination = "" }) {
    let responded = false
    handlers.fetch({
      request: { method, url, mode, destination, headers: new Headers() },
      respondWith: () => { responded = true },
      waitUntil: () => {},
    })
    return responded
  }

  it("exists and activates updates immediately", () => {
    assert.ok(existsSync(path.join(root, "public/sw.js")))
    assert.match(source, /skipWaiting\(\)/)
    assert.match(source, /clients\.claim\(\)/)
    assert.match(source, /caches\.delete/)
  })

  it("ignores non-GET and cross-origin requests (XRPL / XPR RPCs, Metal X, analytics)", () => {
    const handlers = loadWorker()
    assert.equal(typeof handlers.fetch, "function")
    assert.equal(dispatch(handlers, { method: "POST", url: "https://weststarlaunch.com/wallet.html", mode: "navigate" }), false)
    assert.equal(dispatch(handlers, { url: "https://xrplcluster.com/", method: "POST" }), false)
    assert.equal(dispatch(handlers, { url: "https://xrplcluster.com/icons/x.png" }), false)
    assert.equal(dispatch(handlers, { url: "https://proton.eosusa.io/v1/chain/get_account" }), false)
    assert.equal(dispatch(handlers, { url: "https://dex.api.mainnet.metalx.com/dex/v1/pool/all" }), false)
    assert.equal(dispatch(handlers, { url: "https://cloud.umami.is/script.js" }), false)
  })

  it("handles same-origin pages network-first and same-origin static assets", () => {
    const handlers = loadWorker()
    assert.equal(dispatch(handlers, { url: "https://weststarlaunch.com/wallet.html", mode: "navigate", destination: "document" }), true)
    assert.equal(dispatch(handlers, { url: "https://weststarlaunch.com/assets/wallet-abc.js", destination: "script" }), true)
    assert.equal(dispatch(handlers, { url: "https://weststarlaunch.com/icons/icon-192.png", destination: "image" }), true)
    assert.equal(dispatch(handlers, { url: "https://weststarlaunch.com/logos/wstar.webp", destination: "image" }), true)
    assert.equal(dispatch(handlers, { url: "https://weststarlaunch.com/sw.js" }), false)
    assert.match(source, /networkFirstPage/)
    assert.match(source, /cache\.match\(request/)
  })
})

describe("PWA install helper", () => {
  it("detects an installed app via display-mode or iOS navigator.standalone", () => {
    assert.equal(isStandalone(undefined), false)
    assert.equal(isStandalone({ navigator: {}, matchMedia: () => ({ matches: false }) }), false)
    assert.equal(isStandalone({ navigator: {}, matchMedia: (q) => ({ matches: q === "(display-mode: standalone)" }) }), true)
    assert.equal(isStandalone({ navigator: { standalone: true } }), true)
  })

  it("detects iPhone, iPad and iPadOS", () => {
    assert.equal(isIos({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" }), true)
    assert.equal(isIos({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari/605.1", platform: "MacIntel", maxTouchPoints: 5 }), true)
    assert.equal(isIos({ userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile", platform: "Linux armv8l", maxTouchPoints: 5 }), false)
    assert.equal(isIos({ userAgent: "Mozilla/5.0 (Windows NT 10.0) Chrome/130", platform: "Win32" }), false)
  })

  it("chooses the right install action per platform", () => {
    assert.equal(installAction({ standalone: true, hasPrompt: true }), "hidden")
    assert.equal(installAction({ hasPrompt: true }), "prompt")
    assert.equal(installAction({ ios: true }), "ios-help")
    assert.equal(installAction({}), "tip")
    assert.match(IOS_INSTALL_TEXT, /Share button/)
    assert.match(IOS_INSTALL_TEXT, /Add to Home Screen/)
    assert.match(OTHER_INSTALL_TEXT, /install icon/)
  })

  it("registers the service worker and places Install App in the footer and on the wallet", () => {
    const helper = read("src/lib/pwa.js")
    assert.match(helper, /"serviceWorker" in navigator/)
    assert.match(helper, /serviceWorker\.register\("\/sw\.js"/)
    assert.match(helper, /beforeinstallprompt/)
    const shell = read("src/ui/shell.js")
    assert.match(shell, /bootPwa\(\)/)
    assert.match(shell, /createInstallControl\(\{ variant: "footer" \}\)/)
    assert.match(shell, /active === "wallet" \? renderWalletInstall\(\) : null/)
  })
})

describe("PWA tags in built pages", () => {
  it("adds the manifest, theme and Apple install tags to every built page and keeps noindex", () => {
    ensureBuilt()
    for (const page of PAGES) {
      const html = read("dist/" + page)
      const head = html.slice(0, html.indexOf("</head>"))
      assert.ok(head.includes('<link rel="manifest" href="/manifest.webmanifest">'), page + " manifest")
      assert.ok(head.includes('<meta name="theme-color" content="' + siteConfig.colors.background + '">'), page + " theme-color")
      assert.ok(head.includes('<meta name="apple-mobile-web-app-capable" content="yes">'), page + " apple capable")
      assert.ok(head.includes('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">'), page + " status bar")
      assert.ok(head.includes('<meta name="apple-mobile-web-app-title" content="West Star">'), page + " apple title")
      assert.ok(head.includes('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">'), page + " apple icon")
      if (NOINDEX.includes(page)) assert.match(head, /<meta name="robots" content="noindex,nofollow">/, page + " keeps noindex")
    }
    for (const file of ["manifest.webmanifest", "sw.js", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"]) {
      assert.ok(existsSync(path.join(root, "dist", file)), "dist/" + file)
    }
  })
})
