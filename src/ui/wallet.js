import { connectProvider, disconnectProvider, readSession } from "../lib/sign.js"
import { getNetworkId } from "../lib/storage.js"
import { xamanError, xamanKeyReady } from "../lib/xaman.js"
import { NETWORKS } from "../lib/network.js"
import { kycGateBanner } from "./kyc-gate-ui.js"
import { el, fill, statusBox } from "./dom.js"

const LABELS = { xaman: "Xaman", gemwallet: "GemWallet", crossmark: "Crossmark" }

export function mountWallet(parent, onChange, options = {}) {
  const box = el("section", { class: "card wallet-card" })
  parent.append(box)
  let session = null

  function paint(error = "") {
    const network = NETWORKS[getNetworkId()]
    const mismatch = session?.networkId && session.networkId !== network.id
    const actions = session
      ? [el("button", { type: "button", class: "btn ghost", onClick: disconnect }, "Disconnect on this site")]
      : [
          el("button", {
            type: "button",
            class: "btn primary",
            disabled: !xamanKeyReady(),
            onClick: () => connect("xaman"),
          }, "Connect Xaman"),
          el("button", { type: "button", class: "btn ghost", onClick: () => connect("gemwallet") }, "GemWallet"),
          el("button", { type: "button", class: "btn ghost", onClick: () => connect("crossmark") }, "Crossmark"),
        ]
    fill(box, [
      el("h2", {}, "Your wallet"),
      el("p", {}, "You approve every transaction in your own wallet. This page never asks for a secret key, and it has nowhere to put one."),
      session
        ? statusBox("ok", `Connected with ${LABELS[session.provider] || "your wallet"}`, session.account)
        : statusBox("wait", "Not connected", "Xaman is the phone flow. GemWallet and Crossmark are optional browser extensions."),
      mismatch ? statusBox("bad", "Different network", `The wallet says ${session.networkId}. The toggle above is ${network.label}.`) : null,
      error ? statusBox("bad", "Could not connect", error) : null,
      !xamanKeyReady() ? el("p", { class: "hint" }, import.meta.env?.DEV
        ? "The Xaman button stays off until the public API key is in site.config.js."
        : "Xaman sign-in isn't turned on yet.") : null,
      xamanError() ? el("p", { class: "hint" }, xamanError()) : null,
      el("div", { class: "actions" }, actions),
      options.gatePage ? kycGateBanner(session?.account || "", options.gatePage) : null,
    ])
  }

  async function connect(provider) {
    paint()
    box.append(el("p", { class: "hint" }, "Waiting for your wallet…"))
    try {
      session = await connectProvider(provider)
      paint()
      onChange?.(session)
    } catch (error) {
      if (!/redirect|authorize/i.test(error?.message || "")) paint(error.message || "The wallet did not connect.")
    }
  }

  async function disconnect() {
    await disconnectProvider()
    session = null
    paint()
    onChange?.(null)
  }

  paint()
  readSession().then((found) => {
    session = found
    paint()
    onChange?.(session)
  }).catch((error) => paint(error.message))

  return () => session
}
