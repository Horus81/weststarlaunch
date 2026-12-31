// Single source of truth for token outline and glow colors across West Star Launch.
// Colors come from the existing Swap outlines; other XPR tokens use their existing logo artwork.
import { SWAP_TOKENS, WSTAR, PHASE2_FEATURES } from "../../content/swap.js"
const LOCAL_XPR_LOGOS = {
  "eosio.token:XPR": "./logos/xpr.png",
  "xmd.token:XMD": "./logos/xmd.png",
  "xtokens:XXLM": "./logos/xlm.svg",
  "xtokens:XLUNR": "./logos/xlunr.svg",
  "xtokens:XETH": "./logos/xeth.svg",
  "xtokens:XBTC": "./logos/xbtc.svg",
  "xtokens:XUSDC": "./logos/xusdc.svg",
  "xtokens:XDOGE": "./logos/xdoge.svg",
  "xtokens:XHBAR": "./logos/xhbar.svg",
  "xtokens:XXRP": "./logos/xrp.svg",
  "xtokens:METAL": "./logos/xmetal.svg",
  "xtokens:XLTC": "./logos/xltc.svg",
  "xtokens:XADA": "./logos/xada.svg",
  "xtokens:XEOS": "./logos/xeos.svg",
  "xtokens:XBNB": "./logos/xbnb.svg",
  "xtokens:XUSDT": "./logos/xusdt.svg",
  "loan.token:LOAN": "./logos/loan.svg",
}
import { KNOWN_LOGOS } from "./wallet-logos.js"

export const DEFAULT_TOKEN_GLOW = "#e7d7a8"
export const CUSTOM_TOKEN_GLOW = "#d6def5"

const phase2 = (id) => PHASE2_FEATURES.find((item) => item.id === id).accent
const swapAccent = (id) => SWAP_TOKENS.find((item) => item.id === id).accent

export const TOKEN_GLOW_COLORS = Object.freeze({
  ...Object.fromEntries(SWAP_TOKENS.map((t) => [t.symbol.toUpperCase(), t.accent])),
  // WSTAR's coin on Swap has a white highlight ring.
  WSTAR: "#ffffff",
  XPR: phase2("xpr"),
  XMD: phase2("xmd"),
  METAL: phase2("metal"),
  METALX: phase2("metalx"),
  WEBAUTH: phase2("webauth"),
  XXRP: swapAccent("xrp"),
  XUSDC: swapAccent("usdc"),
  USDT: "#83c5b2",
  XUSDT: "#83c5b2",
  LOAN: "#b690f4",
  BTC: "#f9ac50",
  XBTC: "#f9ac50",
  ETH: "#859bee",
  XETH: "#859bee",
  XDOGE: "#bb9f38",
  XLTC: "#9cb0cf",
  XADA: "#849cd1",
  XEOS: "#c0c0c0",
  XBNB: "#f6cb62",
  XLUNR: "#8267e3",
  XXLM: "#ffffff",
  XHBAR: "#bdbdbd",
})

const aliases = new Map([
  ...SWAP_TOKENS.map((t) => [t.id.toUpperCase(), t.symbol.toUpperCase()]),
  ["MCCOY", "MCCOYCOIN"],
  ["WSTAR", "WSTAR"],
])

export function knownGlowToken(value) {
  const key = String(value ?? "").trim().toUpperCase()
  const symbol = Object.hasOwn(TOKEN_GLOW_COLORS, key) ? key : aliases.get(key)
  return symbol && Object.hasOwn(TOKEN_GLOW_COLORS, symbol) ? symbol : ""
}

export function tokenGlowColor(value) {
  const key = knownGlowToken(value)
  return key ? TOKEN_GLOW_COLORS[key] : ""
}

const basename = (src) => String(src || "").split("?")[0].split("#")[0].split("/").pop()

const logoMap = new Map()
export const TOKEN_GLOW_LOGOS = Object.freeze(Object.fromEntries([
  ...Object.entries(LOCAL_XPR_LOGOS).map(([key, logo]) => [key.split(":")[1].toUpperCase(), logo]),
  ...PHASE2_FEATURES.filter((t) => knownGlowToken(t.id)).map((t) => [knownGlowToken(t.id), "./" + t.logo]),
  ...KNOWN_LOGOS.map((t) => [t.symbol.toUpperCase(), t.logo]),
  ["WSTAR", "./" + WSTAR.logo],
]))

for (const [key, logo] of Object.entries(LOCAL_XPR_LOGOS)) logoMap.set(basename(logo), key.split(":")[1].toUpperCase())
for (const item of PHASE2_FEATURES) {
  const key = knownGlowToken(item.id)
  if (key) logoMap.set(basename(item.logo), key)
}
for (const item of KNOWN_LOGOS) logoMap.set(basename(item.logo), item.symbol.toUpperCase())
logoMap.set("wstar.png", "WSTAR")
logoMap.set("wstar.webp", "WSTAR")
logoMap.set("rlusd.png", "RLUSD")

export function tokenFromLogo(src) {
  const text = String(src || "")
  if (!text.includes("logos/")) return ""
  try {
    const url = new URL(text, typeof location !== "undefined" ? location.href : "https://weststarlaunch.com/")
    const origin = typeof location !== "undefined" ? location.origin : "https://weststarlaunch.com"
    if (url.origin !== origin) return ""
  } catch {
    return ""
  }
  return logoMap.get(basename(text)) || ""
}

export function tokenFromTrustline(key) {
  const [currency, issuer] = String(key || "").split(":")
  const found = [WSTAR, ...SWAP_TOKENS].find((t) => t.issuer && t.issuer === issuer && String(t.currency).toUpperCase() === String(currency).toUpperCase())
  return found ? found.symbol.toUpperCase() : ""
}

export function glowAttributes(value) {
  const token = knownGlowToken(value)
  return token ? { "data-glow-token": token } : {}
}
