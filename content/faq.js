import { packageIncludes } from "./package.js"
import { returningClientRateLabel } from "../src/lib/fee.js"

export const swapPage = "./swap.html"

/** Shown beside the toml logo note and in the FAQ. */
export const tomlLogoNote = "Wallets and explorers such as Xaman and XRPLMeta read your token's logo and details from the xrp-ledger.toml file, and they can take time to pick it up. Your package includes a verified listing on West Star Swap, plus xrp-ledger.toml explorer metadata for free indexing on Xaman and XRPLMeta. Optional paid third-party explorer listings are separate and up to you if you ever choose one."

/** FAQ copy. Edit the questions and answers here. */
export const faqEntries = [
  {
    q: "Do you hold my token or my XRP?",
    a: "No. You create the accounts in your own wallet. The tokens are issued to an account you control. The service fee is a payment you approve. After that, the site does not hold a balance for you.",
  },
  {
    q: "Will you ask for my secret key or recovery phrase?",
    a: "No. There is nowhere to type one. XRPL transactions are signed in Xaman, or in GemWallet or Crossmark if you use those. An XPR Network account is created in the official WebAuth app. If a page asks you to paste a recovery phrase into this site, stop.",
  },
  {
    q: "What will I pay, and what happens next?",
    a: "The package fee is the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee), kept by West Star Launch. It includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata. You also need your own XRP for account reserves, small ledger fees, and any liquidity you choose to add. A website for the toml file is optional, and hosting is yours if you want one. You sign in your own wallet. The order page lists every one of these before you pay.",
    link: { href: "./order.html#what-youll-pay", label: "What you'll pay and what to expect" },
  },
  {
    q: "How can I pay?",
    a: "The fee is the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee). Pay in any ONE of these ways, and check the network before you send. Double-check the address. Crypto payments can't be reversed.",
    items: [
      "XRP on the XRP Ledger Mainnet, to rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N. The amount is $700 at the live XRP price plus a 1% buffer, rounded up to 0.01 XRP. It is locked when you tap Pay. If there is no live price, XRP payment is switched off and you use another option.",
      "USDC (Circle) on the XRP Ledger Mainnet: 700 USDC to rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N. Only Circle's issuer rGm7WCVp9gb4jZHWTEtGUr4dd74z2XuWhE counts. A lookalike token named USDC from another issuer is not payment.",
      "RLUSD (Ripple) on the XRP Ledger Mainnet: 700 RLUSD to rsWYqVF4VSBgQoKKiZEArf1ipnYAHde53N. Only Ripple's issuer rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De counts. A lookalike token named RLUSD from another issuer is not payment.",
      "USDC on Ethereum, Ethereum network ONLY: 700 USDC. Sending on Base, Solana, Polygon, Tron or any other network may be lost forever. The address is shown on the order page after you confirm the network. You paste the transaction hash, and the order is saved as payment submitted, awaiting the owner's confirmation.",
      "Metal Dollar (XMD) or USDT (XUSDT) on XPR Network only: 700 of either to the account christopherw, with your order id as the memo. You paste the transaction id, and the order is saved as payment submitted, awaiting the owner's confirmation.",
      "For the XRP Ledger options you approve the payment in Xaman. The site then reads the ledger and checks the destination, the coin and issuer, and that the amount delivered is at least what is required. Only then is the order marked paid.",
    ],
  },
  {
    q: "What am I paying for?",
    a: "One package, and one fee: the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee). The amount is shown on the order page before you pay. It is not an investment, and it is not a promise that a token or a loan will earn anything. The package includes:",
    items: packageIncludes,
  },
  {
    q: "I'm a returning client and want to launch another token. Do I pay the full fee again?",
    a: "Returning verified clients get 50% off when launching another token: the " + returningClientRateLabel() + ", for each additional token launch by the same verified business. You do not need to redo KYC/KYB through the Gates of Lera unless your business entity changed. The new token's [[ACCOUNTS]] and [[CURRENCIES]] blocks are added to your existing xrp-ledger.toml file, so you do not need a second website. The order page charges the current launch rate, so contact West Star Launch before you pay for an additional token and we will apply the returning-client rate.",
    link: { href: "./order.html#what-youll-pay", label: "What you'll pay and what to expect" },
  },
  {
    q: "Can I mint more of a token I already launched?",
    a: "Yes, if you did not blackhole the issuer. You own your issuer wallet, so you can mint more supply of that same existing token yourself, and that only costs the tiny XRP Ledger network fee. There is no new West Star Launch fee unless you want hands-on help. A blackholed issuer is permanently locked and cannot issue more. Minting more of the same token is different from launching another, separate token, which is a new launch at the returning-client rate.",
  },
  {
    q: "Why are there two accounts?",
    a: "One account is the issuer. It creates the token. The other is the distribution account. It holds the supply and can put some of it into the AMM. Keeping those jobs on two accounts is the usual setup, and it is what makes a later lock of the issuer possible.",
  },
  {
    q: "What is the XRP reserve?",
    a: "The ledger makes each account keep a base amount of XRP, plus a bit more for each item it owns, such as a trust line. Those amounts change when the network votes to change them. This site reads the current numbers from the ledger. It does not use a fixed guess. You cannot spend the reserve. Leave it in the account.",
  },
  {
    q: "What does Testnet mean?",
    a: "Testnet is a practice ledger. The XRP there has no market value. Mainnet is the real ledger. The banner at the top tells you which one is selected. The site starts on Testnet. Switch only when you mean to use real XRP.",
  },
  {
    q: "What happens if I blackhole the issuer?",
    a: "The issuer account is permanently locked. Nobody, including you, can sign from it again. You cannot issue more, freeze balances, or change its settings. Tokens already held by the distribution account keep working. The site asks you to confirm because this cannot be undone.",
  },
  {
    q: "What is an AMM?",
    a: "An automated market maker is a pool of two assets that trades at a price set by the ratio of the amounts in the pool. On the XRP Ledger the pool is built into the ledger. You can pool your token with XRP. You receive LP tokens that stand for your share.",
  },
  {
    q: "Can I lose money by adding liquidity?",
    a: "Yes. If the price of your token moves against XRP, the pool rebalances. You can end up with a different mix than you started with, and that mix can be worth less than simply holding the original amounts. Trading fees paid by other people go into the pool, and they might not make up the difference. Nothing here promises a gain.",
  },
  {
    q: "What is token escrow?",
    a: "It locks tokens on the XRP Ledger until a date. They do not release themselves. After the unlock time, someone has to submit a finish transaction. For your token, the issuer first turns on Allow Trust Line Locking. A longer reading, with the sources, is on the Learn page. Escrow setup coaching is part of the package. The default in the order form is off.",
  },
  {
    q: "What is clawback?",
    a: "It lets the issuer take tokens back. It only makes sense if the token works like store credit, such as points, a gift card, or coupons you redeem. Leave it off if you want people to buy, hold, trade, or provide liquidity. It has to be chosen before any trust line, and it cannot be turned off. The default is off. The Learn page has the full guide.",
  },
  {
    q: "What is the xrp-ledger.toml file?",
    a: "It is a small public text file on your website so wallets can show your account and token details. Preparing and checking that file is part of the package. Publishing it does not, by itself, prove you own the account. The usual check is that the account's domain on the ledger matches the site that serves the file.",
  },
  {
    q: "Is a token listing included in the fee?",
    a: "Yes. The package fee, now the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee), includes a verified listing on West Star Swap, plus xrp-ledger.toml explorer metadata for free indexing on Xaman and XRPLMeta. The whole fee stays with West Star Launch. Optional paid third-party explorer listings are separate and up to you if you ever choose one.",
    link: { href: swapPage, label: "West Star Swap" },
  },
  {
    q: "When will my logo show in wallets and explorers?",
    a: tomlLogoNote,
    link: { href: swapPage, label: "West Star Swap" },
  },
  {
    q: "What is the XPR service?",
    a: "It is coaching, included in the same package, for an XPR Network account you create in WebAuth, a bridge deposit of XRP on Metal X, and an explanation of Metal X Lending. The connect button only reads a public account name and balances. Lending can liquidate collateral. Rates change. It is not a promise of interest.",
  },
]
