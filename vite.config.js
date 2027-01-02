import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import { nodePolyfills } from "vite-plugin-node-polyfills"
import { siteConfig } from "./site.config.js"

const root = dirname(fileURLToPath(import.meta.url))

const pages = {
  "index.html": {
    title: siteConfig.siteName,
    description: siteConfig.description,
  },
  "start.html": {
    title: "Get Started — West Star Launch",
    description: "A step-by-step guide for beginners: create an XRP Ledger wallet with Xaman, buy your first XRP, and optionally add a WebAuth wallet.",
  },
  "order.html": {
    title: `Order · ${siteConfig.siteName}`,
    description: `Order an XRPL token setup from ${siteConfig.siteName}. You keep the keys and sign every step.`,
  },
  "setup.html": {
    title: `Setup · ${siteConfig.siteName}`,
    description: `Guided XRPL token setup from ${siteConfig.siteName}. Each step is signed in your wallet.`,
  },
  "trust.html": {
    title: "Set a Trust Line · " + siteConfig.siteName,
    description: "Add a listed XRP Ledger token to your wallet by setting a trust line. You approve every transaction in your own wallet.",
  },
  "wallet.html": {
    title: `West Star Wallet · ${siteConfig.siteName}`,
    description: "Your read-only West Star Wallet: XRP and reserves, tokens, AMM liquidity, escrows, offers, and recent activity, live from the XRP Ledger.",
  },
  "liquidity.html": {
    title: `Liquidity · ${siteConfig.siteName}`,
    description: `Learn the XRPL AMM, then sign a token/XRP pool in your own wallet.`,
  },
  "xpr.html": {
    title: `XPR Network and Metal X · ${siteConfig.siteName}`,
    description: `Create your own XPR Network account in WebAuth and learn the Metal X bridge and lending, with ${siteConfig.siteName}.`,
  },
  "learn.html": {
    title: `Learn · ${siteConfig.siteName}`,
    description: `Metal X Lending, Metal Blockchain, FedNow, and a plain explanation of layer 0, layer 1, and layer 2.`,
  },
  "story.html": {
    title: `Our Story · ${siteConfig.siteName}`,
    description: siteConfig.showOurStory
      ? `Story page for ${siteConfig.siteName}.`
      : `${siteConfig.siteName}.`,
  },
  "card.html": {
    title: "West Star Card — Join the waitlist",
    description: "Join the free waitlist for the planned West Star Card, a debit card you could top up with stablecoins (RLUSD, USDC, XMD) from your XRPL or XPR Network wallet. Not available yet.",
  },
  "faq.html": {
    title: `FAQ · ${siteConfig.siteName}`,
    description: `Questions about custody, fees, reserves, and the AMM at ${siteConfig.siteName}.`,
  },
  "swap.html": {
    title: `Swap (Private Preview) · ${siteConfig.siteName}`,
    description: "Private preview of the West Star Launch swap page. Not publicly listed.",
  },
  "verify.html": {
    title: "Verification Gate (Private Preview) · " + siteConfig.siteName,
    description: "Private preview of the West Star Launch KYC and KYB verification gate. Not publicly listed.",
  },
  "client-toml.html": {
    title: `Create Your xrp-ledger.toml File — For West Star Launch Clients · ${siteConfig.siteName}`,
    description: "Client tool for West Star Launch customers to create their xrp-ledger.toml file. Not part of the public menu.",
  },
  "owner-hub.html": {
    title: `Owner Hub · ${siteConfig.siteName}`,
    description: "Owner hub for West Star Launch tools, dashboards, and client links. Not part of the public menu.",
  },
  "owner-toml.html": {
    title: `Owner toml · ${siteConfig.siteName}`,
    description: "Owner tool for preparing an xrp-ledger.toml file. Not part of the public menu.",
  },
}

function pageUrl(filename) {
  const path = !filename || filename === "index.html" ? "" : filename
  return `${siteConfig.siteUrl}/${path}`
}

function htmlBrand() {
  return {
    name: "html-brand",
    transformIndexHtml(html, ctx) {
      const name = (ctx.filename || "").split(/[/\\]/).pop()
      const page = pages[name] || pages["index.html"]
      return html
        .replaceAll("__PAGE_TITLE__", page.title)
        .replaceAll("__PAGE_DESCRIPTION__", page.description)
        .replaceAll("__THEME_COLOR__", siteConfig.colors.background)
        .replaceAll("__SITE_NAME__", siteConfig.siteName)
        .replace(
          "</head>",
          `<link rel="canonical" href="${pageUrl(name)}">
  <meta property="og:url" content="${pageUrl(name)}">
  <meta property="og:image" content="${siteConfig.siteUrl}/hero/ace-og.jpg">
  <meta property="og:image:alt" content="West Star Launch Ace of Swords">
  <link rel="manifest" href="/manifest.webmanifest">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="apple-mobile-web-app-title" content="West Star">
  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
</head>`,
        )
        .replace("</head>", analyticsTag() + "</head>")
    },
  }
}

// Cookieless analytics script, added to the <head> of every page when configured.
function analyticsTag() {
  const a = siteConfig.analytics
  if (!a?.scriptUrl || !a?.websiteId) return ""
  return `  <script defer src="${a.scriptUrl}" data-website-id="${a.websiteId}"></script>\n`
}

export default defineConfig({
  base: "./",
  plugins: [
    nodePolyfills({
      include: ["buffer"],
      globals: { Buffer: true, global: false, process: false },
    }),
    htmlBrand(),
  ],
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        Object.keys(pages).map((file) => [file.replace(".html", ""), resolve(root, file)]),
      ),
    },
  },
})
