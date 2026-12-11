import { encodeCurrencyCode } from "./currency.js"
import { classifyAddressInput, addressError } from "./address.js"
import { hexToText } from "./hex.js"
import { encodeDomain, LSF_DEFAULT_RIPPLE } from "./transactions.js"

const MODIFIED_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

export const HOSTING_NOTES = [
  "Serve the file over HTTPS at exactly that address. The path is /.well-known/xrp-ledger.toml, in lower case.",
  "The response must include this header: Access-Control-Allow-Origin: *",
  "On GitHub Pages, add a file named .nojekyll at the site root. Without it, Jekyll skips the .well-known folder and the file is never published.",
]

export function canonicalDomain(raw) {
  try {
    return { ok: true, domain: hexToText(encodeDomain(raw)) }
  } catch (error) {
    return { ok: false, error: error.message }
  }
}

export function hostingUrl(domain) {
  return `https://${domain}/.well-known/xrp-ledger.toml`
}

export function tomlString(value) {
  const text = String(value ?? "").replaceAll("\r", "").replaceAll("\n", " ")
  return `"${text.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`
}

export function explainCurrency(ticker, ledgerCode = "") {
  const encoded = encodeCurrencyCode(ticker)
  if (!encoded.ok) {
    return { ok: false, error: encoded.error, ticker: String(ticker ?? "").trim(), code: "", hex: "" }
  }
  const typed = String(ledgerCode ?? "").trim()
  let entered = null
  if (typed) {
    entered = encodeCurrencyCode(typed)
    if (!entered.ok) {
      return { ok: false, error: entered.error, ticker: encoded.ticker, code: encoded.code, hex: hexOf(encoded) }
    }
    if (entered.code !== encoded.code) {
      return {
        ok: false,
        mismatch: true,
        ticker: encoded.ticker,
        code: encoded.code,
        hex: hexOf(encoded),
        entered: entered.code,
        error: mismatchMessage(encoded, entered.code),
      }
    }
  }
  return {
    ok: true,
    ticker: encoded.ticker,
    code: encoded.code,
    form: encoded.form,
    hex: hexOf(encoded),
    message: currencyMessage(encoded),
  }
}

function hexOf(encoded) {
  return encoded.form === "hex" ? encoded.code : ""
}

function currencyMessage(encoded) {
  if (encoded.form === "standard") {
    return `Ticker ${encoded.ticker} is a standard 3-character code. The ledger stores ${encoded.code}. It is not a 40-character hex code.`
  }
  if (encoded.ticker === encoded.code) {
    return `Ledger code ${encoded.code}. This is a 40-character hex code.`
  }
  return `Ticker ${encoded.ticker} encodes to hex ${encoded.code}. The file must use that hex as the code.`
}

function mismatchMessage(encoded, entered) {
  const expected = encoded.form === "hex" ? `hex ${encoded.code}` : `the 3-character code ${encoded.code}`
  return `Ticker ${encoded.ticker} belongs with ${expected}. The code you typed resolves to ${entered}. Those do not match.`
}

export function httpsUrl(value, { required = false, label = "URL" } = {}) {
  const raw = String(value ?? "").trim()
  if (!raw) {
    return required
      ? { ok: false, error: `Add an https ${label}.` }
      : { ok: true, empty: true, url: "" }
  }
  let url
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, error: `The ${label} is not a valid URL.` }
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: `The ${label} has to start with https://.` }
  }
  return { ok: true, url: url.toString() }
}

