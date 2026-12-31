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
  // Currency code: 40-character hex form of "WSTAR".
  currency: "5753544152000000000000000000000000000000",
  // WSTAR was minted on XRPL Mainnet on Dec 22, 2026: fixed supply 10,000,000, issuer permanently blackholed.
  live: true,
  // Token Info verification badge (see TOKEN_VERIFICATION_BADGES in content/kyc.js).
  verification: "platform-verified",
  // This wallet created and funded both the WSTAR issuer and distribution accounts on XRPL Mainnet.
  creatorWallet: "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W",
  accent: "#f3d27a",
  glyph: "★",
  logo: "logos/wstar.webp",
  info: {
    category: "Platform Token",
    description: "WSTAR is the West Star Launch platform token on the XRP Ledger. Fixed supply of 10,000,000 WSTAR, and the issuer account is permanently blackholed, so no more can ever be created.",
    website: "https://weststarlaunch.com",
    githubSite: "",
    xUrl: "",
  },
}

export const SWAP_TOKENS = [
  { id: "xrp", symbol: "XRP", name: "XRP (native)", currency: "XRP", issuer: "", native: true, verification: "native", accent: "#7ee7ff", glyph: "✕", logo: "logos/xrp.svg",
    info: {
      category: "Native Coin",
      description: "XRP is the native coin of the XRP Ledger. It pays network fees and settles in seconds, and every token on this page trades against it.",
      website: "https://xrpl.org",
      githubSite: "",
      xUrl: "",
    } },
  { id: "rlusd", symbol: "RLUSD", name: "Ripple USD", currency: "524C555344000000000000000000000000000000", issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De", verification: "official-stablecoin", accent: "#9fb4ff", glyph: "R", logo: "logos/rlusd.svg",
    info: {
      category: "Stablecoin",
      description: "RLUSD (Ripple USD) is Ripple's US dollar stablecoin, issued on the XRP Ledger.",
      website: "https://ripple.com/solutions/stablecoin/",
      githubSite: "",
      xUrl: "https://x.com/Ripple",
    } },
  { id: "usdc", symbol: "USDC", name: "Circle USDC", currency: "5553444300000000000000000000000000000000", issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE", verification: "official-stablecoin", accent: "#6fb7ff", glyph: "$", logo: "logos/usdc.svg",
    info: {
      category: "Stablecoin",
      description: "USDC is Circle's US dollar stablecoin. On the XRP Ledger it is issued by Circle.",
      website: "https://www.circle.com/usdc",
      githubSite: "",
      xUrl: "https://x.com/circle",
    } },
  { id: "rch", verification: "creator-kyc-verified", symbol: "RCH", name: "The Real ChristoSophia", currency: "RCH", issuer: "r4Qeko4Mxa8NQbijgYg9XnrbKLy5QQVm2f", accent: "#c9a6ff", glyph: "✦", logo: "logos/rch.jpg",
    info: {
      category: "Community Token",
      description: "RCH, The Real ChristoSophia token on the XRP Ledger.",
      website: "",
      githubSite: "https://horus81.github.io/",
      xUrl: "",
    } },
  // McCoyCoin's issuer is black-holed; creatorWallet is the wallet that created it. Its badge follows that wallet's live Didit status.
  // McCoyCoin's currency is the 40-character hex form of "McCoyCoin", checked on Mainnet on Dec 21, 2026.
  { id: "mccoy", verification: "kyb-pending", creatorWallet: "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7", symbol: "McCoyCoin", name: "Real McCoy Body Works", currency: "4D63436F79436F696E0000000000000000000000", issuer: "r9oppdM73kxXUMZjAtnryVp3Mz6r82y7dF", accent: "#ff9f7a", glyph: "M", logo: "logos/mccoy.png",
    info: {
      category: "Community Token",
      description: "McCoyCoin from Real McCoy Body Worx, an auto body shop in Imperial, MO. Reissued December 5, 2026 with a fixed supply of 1,000,000,000 (issuer black-holed); 400,000,000 locked in 8 escrows unlocking every 3 months through December 2028.",
      website: "https://www.realmccoybodyworx.com/",
      githubSite: "https://clouserbryan13-bot.github.io/mccoycoin/",
      xUrl: "https://x.com/RealMcCoybodywo",
    } },
  // SLHI (Sleepy Hollow Investments): issuer and currency checked on Mainnet and in the issuer domain TOML on Dec 21, 2026.
  // The same creator wallet funded the black-holed SLHI issuer; its badge follows that wallet's live Didit status.
  { id: "slhi", verification: "kyb-pending", creatorWallet: "rnLirUHNFJzpBJufYPjLZSnKBo6rgr5Pn7", symbol: "SLHI", name: "Sleepy Hollow Investments", currency: "534C484900000000000000000000000000000000", issuer: "rHnDML8gURw1T9V1grtf4f966LAsyrmNq4", accent: "#ff5f6d", glyph: "S", logo: "logos/slhi.jpg",
    info: {
      category: "Community Token",
      description: "SLHI, the token of Sleepy Hollow Investments, founded by Bryan Clouser. Fixed supply of 1,000,000,000.",
      // Sent by Sleepy Hollow Investments for the swap page on Dec 21, 2026 (also listed in the issuer TOML).
      website: "",
      githubSite: "https://clouserbryan13-bot.github.io/slhi/",
      xUrl: "https://x.com/RealMcCoybodywo",
    } },
  // MCH (Ark Angel Michael): currency MCH and logo from the issuer domain TOML at dparrbusch.github.io, checked Dec 21, 2026.
  { id: "mch", verification: "creator-kyc-verified", symbol: "MCH", name: "Ark Angel Michael", currency: "MCH", issuer: "rsX7fQMqFQqGb4HWbXK99ZgxUgSAzX73b6", accent: "#8fe388", glyph: "A", logo: "logos/mch.jpg",
    info: {
      category: "Community Token",
      description: "Believe or not, even Ark Angels have days like these. Forgotten? No!! Just distracted is all. The Most High always has your back!!",
      website: "",
      githubSite: "https://dparrbusch.github.io/",
      xUrl: "",
    } },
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
  { id: "xpr", name: "XPR Network", role: "Blockchain", text: "The XPR Network blockchain, where the Metal ecosystem lives and trades.", glyph: "◈", accent: "#8f7bff", logo: "logos/xpr.png" },
  { id: "webauth", name: "WebAuth", role: "Wallet sign-in", text: "Sign in and approve each swap with your own WebAuth wallet. Your keys stay yours.", glyph: "◎", accent: "#5fe0c8", logo: "logos/webauth.png" },
  { id: "metalx", name: "Metal X", role: "DEX & cross-chain bridge", text: "The Metal X decentralized exchange and its cross-chain bridge for moving assets.", glyph: "✕", accent: "#e7d7a8", logo: "logos/metalx.png" },
  { id: "xmd", name: "Metal Dollar (XMD)", role: "Stablecoin", text: "The Metal Dollar stablecoin on XPR Network.", glyph: "$", accent: "#7fd1ff", logo: "logos/xmd.png" },
  { id: "metal", name: "Metal DAO (METAL)", role: "DAO token", text: "The METAL governance token of Metal DAO.", glyph: "◆", accent: "#ffb27a", logo: "logos/mtl.png" },
]

/**
 * Token Info card links. Each token above has an "info" block:
 *   category     short tag, for example "Community Token" or "Stablecoin"
 *   description  plain-English text shown on the card
 *   website      company website (button "Company Website"; "Official Website" for XRP and stablecoins)
 *   githubSite   GitHub Pages or project site (button "GitHub / Project Site")
 *   xUrl         X (Twitter) profile, only when verified (button "X (Twitter)")
 * Leave any link "" and its button is hidden. Only add links you have checked.
 */
