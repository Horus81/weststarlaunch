import { faqEntries } from "../../content/faq.js"
import { siteConfig } from "../../site.config.js"
import { el } from "../ui/dom.js"
import { contactBlock } from "../ui/contact.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("faq")
setPageMeta({
  title: `FAQ · ${siteConfig.siteName}`,
  description: `Common questions about custody, the service fee, reserves, and the AMM at ${siteConfig.siteName}.`,
})

main.append(
  ...[
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, "Questions"),
      el("h1", {}, "FAQ"),
      el("p", { class: "lede" }, "Short answers. Nothing here is a promise about price or profit."),
    ]),
    contactBlock(),
    el("div", { class: "faq" }, faqEntries.map((entry) => el("details", {}, [
      el("summary", {}, entry.q),
      el("p", {}, entry.a),
      entry.link ? el("p", {}, el("a", { href: entry.link.href, rel: "noopener noreferrer" }, entry.link.label)) : null,
      entry.items ? el("ul", { class: "plain" }, entry.items.map((item) => el("li", {}, item))) : null,
    ]))),
  ].filter(Boolean),
)
