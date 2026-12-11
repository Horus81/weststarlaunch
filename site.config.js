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
    "West Star Launch is one package: an XRPL token you control, a toml file for it, AMM coaching, and a guided path onto XPR Network and Metal X. You pay a single fee in XRP, then you sign in your own wallet.",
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
  feeXrp: "1000",
  // Public XRP classic address that receives the fee. It starts with r.
  feeAddress: "rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N",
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
