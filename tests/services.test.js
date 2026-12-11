import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { serviceAmount } from "../src/lib/fee.js"

describe("service fees", () => {
  it("uses the single package fee in feeXrp", () => {
    const config = { feeXrp: "1000", feeXprXrp: "15" }
    assert.equal(serviceAmount("package", config), "1000")
    assert.equal(serviceAmount("xrpl", config), "1000")
    assert.equal(serviceAmount("xpr", config), "1000")
    assert.equal(serviceAmount("both", config), "1000")
    assert.equal(serviceAmount("package", { feeXrp: "" }), "")
  })
})
