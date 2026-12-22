import { siteConfig } from "../../site.config.js"

let active = null

/**
 * WebAuth shows the requesting app by looking up transportOptions.requestAccount on XPR Network
 * and displaying that account's profile name and avatar. It must be a real XPR account name.
 * "West Star Launch" is not an account name, so WebAuth showed the app as unknown.
 * christopherw is the site owner's XPR account, whose profile has a name and avatar.
 */
export const WEBAUTH_REQUEST_ACCOUNT = "christopherw"
export const WEBAUTH_APP_LOGO = siteConfig.siteUrl.replace(/\/$/, "") + "/logos/wstar.png"

export async function connectWebAuth(networkId) {
  const chain = chainFor(networkId)
  const sdk = await loadSdk()
  const result = await sdk({
    linkOptions: {
      chainId: chain.chainId,
      endpoints: [chain.endpoint],
    },
    transportOptions: { requestAccount: WEBAUTH_REQUEST_ACCOUNT },
    selectorOptions: {
      appName: siteConfig.siteName,
        appLogo: WEBAUTH_APP_LOGO,
        enabledWalletTypes: ["webauth", "proton"],
    },
  })
  return remember(result, chain, networkId)
}

export async function restoreWebAuth(networkId) {
  const chain = chainFor(networkId)
  const sdk = await loadSdk()
  try {
    const result = await sdk({
      linkOptions: {
        chainId: chain.chainId,
        endpoints: [chain.endpoint],
        restoreSession: true,
      },
      transportOptions: { requestAccount: WEBAUTH_REQUEST_ACCOUNT },
      selectorOptions: {
        appName: siteConfig.siteName,
        appLogo: WEBAUTH_APP_LOGO,
        enabledWalletTypes: ["webauth", "proton"],
        showSelector: false,
      },
    })
    if (!result?.session?.auth?.actor) return null
    return remember(result, chain, networkId)
  } catch {
    return null
  }
}

export async function disconnectWebAuth() {
  if (active?.link && active.auth) {
    await active.link.removeSession(siteConfig.siteName, active.auth).catch(() => {})
  }
  active = null
}

async function remember(result, chain, networkId) {
  const auth = result?.session?.auth
  if (!auth?.actor) throw new Error("WebAuth did not share an account name.")
  active = { link: result.link, auth }
  const balances = await readBalances(chain.endpoint, auth.actor)
  return {
    account: String(auth.actor),
    permission: String(auth.permission || ""),
    balances,
    networkId,
  }
}

async function readBalances(endpoint, account) {
  const queries = [
    ["eosio.token", "XPR"],
    ["xtokens", "XXRP"],
  ]
  const lines = []
  for (const [code, symbol] of queries) {
    const response = await fetch(`${endpoint}/v1/chain/get_currency_balance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, account, symbol }),
    })
    if (!response.ok) {
      lines.push(`${symbol}: the public RPC returned ${response.status}`)
      continue
    }
    const data = await response.json()
    if (Array.isArray(data) && data.length) lines.push(...data.map(String))
    else lines.push(`0 ${symbol}`)
  }
  return lines
}

function chainFor(networkId) {
  return siteConfig.xpr?.[networkId] || siteConfig.xpr.testnet
}

async function loadSdk() {
  const imported = await import("@proton/web-sdk")
  const sdk = imported.default
  if (typeof sdk !== "function") throw new Error("The XPR Web SDK did not load.")
  return sdk
}
