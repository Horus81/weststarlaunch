import { learnPage } from "../../content/learn.js"
import { siteConfig } from "../../site.config.js"
import { el } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("learn")
setPageMeta({
  title: `Learn · ${siteConfig.siteName}`,
  description: "Lending, escrow, clawback, checks, a short US tax overview, Metal Blockchain, FedNow, and a plain layer 0, 1, and 2 explainer.",
})

const { lending, metal, fednow, layers, escrow, clawback, checks, taxes } = learnPage
const pageNav = [
  ["#lending", "Lending"],
  ["#escrow", "Escrow"],
  ["#clawback", "Clawback"],
  ["#checks", "Checks"],
  ["#taxes", "Taxes"],
  ["#metal", "Metal Blockchain"],
  ["#fednow", "FedNow"],
  ["#layers", "Layers"],
]

main.append(
  el("section", { class: "page-intro", id: "top" }, [
    el("p", { class: "kicker" }, learnPage.kicker),
    el("h1", {}, learnPage.title),
    el("p", { class: "lede" }, learnPage.lede),
    el("nav", { class: "nav", ariaLabel: "On this page" }, pageNav.map(([href, label]) => el("a", { href }, label))),
  ]),
  section(lending.heading, "lending", [
    ...lending.paragraphs.map((text) => el("p", {}, text)),
    el("h3", {}, "Rewards and compounding"),
    ...lending.rewards.map((text) => el("p", {}, text)),
    links(lending.links),
  ]),
  el("section", { class: "card danger-card", id: "risk" }, [
    el("h2", {}, "Risk"),
    el("p", {}, learnPage.risk),
  ]),
  section(escrow.heading, "escrow", [
    ...escrow.paragraphs.map((text) => el("p", {}, text)),
    el("p", { class: "hint" }, escrow.example),
    links(escrow.links),
  ]),
  section(clawback.heading, "clawback", [
    ...clawback.paragraphs.map((text) => el("p", {}, text)),
    el("h3", {}, "When it makes sense"),
    el("p", {}, clawback.sense),
    el("h3", {}, "The catch"),
    el("p", {}, clawback.catch),
    el("h3", {}, "A simple rule"),
    el("p", {}, clawback.rule),
    el("p", {}, clawback.prompt),
    links(clawback.links),
  ]),
  section(checks.heading, "checks", [
    ...checks.paragraphs.map((text) => el("p", {}, text)),
    links(checks.links),
  ]),
  section(taxes.heading, "taxes", [
    el("p", { class: "status wait" }, taxes.note),
    ...taxes.paragraphs.map((text) => el("p", {}, text)),
    links(taxes.links),
  ]),
  section(metal.heading, "metal", [
    ...metal.paragraphs.map((text) => el("p", {}, text)),
    links(metal.links),
  ]),
  section(fednow.heading, "fednow", [
    el("p", {}, fednow.note),
    ...fednow.quotes.map((quote) => el("blockquote", { class: "quote" }, [
      el("p", {}, `“${quote.text}”`),
      el("cite", {}, [
        `${quote.source}. `,
        el("a", { href: quote.href, rel: "noopener noreferrer" }, "Source"),
      ]),
    ])),
    ...fednow.metallicus.map((text) => el("p", {}, text)),
    links(fednow.links),
  ]),
  section(layers.heading, "layers", [
    el("p", {}, layers.fednow),
    ...layers.paragraphs.map((text) => el("p", {}, text)),
    links(layers.links),
  ]),
)

function section(heading, id, children) {
  return el("section", { class: "card", id }, [
    el("h2", {}, heading),
    ...children,
  ])
}

function links(items) {
  return el("ul", { class: "plain" }, items.map(([href, label]) => el("li", {}, [
    el("a", { href, rel: "noopener noreferrer" }, label),
  ])))
}
