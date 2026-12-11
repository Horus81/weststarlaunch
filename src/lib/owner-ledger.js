import { getClient } from "./ledger.js"

export async function fetchIssuerSnapshot(networkId, address) {
  const client = await getClient(networkId)
  const info = await client.request({
    command: "account_info",
    account: address,
    ledger_index: "validated",
  })
  let gateway = null
  let gatewayError = ""
  try {
    const balances = await client.request({
      command: "gateway_balances",
      account: address,
      ledger_index: "validated",
    })
    gateway = balances.result
  } catch (error) {
    gatewayError = error?.data?.error_message || error?.data?.error || error?.message || "The ledger did not return gateway balances."
  }
  return { accountData: info.result.account_data, gateway, gatewayError }
}
