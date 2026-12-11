import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { contactLinks } from "../src/lib/contact.js"

describe("contact links", () => {
  it("hides email and phone when they are empty or not usable", () => {
    const empty = contactLinks({ contact: { email: "" }, contactPhone: "" })
    assert.deepEqual(empty, { email: "", phone: "", tel: "", sms: "" })
    const junk = contactLinks({ contact: { email: "not-an-email" }, contactPhone: "call me" })
    assert.equal(junk.email, "")
    assert.equal(junk.phone, "")
    assert.equal(junk.tel, "")
  })

  it("builds mailto, tel, and sms links when both are filled", () => {
    const filled = contactLinks({
      contact: { email: " serapis@example.com " },
      contactPhone: "+1 (555) 010-1234",
    })
    assert.equal(filled.email, "serapis@example.com")
    assert.equal(filled.phone, "(555) 010-1234")
    assert.equal(filled.tel, "tel:+15550101234")
    assert.equal(filled.sms, "sms:+15550101234")
  })

  it("keeps a filled phone when email is empty, and the reverse", () => {
    const phoneOnly = contactLinks({ contact: {}, contactPhone: "555-010-1234" })
    assert.equal(phoneOnly.email, "")
    assert.equal(phoneOnly.phone, "(555) 010-1234")
    assert.equal(phoneOnly.tel, "tel:5550101234")
    const owner = contactLinks({ contact: {}, contactPhone: "+1 314 635 8326" })
    assert.equal(owner.phone, "(314) 635-8326")
    assert.equal(owner.tel, "tel:+13146358326")
    assert.equal(owner.sms, "sms:+13146358326")
    const emailOnly = contactLinks({ contact: { email: "serapis@example.com" }, contactPhone: "" })
    assert.equal(emailOnly.email, "serapis@example.com")
    assert.equal(emailOnly.phone, "")
  })
})
