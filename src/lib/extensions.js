import { mapWalletNetwork } from "./network.js"

export async function connectGem() {
  const api = await import("@gemwallet/api")
  const installed = await api.isInstalled()
  if (!installed?.result?.isInstalled) {
    throw new Error("GemWallet is not installed in this browser.")
  }
  const address = await api.getAddress()
  if (address?.type === "reject" || !address?.result?.address) {
    throw new Error("GemWallet did not share an address.")
  }
  const network = await api.getNetwork()
  return {
    provider: "gemwallet",
    account: address.result.address,
    networkId: mapWalletNetwork(network?.result?.network),
  }
}

export async function submitGem(tx) {
  const api = await import("@gemwallet/api")
  const response = await api.submitTransaction({ transaction: tx })
  if (response?.type === "reject" || !response?.result?.hash) {
    throw new Error("GemWallet did not submit that transaction.")
  }
  return response.result.hash
}

export async function connectCrossmark() {
  const sdk = await crossmarkSdk()
  const detected = await sdk.async.detect(2000)
  if (!detected && !window.xrpl?.isCrossmark) {
    throw new Error("Crossmark is not installed in this browser. It is a desktop extension.")
  }
  const response = await sdk.methods.signInAndWait()
  const account = response?.response?.data?.address || sdk.sync.getAddress()
  if (!account) throw new Error("Crossmark did not share an address.")
  const rawNetwork = sdk.sync.getNetwork()
  const networkName = typeof rawNetwork === "string" ? rawNetwork : rawNetwork?.network || rawNetwork?.type || ""
  return {
    provider: "crossmark",
    account,
    networkId: mapWalletNetwork(networkName),
  }
}

export async function submitCrossmark(tx) {
  const sdk = await crossmarkSdk()
  const response = await sdk.methods.signAndSubmitAndWait(tx)
  const hash = findHash(response)
  if (!hash) throw new Error("Crossmark did not return a transaction hash.")
  return hash
}

async function crossmarkSdk() {
  const imported = await import("@crossmarkio/sdk")
  const sdk = imported.default
  if (!sdk?.methods?.signAndSubmitAndWait) {
    throw new Error("Crossmark could not be loaded in this browser.")
  }
  return sdk
}

function findHash(value) {
  const preferred = [
    value?.response?.data?.resp?.result?.hash,
    value?.response?.data?.hash,
    value?.response?.data?.txid,
    value?.hash,
    value?.txid,
  ]
  for (const item of preferred) {
    if (typeof item === "string" && /^[0-9A-F]{64}$/i.test(item)) return item.toUpperCase()
  }
  return null
}
