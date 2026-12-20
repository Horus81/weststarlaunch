/** XPMarket liquidity farming section. Edit the copy here. It shows on the Liquidity page and is linked from Home. */
/** Facts checked against xpmarket.com/farming and XPMarket's AMM guides on Dec 19, 2026. */
export const xpmarketFarming = {
  id: "xpmarket-farming",
  kicker: "Liquidity rewards on XPMarket",
  heading: "XPMarket Liquidity Farming",
  intro: [
    "XPMarket runs a liquidity farming program called XPM Farming. People who add liquidity to an eligible XRP Ledger AMM pool receive LP tokens for their share, and while they hold them they can earn XPM, XPMarket's own token, as a daily reward on top of the pool's normal trading fees.",
    "The reward pool pays out a fixed amount of XPM each day. Each participant's share depends on their LP token balance, which XPMarket checks with daily snapshots. NFT avatars can boost a participant's share.",
    "One thing to know before you plan around it: XPMarket's public farming pages describe rewards paid in XPM. They do not show a way for a token creator to start their own reward farm that pays out their own token, and they do not say which pools count as eligible. Check the farming page, or ask XPMarket, before you count on farming for your token.",
  ],
  benefitsHeading: "How liquidity farming can help a token launch",
  benefits: [
    {
      title: "A reason to add liquidity",
      text: "Farming rewards give holders and community members an extra reason to put tokens and XRP into a pool instead of leaving them idle. Where a pool is eligible, that can help it attract liquidity.",
    },
    {
      title: "Deeper pools, steadier prices",
      text: "The more liquidity a pool holds, the less a single large buy or sell moves its price. A deeper pool is easier for new buyers to trade in.",
    },
    {
      title: "Rewards go to people supporting the pool",
      text: "Farming rewards go to people who provide liquidity, and XPMarket's snapshots count the lowest balance of the day, so the rewards follow people who keep their liquidity in. That ties rewards to supporting the pool rather than to a one-off giveaway.",
    },
    {
      title: "Public and easy to check",
      text: "The farming page on XPMarket is public. It shows how rewards are shared, the daily leaderboard, and how to claim, so liquidity providers can read the terms before they take part.",
    },
    {
      title: "Non-custodial",
      text: "XPMarket says it never holds your funds, and you sign every transaction yourself in a self-custody wallet such as Xaman. Liquidity providers stay in control of their own wallets.",
    },
  ],
  risksHeading: "The risks and costs, plainly",
  risks: [
    "Providing liquidity carries the usual AMM risks. Prices move, the pool's balances shift, and your share can end up worth less than simply holding the two assets would have been. This is called impermanent loss.",
    "Farming rewards are paid in XPM, so their value moves with the price of XPM. Your share of the daily rewards also shrinks as more liquidity joins the farm.",
    "Rewards are claimed from XPMarket's Reward Calendar, where each reward is split into 25 daily parts. Unclaimed daily rewards are burned.",
    "XPMarket's farming pages do not list a setup fee for creators, and we have not confirmed one. Ask XPMarket directly about eligibility and any costs. Nothing here is financial advice.",
  ],
  westStarHeading: "How West Star Launch helps",
  westStar: [
    "West Star Launch sets up your token on the XRP Ledger, prepares your xrp-ledger.toml file, and coaches you through getting your liquidity pool live: choosing the pair and the amounts, using the starting price calculator below, and signing the pool transactions yourself in Xaman. We can also help you read XPMarket's farming terms and decide whether they fit your launch.",
    "The $1,000 flat fee includes your XPMarket logo listing ($300 value). We pay XPMarket for you so your logo shows up on XPMarket.",
  ],
  links: [
    { href: "https://xpmarket.com/farming", label: "XPMarket's XPM Farming page" },
    { href: "https://xpmarket.com/learn/yield/how-do-xrpl-amm-pools-work", label: "XPMarket's guide to how XRPL AMM pools work" },
  ],
  calculatorLink: { href: "#calculator", label: "Try the starting price calculator" },
}
