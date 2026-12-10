import { NETWORKS } from "./network.js"
import { explainEngine } from "./engine.js"

let current = null

export async function getClient(networkId) {
  const network = NETWORKS[networkId] || NETWORKS.testnet
  if (current?.networkId === network.id && current.client.isConnected()) return current.client
  if (current) await current.client.disconnect().catch(() => {})
  const { Client } = await import("xrpl")
  const client = new Client(network.server)
  await client.connect()
  current = { networkId: network.id, client }
  return client
}

export async function waitForValidated(networkId, hash, { timeoutMs = 90000 } = {}) {
  const client = await getClient(networkId)
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await client.request({ command: "tx", transaction: hash })
      const result = response.result
      if (result.validated) {
        const engineResult = result.meta?.TransactionResult || result.metaData?.TransactionResult || ""
        return {
          status: engineResult === "tesSUCCESS" ? "validated" : "failed",
          validated: true,
          hash,
          engineResult,
          message: explainEngine(engineResult),
        }
      }
    } catch (error) {
      const code = error?.data?.error || ""
      const missing = code === "txnNotFound" || /txnNotFound|not found/i.test(error?.message || "")
      if (!missing && code && code !== "txnNotFound") {
        // Keep waiting. A preliminary result can arrive before validation.
      }
    }
    await sleep(1500)
  }
  const error = new Error("Timed out waiting for the ledger to validate this transaction.")
  error.hash = hash
  throw error
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