export function reviewToml(input = {}) {
  const checks = []
  const domain = canonicalDomain(input.domain)
  checks.push(domain.ok
    ? check("domain", "pass", `The file will be hosted for ${domain.domain}.`)
    : check("domain", "fail", domain.error || "Enter the domain that will host the file."))

  const issuer = classifyAddressInput(input.issuer)
  checks.push(issuer.ok
    ? check("issuer", "pass", `${issuer.address} is a classic r-address. The checksum matches.`)
    : check("issuer", "fail", addressError(issuer)))

  const accountDesc = String(input.accountDesc ?? "").trim()
  checks.push(accountDesc
    ? check("account-desc", "pass", "The issuer account has a description.")
    : check("account-desc", "fail", "Add a description for the issuer account."))

  const currency = explainCurrency(input.ticker, input.ledgerCode)
  checks.push(currency.ok
    ? check("currency", "pass", currency.message)
    : check("currency", "fail", currency.error))

  const tokenName = String(input.tokenName ?? "").trim()
  checks.push(tokenName
    ? check("token-name", "pass", "The token has a display name.")
    : check("token-name", "fail", "Add the token's display name."))

  const tokenDesc = String(input.tokenDesc ?? "").trim()
  checks.push(tokenDesc
    ? check("token-desc", "pass", "The token has a description.")
    : check("token-desc", "fail", "Add a description of the token."))

  const decimals = parseDecimals(input.displayDecimals)
  checks.push(decimals.ok
    ? check("decimals", "pass", `Display decimals is ${decimals.value}.`)
    : check("decimals", "fail", decimals.error))

  const icon = httpsUrl(input.iconUrl, { required: true, label: "icon URL" })
  checks.push(icon.ok
    ? check("icon", "pass", "The icon URL uses https.")
    : check("icon", "fail", icon.error))

  const website = httpsUrl(input.websiteUrl, { label: "website URL" })
  checks.push(website.ok
    ? check("website", "pass", website.empty ? "No website URL. That link is optional." : "The website URL uses https.")
    : check("website", "fail", website.error))

  const social = httpsUrl(input.socialUrl, { label: "social URL" })
  checks.push(social.ok
    ? check("social", "pass", social.empty ? "No social URL. That link is optional." : "The social URL uses https.")
    : check("social", "fail", social.error))

  const principalName = String(input.principalName ?? "").trim()
  const principalEmail = String(input.principalEmail ?? "").trim()
  const emailOk = !principalEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(principalEmail)
  checks.push(emailOk
    ? check("principal", "pass", principalName || principalEmail
      ? "A principal name or email will be included."
      : "No principal listed. That section is optional.")
    : check("principal", "fail", "The principal email does not look like an email address."))

  const modified = String(input.modified ?? "").trim()
  checks.push(MODIFIED_PATTERN.test(modified)
    ? check("modified", "pass", `Modified time is ${modified}.`)
    : check("modified", "fail", "Modified needs a UTC time like 2019-01-22T22:26:58.027Z."))

  const network = input.networkId === "mainnet" ? "main" : "testnet"
  const normalized = {
    domain: domain.ok ? domain.domain : "",
    issuer: issuer.ok ? issuer.address : String(input.issuer ?? "").trim(),
    accountDesc: accountDesc || "Issuer account",
    issuerName: String(input.issuerName ?? "").trim() || tokenName,
    ticker: currency.ticker || String(input.ticker ?? "").trim(),
    code: currency.ok ? currency.code : "",
    tokenName,
    tokenDesc,
    displayDecimals: decimals.ok ? decimals.value : "",
    iconUrl: icon.ok ? icon.url : "",
    websiteUrl: website.ok ? website.url : "",
    socialUrl: social.ok ? social.url : "",
    principalName,
    principalEmail: emailOk ? principalEmail : "",
    modified: MODIFIED_PATTERN.test(modified) ? modified : "",
    network,
  }
  return {
    checks,
    currency,
    issuer: issuer.ok ? issuer.address : "",
    domain: domain.ok ? domain.domain : "",
    hostingUrl: domain.ok ? hostingUrl(domain.domain) : "",
    toml: buildOwnerToml(normalized),
    ok: checks.every((item) => item.status === "pass"),
  }
}

function parseDecimals(value) {
  const raw = String(value ?? "").trim()
  if (!/^\d+$/.test(raw)) return { ok: false, error: "Display decimals should be a whole number from 0 to 15." }
  const number = Number(raw)
  if (number > 15) return { ok: false, error: "Display decimals should be a whole number from 0 to 15." }
  return { ok: true, value: number }
}

function check(id, status, message) {
  return { id, status, message }
}

