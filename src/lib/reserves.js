import { addXrp, dropsToXrp } from "./amount.js"

export function parseReserves(payload) {
  const root = payload?.result ?? payload
  const ledger = root?.info?.validated_ledger
  if (!ledger) throw new Error("server_info did not include a validated ledger.")
  if (ledger.reserve_base_xrp != null && ledger.reserve_inc_xrp != null) {
    return {
      baseXrp: String(ledger.reserve_base_xrp),
      ownerXrp: String(ledger.reserve_inc_xrp),
    }
  }
  if (ledger.reserve_base != null && ledger.reserve_inc != null) {
    return {
      baseXrp: dropsToXrp(ledger.reserve_base),
      ownerXrp: dropsToXrp(ledger.reserve_inc),
    }
  }
  throw new Error("server_info did not include reserve amounts.")
}

export function fundingGuide(reserves, poolXrp = "0") {
  const bufferXrp = "1"
  const issuerMin = addXrp(reserves.baseXrp, bufferXrp)
  const twoOwners = addXrp(reserves.ownerXrp, reserves.ownerXrp)
  const distributionMin = addXrp(addXrp(addXrp(reserves.baseXrp, twoOwners), poolXrp || "0"), bufferXrp)
  return {
    issuerMin,
    distributionMin,
    bufferXrp,
    ownerObjects: 2,
  }
}
