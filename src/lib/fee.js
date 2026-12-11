import { siteConfig } from "../../site.config.js"
import { xrpToDrops } from "./amount.js"
import { addressError, classifyAddressInput } from "./address.js"
import { NETWORKS } from "./network.js"
import { buildFeePayment } from "./transactions.js"

export const FEE_NETWORK_ID = "mainnet"

export function serviceAmount(_service, config = siteConfig) {
  return String(config.feeXrp ?? "").trim()
}

export function describeFee(config = siteConfig) {
  const gaps = []
  let drops = ""
  const amount = serviceAmount("package", config)
  if (!amount) {
    gaps.push("Set feeXrp in site.config.js to the package fee in XRP, such as 1000.")
  } else {
    try {
      drops = xrpToDrops(amount)
    } catch (error) {
      gaps.push(error.message)
    }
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
    drops,
    amount,
    address: classified.ok ? classified.address : "",
    email: gaps.some((gap) => gap.startsWith("Set contact.email")) ? "" : email,
    addressMessage: classified.ok ? "" : addressError(classified),
  }
}

export function feePaymentPlan({ account, memo, config = siteConfig }) {
  const fee = describeFee(config)
  const network = NETWORKS[FEE_NETWORK_ID]
  if (!fee.ok || !network || network.xamanNetwork !== "MAINNET") {
    throw new Error("The service fee is a Mainnet payment. It is not sent on Testnet.")
  }
  return {
    networkId: network.id,
    forceNetwork: network.xamanNetwork,
    tx: buildFeePayment({
      account,
      destination: fee.address,
      drops: fee.drops,
      memo,
    }),
  }
}
