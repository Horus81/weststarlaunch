/**
 * Swap page settings. This page is an unlisted private preview.
 *
 * XAMAN_API_KEY is Xaman's PUBLIC API key (a UUID). Never put the API secret here.
 * It starts as the site's existing public key in site.config.js. If it is blank or
 * not a UUID, live quotes still work and wallet signing shows a friendly note.
 */
import { siteConfig } from "../site.config.js"

export const XAMAN_API_KEY = String(siteConfig.xamanApiKey || "").trim()

/** Public XRPL Mainnet servers, tried in order. JSON-RPC first, then WebSocket. */
export const SWAP_SERVERS = [
  { name: "xrplcluster.com", rpc: "https://xrplcluster.com/", ws: "wss://xrplcluster.com" },
  // xrpl.ws and xrpl.link allow browser requests; s1/s2 only answer browsers over WebSocket.
  { name: "xrpl.ws", rpc: "https://xrpl.ws/", ws: "wss://xrpl.ws" },
  { name: "xrpl.link", rpc: "https://xrpl.link/", ws: "wss://xrpl.link" },
  { name: "s1.ripple.com", rpc: "https://s1.ripple.com/", ws: "wss://s1.ripple.com" },
  { name: "s2.ripple.com", rpc: "https://s2.ripple.com/", ws: "wss://s2.ripple.com" },
]

export const WSTAR = {
  id: "wstar",
  symbol: "WSTAR",
  name: "West Star Launch",
  issuer: "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw",
  // Currency code once issued. Leave "" until the token exists; the page then reads it from the issuer's trust lines.
  currency: "",
  // Flip to true once WSTAR is minted to turn the featured slot into a tradable token.
  live: false,
  accent: "#f3d27a",
  glyph: "★",
}

export const SWAP_TOKENS = [
  { id: "xrp", symbol: "XRP", name: "XRP (native)", currency: "XRP", issuer: "", native: true, accent: "#7ee7ff", glyph: "✕" },
  { id: "rlusd", symbol: "RLUSD", name: "Ripple USD", currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", accent: "#9fb4ff", glyph: "R" },
  { id: "usdc", symbol: "USDC", name: "Circle USDC", currency: "5553444300000000000000000000000000000000", issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE", accent: "#6fb7ff", glyph: "$" },
  { id: "rch", symbol: "RCH", name: "The Real ChristoSophia", currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f", accent: "#c9a6ff", glyph: "✦" },
  // McCoyCoin's currency is the 40-character hex form of "McCoyCoin", checked on Mainnet on Dec 21, 2026.
  { id: "mccoy", symbol: "McCoyCoin", name: "Real McCoy Body Works", currency: "4D63436F79436F696E0000000000000000000000", issuer: "rwXipFFZXSbDzwbQDicTfQBRpYxALqZkw3", accent: "#ff9f7a", glyph: "M" },
]

export const CUSTOM_TOKEN = { id: "custom", symbol: "Custom", name: "Custom XRPL token", accent: "#d6def5", glyph: "?" }

/** Tokens that can sit in the middle of a two-step route, for example XRP -> USDC -> McCoyCoin. */
export const BRIDGE_TOKEN_IDS = ["rlusd", "usdc", "xrp"]

export const SLIPPAGE_PRESETS = [0.5, 1, 2]

export const PRESET_AMOUNTS = {
  xrp: ["10", "50", "100", "500"],
  stable: ["10", "50", "100", "500"],
  token: ["1000", "10000", "100000", "1000000"],
}

export const PHASE2_FEATURES = [
  { id: "xpr", name: "XPR Network", role: "Blockchain", text: "The XPR Network blockchain, where the Metal ecosystem lives and trades.", glyph: "◈", accent: "#8f7bff" },
  { id: "webauth", name: "WebAuth", role: "Wallet sign-in", text: "Sign in and approve each swap with your own WebAuth wallet. Your keys stay yours.", glyph: "◎", accent: "#5fe0c8" },
  { id: "metalx", name: "Metal X", role: "DEX & cross-chain bridge", text: "The Metal X decentralized exchange and its cross-chain bridge for moving assets.", glyph: "✕", accent: "#e7d7a8" },
  { id: "xmd", name: "Metal Dollar (XMD)", role: "Stablecoin", text: "The Metal Dollar stablecoin on XPR Network.", glyph: "$", accent: "#7fd1ff" },
  { id: "metal", name: "Metal DAO (METAL)", role: "DAO token", text: "The METAL governance token of Metal DAO.", glyph: "◆", accent: "#ffb27a" },
]
