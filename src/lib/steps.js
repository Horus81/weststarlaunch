import { siteConfig } from "../../site.config.js"
import {
  ASF_ALLOW_TRUST_LINE_CLAWBACK,
  ASF_ALLOW_TRUST_LINE_LOCKING,
  buildAccountFlagSet,
  buildDisableMaster,
  buildIssuerAccountSet,
  buildSetRegularKey,
  buildSupplyPayment,
  buildTrustSet,
} from "./transactions.js"

export function setupSteps(order, siteName = siteConfig.siteName) {
  const domainNote = order.domain ? " It also writes your domain onto the account." : ""
  const steps = []
  if (order.clawback) {
    steps.push({
      id: "clawback",
      role: "issuer",
      title: "Allow clawback",
      explanation: "This lets the issuer take back tokens later. It has to be signed before any trust line exists, and it cannot be turned off. The practice Testnet this site uses did not have clawback turned on when last checked, so this signature is expected to fail there. On the real ledger, the amendment was on.",
      instruction: `Turn on Allow Trust Line Clawback for your issuer. ${siteName} does not take custody. This cannot be undone.`,
      account: order.issuer,
      transaction: buildAccountFlagSet({ account: order.issuer, flag: ASF_ALLOW_TRUST_LINE_CLAWBACK }),
    })
  }
  steps.push({
    id: "accountset",
    role: "issuer",
    title: "Turn on Default Ripple",
    explanation: `This sets Default Ripple on the issuer account so the token can move between holders and into the AMM. No tokens are sent. The transfer fee and tick size stay at the ledger defaults.${domainNote}`,
    instruction: `Turn on Default Ripple for your issuer account. ${siteName} does not take custody.${domainNote}`,
    account: order.issuer,
    transaction: buildIssuerAccountSet({ account: order.issuer, domain: order.domain || "" }),
  })
  if (order.trustLineLocking) {
    steps.push({
      id: "locking",
      role: "issuer",
      title: "Allow trust line locking",
      explanation: "This lets a holder lock your token in an escrow. It has to be on before that escrow is created. You can turn it off later. Escrows already open can still be finished or canceled.",
      instruction: `Turn on Allow Trust Line Locking for your issuer. ${siteName} does not take custody.`,
      account: order.issuer,
      transaction: buildAccountFlagSet({ account: order.issuer, flag: ASF_ALLOW_TRUST_LINE_LOCKING }),
    })
  }
  steps.push(
    {
      id: "trustset",
      role: "distribution",
      title: "Open the trust line",
      explanation: "The distribution account agrees to hold your token, up to the full supply. This is permission to hold it. It is not a payment, and it does not send the supply yet.",
      instruction: `Trust the issuer for the full supply of your token. This is not a payment. ${siteName} does not receive the tokens.`,
      account: order.distribution,
      transaction: buildTrustSet({
        account: order.distribution,
        issuer: order.issuer,
        currency: order.currencyCode,
        supply: order.supply,
      }),
    },
    {
      id: "supply",
      role: "issuer",
      title: "Deliver the supply",
      explanation: "The issuer creates the full supply and sends it to the distribution account. After this validates, that account holds the tokens. The issuer can still create more later, unless you lock it.",
      instruction: `Issue the full supply to your distribution account. You keep both accounts. ${siteName} is not the destination.`,
      account: order.issuer,
      transaction: buildSupplyPayment({
        issuer: order.issuer,
        distribution: order.distribution,
        currency: order.currencyCode,
        supply: order.supply,
      }),
    },
  )
  if (order.blackhole) {
    steps.push(
      {
        id: "regularKey",
        role: "issuer",
        title: "Set the regular key to the lock address",
        explanation: "This points the issuer's regular key at rrrrrrrrrrrrrrrrrrrrBZbvji, an address nobody can sign for. The account is not locked yet. The next signature does that, and it cannot be undone.",
        instruction: "Set the issuer regular key to the address nobody can sign for. This is step one of a permanent lock.",
        account: order.issuer,
        transaction: buildSetRegularKey({ account: order.issuer }),
      },
      {
        id: "disableMaster",
        role: "issuer",
        title: "Disable the master key",
        explanation: "This disables the issuer's master key. Together with the regular key from the previous step, nobody can sign for the issuer again. You cannot issue more tokens, freeze balances, or change settings. Tokens already in the distribution account keep working.",
        instruction: "Disable the issuer master key. This permanently locks the issuer account. It cannot be undone.",
        account: order.issuer,
        transaction: buildDisableMaster({ account: order.issuer }),
      },
    )
  }
  return steps
}
