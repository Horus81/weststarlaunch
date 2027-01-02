// West Star Launch service worker — lightweight and safe.
// - Only same-origin GET requests are handled. Cross-origin calls (XRPL / XPR RPCs,
//   Metal X, Hyperion, Umami, Didit, Xaman, token logo CDNs) always go straight to the network.
// - Pages (navigations / HTML) are network-first, so visitors always get the latest page;
//   the cached copy is only used when the device is offline.
// - Same-origin static assets (/assets/, /icons/, /logos/, images, fonts) use
//   stale-while-revalidate: show the cached copy fast, refresh it in the background.
// - New versions activate immediately (skipWaiting + clients.claim) and old caches are removed.

const VERSION = "v18"
const PAGE_CACHE = "wsl-pages-" + VERSION
const ASSET_CACHE = "wsl-assets-" + VERSION
const KEEP = new Set([PAGE_CACHE, ASSET_CACHE])
const OFFLINE_FALLBACKS = ["/wallet.html", "/index.html", "/"]
const STATIC_PREFIXES = ["/assets/", "/icons/", "/logos/", "/hero/"]
const STATIC_EXT = /\.(?:js|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    await Promise.all(names.filter((name) => name.startsWith("wsl-") && !KEEP.has(name)).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

function isHtmlRequest(request, url) {
  if (request.mode === "navigate") return true
  if (request.destination === "document") return true
  const accept = request.headers.get("accept") || ""
  return accept.includes("text/html") || url.pathname.endsWith(".html") || url.pathname.endsWith("/")
}

function isStaticAsset(url) {
  if (STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return true
  return STATIC_EXT.test(url.pathname) && !url.pathname.endsWith(".html")
}

function cacheable(response) {
  return response && response.ok && (response.type === "basic" || response.type === "default")
}

async function networkFirstPage(request) {
  const cache = await caches.open(PAGE_CACHE)
  try {
    const response = await fetch(request.url, { cache: "no-cache", credentials: "same-origin" })
    if (cacheable(response)) cache.put(request, response.clone()).catch(() => {})
    return response
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true })
    if (cached) return cached
    for (const fallback of OFFLINE_FALLBACKS) {
      const page = await cache.match(fallback, { ignoreSearch: true })
      if (page) return page
    }
    return new Response(
      "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Offline · West Star Launch</title><body style='background:#070b18;color:#f4f7ff;font-family:sans-serif;padding:2rem'><h1>You are offline</h1><p>West Star Launch needs an internet connection to read the XRP Ledger and XPR Network. Reconnect and try again.</p></body>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    )
  }
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(ASSET_CACHE)
  const cached = await cache.match(request)
  const refresh = fetch(request).then((response) => {
    if (cacheable(response)) return cache.put(request, response.clone()).then(() => response)
    return response
  })
  if (cached) {
    event.waitUntil(refresh.catch(() => {}))
    return cached
  }
  try {
    return await refresh
  } catch (error) {
    return Response.error()
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  let url
  try {
    url = new URL(request.url)
  } catch {
    return
  }
  if (url.origin !== self.location.origin) return
  // Never cache the service worker or the manifest; the browser checks them itself.
  if (url.pathname === "/sw.js" || url.pathname.endsWith(".webmanifest")) return
  if (isHtmlRequest(request, url)) {
    event.respondWith(networkFirstPage(request))
    return
  }
  if (isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(request, event))
  }
  // Anything else same-origin (e.g. JSON) goes to the network untouched.
})
