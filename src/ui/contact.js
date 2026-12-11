import { siteConfig } from "../../site.config.js"
import { contactLinks } from "../lib/contact.js"
import { el } from "./dom.js"

export function contactBlock(config = siteConfig) {
  const links = contactLinks(config)
  if (!links.email && !links.phone) return null
  return el("section", { class: "card contact-block" }, [
    el("h2", {}, "Questions? Talk to Serapis directly"),
    el("p", {}, "Reach out anytime for questions or guidance before you move forward."),
    links.email ? el("p", {}, [
      "Email: ",
      el("a", { href: `mailto:${links.email}` }, links.email),
    ]) : null,
    links.phone ? el("p", {}, [
      "Phone: ",
      el("a", { href: links.tel }, links.phone),
      " · ",
      el("a", { href: links.sms }, "Text"),
    ]) : null,
  ])
}
