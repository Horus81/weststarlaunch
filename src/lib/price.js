// Live XRP/USD price from free public sources that need no key and allow browser requests.
// Order: CoinGecko, then Bitstamp, then Kraken. If all fail, the caller asks the person to type a price.

export const PRICE_SOURCES = [
  {
    name: "CoinGecko",
    url: "https://api.coingecko.com/api/v3/simple/price?ids=ripple&vs_currencies=usd",
    parse: (data) => positive(data?.ripple?.usd),
  },
  {
    name: "Bitstamp",
    url: "https://www.bitstamp.net/api/v2/ticker/xrpusd/",
    parse: (data) => positive(data?.last),
  },
  {
    name: "Kraken",
    url: "https://api.kraken.com/0/public/Ticker?pair=XRPUSD",
    parse: (data) => {
      if (data?.error?.length) return null
      const first = Object.values(data?.result || {})[0]
      return positive(first?.c?.[0])
    },
  },
]

function positive(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 && n < 1e6 ? n : null
}

async function getJson(fetchFn, url, timeoutMs) {
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchFn(url, { signal: controller?.signal, cache: "no-store", headers: { accept: "application/json" } })
    if (!response.ok) throw new Error("HTTP " + response.status)
    return await response.json()
  } finally {
    if (timer) clearTimeout(timer)
  }
}

// Returns { price, source, at } for the first source that answers with a real number. Throws if none do.
export async function fetchXrpUsd({ fetchFn = globalThis.fetch, sources = PRICE_SOURCES, timeoutMs = 8000, now = () => new Date() } = {}) {
  const failures = []
  for (const source of sources) {
    try {
      const price = source.parse(await getJson(fetchFn, source.url, timeoutMs))
      if (price) return { price, source: source.name, at: now() }
      failures.push(source.name + ": no price in the reply")
    } catch (error) {
      failures.push(source.name + ": " + (error?.message || "failed"))
    }
  }
  throw new Error("No price source answered. " + failures.join("; "))
}
