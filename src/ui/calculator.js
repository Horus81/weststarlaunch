import { el, field } from "./dom.js"
import { fetchXrpUsd } from "../lib/price.js"
import {
  compactWords, computePool, formatCount, formatNumber, formatPercent, formatUsd, formatXrp,
  groupTypedNumber, parseAmount, parseFeePercent,
} from "../lib/pool-calc.js"

const REFRESH_MS = 45000
const STALE_MS = 3 * 60 * 1000

// Builds the starting-price calculator card. It reads no wallet and signs nothing.
export function calculatorCard() {
  const inputs = {
    supply: numberInput("calc-supply", "1,000,000,000"),
    tokens: numberInput("calc-tokens", "100,000,000"),
    xrp: numberInput("calc-xrp", "100"),
    fee: numberInput("calc-fee", "0.5"),
    manual: numberInput("calc-manual", ""),
  }
  inputs.manual.placeholder = "Leave blank to use the live price"
  const priceHost = el("div", { id: "calc-price" })
  const resultHost = el("div", { id: "calc-results", "aria-live": "polite" })
  const errorHost = el("p", { class: "form-error", id: "calc-error", role: "alert" })

  let live = null
  let failure = ""
  let loading = true

  async function refresh() {
    loading = true
    paintPrice()
    try {
      live = await fetchXrpUsd()
      failure = ""
    } catch (error) {
      failure = error.message
    }
    loading = false
    paintAll()
  }

  function livePrice() {
    if (!live) return null
    return Date.now() - live.at.getTime() <= STALE_MS ? live : null
  }

  function activePrice() {
    const manual = parseAmount(inputs.manual.value)
    if (manual.ok && manual.value > 0) return { price: manual.value, kind: "manual" }
    const fresh = livePrice()
    if (fresh) return { price: fresh.price, kind: "live", source: fresh.source, at: fresh.at }
    return null
  }

  function paintPrice() {
    const manual = parseAmount(inputs.manual.value)
    const active = activePrice()
    const nodes = []
    if (active?.kind === "manual") {
      nodes.push(el("div", { class: "status wait" }, [
        el("strong", {}, "XRP price: $" + formatNumber(active.price) + " (the price you typed)"),
        el("p", {}, "The numbers below use your price, not the live one. Clear the box to go back to the live price."),
      ]))
    } else if (active?.kind === "live") {
      const stale = live && live.at.getTime() < Date.now() - REFRESH_MS * 2
      nodes.push(el("div", { class: "status ok" }, [
        el("strong", {}, "Live XRP price: $" + formatNumber(active.price)),
        el("p", {}, "Source: " + active.source + ". Updated " + clock(active.at) + ". Refreshes about every 45 seconds." + (stale ? " The last refresh failed, so this may be out of date." : "")),
      ]))
    } else if (loading && !live) {
      nodes.push(el("div", { class: "status wait" }, [
        el("strong", {}, "Reading the XRP price…"),
        el("p", {}, "This asks a public price service from your browser."),
      ]))
    } else {
      nodes.push(el("div", { class: "status bad" }, [
        el("strong", {}, "No live XRP price right now"),
        el("p", {}, "The price services did not answer, so the dollar figures are hidden rather than guessed. Type an XRP price in dollars below to see them."),
      ]))
    }
    if (manual.error) nodes.push(el("p", { class: "form-error" }, manual.error))
    nodes.push(el("div", { class: "actions row" }, [
      el("button", { type: "button", class: "btn ghost", onClick: refresh }, "Refresh the price now"),
    ]))
    priceHost.replaceChildren(...nodes)
  }

  function paintResults() {
    errorHost.textContent = ""
    const supply = parseAmount(inputs.supply.value)
    const tokens = parseAmount(inputs.tokens.value)
    const xrp = parseAmount(inputs.xrp.value)
    const fee = parseFeePercent(inputs.fee.value)
    const problems = [supply, tokens, xrp, fee].filter((item) => item.error).map((item) => item.error)
    if (problems.length) {
      errorHost.textContent = [...new Set(problems)].join(" ")
      resultHost.replaceChildren()
      return
    }
    const active = activePrice()
    const out = computePool({
      supply: supply.value ?? 0,
      poolTokens: tokens.value ?? 0,
      poolXrp: xrp.value ?? 0,
      xrpUsd: active?.price ?? null,
    })
    if (!out.ok) {
      resultHost.replaceChildren(el("p", { class: "hint" }, out.errors[0]))
      return
    }
    const noUsd = "Needs an XRP price"
    const words = (n) => {
      const text = compactWords(n)
      return text ? " (about " + text + ")" : ""
    }
    const rows = [
      ["Starting price per token", formatXrp(out.priceXrp), "XRP in the pool ÷ tokens in the pool"],
      ["Starting price per token, in dollars", out.priceUsd == null ? noUsd : formatUsd(out.priceUsd), out.priceUsd == null ? "" : "at $" + formatNumber(active.price) + " per XRP"],
      ["Total pool value", out.poolValueUsd == null ? formatXrp(out.poolValueXrp) : formatUsd(out.poolValueUsd) + words(out.poolValueUsd), "Both sides together: about 2 × the XRP side, which is " + formatXrp(xrp.value)],
      ["Full supply at that price", out.supplyValueUsd == null ? formatXrp(out.supplyValueXrp) : formatUsd(out.supplyValueUsd) + words(out.supplyValueUsd), "Supply × starting price. A paper figure only: see the note below."],
      ["In the pool", formatPercent(out.poolShare), formatCount(tokens.value) + " tokens"],
      ["Held back", formatPercent(out.heldBackShare), formatCount(out.heldBack) + " tokens"],
    ]
    const nodes = [
      el("dl", { class: "stats calc-stats" }, rows.flatMap(([label, value, note]) => [
        el("dt", {}, label),
        el("dd", {}, [value, note ? el("span", { class: "calc-note" }, note) : null]),
      ])),
    ]
    if (fee.value != null) {
      nodes.push(el("p", { class: "hint" }, "Trading fee " + formatNumber(fee.value) + "%: traders pay it into the pool on each trade. It does not change the starting price."))
    }
    resultHost.replaceChildren(...nodes)
  }

  function paintAll() {
    paintPrice()
    paintResults()
  }

  for (const input of [inputs.supply, inputs.tokens, inputs.xrp, inputs.manual]) {
    input.addEventListener("input", () => {
      const dropped = /[^\d.,\s_]/.test(input.value)
      const typed = groupTypedNumber(input.value, input.selectionStart ?? input.value.length)
      if (typed.text !== input.value) {
        input.value = typed.text
        input.setSelectionRange?.(typed.caret, typed.caret)
      }
      if (input === inputs.manual) paintPrice()
      paintResults()
      if (dropped && !errorHost.textContent) errorHost.textContent = "Use digits and commas only, for example 1,000,000,000."
    })
  }
  inputs.fee.addEventListener("input", paintResults)

  const card = el("section", { class: "card", id: "calculator" }, [
    el("h2", {}, "Starting price calculator"),
    el("p", {}, "Decide how many tokens to mint and how many to pair with XRP. Type your numbers and the starting price updates as you go. This page only reads a public XRP price. It does not connect to your wallet."),
    field("Total tokens minted (supply)", inputs.supply, "Digits and commas. Billions are fine."),
    field("Tokens going into the pool", inputs.tokens, "The rest stay in your distribution account."),
    field("XRP going into the pool", inputs.xrp, "XRP you put in is locked in the pool, apart from the reserve your account must keep."),
    field("AMM trading fee, percent (optional)", inputs.fee, "0 to 1. It does not change the starting price. It is only the cut traders pay the pool on each trade."),
    el("h3", {}, "XRP price"),
    priceHost,
    field("Your own XRP price in dollars (optional)", inputs.manual, "Use this if the live price does not load, or to try a different price."),
    errorHost,
    el("h3", {}, "What you would start with"),
    resultHost,
    el("h3", {}, "How the starting price is set"),
    el("p", {}, "An AMM pool holds two assets, your token and XRP. It has no order book and no one sets a price by hand. The starting price is just the ratio: the XRP in the pool divided by the tokens in the pool. Put in 100 XRP and 100,000,000 tokens, and one token starts at 0.000001 XRP."),
    el("p", {}, "After that, buying and selling move it. When someone buys your token, tokens leave the pool and XRP goes in, so the price rises. When someone sells, the price falls. Bigger trades against a smaller pool move it further. The pool's price is whatever trading makes it, not a number you can fix."),
    el("div", { class: "status wait", role: "note" }, [
      el("strong", {}, "This is a starting price, not a promise"),
      el("p", {}, "These figures show only where the pool would open, using the XRP price shown above. They are not a prediction and not a promise that your token is worth this or will keep it. The XRP price changes all the time. \"Full supply at that price\" is a paper figure: you could not sell everything at that price, because each sale moves the price down. Held-back tokens are worth only what someone will pay for them."),
    ]),
  ])

  paintAll()
  refresh()
  setInterval(() => { if (!document.hidden) refresh() }, REFRESH_MS)
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && (!live || Date.now() - live.at.getTime() > REFRESH_MS)) refresh()
  })
  return card
}

function numberInput(id, value) {
  return el("input", {
    id,
    type: "text",
    value,
    inputmode: "decimal",
    spellcheck: "false",
    autocomplete: "off",
    autocapitalize: "off",
  })
}

function clock(date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short" })
}
