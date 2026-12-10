import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { fundingGuide, parseReserves } from "../src/lib/reserves.js"

describe("reserve parser", () => {
  it("reads reserve_base_xrp from server_info", () => {
    const reserves = parseReserves({
      info: { validated_ledger: { reserve_base_xrp: 1, reserve_inc_xrp: 0.2 } },
    })
    assert.deepEqual(reserves, { baseXrp: "1", ownerXrp: "0.2" })
  })

  it("reads drop reserves and wrapped responses", () => {
    const reserves = parseReserves({
      result: { info: { validated_ledger: { reserve_base: "1000000", reserve_inc: 200000 } } },
    })
    assert.deepEqual(reserves, { baseXrp: "1", ownerXrp: "0.2" })
  })

  it("plans funding from the live numbers", () => {
    const guide = fundingGuide({ baseXrp: "1", ownerXrp: "0.2" }, "10")
    assert.equal(guide.issuerMin, "2")
    assert.equal(guide.distributionMin, "12.4")
  })
})
