import { el } from "./dom.js"
import { xpmarketFarming } from "../../content/xpmarket-farming.js"

export function xpmarketFarmingSection() {
  const c = xpmarketFarming
  return el("section", { class: "card xp-farming", id: c.id }, [
    el("p", { class: "kicker" }, c.kicker),
    el("h2", {}, c.heading),
    ...c.intro.map((text) => el("p", {}, text)),
    el("h3", {}, c.benefitsHeading),
    el("div", { class: "xp-benefits" }, c.benefits.map((item) => el("article", { class: "xp-benefit" }, [
      el("h4", {}, item.title),
      el("p", {}, item.text),
    ]))),
    el("div", { class: "xp-risk" }, [
      el("h3", {}, c.risksHeading),
      ...c.risks.map((text) => el("p", {}, text)),
    ]),
    el("h3", {}, c.westStarHeading),
    ...c.westStar.map((text) => el("p", {}, text)),
    el("div", { class: "actions row" }, [
      el("a", { class: "btn primary", href: c.calculatorLink.href }, c.calculatorLink.label),
      ...c.links.map((link) => el("a", { class: "btn ghost", href: link.href, rel: "noopener noreferrer" }, link.label)),
    ]),
  ])
}
