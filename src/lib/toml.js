export function buildLedgerToml({
  domain = "",
  issuer,
  distribution,
  currencyCode,
  ticker = "",
  tokenName,
  networkId,
  modified = new Date().toISOString(),
  logoUrl = "",
}) {
  const network = networkId === "mainnet" ? "main" : "testnet"
  const where = domain
    ? `https://${domain}/.well-known/xrp-ledger.toml`
    : "https://YOUR-DOMAIN/.well-known/xrp-ledger.toml"
  const name = sanitizeToml(tokenName || ticker || "token")
  const lines = [
    "# xrp-ledger.toml",
    `# Publish this file at ${where}`,
    "# Serve it over HTTPS with this response header:",
    "# Access-Control-Allow-Origin: *",
    "# The account Domain on the ledger should match the host that serves this file.",
    "",
    "[METADATA]",
    `modified = ${modified}`,
    "",
    "[[ACCOUNTS]]",
    `address = "${issuer}"`,
    `desc = "Issuer for ${name}"`,
    `network = "${network}"`,
    "",
    "[[ACCOUNTS]]",
    `address = "${distribution}"`,
    `desc = "Distribution account for ${name}"`,
    `network = "${network}"`,
    "",
    "[[CURRENCIES]]",
    `code = "${currencyCode}"`,
  ]
  if (ticker && ticker !== currencyCode) {
    lines.push(`# Human-readable ticker: ${sanitizeToml(ticker)}`)
  }
  lines.push(`issuer = "${issuer}"`)
  lines.push(`network = "${network}"`)
  lines.push("display_decimals = 6")
  if (logoUrl) lines.push(`# Logo URL (not a standard field): ${sanitizeToml(logoUrl)}`)
  lines.push("")
  return `${lines.join("\n")}`
}

function sanitizeToml(value) {
  return String(value).replaceAll('"', "").replaceAll("\n", " ").trim()
}
