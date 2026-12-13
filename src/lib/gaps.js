import { siteConfig } from "../../site.config.js"
import { isUuid } from "./order.js"

export function setupGaps(config = siteConfig) {
  const gaps = []
  if (!isUuid(config.xamanApiKey)) gaps.push("Xaman public API key")
  if (!String(config.feeUsd || "").trim()) gaps.push("package fee in dollars (feeUsd)")
  if (!String(config.feeAddress || "").trim()) gaps.push("fee-receiving XRP address")
  if (!String(config.contact?.email || "").trim()) gaps.push("contact email")
  return gaps
}
