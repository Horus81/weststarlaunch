import "../styles/card-waitlist.css"
import { el } from "./dom.js"
import { glowAttributes } from "../lib/token-glow.js"

export function tokenChips(tokens = ["XRP", "RLUSD", "USDC", "XPR", "XMD", "WSTAR"]) {
  return el("div", { class: "ws-card-tokens" }, tokens.map((token) =>
    el("span", { class: "token-glow-chip ws-card-chip", ...glowAttributes(token) }, token)))
}

export function cardCallout() {
  return el("section", { class: "card ws-card-callout", id: "west-star-card" }, [
    el("p", { class: "kicker" }, "Planned · Not available yet"),
    el("h2", {}, "West Star Card"),
    el("p", {}, "We're exploring a West Star debit card you could top up from your XRPL or XPR Network wallet. Join the free waitlist and tell us what you'd like."),
    tokenChips(),
    el("a", { class: "btn ghost", href: "./card.html" }, "Join the West Star Card waitlist"),
  ])
}
