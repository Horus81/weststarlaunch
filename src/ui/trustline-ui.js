// "Set Trustline" control for XRPL issued token cards (West Star Wallet and West Star Swap).
// The TrustSet is always signed in the user's own wallet: Xaman (payload), GemWallet or Crossmark.
import { el } from "./dom.js"
import {
  buildHolderTrustSet, isIssuedXrplToken, readAccountLines, tokenSymbolOf, trustLimitFor, trustLineState, trustlineFallbackUrl, trustlineKey,
} from "../lib/trustline.js"

const PROVIDER_LABELS = { xaman: "Xaman", gemwallet: "GemWallet", crossmark: "Crossmark" }

/**
 * options:
 *  - getSession(): { account, provider, networkId } | null   the wallet that will sign
 *  - connect(provider): Promise   optional; used by the "connect" buttons when nothing is connected
 *  - providers: wallet providers offered when not connected (default ["xaman"])
 *  - networkId(): current network id
 *  - readLines(account): Promise<lines>   read-only account_lines lookup
 *  - onSuccess(token): called after the trust line is validated, so the page can refresh balances
 *  - rerender(): repaint the page (state is kept here, so repaints are safe)
 */
export function createTrustlineController(options) {
  const states = new Map() // account|key -> { phase, message, qr, openUrl, hash }
  const lines = new Map() // account -> { lines, at, loading }
  const providers = options.providers || ["xaman"]
  let version = 0

  const session = () => {
    try { return options.getSession() || null } catch { return null }
  }
  const stateKey = (account, token) => (account || "-") + "|" + trustlineKey(token.currency, token.issuer)
  const repaint = () => { try { options.rerender?.() } catch {} }

  async function loadLines(account, force = false) {
    if (!account) return null
    const cached = lines.get(account)
    if (cached?.loading) return cached.loading
    if (cached && !force && Date.now() - cached.at < 30000) return cached.lines
    const loading = options.readLines(account).then((result) => {
      lines.set(account, { lines: result || [], at: Date.now() })
      repaint()
      return result || []
    }).catch((error) => {
      lines.set(account, { lines: cached?.lines || null, at: Date.now(), error: error?.message || "" })
      return cached?.lines || null
    })
    lines.set(account, { ...(cached || {}), loading })
    return loading
  }

  function knownLines(account) {
    const cached = lines.get(account)
    return cached && Array.isArray(cached.lines) ? cached.lines : null
  }

  function setState(key, value) {
    if (value) states.set(key, value)
    else states.delete(key)
    repaint()
  }

  async function waitForValidation(hash) {
    const { waitForValidated } = await import("../lib/ledger.js")
    return waitForValidated(options.networkId?.() || "mainnet", hash)
  }

  async function finishHash(key, token, hash, account) {
    setState(key, { phase: "waiting", message: "Signed. Waiting for the ledger to validate…", hash })
    try {
      const result = await waitForValidation(hash)
      if (result.status === "validated") {
        await loadLines(account, true)
        setState(key, { phase: "ok", message: tokenSymbolOf(token) + " trust line set. It is validated on the XRP Ledger.", hash })
        options.onSuccess?.(token)
      } else {
        setState(key, { phase: "bad", message: "The ledger did not accept it: " + (result.message || result.engineResult || "failed") + ".", hash })
      }
    } catch (error) {
      setState(key, { phase: "waiting", message: error?.message || "Still waiting for validation.", hash })
    }
  }

  async function watchXaman(key, token, created, account) {
    const { readXamanPayload } = await import("../lib/xaman.js")
    const started = Date.now()
    while (Date.now() - started < 10 * 60 * 1000) {
      await new Promise((resolve) => setTimeout(resolve, 2000))
      if (states.get(key)?.phase !== "waiting") return
      try {
        const payload = await readXamanPayload(created.uuid)
        if (payload?.meta?.expired) {
          setState(key, { phase: "bad", message: "The Xaman request expired. Tap Set Trustline to try again." })
          return
        }
        if (payload?.meta?.cancelled || (payload?.meta?.resolved && payload.meta.signed === false)) {
          setState(key, { phase: "bad", message: "The request was declined in Xaman. Nothing was submitted." })
          return
        }
        const hash = payload?.response?.txid
        if (payload?.meta?.signed && hash) {
          await finishHash(key, token, hash, account)
          return
        }
      } catch {}
    }
    setState(key, { phase: "bad", message: "Still waiting on Xaman. If you approved it, refresh in a moment." })
  }

  async function start(token) {
    const current = session()
    const account = current?.account || ""
    const key = stateKey(account, token)
    if (!account) {
      setState(key, { phase: "connect", message: "Connect a wallet to set this trust line, or use the XRP Tools link." })
      return
    }
    if (account === token.issuer) {
      setState(key, { phase: "bad", message: "This wallet is the issuer of " + tokenSymbolOf(token) + ", so it does not need a trust line for it." })
      return
    }
    let tx
    try {
      tx = buildHolderTrustSet({ account, currency: token.currency, issuer: token.issuer, limit: trustLimitFor(token) })
    } catch (error) {
      setState(key, { phase: "bad", message: error.message })
      return
    }
    const pageNetwork = options.networkId?.() || "mainnet"
    if (current.networkId && current.networkId !== pageNetwork) {
      setState(key, { phase: "bad", message: "Your wallet is on " + current.networkId + ", and this page is set to " + pageNetwork + ". Switch one of them before you sign." })
      return
    }
    const symbol = tokenSymbolOf(token)
    const instruction = "Set a trust line for " + symbol + " from issuer " + token.issuer + ". This lets your wallet hold " + symbol + "."
    try {
      if (current.provider === "xaman" || !current.provider) {
        setState(key, { phase: "waiting", message: "Creating the Xaman request…" })
        const { createXamanPayload } = await import("../lib/xaman.js")
        const created = await createXamanPayload({ tx, instruction, identifier: "trustline", networkId: pageNetwork })
        setState(key, { phase: "waiting", message: "Open Xaman and approve the " + symbol + " trust line.", qr: created.qr, openUrl: created.openUrl })
        watchXaman(key, token, created, account)
        return
      }
      setState(key, { phase: "waiting", message: "Approve the " + symbol + " trust line in " + (PROVIDER_LABELS[current.provider] || "your wallet") + "." })
      const ext = await import("../lib/extensions.js")
      const hash = current.provider === "gemwallet" ? await ext.submitGem(tx) : await ext.submitCrossmark(tx)
      await finishHash(key, token, hash, account)
    } catch (error) {
      const message = error?.message || "The wallet could not sign the trust line."
      const rejected = /reject|declin|cancel|denied/i.test(message)
      setState(key, { phase: "bad", message: rejected ? "The request was declined in your wallet. Nothing was submitted." : message })
    }
  }

  async function connectThen(provider, token) {
    const key = stateKey("", token)
    setState(key, { phase: "connect", message: "Opening " + (PROVIDER_LABELS[provider] || provider) + "…" })
    try {
      await options.connect?.(provider)
    } catch (error) {
      setState(key, { phase: "connect", message: error?.message || "The wallet did not connect." })
      return
    }
    states.delete(key)
    const now = session()
    if (now?.account) await loadLines(now.account, true)
    repaint()
  }

  /** Returns the control node for a token card, or null when the token is not an XRPL issued token. */
  function control(token, { compact = false, featured = false } = {}) {
    if (!isIssuedXrplToken(token)) return null
    const current = session()
    const account = current?.account || ""
    const key = stateKey(account, token)
    const symbol = tokenSymbolOf(token)
    const state = states.get(key) || states.get(stateKey("", token)) || null
    const nodes = []
    let label = "Set Trustline"
    let disabled = false
    let isSet = false

    if (account) {
      const accountLines = knownLines(account)
      if (accountLines == null) loadLines(account)
      const lineState = accountLines ? trustLineState(accountLines, token.currency, token.issuer) : null
      if (account === token.issuer) {
        label = "Issuer wallet"
        disabled = true
      } else if (state?.phase === "ok" || lineState?.has) {
        label = "Trustline set ✓"
        disabled = true
        isSet = true
      } else if (state?.phase === "waiting") {
        label = "Waiting for signature…"
        disabled = true
      }
    }
    if (featured) {
      nodes.push(el("p", { class: "trustline-guide" }, isSet
        ? "Your connected wallet can already hold " + symbol + "."
        : account
          ? "Tap Set Trustline, then approve the " + symbol + " trust line in your wallet."
          : "Connect a wallet below, then tap Set Trustline. Nothing is signed until you approve it in your wallet."))
    }
    nodes.push(el("button", {
      type: "button",
      class: "btn " + (isSet ? "ghost" : "primary") + " trustline-btn" + (compact ? " small" : "") + (isSet ? " is-set" : ""),
      disabled,
      "data-trustline": trustlineKey(token.currency, token.issuer),
      ariaLabel: label + " for " + symbol,
      onClick: () => start(token),
    }, label))

    if (state && !(isSet && state.phase !== "ok")) {
      const kind = state.phase === "ok" ? "ok" : state.phase === "bad" ? "bad" : "wait"
      const box = [el("p", {}, state.message)]
      if (state.phase === "waiting" && state.qr) box.push(el("img", { class: "qr trustline-qr", src: state.qr, alt: "QR code for the Xaman trust line request" }))
      if (state.phase === "waiting" && state.openUrl) box.push(el("a", { class: "btn ghost small", href: state.openUrl }, "Open in Xaman"))
      if (state.phase === "connect" && !account) {
        box.push(el("div", { class: "actions trustline-connect" }, providers.map((provider) => el("button", {
          type: "button", class: "btn ghost small", onClick: () => connectThen(provider, token),
        }, "Connect " + (PROVIDER_LABELS[provider] || provider)))))
        box.push(el("p", { class: "hint" }, [
          "Or set it yourself in XRP Tools: ",
          el("a", { href: trustlineFallbackUrl(token), target: "_blank", rel: "noopener noreferrer" }, "Set " + symbol + " trust line on xrpl.services ↗"),
        ]))
      }
      if (state.hash) box.push(el("p", {}, el("a", { href: "https://livenet.xrpl.org/transactions/" + state.hash, target: "_blank", rel: "noopener noreferrer" }, "View on the XRPL explorer")))
      nodes.push(el("div", { class: "status trustline-status " + kind, role: "status" }, box))
    }
    if (featured && !account && state?.phase !== "connect") {
      nodes.push(el("div", { class: "status trustline-status trustline-featured-connect" }, [
        el("div", { class: "actions trustline-connect" }, providers.map((provider) => el("button", {
          type: "button", class: "btn ghost small", onClick: () => connectThen(provider, token),
        }, "Connect " + (PROVIDER_LABELS[provider] || provider)))),
        el("p", { class: "hint" }, [
          "Or set it yourself in XRP Tools: ",
          el("a", { href: trustlineFallbackUrl(token), target: "_blank", rel: "noopener noreferrer" }, "Set " + symbol + " trust line on xrpl.services ↗"),
        ]),
      ]))
    }
    return el("div", { class: "trustline-control" + (compact ? " compact" : "") }, nodes)
  }

  function invalidate(account) {
    if (account) lines.delete(account)
    else lines.clear()
    version += 1
  }

  return { control, invalidate, loadLines, start }
}
