/**
 * West Star Launch — the only site settings file.
 *
 * Change the name, tagline, logo, colors, fees, XRP address,
 * contact email, disclaimer, and Xaman public API key here.
 * Then rebuild (or let GitHub Pages rebuild) and refresh.
 *
 * NEVER put a Xaman API secret, a seed, or a family seed in this file.
 * The public API key is safe to publish. The secret is not.
 */
export const siteConfig = {
  siteName: "West Star Launch",
  tagline: "A clear launch for your token, and a guided path onto XPR Network.",
  description:
    "West Star Launch is one package: an XRPL token you control, a toml file for it, AMM coaching, and a guided path onto XPR Network and Metal X. You pay the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee), then you sign in your own wallet.",
  // Leave blank to hide the footer line. Our Story stays off while showOurStory is false.
  tribute: "",
  showOurStory: false,
  disclaimer:
    "West Star Launch is a paid setup guide run by an individual. This is not financial advice, not an offer of securities, and not a promise of profit or any return. You own and control your token and your accounts. Lending and borrowing can be liquidated. You are responsible for what you issue and for the assets you spend. Blockchain transactions cannot be reversed.",
  logo: {
    wordmark: "West Star",
    mark: "Launch",
    monogram: "WS",
    imageUrl: "./mark.svg",
    alt: "West Star Launch",
  },
  colors: {
    background: "#070b18",
    backgroundElevated: "#10182c",
    surface: "#16213c",
    ink: "#f4f7ff",
    muted: "#b7c4de",
    gold: "#e7d7a8",
    goldBright: "#fff6d8",
    amber: "#7ee7ff",
    line: "#31456f",
    danger: "#c43b4e",
    success: "#8ee9c4",
    warning: "#e7d7a8",
  },
  // Live site. GitHub Pages reads public/CNAME. Xaman must allow this origin.
  siteUrl: "https://weststarlaunch.com",
  // Privacy-friendly, cookieless site analytics (Umami Cloud free Hobby tier).
  analytics: {
    provider: "umami",
    scriptUrl: "https://cloud.umami.is/script.js",
    websiteId: "bdef5c5c-7f40-4249-b68c-691ed4a3d8a1",
  },
  // The active package fee, in US dollars. The whole fee is kept by West Star Launch.
  // Founding Client Launch Rate: $700 for the first 10 businesses. The regular flat fee is $1,000.
  feeUsd: "700",
  regularFeeUsd: "1000",
  foundingClientLimit: 10,
  // Returning Client Rate: 50% off the regular $1,000 flat fee, so $500 for each additional
  // token launch by the same verified business. Shown as a note; the order page still charges feeUsd.
  returningClientFeeUsd: "500",
  returningClientDiscountPercent: 50,
  // Public XRP classic address that receives XRP, USDC and RLUSD on the XRP Ledger. It starts with r.
  feeAddress: "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N",
  // Every way to pay. Only these issuers, contracts and addresses are accepted.
  payment: {
    // The XRP amount is the dollar fee at the live price, plus this buffer, rounded up to 0.01 XRP.
    xrpBufferPercent: 1,
    xrplTokens: [
      {
        id: "usdc",
        symbol: "USDC",
        label: "USDC (Circle)",
        // The currency is the 40-character hex form of USDC.
        currency: "5553444300000000000000000000000000000000",
        issuer: "rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE",
        issuerName: "Circle",
        source: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
      },
      {
        id: "rlusd",
        symbol: "RLUSD",
        label: "RLUSD (Ripple)",
        // The currency is the 40-character hex form of RLUSD.
        currency: "524C555344000000000000000000000000000000",
        issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
        issuerName: "Ripple",
        source: "https://docs.ripple.com/products/stablecoin/developer-resources/rlusd-on-the-xrpl",
      },
    ],
    ethereum: {
      coin: "USDC",
      network: "Ethereum mainnet",
      address: "0x124D5a12d2f16A45899DC29C50dBc506B912B898",
      contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
      contractSource: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
    },
    xpr: {
      network: "XPR Network mainnet",
      account: "christopherw",
      tokens: [
        { symbol: "XMD", name: "Metal Dollar", contract: "xmd.token" },
        { symbol: "XUSDT", name: "USDT on XPR Network", contract: "xtokens" },
      ],
    },
  },
  // West Star Launch owner wallets. On the setup page, the $1,000 customer fee is waived
  // when the connected Xaman wallet is one of these, or when both the issuer and the
  // distribution account of the order are in this list. Customer wallets still pay.
  ownerWallets: [
    "rMa2PsPrPp7bs4XVtVjbgCvNVvLXDqwkgw", // WSTAR issuer
    "rBYHA8stoht12YwogvDLzQTuQVR7gRfDaN", // WSTAR distribution
    "rHsvzZYjA4f3qkjbChR9VnMwKS8TToqE2W", // Serapis main / RCH holder
    "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N", // West Star fee / payment wallet
  ],
  contact: {
    email: "aquarianstar2018@gmail.com",
    label: "Email",
  },
  // Shown to customers as (314) 635-8326. Call and text links use the +1 number.
  contactPhone: "+1 314 635 8326",
  // Public API key from https://apps.xumm.dev. Never put the API secret in this file.
  xamanApiKey: "f91ebc31-088a-40ab-ac0f-9dff701c9e1c",
  // Public chain endpoints for the read-only WebAuth connection. Testnet is the default.
  xpr: {
    testnet: {
      chainId: "71ee83bcf52142d61019d95f9cc5427ba6a0d7ff8accd9e2088ae2abeaf3d3dd",
      endpoint: "https://rpc.api.testnet.metalx.com",
    },
    mainnet: {
      chainId: "384da888112027f0321850a169f737c33e53b388aad48b5adace4bab97f437e0",
      endpoint: "https://proton.eosusa.io",
    },
  },
}
