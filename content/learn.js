/** Educational copy. Every factual sentence should stay tied to the linked source. */
export const learnPage = {
  title: "Learn",
  kicker: "Background, with the sources attached",
  lede: "A plain reading of Metal X Lending, Metal Blockchain, FedNow, and what people mean by layer 0, layer 1, and layer 2. Rates and market terms are left on the live sites, because they change.",
  lending: {
    heading: "Metal X Lending and the farms",
    paragraphs: [
      "Metal X describes Lending as a decentralized protocol on XPR Network. Depositors supply tokens to a market. Borrowers take tokens from that market and pay interest. Loans are over-collateralized: the help center says each market has a collateral factor, and a borrower must post more collateral value than the loan. Those factors are lower in more volatile markets. The live number is on the market page, not here.",
      "The FAQ says interest rates update every half second from the ratio of borrows to deposits, and that a higher ratio raises rates for both sides. It also says interest accrues in real time on deposit balances. The FAQ says a loan continues while loan health stays above 0%, and that a loan at 0% can be liquidated. LOAN is the protocol token. The tokenomics article says it is paid to borrowers and lenders and used for governance, including which tokens can be collateral and how interest curves are set.",
      "That tokenomics article also describes an initial rewards schedule at launch: 200 million LOAN per year per pool, plus 1 billion LOAN for the LOAN/XPR pool. That is the article’s description of the launch design. It is not a current yield, and this page does not convert it into an APY.",
    ],
    rewards: [
      "Lending interest and LOAN token rewards are different. The FAQ says deposit interest accrues on the deposit balance itself. The claim guide is separate: if you are lending or borrowing, a Rewards box shows earned LOAN, and you click Claim and approve the withdrawal in WebAuth. Nothing on that guide says those LOAN rewards are added back into the market for you.",
      "There is a second, different product: Farms. The help center says you stake liquidity-pool tokens from a pool, then click Harvest and approve it in WebAuth. The harvest guide says the reward depends on the pair. Its example is that an XPR-USDC pair pays XPR, and an XPR-LOAN pair pays LOAN. After a harvest, it says rewards start accruing again. The farms page itself shows a variable APR. Those figures move, so they are not copied here.",
      "Putting a reward back to work is a further step you take. The farming guide says harvested rewards can be added to LOAN, used as lending collateral, or staked. Staking is its own transaction: the stake guide says you choose an amount and a term from 7 days to 4 years, the term cannot be changed after you confirm, and you click Claim to collect staking rewards. Unstaking is unavailable until the term ends. This page did not find an official help article that says lending rewards or farm rewards auto-compound.",
    ],
    links: [
      ["https://help.metalx.com/hc/en-us/articles/33897864380439-What-is-Metal-X-Lending", "What is Metal X Lending?"],
      ["https://help.metalx.com/hc/en-us/articles/33898019331863-Metal-X-Lending-FAQs-Frequently-Asked-Questions", "Lending FAQ"],
      ["https://help.metalx.com/hc/en-us/articles/33897882082199-LOAN-Tokenomics-Governance", "LOAN tokenomics and governance"],
      ["https://help.metalx.com/hc/en-us/articles/33897975045655-How-do-I-claim-LOAN-rewards", "How to claim LOAN rewards"],
      ["https://metalx.com/lending", "Metal X Lending"],
      ["https://app.metalx.com/farms", "Farms, where the variable APR is shown"],
      ["https://help.metalx.com/hc/en-us/articles/33898317679511-How-to-add-LP-tokens-to-Farming", "Add LP tokens to a farm"],
      ["https://help.metalx.com/hc/en-us/articles/33898328187415-How-to-Harvest-your-Yield-Farming-Rewards", "Harvest farm rewards"],
      ["https://help.metalx.com/hc/en-us/articles/33897847127063-How-do-I-stake-my-LOAN", "Stake LOAN"],
    ],
  },
  risk: "Supplying and borrowing can lose money. Collateral can be liquidated if loan health reaches 0%. Rates change with utilization. Farm rewards are variable and are not a promised return. Smart contracts can fail. A claimed or harvested reward is not the same thing as interest already sitting in a deposit, and putting it back in is another transaction. This is education, not financial advice.",
  metal: {
    heading: "Metal Blockchain",
    paragraphs: [
      "Metal’s own docs call Metal Blockchain a layer-zero platform for launching blockchains and applications, and say it builds on the Snow protocols introduced by Avalanche. They describe subnets: a subnet is a set of Metal validators that agree on one or more blockchains. The docs say each blockchain is validated by one subnet, a subnet can run many blockchains, and subnet validators must also validate the primary network.",
      "The same docs list four built-in chains. The A-Chain is XPR Network, using the Antelope virtual machine, and the docs describe it as the payments and DeFi layer. The C-Chain runs a modified Ethereum virtual machine. The P-Chain coordinates validators and creates subnets. The X-Chain creates and trades assets, and the docs say transaction fees on Metal Blockchain are paid in METAL. metalblockchain.org describes the network as built for financial institutions, with private blockchains, on-chain identity, and Bank Secrecy Act alignment.",
      "The subnet overview is careful about compliance. It says a subnet can set its own membership rules, and it gives examples such as a country requirement or a KYC check. It then says those examples do not apply to the Metal primary network. Metal Blockchain is not the same product as Metal X. Metal X is the trading, bridge, and lending app on XPR Network. The docs relate them by placing XPR Network on Metal’s A-Chain.",
    ],
    links: [
      ["https://docs.metalblockchain.org/intro", "Metal docs: overview"],
      ["https://docs.metalblockchain.org/subnets", "Subnets"],
      ["https://metalblockchain.org/", "metalblockchain.org"],
      ["https://metallicus.com/developers/metal-blockchain", "Metallicus: Metal Blockchain"],
    ],
  },
  fednow: {
    heading: "FedNow",
    note: "FedNow is a Federal Reserve payment service for banks and credit unions. These are short quotations from Federal Reserve pages. They do not describe a cryptocurrency.",
    quotes: [
      {
        text: "The Federal Reserve’s FedNow Service is an instant payments infrastructure that allows participating banks and credit unions to send and receive transactions within seconds on behalf of their customers — 24 hours a day, seven days a week.",
        href: "https://www.frbservices.org/financial-services/fednow-service/fednow-service-participants-service-providers/",
        source: "Federal Reserve Financial Services, participants and service providers",
      },
      {
        text: "At the most fundamental level, the service provides interbank clearing and settlement that enables funds to be transferred from the account of a sender to the account of a receiver in near real-time and at any time, any day of the year.",
        href: "https://www.federalreserve.gov/paymentsystems/fednow_about.htm",
        source: "Board of Governors of the Federal Reserve System, FedNow Service",
      },
      {
        text: "The FedNow Service is not a central bank digital currency (CBDC). The FedNow Service is not related to a digital currency.",
        href: "https://explore.fednow.org/explore-the-city?building=welcome-plaza&id=8&resource=109&resourceTitle=get-the-facts-about-the-fednow-service&role=fi_sp-eu_spe",
        source: "FedNow Explorer, “Get the facts about the FedNow Service”",
      },
    ],
    metallicus: [
      "The Federal Reserve’s Innovator Exchange has a Metallicus page. That page says Metallicus supports institutions implementing FedNow through Metal Pay, as on- and off-ramps between bank accounts and digital wallets, for person-to-person and account-to-account payments, with FedNow described there as the payment rail. The same page lists Metal Pay under digital wallets and says the listing is for a financial-institution service provider.",
      "The Federal Reserve prints its own limit on that listing. Inclusion is not a recommendation or endorsement, and the exchange says presenters are not used by the Federal Reserve to produce or deliver the FedNow Service. This page did not find Metallicus on the separate list of certified service providers that process payments for participants. A Metallicus news post says the company completed FedNow certification. That claim is Metallicus’s, not a sentence on the Federal Reserve page reviewed here.",
    ],
    links: [
      ["https://www.frbservices.org/financial-services/fednow-service/innovator-exchanges/metallicus/", "Federal Reserve: Metallicus in the Innovator Exchange"],
      ["https://www.frbservices.org/financial-services/fednow-service/innovator-exchange/", "What the Innovator Exchange is"],
      ["https://www.frbservices.org/financial-services/fednow-service/fednow-service-participants-service-providers/", "Participants and certified service providers"],
    ],
  },
  layers: {
    heading: "Layer 0, layer 1, and layer 2",
    fednow: "FedNow’s site does not explain these blockchain layers. The FedNow technical guide uses the word “layer” for redundant network paths and security controls, which is a different meaning. The explainer below is not from the Federal Reserve.",
    paragraphs: [
      "Layer 1 is a ledger that records and settles its own transactions. The XRP Ledger’s own site describes it as a decentralized public blockchain. Bitcoin.org presents Bitcoin as a peer-to-peer payment network. Ethereum’s site describes Ethereum as a blockchain, and describes its layer 2 networks as separate networks that rely on Ethereum for settlement. XPR Network’s docs describe XPR Network as its own chain, and Metal’s docs place that chain on Metal’s A-Chain.",
      "Layer 2 is an extra network that moves activity off a layer 1 and settles back to it. Ethereum.org says that when a network stores its data on Ethereum, it is often called a rollup, and that Ethereum is the settlement layer for those networks. The Lightning site says: “Lightning is a decentralized network using smart contract functionality in the blockchain to enable instant payments across a network of participants.” A sidechain is a separate chain with a bridge back to a layer 1. This page is not calling FedNow a layer 2. FedNow is a bank payment service.",
      "Layer 0 is not a term these projects all use. Metal’s docs do use “layer zero” for Metal Blockchain, and they say it builds on Avalanche’s Snow protocols and subnets. Polkadot’s wiki describes a relay chain that coordinates parachains and shares its security with them. That page does not call Polkadot layer 0. Cosmos’s current developer docs call their software a layer 1 stack for launching chains that interoperate through IBC. Sharing a diagram does not mean the designs match.",
    ],
    links: [
      ["https://xrpl.org/", "XRP Ledger"],
      ["https://bitcoin.org/en/", "Bitcoin"],
      ["https://ethereum.org/en/layer-2/", "Ethereum.org on layer 2"],
      ["https://lightning.network/", "Lightning Network"],
      ["https://cosmos.network/", "Cosmos"],
      ["https://docs.cosmos.network/", "Cosmos developer docs"],
      ["https://wiki.polkadot.network/docs/learn-architecture", "Polkadot architecture"],
      ["https://docs.metalblockchain.org/intro", "Metal Blockchain overview"],
      ["https://explore.fednow.org/resources/technical-overview-guide.pdf", "FedNow technical guide, where “layer” means redundancy"],
    ],
  },
}
