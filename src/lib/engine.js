const KNOWN = {
  tesSUCCESS: "The ledger validated this transaction.",
  tecUNFUNDED_PAYMENT: "The account does not have enough XRP for this payment.",
  tecUNFUNDED: "The account does not have enough of an asset for this.",
  tecNO_LINE: "The receiving account has no trust line for this token.",
  tecNO_AUTH: "The issuer requires authorization, and this account is not on the list.",
  tecPATH_DRY: "The ledger could not move that amount.",
  tecINSUFFICIENT_RESERVE: "This would leave the account below its reserve.",
  tecFROZEN: "A freeze stopped this token from moving.",
  tecDUPLICATE: "This already exists on the ledger.",
  tecNO_DST: "The destination account does not exist on this network yet.",
  tecNO_PERMISSION: "The ledger refused this account permission to do that.",
  terNO_RIPPLE: "Default Ripple is off, so this token cannot be used that way yet.",
  tefMASTER_DISABLED: "The master key for this account is disabled.",
  tefBAD_AUTH: "The signature did not match this account.",
}

export function explainEngine(code) {
  if (!code) return "The ledger did not return a result code."
  return KNOWN[code] || "The ledger returned this result."
}
