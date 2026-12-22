import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import { uniqueXamanIdentifier } from "../src/lib/xaman.js"

describe("Xaman payload identifiers", () => {
  it("gives a different identifier on every call for the same step", () => {
    const seen = new Set()
    for (let i = 0; i < 5000; i++) seen.add(uniqueXamanIdentifier("supply"))
    assert.equal(seen.size, 5000)
  })

  it("keeps the step name, stays within 60 characters and uses safe characters", () => {
    for (const base of ["supply", "accountset", "trustset", "regularKey", "disableMaster", "swap", "", null, "x".repeat(200)]) {
      const id = uniqueXamanIdentifier(base)
      assert.ok(id.length > 0 && id.length <= 60, String(base))
      assert.match(id, /^[A-Za-z0-9_.:-]+$/)
      if (base && base.length < 20) assert.ok(id.startsWith(base + "-"), id)
    }
  })

  it("is used when creating Xaman payloads", () => {
    const src = readFileSync(new URL("../src/lib/xaman.js", import.meta.url), "utf8")
    assert.match(src, /identifier: uniqueXamanIdentifier\(identifier\)/)
  })
})
