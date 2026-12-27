// Streamlined xrp-ledger.toml builder for West Star Launch clients.
// Pure helpers (no DOM) so the same logic runs on setup.html and client-toml.html and in tests.
import { addressError, classifyAddressInput } from "./address.js"
import { encodeCurrencyCode } from "./currency.js"
import { buildOwnerToml, canonicalDomain, hostingUrl, tomlString } from "./owner-toml.js"

export const CLIENT_TOML_FILENAME = "xrp-ledger.toml"
export const CLIENT_TOML_DEFAULTS = Object.freeze({ accountDesc: "Issuer account", displayDecimals: 6 })

const MODIFIED_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

// "https://www.YourBusiness.com/about?x=1" -> "www.yourbusiness.com"
export function cleanDomainInput(raw) {
  let value = String(raw ?? "").trim().toLowerCase()
  if (!value) return ""
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^\/\//, "")
  value = value.replace(/^[^@/]*@/, "")
  value = value.split(/[/?#]/)[0]
  value = value.replace(/:\d+$/, "").replace(/\.+$/, "")
  return value
}

// Adds https:// when a customer types a bare link like "example.com/logo.png".
export function normalizeHttpsLink(raw) {
  const value = String(raw ?? "").trim()
  if (!value) return { ok: true, empty: true, url: "" }
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : "https://" + value.replace(/^\/\//, "")
  let url
  try {
    url = new URL(withScheme)
  } catch {
    return { ok: false, error: "That link does not look right. It should look like https://yourbusiness.com/logo.png." }
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: "The link needs to start with https:// (a secure link)." }
  }
  return { ok: true, url: url.toString() }
}

export function utcStamp(date = new Date()) {
  return date.toISOString()
}

export function clientHostingUrl(domain) {
  const clean = cleanDomainInput(domain)
  const checked = clean ? canonicalDomain(clean) : { ok: false }
  return hostingUrl(checked.ok ? checked.domain : "YOUR-DOMAIN")
}

export function webHostMessage(domain) {
  return "Please upload the attached xrp-ledger.toml file to my website so it opens at " + clientHostingUrl(domain) +
    " over HTTPS. Please also make sure that file is served with the response header Access-Control-Allow-Origin: * — thank you!"
}

export function clientTomlPrefillFromSearch(search) {
  const params = new URLSearchParams(String(search ?? "").replace(/^\?/, ""))
  const pick = (...names) => {
    for (const name of names) {
      const value = params.get(name)
      if (value != null && value.trim()) return value.trim()
    }
    return ""
  }
  const network = pick("network").toLowerCase()
  return {
    domain: pick("domain", "website"),
    issuer: pick("issuer", "address"),
    distribution: pick("distribution"),
    ticker: pick("ticker", "code"),
    tokenName: pick("name", "tokenName", "token"),
    tokenDesc: pick("description", "desc"),
    logoUrl: pick("logo", "icon"),
    websiteUrl: pick("websiteUrl", "site"),
    socialUrl: pick("social", "socialUrl"),
    contactName: pick("contact", "contactName"),
    contactEmail: pick("email", "contactEmail"),
    networkId: network === "testnet" || network === "mainnet" ? network : "",
  }
}

export function buildClientToml(input = {}) {
  const notes = []
  const errors = {}

  const domainRaw = cleanDomainInput(input.domain)
  let domain = ""
  if (!domainRaw) {
    errors.domain = "Enter your website domain, like yourbusiness.com."
  } else {
    const checked = canonicalDomain(domainRaw)
    if (checked.ok) domain = checked.domain
    else errors.domain = "That does not look like a website domain. Try something like yourbusiness.com."
  }

  const issuerResult = classifyAddressInput(input.issuer)
  const issuer = issuerResult.ok ? issuerResult.address : ""
  if (!issuer) {
    errors.issuer = issuerResult.empty
      ? "Enter your issuer wallet address (it starts with r)."
      : issuerResult.rejectedSecret
        ? "That looks like a secret. Never share secret numbers or a seed. Paste only the public address that starts with r."
        : addressError(issuerResult)
  }

  let distribution = ""
  const distributionRaw = String(input.distribution ?? "").trim()
  if (distributionRaw) {
    const dist = classifyAddressInput(distributionRaw)
    if (dist.ok && dist.address !== issuer) distribution = dist.address
  }

  const ticker = String(input.ticker ?? "").trim()
  let code = ""
  if (!ticker) {
    errors.ticker = "Enter your token ticker, like MYCO."
  } else {
    const encoded = encodeCurrencyCode(ticker)
    if (encoded.ok) code = encoded.code
    else errors.ticker = encoded.error
  }

  const tokenName = String(input.tokenName ?? "").trim()
  const tokenDesc = String(input.tokenDesc ?? "").trim()

  const logo = normalizeHttpsLink(input.logoUrl)
  const iconUrl = logo.ok ? logo.url : ""
  if (!logo.ok) notes.push({ field: "logoUrl", text: "Logo link skipped: " + logo.error })

  let websiteUrl = ""
  const websiteRaw = String(input.websiteUrl ?? "").trim()
  if (websiteRaw) {
    const site = normalizeHttpsLink(websiteRaw)
    if (site.ok) websiteUrl = site.url
    else notes.push({ field: "websiteUrl", text: "Website link skipped: " + site.error })
  } else if (domain) {
    websiteUrl = "https://" + domain
  }

  const social = normalizeHttpsLink(input.socialUrl)
  const socialUrl = social.ok ? social.url : ""
  if (!social.ok) notes.push({ field: "socialUrl", text: "Social media link skipped: " + social.error })

  const contactName = String(input.contactName ?? "").trim()
  let contactEmail = String(input.contactEmail ?? "").trim()
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    notes.push({ field: "contactEmail", text: "Contact email skipped: it does not look like an email address." })
    contactEmail = ""
  }

  const modified = MODIFIED_PATTERN.test(String(input.modified ?? "")) ? input.modified : utcStamp()
  const network = input.networkId === "testnet" ? "testnet" : "main"

  const ready = Object.keys(errors).length === 0
  let toml = ""
  if (ready) {
    toml = buildOwnerToml({
      domain,
      issuer,
      accountDesc: CLIENT_TOML_DEFAULTS.accountDesc,
      issuerName: tokenName || ticker,
      ticker,
      code,
      tokenName: tokenName || ticker,
      tokenDesc,
      displayDecimals: CLIENT_TOML_DEFAULTS.displayDecimals,
      iconUrl,
      websiteUrl,
      socialUrl,
      principalName: contactName,
      principalEmail: contactEmail,
      modified,
      network,
    })
    if (distribution) toml = addDistributionAccount(toml, distribution, network, tokenName || ticker)
  }

  return {
    ready,
    toml,
    errors,
    notes,
    domain,
    issuer,
    distribution,
    ticker,
    code,
    modified,
    network,
    websiteUrl,
    hostingUrl: clientHostingUrl(domain),
    hostMessage: webHostMessage(domain),
  }
}

// Places the distribution account right after the issuer's [[ACCOUNTS]] block.
function addDistributionAccount(toml, distribution, network, name) {
  const block = [
    "[[ACCOUNTS]]",
    "address = " + tomlString(distribution),
    "desc = " + tomlString("Distribution account for " + name),
    "network = " + tomlString(network),
    "",
    "",
  ].join("\n")
  const marker = "\n[[ISSUERS]]"
  const at = toml.indexOf(marker)
  if (at < 0) return toml
  return toml.slice(0, at + 1) + block + toml.slice(at + 1)
}
