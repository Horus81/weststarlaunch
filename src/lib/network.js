export const NETWORKS = {
  testnet: {
    id: "testnet",
    label: "Testnet",
    banner: "Testnet — practice funds only. Nothing on this setting is Mainnet.",
    server: "wss://s.altnet.rippletest.net:51233",
    xamanNetwork: "TESTNET",
    tomlNetwork: "testnet",
  },
  mainnet: {
    id: "mainnet",
    label: "Mainnet",
    banner: "Mainnet — real XRP. A signed transaction spends real money and cannot be reversed.",
    server: "wss://xrplcluster.com",
    xamanNetwork: "MAINNET",
    tomlNetwork: "main",
  },
}

export function mapWalletNetwork(value) {
  const name = String(value ?? "").toLowerCase()
  if (!name) return null
  if (name.includes("main")) return "mainnet"
  if (name.includes("test")) return "testnet"
  if (name.includes("dev")) return "devnet"
  return null
}
