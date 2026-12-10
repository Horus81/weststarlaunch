/** Verified guide copy for the XPR Network / Metal X service. Edit links here. */
export const xprGuide = {
  title: "XPR Network and Metal X",
  kicker: "A second service",
  lede: "This is coaching for an account you create yourself. West Star Launch does not create the account, does not see a recovery phrase, and does not hold the assets.",
  who: [
    {
      name: "Metallicus",
      text: "Metallicus is the company behind WebAuth, Metal X, and the XPR Network products linked below.",
      href: "https://metallicus.com/",
      label: "metallicus.com",
    },
    {
      name: "XPR Network",
      text: "XPR Network is the blockchain those products use. Developer docs still use the Proton name for the Web SDK and for chain identifiers.",
      href: "https://xprnetwork.org/",
      label: "xprnetwork.org",
    },
    {
      name: "WebAuth",
      text: "WebAuth is the official self-custody wallet for XPR Network. You create the account in the official app or at WebAuth.com. The account name is yours.",
      href: "https://xprnetwork.org/wallet",
      label: "XPR Network wallet page",
    },
    {
      name: "Metal X",
      text: "Metal X is Metallicus's trading app on XPR Network. It includes a bridge and a lending protocol. Identity verification is required before those features, according to Metal X.",
      href: "https://metalx.com/",
      label: "metalx.com",
    },
  ],
  steps: [
    {
      title: "Create the account in the official wallet",
      body: "Install the WebAuth app, or open WebAuth.com and choose Sign Up. Pick an account name. Metal X says the name is 4 to 12 characters, using lowercase letters a–z or the numbers 1–5, and the XPR Network help center says the username cannot be changed later. The official app then shows a recovery phrase. Write it down only inside that flow. Do not type it into this website. There is nowhere to put it here.",
      links: [
        ["https://webauth.com", "WebAuth.com"],
        ["https://apps.apple.com/us/app/webauth-self-custody-wallet/id1594500069", "App Store"],
        ["https://play.google.com/store/apps/details?id=com.metallicus.webauth", "Google Play"],
        ["https://help.xprnetwork.org/hc/en-us/articles/4409651424791-How-do-I-create-an-account-on-the-WebAuth-Wallet", "Create an account (help)"],
        ["https://metalx.com/get-started/create-wallet", "Metal X: create a wallet"],
      ],
    },
    {
      title: "Verify your identity before Bridge or Lending",
      body: "Metal X says identity verification is required. The XPR Network help center says basic verification, with a government ID and a selfie, is what opens Metal X and Metal X Lending. Some regions are not accepted. Follow the official article rather than sending documents to this site.",
      links: [
        ["https://help.xprnetwork.org/hc/en-us/articles/7986277148823-How-do-I-verify-my-WebAuth-Wallet-XPR-Network-account-using-WebAuth-Wallet", "Verify a WebAuth account"],
        ["https://help.metalx.com/hc/en-us/articles/33898019331863-Metal-X-Lending-FAQs-Frequently-Asked-Questions", "Metal X Lending FAQ"],
      ],
    },
    {
      title: "Bridge XRP onto XPR Network",
      body: "WebAuth itself sends on XPR Network. To bring XRP in from the XRP Ledger, the help center says to log in with WebAuth, open the Metal X bridge, choose the asset, choose the network you will send on, and use the deposit address the bridge shows. XRP is one of the assets that needs a destination memo. If you leave the memo off, the help center says the deposit is not credited. Sending on the wrong network can mean the funds are not credited. This site does not generate that address.",
      links: [
        ["https://app.metalx.com/bridge", "Metal X bridge"],
        ["https://help.xprnetwork.org/hc/en-us/articles/4412446378007-How-to-select-a-network-when-depositing-withdrawing-crypto-assets", "Choose the network"],
        ["https://help.xprnetwork.org/hc/en-us/articles/4409934823447-How-do-I-deposit-crypto-from-an-external-wallet-into-my-WebAuth-com-Wallet-using-the-Bridge", "Deposit with the bridge"],
      ],
    },
    {
      title: "Find XRP on Metal X as XXRP",
      body: "Metal X trades what it labels XRP on the XXRP market, including the XXRP/XMD pair. The XPR Network docs say X-prefixed wrapped tokens move on the xtokens contract. This page reads an XXRP balance from that contract after you connect. It does not swap, bridge, or lend for you.",
      links: [
        ["https://metalx.com/learn/buy-xrp", "Metal X: how they describe buying XRP"],
        ["https://explorer.xprnetwork.org/tokens/XXRP-proton-xtokens", "XXRP on the XPR explorer"],
        ["https://docs.xprnetwork.org/client-sdks/web", "Web SDK (xtokens)"],
      ],
    },
    {
      title: "Open Metal X Lending",
      body: "After the account is verified and funded, open Metal X Lending and connect the same WebAuth wallet. Depositors supply tokens to a market. Borrowers post collateral and pay interest. Each market shows its own collateral factor, rates, and loan terms. Those numbers change. This site does not quote them.",
      links: [
        ["https://metalx.com/lending", "Metal X Lending"],
        ["https://app.metalx.com/lending", "Lending app"],
        ["https://help.metalx.com/hc/en-us/articles/33897864380439-What-is-Metal-X-Lending", "What is Metal X Lending?"],
        ["https://metalx.com/learn/lending", "Metal X lending overview"],
      ],
    },
  ],
  lending: [
    "Metal X describes Lending as a decentralized protocol on XPR Network: depositors supply tokens, borrowers pay interest, and loans are over-collateralized.",
    "The help center says there is a collateral factor for each market, rates move with how much of the pool is borrowed, and interest accrues on the deposit balance.",
    "The FAQ says loans continue while loan health stays above 0%. If loan health hits 0%, the loan can be liquidated.",
    "The same FAQ says XPR Network does not charge gas for its own transactions. An XRP Ledger payment you make into the bridge still follows XRP Ledger fees and reserves.",
    "XXRP is one of the assets the FAQ lists both for borrowing and for collateral, alongside XPR, XMD, and other tokens. Availability on a given market is whatever Metal X shows when you are there.",
  ],
  risk: "Lending and borrowing can lose money. Collateral can be liquidated. Smart contracts can fail. Rates change and are not a promised return. Bridging to the wrong network, or omitting a required memo, can leave funds uncredited. This page is education and setup coaching, not financial advice, and it is not a prediction of interest.",
}
