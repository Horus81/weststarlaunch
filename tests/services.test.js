import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { serviceAmount } from "../src/lib/fee.js"

describe("service fees", () => {
  const config = { feeXrp: "10", feeXprXrp: "15" }

  it("keeps the XRPL fee and the XPR coaching fee separate, and adds them when both are chosen", () => {
    assert.equal(serviceAmount("xrpl", config), "10")
    assert.equal(serviceAmount("xpr", config), "15")
    assert.equal(serviceAmount("both", config), "25")
    assert.equal(serviceAmount("both", { feeXrp: "10", feeXprXrp: "" }), "")
  })
})
