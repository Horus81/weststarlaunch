export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue
    if (value === false && !["disabled", "checked", "ariaPressed"].includes(key)) continue
    if (key === "class") node.className = value
    else if (key === "disabled") node.disabled = Boolean(value)
    else if (key === "checked") node.checked = Boolean(value)
    else if (key === "value") node.value = value
    else if (key === "ariaPressed") node.setAttribute("aria-pressed", value ? "true" : "false")
    else if (key === "ariaCurrent") node.setAttribute("aria-current", value)
    else if (key === "ariaHidden") node.setAttribute("aria-hidden", value ? "true" : "false")
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value)
    else node.setAttribute(key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`), String(value))
  }
  append(node, children)
  return node
}

function append(node, children) {
  node.append(...flatten(children))
}

export function fill(node, children) {
  node.replaceChildren(...flatten(children))
}

function flatten(children) {
  const flat = []
  const visit = (items) => {
    const list = Array.isArray(items) ? items : [items]
    for (const item of list) {
      if (item == null || item === false) continue
      if (Array.isArray(item)) visit(item)
      else flat.push(item instanceof Node ? item : document.createTextNode(String(item)))
    }
  }
  visit(children)
  return flat
}

export function field(label, control, hint) {
  const hintId = hint ? `${control.id || "field"}-hint` : ""
  if (hint && control.id) control.setAttribute("aria-describedby", hintId)
  return el("label", { class: "field" }, [
    el("span", { class: "field-label" }, label),
    control,
    hint ? el("span", { class: "hint", id: hintId }, hint) : null,
  ])
}

export function button(label, attrs = {}) {
  return el("button", { type: "button", class: "btn primary", ...attrs }, label)
}

export function statusBox(kind, title, body) {
  return el("div", { class: `status ${kind}`, role: "status" }, [
    el("strong", {}, title),
    body ? el("p", {}, body) : null,
  ])
}

export function txPreview(tx) {
  return el("details", { class: "tx" }, [
    el("summary", {}, "Transaction you will sign"),
    el("pre", {}, JSON.stringify(tx, null, 2)),
  ])
}

export async function copyText(text, trigger) {
  try {
    await navigator.clipboard.writeText(text)
    const previous = trigger.textContent
    trigger.textContent = "Copied"
    setTimeout(() => {
      trigger.textContent = previous
    }, 1600)
  } catch {
    trigger.textContent = "Select the text and copy it"
  }
}

export function shortAddress(address) {
  if (!address || address.length < 12) return address || ""
  return `${address.slice(0, 8)}…${address.slice(-4)}`
}
