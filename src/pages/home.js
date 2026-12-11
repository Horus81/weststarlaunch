import { siteConfig } from "../../site.config.js"
import { packageIncludes } from "../../content/package.js"
import { serviceAmount } from "../lib/fee.js"
import { setupGaps } from "../lib/gaps.js"
import { el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("home")
setPageMeta({ title: siteConfig.siteName, description: siteConfig.description })

const gaps = setupGaps()
const fee = serviceAmount("package")
const address = String(siteConfig.feeAddress || "").trim()

fill(main, [
  el("section", { class: "hero" }, [
    el("div", { class: "hero-layout" }, [
      el("figure", { class: "ace-card" }, [
        el("picture", {}, [
          el("source", {
            type: "image/webp",
            srcset: "./hero/ace-512.webp 512w, ./hero/ace-1024.webp 1024w",
            sizes: "(min-width: 800px) 280px, 72vw",
          }),
          el("img", {
            src: "./hero/ace-1024.jpg",
            srcset: "./hero/ace-512.jpg 512w, ./hero/ace-1024.jpg 1024w",
            sizes: "(min-width: 800px) 280px, 72vw",
            width: "1024",
            height: "1024",
            alt: "West Star Launch Ace of Swords: a silver sword rises through aqua clouds, with a gold crown, laurel, and star inside a gold frame.",
          }),
        ]),
      ]),
      el("div", {}, [
        el("p", { class: "kicker" }, "Ace of Swords"),
        el("h1", {}, siteConfig.logo.wordmark),
        el("p", { class: "hero-sub" }, siteConfig.logo.mark),
        el("p", { class: "lede" }, siteConfig.tagline),
        el("p", {}, "One package. You keep every account. The XRPL token is signed in your wallet. The XPR Network account is created in the official WebAuth app, then used on Metal X."),
        el("div", { class: "actions row" }, [
          el("a", { class: "btn primary", href: "./order.html" }, "Start an order"),
          el("a", { class: "btn ghost", href: "./xpr.html" }, "XPR and Metal X"),
        ]),
      ]),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "Launch package"),
    el("p", {}, fee
      ? `One fee of ${fee} XRP covers the whole package.`
      : (import.meta.env?.DEV
        ? "The package fee is not set yet (feeXrp in site.config.js)."
        : "The package fee is shown before you pay.")),
    el("ul", { class: "plain" }, packageIncludes.map((item) => el("li", {}, item))),
    el("a", { class: "text-link", href: "./order.html#what-youll-pay" }, "What you'll pay and what to expect"),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "You keep the keys"),
    el("ul", { class: "plain" }, [
      el("li", {}, "This site does not generate a wallet and it has nowhere to paste a recovery phrase."),
      el("li", {}, "XRPL transactions are signed in your wallet."),
      el("li", {}, "The XPR account is created at WebAuth.com or in the WebAuth app."),
      el("li", {}, "The fee is one XRP payment you can read before you approve it."),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "The fee"),
    address
      ? el("p", {}, ["The package fee is paid in XRP to ", el("span", { class: "mono" }, address), "."])
      : el("p", {}, "West Star Launch's XRP address is shown before you sign."),
    el("p", {}, "The fee is priced in XRP, so its dollar value changes with the price of XRP."),
    import.meta.env?.DEV && gaps.length ? el("p", { class: "hint" }, `Waiting on: ${gaps.join(", ")}.`) : null,
  ]),
  siteConfig.showOurStory ? el("section", { class: "card" }, [
    el("h2", {}, "Our story"),
    el("a", { class: "text-link", href: "./story.html" }, "Read our story"),
  ]) : null,
])
