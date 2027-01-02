import "../styles/card-waitlist.css"
import { cardCallout } from "../ui/card-callout.js"
import { siteConfig } from "../../site.config.js"
import { foundingRateLabel, returningClientNote } from "../lib/fee.js"
import { packageIncludes } from "../../content/package.js"
import { setupGaps } from "../lib/gaps.js"
import { copyText, el, fill } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("home")
setPageMeta({ title: siteConfig.siteName, description: siteConfig.description })

const gaps = setupGaps()

function addressLine(label, value) {
  return el("span", { class: "pay-address" }, [
    label + " ",
    el("span", { class: "mono" }, value),
    " ",
    el("button", { type: "button", class: "btn ghost copy", ariaLabel: "Copy " + label, onClick: (event) => copyText(value, event.currentTarget) }, "Copy"),
  ])
}

function payOptionItems() {
  const pay = siteConfig.payment || {}
  const usd = Number(siteConfig.feeUsd).toLocaleString("en-US")
  const address = String(siteConfig.feeAddress || "").trim()
  const items = []
  items.push(el("li", {}, [
    el("strong", {}, "XRP on the XRP Ledger Mainnet. "),
    "The " + "$" + usd + " fee at the live XRP price plus a " + (pay.xrpBufferPercent ?? 1) + "% buffer, locked when you pay. ",
    addressLine("Address", address),
  ]))
  for (const token of pay.xrplTokens || []) {
    items.push(el("li", {}, [
      el("strong", {}, token.label + " on the XRP Ledger Mainnet. "),
      usd + " " + token.symbol + ". Only this " + token.issuerName + " issuer counts, not a lookalike token: ",
      addressLine("Issuer", token.issuer),
      " ",
      addressLine("Send to", address),
    ]))
  }
  if (pay.ethereum) {
    items.push(el("li", {}, [
      el("strong", {}, "USDC on Ethereum, Ethereum network ONLY. "),
      usd + " USDC. Sending on Base, Solana, Polygon, Tron or any other network may be lost forever. The address is shown on the order page after you confirm the network.",
    ]))
  }
  if (pay.xpr) {
    items.push(el("li", {}, [
      el("strong", {}, "XMD (Metal Dollar) or XUSDT on XPR Network only. "),
      usd + " of either, to the XPR Network account ",
      el("span", { class: "mono" }, pay.xpr.account),
      ", with your order id as the memo.",
    ]))
  }
  return items
}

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
    el("p", {}, foundingRateLabel() + " covers the whole package, including a verified listing on West Star Swap and xrp-ledger.toml explorer metadata."),
    el("ul", { class: "plain" }, packageIncludes.map((item) => el("li", {}, item))),
    el("p", { id: "returning-client-rate" }, returningClientNote()),
    el("a", { class: "text-link", href: "./order.html#what-youll-pay" }, "What you'll pay and what to expect"),
  ]),
  cardCallout(),
  el("section", { class: "card", id: "swap-callout" }, [
    el("p", { class: "kicker" }, "After your token is live"),
    el("h2", {}, "West Star Swap, Live Pools & Escrows"),
    el("p", {}, "West Star Swap gives live quotes and swaps on the XRP Ledger, with XPR Network and Metal X swaps alongside. See live AMM pools, manage your own pools, and set up or release token escrows."),
    el("p", {}, "Tokens launched with West Star Launch get a verified listing on West Star Swap."),
    el("a", { class: "text-link", href: "./swap.html" }, "Open West Star Swap, Live Pools & Escrows"),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "You keep the keys"),
    el("ul", { class: "plain" }, [
      el("li", {}, "This site does not generate a wallet and it has nowhere to paste a recovery phrase."),
      el("li", {}, "XRPL transactions are signed in your wallet."),
      el("li", {}, "The XPR account is created at WebAuth.com or in the WebAuth app."),
      el("li", {}, "The fee is one payment you can read before you approve it."),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "The fee"),
    el("p", {}, "The package fee is the " + foundingRateLabel() + ", kept by West Star Launch. It includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata."),
    el("p", {}, returningClientNote()),
    el("p", {}, "Pay in any ONE of these ways. Check the network first."),
    el("ul", { class: "plain pay-list" }, payOptionItems()),
    el("p", { class: "warn-note" }, "Double-check the address. Crypto payments can't be reversed."),
    el("a", { class: "text-link", href: "./order.html#what-youll-pay" }, "What you'll pay and what to expect"),
    import.meta.env?.DEV && gaps.length ? el("p", { class: "hint" }, `Waiting on: ${gaps.join(", ")}.`) : null,
  ]),
  siteConfig.showOurStory ? el("section", { class: "card" }, [
    el("h2", {}, "Our story"),
    el("a", { class: "text-link", href: "./story.html" }, "Read our story"),
  ]) : null,
])
