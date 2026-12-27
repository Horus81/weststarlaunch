import { siteConfig } from "../../site.config.js"
import { getNetworkId } from "../lib/storage.js"
import { clientTomlPrefillFromSearch } from "../lib/client-toml.js"
import { el } from "../ui/dom.js"
import { createClientTomlBuilder } from "../ui/client-toml.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("client-toml")
setPageMeta({
  title: "Create Your xrp-ledger.toml File — For West Star Launch Clients · " + siteConfig.siteName,
  description: "Client tool for West Star Launch customers to create their xrp-ledger.toml file.",
})
const robots = document.querySelector('meta[name="robots"]') || document.head.appendChild(document.createElement("meta"))
robots.setAttribute("name", "robots")
robots.setAttribute("content", "noindex,nofollow")

const prefill = clientTomlPrefillFromSearch(location.search)
const builder = createClientTomlBuilder({
  prefill,
  distribution: prefill.distribution,
  networkId: prefill.networkId || getNetworkId(),
  idPrefix: "client-toml",
})

main.append(
  el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, "West Star Launch Client Tool"),
    el("h1", {}, "Create Your xrp-ledger.toml File — For West Star Launch Clients"),
    el("p", {}, "Welcome! Fill in your basic details below, then download your ready-to-upload xrp-ledger.toml file. It only takes a minute, and you can come back to this page any time to update your file."),
  ]),
  builder.root,
  el("section", { class: "card" }, [
    el("h2", {}, "Need a hand?"),
    el("p", {}, "If anything is unclear, contact West Star Launch and we will help you finish and check your file."),
  ]),
)
