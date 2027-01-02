import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { siteConfig } from "../site.config.js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const WEBSITE_ID = "bdef5c5c-7f40-4249-b68c-691ed4a3d8a1"
const TAG = '<script defer src="https://cloud.umami.is/script.js" data-website-id="' + WEBSITE_ID + '"></script>'
const PAGES = ["index.html", "order.html", "setup.html", "liquidity.html", "xpr.html", "learn.html",
  "story.html", "faq.html", "swap.html", "verify.html", "owner-toml.html", "client-toml.html", "owner-hub.html", "wallet.html", "start.html", "card.html"]

describe("Umami Cloud analytics", () => {
  it("is configured in site.config.js", () => {
    assert.equal(siteConfig.analytics?.provider, "umami")
    assert.equal(siteConfig.analytics?.scriptUrl, "https://cloud.umami.is/script.js")
    assert.equal(siteConfig.analytics?.websiteId, WEBSITE_ID)
  })

  it("adds the Umami script once inside <head> of every built page", () => {
    // Tests run before the build in the deploy workflow, so build here if dist is missing or stale.
    const dist = path.join(root, "dist")
    const current = existsSync(path.join(dist, "index.html")) &&
      readFileSync(path.join(dist, "index.html"), "utf8").includes(TAG)
    if (!current) execFileSync("npm", ["run", "build"], { cwd: root, stdio: "pipe" })
    for (const page of PAGES) {
      const html = readFileSync(path.join(dist, page), "utf8")
      const head = html.slice(0, html.indexOf("</head>"))
      assert.equal(html.split(TAG).length - 1, 1, page + " should include the Umami tag exactly once")
      assert.ok(head.includes(TAG), page + " should include the Umami tag inside <head>")
    }
  })
})
