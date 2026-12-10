/** Liquidity lesson copy. Edit the teaching text here. */
export const liquidityLesson = {
  title: "Add liquidity",
  kicker: "A lesson, then a signature",
  lede: "After your distribution account holds the token, you can pool some of it with XRP. Read this first. Then the form at the bottom builds the transactions for you to sign.",
  sections: [
    {
      id: "pool",
      heading: "What the pool does",
      paragraphs: [
        "An AMM is a pool of two assets. This lesson uses your token and XRP. People trade against the pool. The price comes from the ratio of the two amounts. If the pool holds a lot of your token and a little XRP, the token's price in XRP starts low. You choose both amounts, so you choose that starting ratio.",
        "Put in amounts you actually mean to leave in the pool. Do not put in the XRP your account needs for its reserve. The form shows the reserve it just read from the ledger.",
      ],
    },
    {
      id: "lp",
      heading: "LP tokens",
      paragraphs: [
        "When you create the pool, or add to it, the AMM account gives you LP tokens. They are a receipt for your share of the pool. They are not your token, and they are not XRP. Their currency code is chosen by the ledger. Your wallet may show them under the AMM account.",
        "Your share moves as people trade and as other people deposit or withdraw. Holding the LP tokens is what lets you take assets back out later.",
      ],
    },
    {
      id: "fee",
      heading: "The trading fee",
      paragraphs: [
        "The pool can charge traders a fee from 0 to 1 percent. One percent is the highest the ledger allows. The fee is added to the pool, so liquidity providers share it. A higher fee collects more from each trade and can put traders off. A lower fee is easier to trade against and collects less.",
        "The fee is not interest, and it is not a payout to you on a schedule. It only grows the pool when other people trade.",
      ],
    },
    {
      id: "loss",
      heading: "Impermanent loss",
      paragraphs: [
        "If your token's price in XRP changes, the pool sells the asset that went up and keeps more of the asset that went down. Compared with just holding the amounts you started with, you can be worse off. People call that impermanent loss. It becomes real if you withdraw at the new price.",
        "Fees earned by the pool can offset that. They also might not. A new token with no trading history can move a lot. Only pool an amount you can afford to have change shape.",
      ],
    },
    {
      id: "steps",
      heading: "The two signatures",
      paragraphs: [
        "AMMCreate opens the pool. You deposit both assets and set the fee. You should be the distribution account, because that account holds the token and the XRP. The issuer must already have Default Ripple on, which the setup page does.",
        "AMMDeposit adds more of both assets later, in the same proportion the pool already has. You can deposit less than the amounts you type if that is what keeps the ratio. The ledger does that. It is not this site taking a cut.",
      ],
    },
    {
      id: "out",
      heading: "Getting assets back out",
      paragraphs: [
        "You are not locked in forever. An AMMWithdraw transaction sends both assets back to your account and takes LP tokens in exchange. The optional withdraw step below signs that. You can also do it later in Xaman.",
        "Withdrawing does not guarantee you get the same amounts you put in. You get your share of whatever the pool holds at that moment.",
      ],
    },
  ],
}
