import { xprGuide } from "../../content/xpr.js"
import { siteConfig } from "../../site.config.js"
import { getNetworkId } from "../lib/storage.js"
import { NETWORKS } from "../lib/network.js"
import { connectWebAuth, disconnectWebAuth, restoreWebAuth } from "../lib/webauth.js"
import { el, statusBox } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("xpr")
setPageMeta({
  title: `${xprGuide.title} · ${siteConfig.siteName}`,
  description: "Create your own XPR Network account in WebAuth, bridge XRP on Metal X, and read how Metal X Lending works. You keep the account.",
})

const walletHost = el("div")
main.append(
  el("section", { class: "page-intro" }, [
    el("p", { class: "kicker" }, xprGuide.kicker),
    el("h1", {}, xprGuide.title),
    el("p", { class: "lede" }, xprGuide.lede),
  ]),
  el("section", { class: "card" }, [
    el("h2", {}, "The names"),
    ...xprGuide.who.map((item) => el("p", {}, [
      el("strong", {}, `${item.name}. `),
      item.text,
      " ",
      el("a", { href: item.href, rel: "noopener noreferrer" }, item.label),
    ])),
  ]),
  el("section", { class: "card danger-card" }, [
    el("h2", {}, "Risk"),
    el("p", {}, xprGuide.risk),
  ]),
  ...xprGuide.steps.map((step, index) => el("section", { class: "card" }, [
    el("h2", {}, `${index + 1}. ${step.title}`),
    el("p", {}, step.body),
    el("ul", { class: "plain" }, step.links.map(([href, label]) => el("li", {}, [
      el("a", { href, rel: "noopener noreferrer" }, label),
    ]))),
  ])),
  el("section", { class: "card" }, [
    el("h2", {}, "What Metal X says about lending"),
    el("ul", { class: "plain" }, xprGuide.lending.map((line) => el("li", {}, line))),
    el("p", { class: "hint" }, "Rates, collateral factors, and liquidation terms are on the live market. This page does not copy them, because they change."),
    el("p", {}, [
      "A longer reading of farms, Metal Blockchain, FedNow, and layer 0, 1, and 2 is on the ",
      el("a", { href: "./learn.html" }, "Learn page"),
      ".",
    ]),
  ]),
  walletHost,
)

let shown = null

function paint(message) {
  const network = NETWORKS[getNetworkId()]
  walletHost.replaceChildren(el("section", { class: "card" }, [
    el("h2", {}, "Connect WebAuth"),
    el("p", {}, "This button uses the official XPR Web SDK. WebAuth approves the login. This site only reads the account name and two public balances. It does not ask for a password, a recovery phrase, or a private key, and it does not send a transaction."),
    el("p", { class: "hint" }, `The network toggle is ${network.label}. The connection follows that choice, and it starts on Testnet until you switch.`),
    shown ? statusBox("ok", `@${shown.account}`, `${shown.permission || "permission"} · ${shown.networkId}`) : statusBox("wait", "Not connected", "Connect when you already have an account. Create it in the official app first."),
    shown ? el("ul", { class: "plain" }, shown.balances.map((line) => el("li", { class: "mono" }, line))) : null,
    message ? statusBox("bad", "WebAuth", message) : null,
    el("div", { class: "actions" }, [
      shown
        ? el("button", { type: "button", class: "btn ghost", onClick: disconnect }, "Disconnect on this site")
        : el("button", { type: "button", class: "btn primary", onClick: connect }, "Connect WebAuth wallet"),
    ]),
  ]))
}

async function connect() {
  paint()
  try {
    shown = await connectWebAuth(getNetworkId())
    paint()
  } catch (error) {
    paint(error?.message || "WebAuth did not connect.")
  }
}

async function disconnect() {
  await disconnectWebAuth()
  shown = null
  paint()
}

paint()
restoreWebAuth(getNetworkId()).then((session) => {
  if (!session) return
  shown = session
  paint()
}).catch(() => {})
