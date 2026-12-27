// Shared, beginner-friendly xrp-ledger.toml builder used on setup.html (after a mint)
// and on the unlisted client page client-toml.html.
import { copyText, el, field } from "./dom.js"
import { buildClientToml, cleanDomainInput, CLIENT_TOML_FILENAME } from "../lib/client-toml.js"

const FIELDS = [
  "domain", "issuer", "ticker", "tokenName", "tokenDesc", "logoUrl",
  "websiteUrl", "socialUrl", "contactName", "contactEmail",
]

export function downloadTomlFile(text, filename = CLIENT_TOML_FILENAME) {
  const blob = new Blob([text], { type: "application/toml" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// options: { prefill, distribution, networkId, idPrefix, embedded }
// Returns { root, updatePrefill(next) } so a host page can refresh the pre-filled values
// without wiping anything the customer typed.
export function createClientTomlBuilder(options = {}) {
  const prefix = options.idPrefix || "client-toml"
  const state = {}
  for (const key of FIELDS) state[key] = ""
  let distribution = options.distribution || ""
  let networkId = options.networkId || "mainnet"
  let prefilled = {}
  const touched = new Set()
  const inputs = {}
  const errorNodes = {}

  const id = (name) => prefix + "-" + name

  function textInput(name, attrs = {}) {
    const node = el("input", {
      type: "text",
      id: id(name),
      name,
      value: state[name],
      autocomplete: "off",
      spellcheck: "false",
      ...attrs,
    })
    inputs[name] = node
    return node
  }

  function errorLine(name) {
    const node = el("p", { class: "hint client-toml-error", id: id(name) + "-error", hidden: true })
    errorNodes[name] = node
    return node
  }

  function applyPrefill(prefill = {}, { force = false } = {}) {
    for (const key of FIELDS) {
      const value = String(prefill[key] ?? "").trim()
      if (!value) continue
      if (force || !touched.has(key) || !state[key]) {
        state[key] = key === "domain" ? cleanDomainInput(value) || value : value
        if (inputs[key]) inputs[key].value = state[key]
      }
    }
    prefilled = { ...prefilled, ...prefill }
    if (prefill.distribution) distribution = prefill.distribution
    if (prefill.networkId) networkId = prefill.networkId
  }

  applyPrefill(options.prefill || {}, { force: true })

  const preview = el("pre", { class: "toml", id: id("preview"), tabindex: "0" })
  const previewNote = el("p", { class: "hint", id: id("preview-note") })
  const notesHost = el("div", { id: id("notes") })
  const downloadBtn = el("button", { type: "button", class: "btn primary", id: id("download") }, "Download xrp-ledger.toml")
  const copyBtn = el("button", { type: "button", class: "btn ghost", id: id("copy") }, "Copy file text")
  const hostUrl = el("p", { class: "mono", id: id("host-url") })
  const hostMessage = el("p", { class: "client-toml-message", id: id("host-message") })
  const copyHostBtn = el("button", { type: "button", class: "btn ghost", id: id("copy-host") }, "Copy message for your web host")
  const networkNote = el("p", { class: "hint", id: id("network") })

  let current = buildClientToml({ ...state, distribution, networkId })

  function refresh() {
    current = buildClientToml({ ...state, distribution, networkId })
    for (const name of ["domain", "issuer", "ticker"]) {
      const message = current.errors[name]
      const show = Boolean(message) && Boolean(state[name])
      errorNodes[name].hidden = !show
      errorNodes[name].textContent = show ? message : ""
    }
    notesHost.replaceChildren(...current.notes.map((note) => el("p", { class: "hint" }, note.text)))
    if (current.ready) {
      preview.textContent = current.toml
      previewNote.textContent = "This is your file. It updates as you type."
    } else {
      preview.textContent = ""
      const missing = ["domain", "issuer", "ticker"].filter((name) => current.errors[name])
      previewNote.textContent = "Fill in " + listWords(missing.map(labelFor)) + " above and your file will appear here."
    }
    downloadBtn.disabled = !current.ready
    copyBtn.disabled = !current.ready
    hostUrl.textContent = current.hostingUrl
    hostMessage.textContent = current.hostMessage
    networkNote.textContent = current.network === "main"
      ? ""
      : "Note: the network switch at the top is on Testnet, so this file is marked as Testnet. Switch to Mainnet if your token is on Mainnet."
    networkNote.hidden = !networkNote.textContent
  }

  downloadBtn.addEventListener("click", () => {
    if (current.ready) downloadTomlFile(current.toml)
  })
  copyBtn.addEventListener("click", (event) => {
    if (current.ready) copyText(current.toml, event.currentTarget)
  })
  copyHostBtn.addEventListener("click", (event) => copyText(current.hostMessage, event.currentTarget))

  const form = el("form", { class: "client-toml-form", id: id("form"), autocomplete: "off" }, [
    el("h3", {}, "Step 1: Your token details"),
    field("Website domain", textInput("domain", { placeholder: "yourbusiness.com", autocapitalize: "off", inputmode: "url" }),
      "The website where the file will live, like yourbusiness.com. If you paste a full link like https://yourbusiness.com/, we clean it up for you."),
    errorLine("domain"),
    field("Issuer wallet address", textInput("issuer", { placeholder: "r...", autocapitalize: "off" }),
      "The public address of the wallet that created your token. It starts with r. Never type secret numbers or a seed phrase here."),
    errorLine("issuer"),
    field("Token ticker", textInput("ticker", { placeholder: "MYCO", autocapitalize: "characters", maxlength: "40" }),
      "The short name of your token, like MYCO. If it is longer than 3 letters, we convert it to the format the ledger uses automatically."),
    errorLine("ticker"),
    el("h3", {}, "Step 2: Optional details (skip any you don't have)"),
    field("Business or token name (optional)", textInput("tokenName", { placeholder: "My Company Rewards", spellcheck: "true" }),
      "The friendly name people will see, like My Company Rewards."),
    field("Short description (optional)", el("textarea", {
      id: id("tokenDesc"), name: "tokenDesc", rows: "2", maxlength: "200", value: state.tokenDesc,
      placeholder: "One sentence about what your token is for.",
    }), "One sentence about what your token is for."),
    field("Logo image link (optional)", textInput("logoUrl", { placeholder: "https://yourbusiness.com/logo.png", autocapitalize: "off", inputmode: "url" }),
      "Optional. A secure https:// link to your logo picture, so wallets and explorers can show it."),
    field("Website link (optional)", textInput("websiteUrl", { placeholder: "https://yourbusiness.com", autocapitalize: "off", inputmode: "url" }),
      "Optional. Leave this blank and we use https:// plus your domain."),
    field("Social media link (optional)", textInput("socialUrl", { placeholder: "https://x.com/yourbusiness", autocapitalize: "off", inputmode: "url" }),
      "Optional. For example your X or Facebook page."),
    field("Public contact name (optional, public)", textInput("contactName", { placeholder: "Jane Smith", spellcheck: "true" }),
      "Optional. This will be public, because the file is published on your website."),
    field("Public contact email (optional, public)", textInput("contactEmail", { placeholder: "hello@yourbusiness.com", autocapitalize: "off", inputmode: "email" }),
      "Optional. This will be public too, so use an address you are happy to share."),
  ])
  inputs.tokenDesc = form.querySelector("#" + id("tokenDesc"))
  inputs.tokenDesc.value = state.tokenDesc

  form.addEventListener("submit", (event) => event.preventDefault())
  form.addEventListener("input", (event) => {
    const name = event.target?.name
    if (!FIELDS.includes(name)) return
    touched.add(name)
    state[name] = event.target.value
    refresh()
  })
  // When the customer leaves the domain box, show the cleaned-up domain.
  inputs.domain.addEventListener("change", () => {
    const clean = cleanDomainInput(inputs.domain.value)
    if (clean) {
      inputs.domain.value = clean
      state.domain = clean
      refresh()
    }
  })

  const root = el("section", { class: "card client-toml-builder", id: prefix }, [
    options.embedded
      ? el("h2", {}, "Create your xrp-ledger.toml file")
      : null,
    el("p", {}, "This small file tells wallets and explorers like Xaman and XRPLMeta that your token is really yours, and lets them show your name, logo, and links. You don't need to understand the file. Just fill in the boxes and download it."),
    el("p", { class: "hint" }, "Only public details go here. This page never asks for secret numbers, a seed phrase, or a password."),
    form,
    el("h3", {}, "Step 3: Your file"),
    previewNote,
    notesHost,
    networkNote,
    preview,
    el("div", { class: "actions" }, [downloadBtn, copyBtn]),
    el("div", { class: "client-toml-steps", id: id("steps") }, [
      el("h3", {}, "What to do with this file"),
      el("ol", { class: "plain" }, [
        el("li", {}, [el("strong", {}, "Download"), " the xrp-ledger.toml file with the button above."]),
        el("li", {}, [
          el("strong", {}, "Upload"),
          " it to your website so it opens at this exact address (over HTTPS):",
          hostUrl,
        ]),
        el("li", {}, [
          el("strong", {}, "Not sure how to upload it?"),
          " Copy this short message and send it, with the file, to your website host or web designer:",
          hostMessage,
          el("div", { class: "actions" }, [copyHostBtn]),
        ]),
      ]),
      el("p", { class: "hint" }, "Tip: the folder is named .well-known (with a dot in front), and the file name must stay exactly xrp-ledger.toml."),
    ]),
  ])

  refresh()

  return {
    root,
    updatePrefill(next = {}) {
      applyPrefill(next)
      refresh()
    },
    getToml() {
      return current.ready ? current.toml : ""
    },
  }
}

function labelFor(name) {
  return { domain: "your website domain", issuer: "your issuer wallet address", ticker: "your token ticker" }[name] || name
}

function listWords(words) {
  if (words.length <= 1) return words.join("")
  return words.slice(0, -1).join(", ") + " and " + words[words.length - 1]
}