export function buildOwnerToml(input) {
  const lines = [
    "# xrp-ledger.toml",
    input.domain
      ? `# Publish at ${hostingUrl(input.domain)}`
      : "# Publish at https://YOUR-DOMAIN/.well-known/xrp-ledger.toml",
    "# Header required by https://xrpl.org/docs/references/xrp-ledger-toml",
    "# Access-Control-Allow-Origin: *",
    "# GitHub Pages also needs a .nojekyll file at the site root, or .well-known is not served.",
    "",
    "[METADATA]",
  ]
  if (input.modified) lines.push(`modified = ${input.modified}`)
  lines.push("", "[[ACCOUNTS]]", `address = ${tomlString(input.issuer)}`)
  if (input.accountDesc) lines.push(`desc = ${tomlString(input.accountDesc)}`)
  lines.push(`network = ${tomlString(input.network || "testnet")}`)
  lines.push("", "[[ISSUERS]]", `address = ${tomlString(input.issuer)}`)
  if (input.issuerName) lines.push(`name = ${tomlString(input.issuerName)}`)
  if (input.accountDesc) lines.push(`desc = ${tomlString(input.accountDesc)}`)
  lines.push(
    "",
    "[[CURRENCIES]]",
    "# code, issuer, display_decimals, and network are the fields defined at",
    "# https://xrpl.org/docs/references/xrp-ledger-toml",
  )
  if (input.code) lines.push(`code = ${tomlString(input.code)}`)
  lines.push(`issuer = ${tomlString(input.issuer)}`)
  if (input.displayDecimals !== "" && input.displayDecimals != null) {
    lines.push(`display_decimals = ${input.displayDecimals}`)
  }
  lines.push(`network = ${tomlString(input.network || "testnet")}`)
  if (input.tokenName) lines.push(`name = ${tomlString(input.tokenName)}`)
  if (input.tokenDesc) lines.push(`desc = ${tomlString(input.tokenDesc)}`)
  if (input.iconUrl) lines.push(`icon = ${tomlString(input.iconUrl)}`)
  lines.push(
    "# name, desc, and icon are extra fields here. xrpl.org says a parser must not reject unknown fields.",
    "# XLS-26 defines those three on [[TOKENS]], which is what XRPL Meta and the wallets that use it read.",
    "",
    "[[TOKENS]]",
    `currency = ${tomlString(input.code)}`,
    `issuer = ${tomlString(input.issuer)}`,
  )
  if (input.tokenName) lines.push(`name = ${tomlString(input.tokenName)}`)
  if (input.tokenDesc) lines.push(`desc = ${tomlString(input.tokenDesc)}`)
  if (input.iconUrl) lines.push(`icon = ${tomlString(input.iconUrl)}`)
  if (input.websiteUrl) {
    lines.push("", "[[TOKENS.URLS]]", `url = ${tomlString(input.websiteUrl)}`, `type = "website"`)
  }
  if (input.socialUrl) {
    lines.push("", "[[TOKENS.URLS]]", `url = ${tomlString(input.socialUrl)}`, `type = "social"`)
  }
  if (input.principalName || input.principalEmail) {
    lines.push("", "[[PRINCIPALS]]")
    if (input.principalName) lines.push(`name = ${tomlString(input.principalName)}`)
    if (input.principalEmail) lines.push(`email = ${tomlString(input.principalEmail)}`)
  }
  lines.push("")
  return lines.join("\n")
}

export function ledgerChecks({ domain, currencyCode, accountData, gateway, gatewayError }) {
  const checks = []
  if (!accountData) {
    checks.push(check("ledger-account", "fail", "This address has no account on the selected network."))
    return checks
  }
  checks.push(check("ledger-account", "pass", "The issuer account exists on this network."))
  const decoded = decodeDomain(accountData.Domain)
  if (!decoded.ok) {
    checks.push(check("ledger-domain", "fail", "The account's Domain field is not readable text."))
  } else if (!decoded.domain) {
    checks.push(check("ledger-domain", "fail", `This account has no Domain field. Set it to ${domain} so it matches the site that will serve the file.`))
  } else if (decoded.domain === domain) {
    checks.push(check("ledger-domain", "pass", `Domain on the ledger is ${decoded.domain}, which matches the file host.`))
  } else {
    checks.push(check("ledger-domain", "fail", `Domain on the ledger is ${decoded.domain}. The file host is ${domain}. Those have to match exactly, including any www.`))
  }
  const flags = Number(accountData.Flags || 0)
  checks.push((flags & LSF_DEFAULT_RIPPLE) === LSF_DEFAULT_RIPPLE
    ? check("default-ripple", "pass", "Default Ripple is set on this issuer.")
    : check("default-ripple", "fail", "Default Ripple is not set on this issuer."))
  if (gatewayError) {
    checks.push(check("issued", "fail", `gateway_balances could not be read (${gatewayError}). Issuance of this currency was not confirmed.`))
  } else {
    const obligations = gateway?.obligations || {}
    const amount = obligations[currencyCode]
    checks.push(amount && amount !== "0"
      ? check("issued", "pass", `gateway_balances shows ${amount} of ${currencyCode} issued.`)
      : check("issued", "fail", `gateway_balances does not show an outstanding supply of ${currencyCode}. It may never have been issued, or the supply may have been redeemed.`))
  }
  return checks
}

