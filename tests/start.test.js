import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(root, file), "utf8")

describe("Get Started page", () => {
  it("has an entry registered in the multi-page build", () => {
    assert.match(read("start.html"), /<script type="module" src="\.\/src\/pages\/start\.js"><\/script>/)
    assert.match(read("vite.config.js"), /"start\.html": \{\s*title: "Get Started — West Star Launch"/)
    assert.match(read("src/pages/start.js"), /mountPage\("start"\)/)
  })

  it("is in the shared header and footer navigation", () => {
    const shell = read("src/ui/shell.js")
    assert.match(shell, /\["start\.html", "Get Started", "start"\]/)
    assert.equal((shell.match(/NAV\.map/g) || []).length, 2)
  })

  it("explains custody, wallet setup, and current reserves", () => {
    const page = read("src/pages/start.js")
    assert.match(page, /100% non-custodial/)
    assert.match(page, /never holds your money/)
    assert.match(page, /1 XRP base reserve/)
    assert.match(page, /0\.2 XRP/)
    assert.match(page, /recovery phrase/)
    for (const name of ["MoonPay", "Topper (by Uphold)", "Banxa", "Metal Pay", "WebAuth", "Platform Verified", "Official Stablecoin ✓", "Creator KYC Verified", "KYB Verified"]) {
      assert.ok(page.includes(name), name)
    }
  })

  it("links to official external providers and the next West Star pages", () => {
    const page = read("src/pages/start.js")
    for (const url of [
      "https://xaman.app/",
      "https://buy-sell-xrp.xumm.app",
      "https://onramp.metalpay.com/buy/xrp",
      "https://www.metalpay.com/",
      "https://webauth.com",
      "https://app.metalx.com",
      "./wallet.html",
      "./swap.html",
      "./verify.html",
      "./wallet.html?chain=xpr",
    ]) assert.ok(page.includes('"' + url + '"'), url)
    for (const label of ["Open West Star Wallet", "Open West Star Swap", "Pass Through the Gates of Lera"]) {
      assert.ok(page.includes(label), label)
    }
    assert.match(page, /rel: "noopener noreferrer"/)
  })

  it("is linked from Wallet, including XPR Network mode, and from Swap", () => {
    const banner = read("src/ui/start-banner.js")
    assert.match(banner, /href: "\.\/start\.html"/)
    assert.match(banner, /New to XRP or need a wallet\?/)
    assert.match(banner, /Follow the step-by-step Get Started guide →/)
    for (const file of ["src/pages/wallet.js", "src/pages/wallet-xpr.js", "src/pages/swap.js"]) {
      const source = read(file)
      assert.match(source, /import \{ startBanner \} from "\.\.\/ui\/start-banner\.js"/, file)
      assert.match(source, /^\s+startBanner\(\),/m, file)
    }
  })

  it("is included in the sitemap when one exists", () => {
    for (const file of ["sitemap.xml", "public/sitemap.xml"]) {
      if (existsSync(path.join(root, file))) assert.match(read(file), /start\.html/)
    }
  })

  it("builds with the site metadata, PWA manifest, and analytics", () => {
    // Deployment runs the tests before the production build.
    const built = path.join(root, "dist/start.html")
    const inputs = ["start.html", "src/pages/start.js", "src/styles/start.css", "src/ui/shell.js", "vite.config.js", "public/sw.js"]
    const fresh = existsSync(built) && inputs.every((file) => statSync(built).mtimeMs >= statSync(path.join(root, file)).mtimeMs)
    if (!fresh) execFileSync("npm", ["run", "build"], { cwd: root, stdio: "pipe" })
    const html = read("dist/start.html")
    assert.match(html, /<title>Get Started — West Star Launch<\/title>/)
    assert.match(html, /<link rel="canonical" href="https:\/\/weststarlaunch\.com\/start\.html">/)
    assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/)
    assert.equal(html.split("https://cloud.umami.is/script.js").length - 1, 1)
    assert.match(html, /<script type="module"[^>]+src="\.\/assets\/start-[^"]+\.js"/)
    assert.equal(read("dist/sw.js"), read("public/sw.js"))
    for (const page of ["wallet.html", "swap.html"]) {
      const other = read("dist/" + page)
      const scripts = [...other.matchAll(/<script type="module"[^>]+src="\.\/(assets\/[^"]+\.js)"/g)]
      assert.ok(scripts.length, page)
      const seen = new Set()
      const collect = (file) => {
        if (seen.has(file)) return
        seen.add(file)
        const source = read("dist/assets/" + file)
        for (const match of source.matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) collect(match[1])
      }
      for (const script of scripts) collect(script[1].replace("assets/", ""))
      const bundled = [...seen].map((file) => read("dist/assets/" + file)).join("\n")
      assert.ok(bundled.includes("Follow the step-by-step Get Started guide"), page + " includes the newcomer banner")
      assert.ok(bundled.includes("./start.html"), page + " links to the Get Started page")
    }
  })
})
