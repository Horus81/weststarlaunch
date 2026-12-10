import { siteConfig } from "../../site.config.js"
import { addXrp, xrpToDrops } from "./amount.js"
import { addressError, classifyAddressInput } from "./address.js"

export function serviceAmount(service, config = siteConfig) {
  const xrpl = String(config.feeXrp || "").trim()
  const xpr = String(config.feeXprXrp || "").trim()
  if (service === "xpr") return xpr
  if (service === "both") {
    if (!xrpl || !xpr) return ""
    return addXrp(xrpl, xpr)
  }
  return xrpl
}

export function describeFee(config = siteConfig, service = "xrpl") {
  const gaps = []
  let drops = ""
  const amount = serviceAmount(service, config)
  if (!amount) {
    if (service === "xpr") gaps.push("Set feeXprXrp in site.config.js to the XPR coaching fee in XRP.")
    else if (service === "both") gaps.push("Set both feeXrp and feeXprXrp in site.config.js. The payment is their sum.")
    else gaps.push("Set feeXrp in site.config.js to the XRPL token fee in XRP, such as 25.")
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