function decodeDomain(hex) {
  const raw = String(hex ?? "").trim()
  if (!raw) return { ok: true, domain: "" }
  try {
    return { ok: true, domain: hexToText(raw) }
  } catch {
    return { ok: false, domain: "" }
  }
}

export function parseToml(source) {
  const tables = {}
  let current = null
  const lines = String(source ?? "").split(/\r?\n/)
  for (let index = 0; index < lines.length; index += 1) {
    const line = stripComment(lines[index]).trim()
    if (!line) continue
    const arrayHeader = line.match(/^\[\[([A-Za-z0-9_.]+)\]\]$/)
    const tableHeader = line.match(/^\[([A-Za-z0-9_.]+)\]$/)
    if (arrayHeader) {
      const name = arrayHeader[1]
      current = {}
      if (!Array.isArray(tables[name])) tables[name] = []
      tables[name].push(current)
      continue
    }
    if (tableHeader) {
      current = {}
      tables[tableHeader[1]] = current
      continue
    }
    const eq = line.indexOf("=")
    if (eq < 1 || !current) {
      return { ok: false, error: `Line ${index + 1} is not a field inside a section.` }
    }
    const key = line.slice(0, eq).trim()
    if (!/^[A-Za-z0-9_]+$/.test(key)) {
      return { ok: false, error: `Line ${index + 1} has a field name this checker does not accept.` }
    }
    const parsed = parseValue(line.slice(eq + 1).trim())
    if (!parsed.ok) return { ok: false, error: `Line ${index + 1}: ${parsed.error}` }
    current[key] = parsed.value
  }
  return { ok: true, tables }
}

function stripComment(line) {
  let quote = ""
  let escaped = false
  let out = ""
  for (const char of line) {
    if (quote) {
      out += char
      if (escaped) escaped = false
      else if (char === "\\" && quote === '"') escaped = true
      else if (char === quote) quote = ""
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      out += char
      continue
    }
    if (char === "#") break
    out += char
  }
  return out
}

function parseValue(raw) {
  if (!raw) return { ok: false, error: "A field has no value." }
  if (raw.startsWith('"')) return parseBasicString(raw)
  if (raw.startsWith("'")) {
    if (!raw.endsWith("'") || raw.length < 2) return { ok: false, error: "A quoted value was not closed." }
    return { ok: true, value: raw.slice(1, -1) }
  }
  if (raw === "true" || raw === "false") return { ok: true, value: raw === "true" }
  if (/^-?\d+$/.test(raw)) return { ok: true, value: Number(raw) }
  if (MODIFIED_PATTERN.test(raw)) return { ok: true, value: raw }
  return { ok: false, error: `The value ${raw} is not a string, whole number, or UTC time.` }
}

function parseBasicString(raw) {
  if (!raw.endsWith('"') || raw.length < 2) return { ok: false, error: "A quoted value was not closed." }
  let out = ""
  let escaped = false
  for (const char of raw.slice(1, -1)) {
    if (escaped) {
      const map = { '"': '"', "\\": "\\", n: "\n", t: "\t", r: "\r" }
      if (!(char in map)) return { ok: false, error: `Unknown escape \\${char}.` }
      out += map[char]
      escaped = false
      continue
    }
    if (char === "\\") {
      escaped = true
      continue
    }
    out += char
  }
  if (escaped) return { ok: false, error: "A quoted value ended with a dangling escape." }
  return { ok: true, value: out }
}

export function checkHostedToml(text, expected) {
  const parsed = parseToml(text)
  if (!parsed.ok) {
    return [check("hosted-parse", "fail", `The hosted file did not parse. ${parsed.error}`)]
  }
  const checks = [check("hosted-parse", "pass", "The hosted file parses.")]
  const accounts = Array.isArray(parsed.tables.ACCOUNTS) ? parsed.tables.ACCOUNTS : []
  const currencies = Array.isArray(parsed.tables.CURRENCIES) ? parsed.tables.CURRENCIES : []
  checks.push(accounts.some((entry) => entry.address === expected.issuer)
    ? check("hosted-account", "pass", `The hosted file lists ${expected.issuer} under accounts.`)
    : check("hosted-account", "fail", `The hosted file does not list ${expected.issuer} under [[ACCOUNTS]].`))
  checks.push(currencies.some((entry) => entry.code === expected.code && entry.issuer === expected.issuer)
    ? check("hosted-currency", "pass", `The hosted file lists code ${expected.code} for that issuer.`)
    : check("hosted-currency", "fail", `The hosted file does not list code ${expected.code} for this issuer under [[CURRENCIES]].`))
  return checks
}
