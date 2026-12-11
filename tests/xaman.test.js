import assert from "node:assert/strict"
import { access, readFile } from "node:fs/promises"
import { describe, it } from "node:test"
import { siteConfig } from "../site.config.js"
import { isUuid } from "../src/lib/order.js"
import { xamanRedirectUrl } from "../src/lib/xaman.js"

describe("Xaman sign-in", () => {
  it("uses the public API key and returns to weststarlaunch.com", () => {
    assert.equal(isUuid(siteConfig.xamanApiKey), true)
    assert.equal(siteConfig.xamanApiKey, "f91ebc31-088a-40ab-ac0f-9dff701c9e1c")
    const live = xamanRedirectUrl("https://weststarlaunch.com/order.html?ready=1")
    assert.equal(live, "https://weststarlaunch.com/order.html?ready=1")
    assert.equal(new URL(live).origin, "https://weststarlaunch.com")
    const local = xamanRedirectUrl("http://127.0.0.1:4173/order.html")
    assert.equal(local, "https://weststarlaunch.com/")
    assert.equal(local.includes("127.0.0.1"), false)
    assert.equal(local.toLowerCase().includes("testnet"), false)
    assert.equal(local.toLowerCase().includes("github.io"), false)
  })
})

describe("GitHub Pages publish files", () => {
  it("includes the custom domain, .nojekyll, and .well-known", async () => {
    const root = new URL("..", import.meta.url)
    const cname = await readFile(new URL("public/CNAME", root), "utf8")
    assert.equal(cname.trim(), "weststarlaunch.com")
    await access(new URL("public/.nojekyll", root))
    const note = await readFile(new URL("public/.well-known/README.txt", root), "utf8")
    assert.match(note, /\.well-known/)
    const workflow = await readFile(new URL(".github/workflows/pages.yml", root), "utf8")
    assert.match(workflow, /dist\/CNAME/)
    assert.match(workflow, /dist\/\.nojekyll/)
    assert.match(workflow, /dist\/\.well-known/)
  })
})
