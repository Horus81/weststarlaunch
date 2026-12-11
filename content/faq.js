import { packageIncludes } from "./package.js"

export const xpmarketSite = "https://xpmarket.com/"

/** Shown beside the toml logo note and in the FAQ. The $300 figure was not found on XPMarket's public pages. */
export const xpmarketLogoNote = "Explorers such as XPMarket read the logo from the xrp-ledger.toml file, and they can take time to pick it up. To get the logo showing quickly, XPMarket charges a fee, about $300 at last check. Check their site for the current price. That fee is paid to XPMarket. It is optional, and it is not included in the 1,000 XRP West Star Launch package."

/** FAQ copy. Edit the questions and answers here. */
export const faqEntries = [
  {
    q: "Do you hold my token or my XRP?",
    a: "No. You create the accounts in your own wallet. The tokens are issued to an account you control. The service fee is a normal XRP payment you approve. After that, the site does not hold a balance for you.",
  },
  {
    q: "Will you ask for my secret key or recovery phrase?",
    a: "No. There is nowhere to type one. XRPL transactions are signed in Xaman, or in GemWallet or Crossmark if you use those. An XPR Network account is created in the official WebAuth app. If a page asks you to paste a recovery phrase into this site, stop.",
  },
  {
    q: "What will I pay, and what happens next?",
    a: "The package fee is 1,000 XRP, and its dollar value moves with the price of XRP. You also need your own XRP for account reserves, small ledger fees, and any liquidity you choose to add. An XPMarket logo refresh is optional and is not in the package. A website for the toml file is optional, and hosting is yours if you want one. You sign in your own wallet. The order page lists every one of these before you pay.",
    link: { href: "./order.html#what-youll-pay", label: "What you'll pay and what to expect" },
  },
  {
    q: "What am I paying for?",
    a: "One package, and one fee in XRP. The amount is shown on the order page before you pay. It is not an investment, and it is not a promise that a token or a loan will earn anything. The package includes:",
    items: packageIncludes,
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
    q: "When will my logo show on XPMarket?",
    a: xpmarketLogoNote,
    link: { href: xpmarketSite, label: "XPMarket" },
  },
  {
    q: "What is the XPR service?",
    a: "It is coaching, included in the same package, for an XPR Network account you create in WebAuth, a bridge deposit of XRP on Metal X, and an explanation of Metal X Lending. The connect button only reads a public account name and balances. Lending can liquidate collateral. Rates change. It is not a promise of interest.",
  },
]
