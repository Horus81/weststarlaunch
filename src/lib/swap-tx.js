// Swap and trust line transactions for the swap page.
import { isXrp, numberToAmount, toIssuedString } from "./swap-math.js"

export const TF_PARTIAL_PAYMENT = 0x00020000
export const MAX_DELIVER = "100000000000"

/**
 * A self-payment swap: the account pays itself the output asset.
 * SendMax caps what is spent, DeliverMin is the least the wallet will accept after slippage,
 * and tfPartialPayment lets the ledger deliver whatever the route can, as long as it is at least DeliverMin.
 */
export function buildSwapPayment({ account, from, to, amountIn, minOut, hops = [] }) {
  if (!account) throw new Error("Connect Xaman first.")
  if (!(amountIn > 0)) throw new Error("Enter an amount to swap.")
  if (!(minOut > 0)) throw new Error("There is no quote to swap against.")
  const tx = {
    TransactionType: "Payment",
    Account: account,
    Destination: account,
    Amount: isXrp(to)
      ? String(Math.round(Number(MAX_DELIVER) * 1e6))
      : { currency: to.currency, issuer: to.issuer, value: MAX_DELIVER },
    SendMax: numberToAmount(from, amountIn),
    DeliverMin: numberToAmount(to, minOut),
    Flags: TF_PARTIAL_PAYMENT,
  }
  if (!isXrp(from) && typeof tx.SendMax === "object") tx.SendMax.value = toIssuedString(amountIn)
  const paths = buildPaths(from, to, hops)
  if (paths) tx.Paths = paths
  return tx
}

/** Path for a two-step route. A direct route lets the ledger pick the best path itself. */
export function buildPaths(from, to, hops) {
  if (!hops || hops.length < 2) return null
  const mid = hops[0].to
  const step = isXrp(mid) ? { currency: "XRP" } : { currency: mid.currency, issuer: mid.issuer }
  return [[step]]
}

export function buildTrustLine({ account, token, limit = "1000000000000" }) {
  if (!account) throw new Error("Connect Xaman first.")
  if (isXrp(token)) throw new Error("XRP does not need a trust line.")
  return {
    TransactionType: "TrustSet",
    Account: account,
    LimitAmount: { currency: token.currency, issuer: token.issuer, value: limit },
  }
}
