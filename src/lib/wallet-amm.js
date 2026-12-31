// Public AMM pools shown on West Star Wallet token cards, whether or not the account owns LP tokens.
// Read-only helpers.
import { SWAP_TOKENS, WSTAR } from "../../content/swap.js"
import { lpPosition, tokenKey } from "./wallet-dashboard.js"
import { isIssuedXrplToken } from "./trustline.js"

export const XRP_ASSET = { currency: "XRP", issuer: "", native: true }

const same = (a, b) => tokenKey(a?.currency, a?.issuer) === tokenKey(b?.currency, b?.issuer)
export const ledgerAsset = (asset) => asset.native || (asset.currency === "XRP" && !asset.issuer)
  ? { currency: "XRP" }
  : { currency: asset.currency, issuer: asset.issuer }

const known = [...SWAP_TOKENS, WSTAR]

// Token-to-token pairs also shown on the live Pools board of West Star Swap.
const CROSS_PAIRS = [["mccoy", "usdc"], ["mccoy", "rlusd"], ["rch", "usdc"], ["rch", "rlusd"]]

/** Pairs to look up for one token: its XRP pool, plus listed token-to-token pools. */
export function tokenPoolQueries(token) {
  if (!isIssuedXrplToken(token)) return []
  const asset = { currency: token.currency, issuer: token.issuer }
  const queries = [{ asset: { currency: "XRP" }, asset2: ledgerAsset(asset) }]
  for (const pair of CROSS_PAIRS) {
    const [a, b] = pair.map((id) => known.find((t) => t.id === id))
    if (!a || !b) continue
    const other = same(a, asset) ? b : same(b, asset) ? a : null
    if (other) queries.push({ asset: ledgerAsset(other), asset2: ledgerAsset(asset) })
  }
  return queries
}

export function poolQueryKey(networkId, query) {
  const parts = [query.asset, query.asset2].map((a) => a.issuer ? tokenKey(a.currency, a.issuer) : a.currency)
  return networkId + "|" + parts.sort().join("|")
}

/** A public pool as a wallet pool entry. Null if there is no usable pool for this token. */
export function publicPoolEntry(result, token) {
  if (!result?.amm || !isIssuedXrplToken(token)) return null
  const position = lpPosition({ account: result.amm.account, balance: "0" }, result)
  if (!position || !position.poolAccount) return null
  const sides = [position.a, position.b]
  if (!sides.some((side) => side && !side.native && same(side, token))) return null
  if (!sides.every((side) => side && side.value > 0)) return null
  return { line: { account: position.poolAccount, currency: result.amm.lp_token?.currency || "", balance: "0" }, position, publicPool: true }
}

/** Combine the viewed account's LP positions with public pools, without duplicating a pool. */
export function mergeTokenPools(owned = [], publicPools = [], allPositions = owned) {
  const merged = [...owned]
  const seen = new Set(merged.map((entry) => entry.position?.poolAccount || entry.line?.account))
  for (const entry of publicPools) {
    const account = entry.position?.poolAccount
    if (!account || seen.has(account)) continue
    seen.add(account)
    // A token/token position may have been grouped under the other token. Keep the owner's details.
    const mine = (allPositions || []).find((p) => p.position?.poolAccount === account)
    merged.push(mine || entry)
  }
  return merged
}

/** Open the Swap page's Pools tab directly on this pair. */
export function poolManagerUrl(position) {
  const params = new URLSearchParams({ view: "pools" })
  ;[position.a, position.b].forEach((asset, i) => {
    const side = i === 0 ? "a" : "b"
    params.set(side, asset.native ? "XRP" : asset.currency)
    if (!asset.native) params.set(side + "Issuer", asset.issuer)
  })
  return "./swap.html?" + params.toString()
}

/** Read the pair from a Swap page URL. Returns null for a normal visit or an invalid link. */
export function parsePoolManagerLink(search) {
  const params = new URLSearchParams(String(search || ""))
  if (params.get("view") !== "pools") return null
  const read = (side) => {
    const currency = params.get(side) || ""
    const issuer = params.get(side + "Issuer") || ""
    if (currency === "XRP" && !issuer) return { ...XRP_ASSET }
    return isIssuedXrplToken({ currency, issuer }) ? { currency, issuer, native: false } : null
  }
  const a = read("a")
  const b = read("b")
  if (!a || !b) return null
  if (tokenKey(a.currency, a.issuer) === tokenKey(b.currency, b.issuer)) return null
  return { a, b }
}
