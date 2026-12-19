/** XPMarket liquidity pool section. Edit the copy here. It shows on the Liquidity page and is linked from Home. */
export const xpmarketPools = {
  id: "xpmarket-pools",
  kicker: "Where people trade your token",
  heading: "XPMarket's Liquidity Pools",
  intro: [
    "XPMarket is an XRP Ledger explorer and trading site. Its liquidity pool pages give token creators and holders an easy, visual way to use the Automated Market Maker (AMM) that is built into the XRP Ledger.",
    "In a pool, your token is paired with XRP or with a stablecoin such as USDC or RLUSD, and both assets sit in a special pool account on the ledger. People can then swap between the two directly on-chain, at any hour, without anyone holding their funds.",
  ],
  benefitsHeading: "How it helps when you launch a token",
  benefits: [
    {
      title: "Trading from day one, 24/7",
      text: "Once the pool is live, buyers and sellers can swap your token at any time. There is no need to wait for, or pay for, a listing on a centralized exchange.",
    },
    {
      title: "Public depth and live pricing",
      text: "Anyone can see the pool's liquidity, its trading activity, and the live price on XPMarket and on the ledger itself. That openness helps buyers check the facts for themselves, which builds credibility.",
    },
    {
      title: "Flexible pairings",
      text: "You can pair your token with XRP, or with a stablecoin such as Circle's USDC or Ripple's RLUSD. A stablecoin pairing prices the token in dollars instead of XRP, which can make the price easier to follow when XRP itself moves.",
    },
    {
      title: "A share of the trading fees",
      text: "Each swap through the pool pays a trading fee of up to 1 percent, and that fee stays in the pool, so liquidity providers share it in proportion to their share. This is not a guaranteed return, and it is not a payout on a schedule. It depends on how much people trade.",
    },
    {
      title: "Non-custodial and open to your community",
      text: "The pools work with self-custody XRP Ledger wallets such as Xaman. You sign every transaction yourself and stay in control of your own funds. If community members choose to, they can add liquidity to the pool too.",
    },
  ],
  risksHeading: "The risks, plainly",
  risks: [
    "Token prices can move, and as they move the pool's balances shift. Your share can end up worth less than simply holding the two assets would have been. This is called impermanent loss.",
    "Fees can offset that loss, and they might not. Only pool an amount you can afford to see change. Nothing here is financial advice.",
  ],
  westStarHeading: "How West Star Launch helps",
  westStar: [
    "West Star Launch sets up your token on the XRP Ledger, prepares your xrp-ledger.toml file, and coaches you through the liquidity pool: choosing the pair and the amounts, using the starting price calculator below, and signing the pool transactions yourself in Xaman.",
    "The $1,000 flat fee includes your XPMarket logo listing ($300 value). We pay XPMarket for you so your logo shows up on XPMarket.",
  ],
  links: [
    { href: "https://xpmarket.com/amm/pools", label: "See XRPL liquidity pools on XPMarket" },
    { href: "https://xpmarket.com/learn/yield/how-do-xrpl-amm-pools-work", label: "XPMarket's guide to how XRPL AMM pools work" },
  ],
  calculatorLink: { href: "#calculator", label: "Try the starting price calculator" },
}
