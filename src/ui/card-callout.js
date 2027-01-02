import "../styles/card-waitlist.css"
import { el } from "./dom.js"
import { glowAttributes } from "../lib/token-glow.js"

const STABLECOIN_LOGOS = {
  RLUSD: "./logos/rlusd.svg",
  USDC: "./logos/usdc.svg",
  XMD: "./logos/xmd-card-hd.webp",
}

export function tokenChips(tokens = ["RLUSD", "USDC", "XMD"]) {
  return el("div", { class: "ws-card-tokens ws-stablecoins" }, tokens.map((token) =>
    el("div", { class: "ws-stablecoin" }, [
      el("span", { class: "token-glow-logo ws-stablecoin-logo", ...glowAttributes(token) }, [
        el("img", { src: STABLECOIN_LOGOS[token], alt: "", width: "56", height: "56", decoding: "async", draggable: "false" }),
      ]),
      el("span", { class: "ws-stablecoin-ticker" }, token),
    ])))
}

export function cardCallout() {
  return el("section", { class: "card ws-card-callout", id: "west-star-card" }, [
    el("p", { class: "kicker" }, "Planned · Not available yet"),
    el("h2", {}, "West Star Card"),
    el("p", {}, "We're exploring a West Star debit card you could top up with stablecoins (RLUSD, USDC, XMD) from your XRPL or XPR Network wallet. Join the free waitlist and tell us what you'd like."),
    tokenChips(),
    el("a", { class: "btn ghost", href: "./card.html" }, "Join the West Star Card waitlist"),
  ])
}
