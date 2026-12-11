import { encodeDomain } from "./transactions.js"
import { issuedAtLeast, sameIssuedValue } from "./amount.js"
import { BLACKHOLE_REGULAR_KEY, LSF_DEFAULT_RIPPLE, LSF_DISABLE_MASTER, hasLedgerFlag } from "./transactions.js"
import { parseReserves } from "./reserves.js"

export async function fetchReserves(client) {
  const response = await client.request({ command: "server_info" })
  return parseReserves(response.result ?? response)
}

export async function readAccount(client, address) {
  try {
    const response = await client.request({
      command: "account_info",
      account: address,
      ledger_index: "validated",
    })
    return response.result
  } catch (error) {
    const code = error?.data?.error || ""
    if (code === "actNotFound" || /actNotFound/.test(error?.message || "")) {
      const missing = new Error("This account is not on the selected network yet. Fund it with XRP before it can sign.")
      missing.code = "actNotFound"
      throw missing
    }
    throw error
  }
}

export async function verifyDefaultRipple(client, { issuer, domain = "" }) {
  const info = await readAccount(client, issuer)
  const flags = info.account_data.Flags || 0
  const ripple = (flags & LSF_DEFAULT_RIPPLE) !== 0
  const expected = domain ? encodeDomain(domain) : ""
  const actual = String(info.account_data.Domain || "").toUpperCase()
  const domainOk = !expected || actual === expected
  return {
    ok: ripple && domainOk,
    ripple,
    domainOk,
    balanceDrops: info.account_data.Balance,
    ownerCount: info.account_data.OwnerCount || 0,
    transferRate: info.account_data.TransferRate,
    tickSize: info.account_data.TickSize,
  }
}

export async function verifyAccountFlag(client, address, flag) {
  const info = await readAccount(client, address)
  return { ok: hasLedgerFlag(info.account_data.Flags || 0, flag) }
}

export async function readTrustLine(client, input) {
  const { distribution, issuer } = input
  const currency = input.currency || input.currencyCode
  const response = await client.request({
    command: "account_lines",
    account: distribution,
    peer: issuer,
    ledger_index: "validated",
  })
  return (response.result.lines || []).find(
    (line) => line.account === issuer && String(line.currency || "").toUpperCase() === String(currency || "").toUpperCase(),
  ) || null
}

export async function verifyTrustLine(client, input) {
  const { distribution, issuer, supply } = input
  const currency = input.currency || input.currencyCode
  const line = await readTrustLine(client, { distribution, issuer, currency })
  if (!line) return { ok: false, missing: true }
  return {
    ok: issuedAtLeast(line.limit, supply),
    line,
    limit: line.limit,
    balance: line.balance,
  }
}

export async function verifySupply(client, input) {
  const { distribution, issuer, supply } = input
  const currency = input.currency || input.currencyCode
  const line = await readTrustLine(client, { distribution, issuer, currency })
  if (!line) return { ok: false, missing: true }
  let balanceOk = false
  try {
    balanceOk = sameIssuedValue(line.balance, supply) || issuedAtLeast(line.balance, supply)
  } catch {
    balanceOk = false
  }
  return { ok: balanceOk, line, balance: line.balance }
}

export async function verifyBlackhole(client, issuer) {
  const info = await readAccount(client, issuer)
  const flags = info.account_data.Flags || 0
  const disabled = (flags & LSF_DISABLE_MASTER) !== 0
  const regularKey = info.account_data.RegularKey || ""
  const keyOk = regularKey === BLACKHOLE_REGULAR_KEY
  return { ok: disabled && keyOk, disabled, keyOk, regularKey }
}

export async function verifyAmm(client, input) {
  const issuer = input.issuer
  const currency = input.currency || input.currencyCode
  const response = await client.request({
    command: "amm_info",
    asset: { currency, issuer },
    asset2: { currency: "XRP" },
    ledger_index: "validated",
  })
  const amm = response.result.amm
  return {
    ok: Boolean(amm),
    amm,
    tradingFee: amm?.trading_fee,
  }
}
