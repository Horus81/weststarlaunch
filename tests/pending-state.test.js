import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { readFileSync } from "node:fs"
import { lockWordMatches, pendingIsStale, PENDING_STALE_MS } from "../src/lib/storage.js"

const setup = readFileSync(new URL("../src/pages/setup.js", import.meta.url), "utf8")

describe("stale Xaman waiting requests", () => {
  it("treats a request older than 12 minutes, or without a time, as stale", () => {
    const now = Date.now()
    assert.equal(PENDING_STALE_MS, 12 * 60 * 1000)
    assert.equal(pendingIsStale({ uuid: "a", createdAt: now - 60 * 1000 }, now), false)
    assert.equal(pendingIsStale({ uuid: "a", createdAt: now - 13 * 60 * 1000 }, now), true)
    assert.equal(pendingIsStale({ uuid: "a" }, now), true)
    assert.equal(pendingIsStale(null, now), false)
  })

  it("accepts BLACKHOLE with phone-keyboard spaces or lowercase", () => {
    for (const word of ["BLACKHOLE", "BLACKHOLE ", " blackhole", "Blackhole\n", "BLACKHOLE\u00a0"]) {
      assert.equal(lockWordMatches(word), true, JSON.stringify(word))
    }
    for (const word of ["BLACK HOL", "BLACKHOLES", "", null]) assert.equal(lockWordMatches(word), false, JSON.stringify(word))
  })

  it("setup clears finished requests, catches up on return, and offers a clear button", () => {
    assert.match(setup, /pendingIsStale\(pending\) \|\| checks\[pending\.purpose\]\?\.ok\) clearPending\(\)/)
    assert.match(setup, /ensureWatch\(\)\n/)
    assert.match(setup, /visibilitychange/)
    assert.match(setup, /"Clear waiting request"/)
    assert.doesNotMatch(setup, /disabled: !can \|\| Boolean\(loadPending\(\)\)/)
    assert.match(setup, /lockWordMatches\(lockWord\)/)
    assert.match(setup, /"locking", "trustset"/)
  })
})
