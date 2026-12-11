import { siteConfig } from "../../site.config.js"
import { NETWORKS } from "./network.js"
import { isUuid } from "./order.js"
import { mapWalletNetwork } from "./network.js"

let xumm = null
let ready = null
let lastError = null

export const XAMAN_ORIGIN = "https://weststarlaunch.com"

export function xamanKeyReady(config = siteConfig) {
  return isUuid(config.xamanApiKey)
}

export function xamanRedirectUrl(pageUrl = globalThis.location?.href, siteUrl = siteConfig.siteUrl) {
  const site = new URL(siteUrl)
  if (site.origin !== XAMAN_ORIGIN) {
    throw new Error("Xaman sign-in returns to https://weststarlaunch.com.")
  }
  const home = `${site.origin}/`
  if (!pageUrl) return home
  try {
    const here = new URL(pageUrl)
    if (here.origin !== site.origin) return home
    return `${site.origin}${here.pathname}${here.search}`
  } catch {
    return home
  }
}

export function applyXamanRedirect() {
  const redirectUrl = xamanRedirectUrl()
  const config = globalThis.window?._XummPkce?.pkce?.config
  if (config) config.redirect_uri = redirectUrl
  return redirectUrl
}

export async function xamanClient() {
  if (!xamanKeyReady()) {
    throw new Error(import.meta.env?.DEV
      ? "Add your Xaman public API key in site.config.js. Do not add the API secret."
      : "Xaman sign-in isn't turned on yet.")
  }
  if (!xumm) {
    const imported = await import("xumm/dist/browser.js")
    const Xumm = imported.default || imported.Xumm || imported
    ready = new Promise((resolve) => {
      const finish = () => resolve(xumm)
      try {
        xumm = new Xumm(siteConfig.xamanApiKey.trim())
        applyXamanRedirect()
      } catch (error) {
        lastError = error
        resolve(null)
        return
      }
      xumm.on("ready", finish)
      xumm.on("success", finish)
      xumm.on("retrieved", finish)
      xumm.on("error", (error) => {
        lastError = error
        finish()
      })
      setTimeout(finish, 2500)
    })
  }
  await ready
  if (!xumm) throw lastError || new Error("Xaman could not start.")
  return xumm
}

export async function readXamanSession() {
  if (!xamanKeyReady()) return null
  try {
    const client = await xamanClient()
    const account = await client.user.account
    if (!account) return null
    const networkType = await client.user.networkType
    return {
      provider: "xaman",
      account,
      networkId: mapWalletNetwork(networkType),
      networkType: networkType || "",
    }
  } catch {
    return null
  }
}

export async function connectXaman() {
  const client = await xamanClient()
  applyXamanRedirect()
  await client.authorize()
  return readXamanSession()
}

export async function disconnectXaman() {
  if (!xumm) return
  await xumm.logout()
}

export function xamanError() {
  if (!lastError) return ""
  return lastError?.message || String(lastError)
}

export async function createXamanPayload({ tx, instruction, identifier, networkId }) {
  const client = await xamanClient()
  const account = await client.user.account
  if (!account || !client.payload?.create) {
    throw new Error("Connect Xaman before asking it to sign.")
  }
  const network = NETWORKS[networkId]
  if (!network) throw new Error("Unknown network.")
  applyXamanRedirect()
  const returnUrl = xamanRedirectUrl()
  const created = await client.payload.create({
    txjson: tx,
    custom_meta: {
      instruction: String(instruction).slice(0, 280),
      identifier: String(identifier || "").slice(0, 60),
    },
    options: {
      submit: true,
      expire: 10,
      force_network: network.xamanNetwork,
      return_url: { app: returnUrl, web: returnUrl },
    },
  })
  if (created?.error) {
    throw new Error(created.error.message || "Xaman rejected the signature request.")
  }
  if (!created?.uuid) throw new Error("Xaman did not return a signature request.")
  return {
    uuid: created.uuid,
    qr: httpsOnly(created.refs?.qr_png),
    openUrl: httpsOnly(created.next?.always),
    pushed: Boolean(created.pushed),
  }
}

export async function readXamanPayload(uuid) {
  const client = await xamanClient()
  return client.payload.get(uuid)
}

function httpsOnly(value) {
  try {
    const url = new URL(value)
    return url.protocol === "https:" ? url.toString() : ""
  } catch {
    return ""
  }
}
