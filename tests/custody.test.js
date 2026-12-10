import assert from "node:assert/strict"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { describe, it } from "node:test"

const root = new URL("..", import.meta.url)
const banned = [
  /fromSeed\s*\(/,
  /fromMnemonic\s*\(/,
  /Wallet\.generate\s*\(/,
  /wallet\.sign\s*\(/,
  /apiSecret/,
  /api_secret/,
  /x-api-secret/,
  /type\s*=\s*["']password["']/,
  /familySeed/,
  /name\s*=\s*["'](?:seed|secret|privateKey)["']/,
]

describe("the site keeps custody with the customer", () => {
  it("does not generate keys or collect secrets in the pages", async () => {
    const files = await sourceFiles()
    assert.ok(files.length > 10)
    for (const file of files) {
      const text = await readFile(file, "utf8")
      for (const pattern of banned) {
        assert.equal(pattern.test(text), false, `${file} matched ${pattern}`)
      }
    }
  })
})

async function sourceFiles() {
  const found = []
  await walk(new URL("src/", root), found)
  await walk(new URL("content/", root), found)
  const top = await readdir(root)
  for (const name of top) {
    if (name.endsWith(".html") || name === "site.config.js") found.push(new URL(name, root))
  }
  return found.map((url) => join(url.pathname))
}

async function walk(dir, found) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const next = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, dir)
    if (entry.isDirectory()) await walk(next, found)
    else if (/\.(js|html|css)$/.test(entry.name)) found.push(next)
  }
}
