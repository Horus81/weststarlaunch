import { siteConfig } from "../../site.config.js"
import { addressError, classifyAddressInput } from "./address.js"
import { NETWORKS } from "./network.js"
import { buildFeePayment, buildTokenFeePayment } from "./transactions.js"

export const FEE_NETWORK_ID = "mainnet"

// The package fee in US dollars, as text such as "1000".
/** "$700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee)" */
export function foundingRateLabel(config = siteConfig) {
  const usd = (value) => "$" + Number(value).toLocaleString("en-US")
  return usd(config.feeUsd) + " Founding Client Launch Rate for the first " + config.foundingClientLimit + " businesses (regularly " + usd(config.regularFeeUsd) + " flat fee)"
}

export function serviceAmount(_service, config = siteConfig) {
  return String(config.feeUsd ?? "").trim()
}

export function describeFee(config = siteConfig) {
  const gaps = []
  const amount = serviceAmount("package", config)
  if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    gaps.push("Set feeUsd in site.config.js to the package fee in dollars, such as 1000.")
  }
  const classified = classifyAddressInput(config.feeAddress || "")
  if (!classified.ok) {
    gaps.push(classified.rejectedSecret
      ? "feeAddress looks like a secret. Put your public r-address there instead. The value was not shown."
      : "Set feeAddress in site.config.js to your public XRP address. It starts with r.")
  }
  const email = String(config.contact?.email || "").trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    gaps.push("Set contact.email in site.config.js so the customer can send you the order.")
  }
  return {
    ok: gaps.length === 0,
    gaps,
    amount,
    address: classified.ok ? classified.address : "",
    email: gaps.some((gap) => gap.startsWith("Set contact.email")) ? "" : email,
    addressMessage: classified.ok ? "" : addressError(classified),
  }
}

function mainnetOrThrow() {
  const network = NETWORKS[FEE_NETWORK_ID]
  if (!network || network.xamanNetwork !== "MAINNET") {
    throw new Error("The service fee is a Mainnet payment. It is not sent on Testnet.")
  }
  return network
}

// XRP payment for a locked amount of drops.
export function feePaymentPlan({ account, memo, drops, config = siteConfig }) {
  const fee = describeFee(config)
  const network = mainnetOrThrow()
  if (!fee.ok) throw new Error("The service fee is not set up. " + fee.gaps[0])
  if (!/^\d+$/.test(String(drops || "")) || BigInt(drops) <= 0n) {
    throw new Error("There is no locked XRP amount for this payment.")
  }
  return {
    networkId: network.id,
    forceNetwork: network.xamanNetwork,
    tx: buildFeePayment({ account, destination: fee.address, drops, memo }),
  }
}

// USDC or RLUSD on the XRP Ledger. Only the issuers listed in site.config.js are allowed.
export function tokenPaymentPlan({ account, memo, tokenId, config = siteConfig }) {
  const fee = describeFee(config)
  const network = mainnetOrThrow()
  if (!fee.ok) throw new Error("The service fee is not set up. " + fee.gaps[0])
  const token = (config.payment?.xrplTokens || []).find((item) => item.id === tokenId)
  if (!token) throw new Error("That token is not accepted.")
  return {
    networkId: network.id,
    forceNetwork: network.xamanNetwork,
    token,
    tx: buildTokenFeePayment({
      account,
      destination: fee.address,
      currency: token.currency,
      issuer: token.issuer,
      value: fee.amount,
      memo,
    }),
  }
}
