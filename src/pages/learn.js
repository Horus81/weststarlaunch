import { learnPage } from "../../content/learn.js"
import { siteConfig } from "../../site.config.js"
import { el } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("learn")
setPageMeta({
  title: `Learn · ${siteConfig.siteName}`,
  description: "How Metal X Lending and farms work, what Metal Blockchain is, what FedNow says about itself, and a plain layer 0, 1, and 2 explainer.",
})

const { lending, metal, fednow, layers } = learnPage

main.append(
  el("section", { class: "page-intro", id: "top" }, [
    el("p", { class: "kicker" }, learnPage.kicker),
    el("h1", {}, learnPage.title),
    el("p", { class: "lede" }, learnPage.lede),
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
