import { el } from "./dom.js"

// Overlay rings leave the logo itself untouched, so its artwork stays sharp.
export function shimmerLogo(logo, symbol = "") {
  const overlap = logo.classList.contains("overlap")
  if (overlap) logo.classList.remove("overlap")
  return el("span", {
    class: "wallet-logo-shimmer" + (overlap ? " overlap" : ""),
    ...(symbol ? { "data-glow-symbol": symbol } : {}),
  }, [
    logo,
    el("span", { class: "token-logo-pulse", ariaHidden: true }),
    el("span", { class: "token-logo-sweep", ariaHidden: true }, [
      el("span", { class: "token-logo-sweep-light" }),
    ]),
  ])
}

export function cardShimmer() {
  return el("span", { class: "token-card-shimmer", ariaHidden: true }, [
    el("span", { class: "token-card-pulse" }),
    el("span", { class: "token-card-sweep" }, [
      el("span", { class: "token-card-sweep-light" }),
    ]),
  ])
}
