// Owner Hub helpers (pure, no DOM) so the pre-filled client link builder can be tested.
// Only public token details go into the link. Secret seeds and secret numbers are never included.
import { classifyAddressInput } from "./address.js"
import { cleanDomainInput } from "./client-toml.js"
import { encodeCurrencyCode } from "./currency.js"
import { canonicalDomain } from "./owner-toml.js"

export const SITE_URL = "https://weststarlaunch.com"
export const CLIENT_TOML_URL = SITE_URL + "/client-toml.html"

// Builds https://weststarlaunch.com/client-toml.html?domain=...&issuer=...&ticker=...&name=...
// Every field is optional; blank or unusable fields are left out and reported in warnings.
export function buildPrefilledClientTomlLink(input = {}) {
  const params = new URLSearchParams()
  const warnings = []
  const included = []

  const domainRaw = cleanDomainInput(input.domain)
  if (domainRaw) {
    const checked = canonicalDomain(domainRaw)
    if (checked.ok) {
      params.set("domain", checked.domain)
      included.push("domain")
    } else {
      warnings.push("Domain left out: that does not look like a website domain (try yourbusiness.com).")
    }
  }

  const issuerRaw = String(input.issuer ?? "").trim()
  if (issuerRaw) {
    const issuer = classifyAddressInput(issuerRaw)
    if (issuer.ok) {
      params.set("issuer", issuer.address)
      included.push("issuer")
    } else if (issuer.rejectedSecret) {
      warnings.push("Issuer left out: that looks like a secret. Never put a seed or secret numbers in a link. Use only the public address that starts with r.")
    } else {
      warnings.push("Issuer left out: that is not a public XRP address that starts with r.")
    }
  }

  const ticker = String(input.ticker ?? "").trim()
  if (ticker) {
    const encoded = encodeCurrencyCode(ticker)
    if (encoded.ok) {
      params.set("ticker", ticker)
      included.push("ticker")
    } else {
      warnings.push("Ticker left out: " + encoded.error)
    }
  }

  const name = String(input.name ?? "").trim()
  if (name) {
    params.set("name", name)
    included.push("name")
  }

  const query = params.toString()
  return {
    url: query ? CLIENT_TOML_URL + "?" + query : CLIENT_TOML_URL,
    included,
    warnings,
  }
}
