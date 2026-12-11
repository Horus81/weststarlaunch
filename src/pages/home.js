import { siteConfig } from "../../site.config.js"
import { serviceAmount } from "../lib/fee.js"
import { setupGaps } from "../lib/gaps.js"
import { el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("home")
setPageMeta({ title: siteConfig.siteName, description: siteConfig.description })

const gaps = setupGaps()
const xrplFee = serviceAmount("xrpl")
const xprFee = serviceAmount("xpr")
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
        el("p", {}, "Two guided services. You keep every account. An XRPL token is signed in your wallet. An XPR Network account is created in the official WebAuth app, then used on Metal X."),
        el("div", { class: "actions row" }, [
          el("a", { class: "btn primary", href: "./order.html" }, "Start an order"),
          el("a", { class: "btn ghost", href: "./xpr.html" }, "XPR and Metal X"),
        ]),
      ]),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "XRPL token launch"),
    el("p", {}, "Issue a token on the XRP Ledger, deliver the supply to an account you hold, and learn the AMM. Every signature happens in Xaman, or in GemWallet or Crossmark if you use those."),
    el("p", {}, feeLine(xrplFee, "feeXrp")),
    el("a", { class: "text-link", href: "./setup.html" }, "Open the XRPL setup"),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "XPR Network and Metal X"),
    el("p", {}, "Coaching for a WebAuth account you create yourself, a bridge deposit of XRP, and Metal X Lending. The connect button only reads your account name and public balances."),
    el("p", {}, feeLine(xprFee, "feeXprXrp")),
    el("a", { class: "text-link", href: "./xpr.html" }, "Open the XPR guide"),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "You keep the keys"),
    el("ul", { class: "plain" }, [
      el("li", {}, "This site does not generate a wallet and it has nowhere to paste a recovery phrase."),
      el("li", {}, "XRPL transactions are signed in your wallet."),
      el("li", {}, "The XPR account is created at WebAuth.com or in the WebAuth app."),
      el("li", {}, "The fee is an XRP payment you can read before you approve it."),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "Service fees"),
    address
      ? el("p", {}, ["Both fees are paid in XRP to ", el("span", { class: "mono" }, address), "."])
      : el("p", {}, "The receiving address is not filled in yet. It will show here, and again before you sign, once it is set in the config file."),
    gaps.length ? el("p", { class: "hint" }, `Waiting on: ${gaps.join(", ")}.`) : null,
  ]),
  siteConfig.showOurStory ? el("section", { class: "card" }, [
    el("h2", {}, "Our story"),
    el("a", { class: "text-link", href: "./story.html" }, "Read our story"),
  ]) : null,
])

function feeLine(amount, field) {
  if (!amount) return `The fee for this service is not set yet (${field} in site.config.js).`
  return `The configured fee is ${amount} XRP.`
}
