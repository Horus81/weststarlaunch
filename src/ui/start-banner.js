import { el } from "./dom.js"

export function startBanner() {
  return el("p", { class: "start-banner" }, [
    el("span", {}, "New to XRP or need a wallet? "),
    el("a", { href: "./start.html" }, "Follow the step-by-step Get Started guide →"),
  ])
}
