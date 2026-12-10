import { siteConfig } from "../../site.config.js"
import { mountPage, setPageMeta } from "../ui/shell.js"
import { el } from "../ui/dom.js"
import { setupGaps } from "../lib/gaps.js"

const main = mountPage("home")
setPageMeta({ title: siteConfig.siteName, description: siteConfig.description })

const gaps = setupGaps()
const fee = String(siteConfig.feeXrp || "").trim()
const address = String(siteConfig.feeAddress || "").trim()

main.append(
  el("section", { class: "hero" }, [
    el("p", { class: "kicker" }, "XRPL token service"),
    el("h1", {}, siteConfig.logo.wordmark),
    el("p", { class: "hero-sub" }, siteConfig.logo.mark),
    el("p", { class: "lede" }, siteConfig.tagline),
    el("p", {}, "You pay the service fee, then this guide walks you through issuing your own token on the XRP Ledger and adding it to the built-in AMM. Every transaction is signed in your wallet."),
    el("div", { class: "marquee", ariaHidden: true }, Array.from({ length: 7 }, () => el("span"))),
    el("div", { class: "actions row" }, [
      el("a", { class: "btn primary", href: "./order.html" }, "Start an order"),
      el("a", { class: "btn ghost", href: "./liquidity.html" }, "Read the liquidity lesson"),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "How it works"),
    el("ol", { class: "steps" }, [
      el("li", {}, [el("strong", {}, "Tell us the token."), " Name, ticker, supply, and whether you want the issuer locked afterward."]),
      el("li", {}, [el("strong", {}, "Pay the fee and sign the setup."), " Your issuer account is prepared, your holder account receives the supply."]),
      el("li", {}, [el("strong", {}, "Add liquidity when you are ready."), " You choose the amounts and the trading fee, then you sign the pool."]),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "You keep the keys"),
    el("ul", { class: "plain" }, [
      el("li", {}, "You create the wallet in Xaman. This site does not generate one."),
      el("li", {}, "You hold the issuer account and the distribution account."),
      el("li", {}, "The fee is an XRP payment you can read before you approve it."),
      el("li", {}, "Locking the issuer is optional, and the page stops you before that permanent step."),
    ]),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "Have these ready"),
    el("ul", { class: "plain" }, [
      el("li", {}, "Xaman on your phone, with two accounts on the same network."),
      el("li", {}, "Enough XRP for the fee, the ledger reserve, and any XRP you want in the pool."),
      el("li", {}, "A ticker. Three characters stay as a standard code. A longer name is stored as a 40-character hex code."),
    ]),
    el("p", { class: "hint" }, "Start on Testnet. The banner at the top is there so Mainnet is never a surprise."),
  ]),
  el("section", { class: "card fee-card" }, [
    el("h2", {}, "Service fee"),
    fee && address
      ? el("p", {}, [`The fee is ${fee} XRP, paid to `, el("span", { class: "mono" }, address), "."])
      : el("p", {}, "The fee amount and receiving address are not filled in yet. They will show here, and again before you sign, once they are set in the config file."),
    gaps.length ? el("p", { class: "hint" }, `Waiting on: ${gaps.join(", ")}.`) : null,
  ]),
  el("section", { class: "card story-tease" }, [
    el("h2", {}, "Our story"),
    el("p", {}, "West Graphics was a film company in the 1980s and 1990s. The digital work carries the name forward."),
    el("a", { class: "text-link", href: "./story.html" }, "Read our story"),
  ]),
)
