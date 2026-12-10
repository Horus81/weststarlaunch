/**
 * West Graphics Digital — the only site settings file.
 *
 * Change the name, tagline, logo, colors, tribute, fee, XRP address,
 * contact email, disclaimer, and Xaman public API key here.
 * Then rebuild (or let GitHub Pages rebuild) and refresh.
 *
 * NEVER put a Xaman API secret, a seed, or a family seed in this file.
 * The public API key is safe to publish. The secret is not.
 */
export const siteConfig = {
  siteName: "West Graphics Digital",
  tagline: "Your XRPL token, set up in your own wallet.",
  description:
    "West Graphics Digital walks you through issuing a token on the XRP Ledger and adding liquidity on the AMM. You pay a service fee, then you sign every step in your own wallet.",
  tribute: "Carrying on the West Graphics name since the 1980s.",
  disclaimer:
    "West Graphics Digital is a paid setup guide run by an individual. This is not financial advice, not an offer of securities, and not a promise of profit or any return. You own and control your token and your accounts. You are responsible for what you issue and for the XRP you spend. Blockchain transactions cannot be reversed.",
  logo: {
    wordmark: "West Graphics",
    mark: "Digital",
    monogram: "WG",
    // Leave blank to use the wordmark. Or set an https URL, or a file in public/ such as "./logo.svg".
    imageUrl: "",
    alt: "West Graphics Digital",
  },
  colors: {
    background: "#14110e",
    backgroundElevated: "#1c1814",
    surface: "#262019",
    ink: "#f4efe6",
    muted: "#c8bba8",
    gold: "#e0b15c",
    goldBright: "#f3d48a",
    amber: "#d4784a",
    line: "#3f362c",
    danger: "#9d3b32",
    success: "#8eae78",
    warning: "#e0b15c",
  },
  // What the customer pays you, in XRP. Example: "25". Leave blank until you decide.
  feeXrp: "",
  // Your public XRP classic address. It starts with r. Never put a secret here.
  feeAddress: "",
  contact: {
    email: "",
    label: "Email",
  },
  // Public API key from https://apps.xumm.dev — not the API secret.
  xamanApiKey: "",
}
