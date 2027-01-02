import { KYC_CONFIG } from "../../content/kyc.js"
import { el, field, fill } from "./dom.js"

// The admin key is entered by the owner and kept only in this module's memory.
export function ownerCardWaitlist() {
  let adminKey = ""
  const base = KYC_CONFIG.bridgeApiUrl.replace(/\/+$/, "") + "/api/card-waitlist"
  const input = el("input", { id: "hub-card-admin", type: "password", autocomplete: "off", spellcheck: "false" })
  const keyField = field("Waitlist admin key", input)
  const count = el("p", { class: "ws-owner-count", role: "status", ariaLive: "polite" }, "Enter the waitlist admin key to see the count.")
  const unlock = el("button", { type: "submit", class: "btn primary" }, "Show waitlist count")
  const exportButton = el("button", { type: "button", class: "btn ghost", hidden: true }, "Download waitlist CSV")
  const lock = el("button", { type: "button", class: "btn ghost", hidden: true }, "Lock")

  async function request(path) {
    const response = await fetch(base + path, {
      headers: { Authorization: "Bearer " + adminKey },
      credentials: "omit",
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    })
    if (response.status === 401) {
      lockPanel()
      throw new Error("That admin key wasn't accepted.")
    }
    if (!response.ok) throw new Error("Couldn't load the waitlist. Please try again later.")
    return response
  }

  function lockPanel() {
    adminKey = ""
    input.value = ""
    keyField.hidden = false
    exportButton.hidden = true
    lock.hidden = true
    unlock.textContent = "Show waitlist count"
    count.textContent = "Enter the waitlist admin key to see the count."
  }

  const form = el("form", { method: "post" }, [keyField, unlock])
  form.addEventListener("submit", async (event) => {
    event.preventDefault()
    if (!adminKey) adminKey = input.value.trim()
    if (!adminKey) {
      count.textContent = "Enter the waitlist admin key to see the count."
      return
    }
    input.value = ""
    unlock.disabled = true
    try {
      const data = await (await request("/count")).json()
      if (!adminKey) return
      count.textContent = "West Star Card waitlist: " + data.count + (data.count === 1 ? " signup" : " signups")
      keyField.hidden = true
      exportButton.hidden = false
      lock.hidden = false
      unlock.textContent = "Refresh waitlist count"
    } catch (error) {
      count.textContent = error.message || "Couldn't load the waitlist."
    } finally {
      unlock.disabled = false
    }
  })

  exportButton.addEventListener("click", async () => {
    if (!adminKey) return
    exportButton.disabled = true
    try {
      const response = await request("/export?format=csv")
      const blob = await response.blob()
      if (!adminKey) return
      const url = URL.createObjectURL(blob)
      const link = el("a", { href: url, download: "weststar-card-waitlist.csv" })
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      count.textContent = error.message || "Couldn't download the waitlist."
    } finally {
      exportButton.disabled = false
    }
  })
  lock.addEventListener("click", lockPanel)
  window.addEventListener("pagehide", lockPanel)

  return el("section", { class: "card owner-hub-card ws-owner-waitlist", id: "card-waitlist" }, [
    el("h2", {}, "West Star Card waitlist"),
    count,
    form,
    el("div", { class: "actions" }, [exportButton, lock]),
    el("p", {}, el("a", { class: "text-link", href: "./card.html" }, "Open the West Star Card waitlist page")),
    el("p", { class: "hint" }, "The admin key stays only on this page while it's open. Reloading the page locks this section."),
  ])
}
