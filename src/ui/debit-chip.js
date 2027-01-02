// Vector payment-card chips for the planned West Star Card.
const NS = "http://www.w3.org/2000/svg"

function starPoints(cx, cy, outer, inner, diagonal = outer * 0.62) {
  const points = []
  for (let i = 0; i < 16; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 8
    const r = i % 2 ? inner : i % 4 === 0 ? outer : diagonal
    points.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r])
  }
  return points
}

function starPath(cx, cy, outer, inner, diagonal) {
  return starPoints(cx, cy, outer, inner, diagonal).map(([x, y], i) => (i ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2)).join(" ") + "Z"
}

function defs(id) {
  return '<defs>' +
    '<linearGradient id="' + id + '-gold" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#fff1b8"/><stop offset=".18" stop-color="#e5c477"/>' +
    '<stop offset=".36" stop-color="#b88935"/><stop offset=".5" stop-color="#f8e5a6"/>' +
    '<stop offset=".65" stop-color="#e0b85f"/><stop offset=".84" stop-color="#a87427"/>' +
    '<stop offset="1" stop-color="#efd48e"/></linearGradient>' +
    '<linearGradient id="' + id + '-light" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#fff8d9"/><stop offset=".48" stop-color="#f0d590"/>' +
    '<stop offset="1" stop-color="#c99b43"/></linearGradient>' +
    '<linearGradient id="' + id + '-dark" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#d8ae55"/><stop offset="1" stop-color="#93691f"/></linearGradient>' +
    '</defs>'
}

function classic(id) {
  const lines = "M3 14.5H18L22 18.5M3 31.5H18L22 27.5M61 14.5H46L42 18.5M61 31.5H46L42 27.5M22 2V12Q22 15 25 15H39Q42 15 42 12V2M22 44V34Q22 31 25 31H39Q42 31 42 34V44"
  return defs(id) +
    '<rect x="1" y="1" width="62" height="44" rx="6.5" fill="url(#' + id + '-gold)" stroke="#6f4b18" stroke-width="1"/>' +
    '<rect x="2.4" y="2.4" width="59.2" height="41.2" rx="5.2" fill="none" stroke="#fff5cf" stroke-opacity=".75" stroke-width=".8"/>' +
    '<path d="' + lines + '" fill="none" stroke="#fff1bd" stroke-opacity=".8" stroke-width="1.6" transform="translate(0 .8)"/>' +
    '<path d="' + lines + '" fill="none" stroke="#79551f" stroke-width="1.25" stroke-linejoin="round"/>' +
    '<rect x="20.5" y="13.5" width="23" height="19" rx="4.5" fill="url(#' + id + '-light)" stroke="#79551f" stroke-width="1.25"/>' +
    '<rect x="22" y="15" width="20" height="16" rx="3.4" fill="none" stroke="#fff5d0" stroke-opacity=".8" stroke-width=".7"/>' +
    '<path d="M8 5.5H18M46 40.5H56M5 19V27M59 19V27" fill="none" stroke="#fff5d2" stroke-opacity=".45" stroke-width=".8" stroke-linecap="round"/>'
}

function star(id) {
  // Realistic EMV contact layout with the eight-point West Star at its center.
  const contacts = "M3 14H17L22 18M3 32H17L22 28M61 14H47L42 18M61 32H47L42 28M32 2V10M32 36V44M17 2V7M47 2V7M17 44V39M47 44V39"
  const facets = (() => {
    const pts = starPoints(32, 23, 11.5, 3.7, 6.4)
    let result = ""
    for (let i = 0; i < 16; i++) {
      const a = pts[i], b = pts[(i + 1) % 16]
      result += '<path d="M32 23L' + a[0].toFixed(2) + ' ' + a[1].toFixed(2) + 'L' + b[0].toFixed(2) + ' ' + b[1].toFixed(2) + 'Z" fill="' + (i % 2 ? '#8c611f' : '#fff6d3') + '"/>'
    }
    return result
  })()
  return defs(id) +
    '<rect x="1" y="1" width="62" height="44" rx="6.5" fill="url(#' + id + '-gold)" stroke="#6f4b18" stroke-width="1"/>' +
    '<rect x="2.4" y="2.4" width="59.2" height="41.2" rx="5.2" fill="none" stroke="#fff5cf" stroke-opacity=".75" stroke-width=".8"/>' +
    '<path d="' + contacts + '" fill="none" stroke="#fff1bd" stroke-opacity=".8" stroke-width="1.6" transform="translate(0 .8)"/>' +
    '<path d="' + contacts + '" fill="none" stroke="#79551f" stroke-width="1.2" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<path d="M25 9H39L45 15V31L39 37H25L19 31V15Z" fill="#765021" transform="translate(0 .8)" opacity=".7"/>' +
    '<path d="M25 9H39L45 15V31L39 37H25L19 31V15Z" fill="url(#' + id + '-dark)" stroke="#684716" stroke-width="1" stroke-linejoin="round"/>' +
    '<path d="M26 11H38L43 16V30L38 35H26L21 30V16Z" fill="none" stroke="#f8dfa0" stroke-opacity=".75" stroke-width=".7" stroke-linejoin="round"/>' +
    facets +
    '<path d="' + starPath(32, 23, 11.5, 3.7, 6.4) + '" fill="none" stroke="#5f3e12" stroke-width=".55" stroke-linejoin="round"/>' +
    '<circle cx="32" cy="23" r="1.35" fill="#fff8dc" stroke="#79551f" stroke-width=".35"/>'
}
function svg(viewBox, content, cls) {
  const node = document.createElementNS(NS, "svg")
  node.setAttribute("viewBox", viewBox)
  node.setAttribute("class", cls)
  node.setAttribute("aria-hidden", "true")
  node.setAttribute("focusable", "false")
  node.innerHTML = content
  return node
}

export function debitChip(variant = "classic") {
  const isClassic = variant === "classic"
  const id = isClassic ? "ws-chip-classic" : "ws-chip-star"
  const node = svg("0 0 64 46", isClassic ? classic(id) : star(id), "ws-emv ws-emv-" + (isClassic ? "classic" : "star"))
  node.setAttribute("data-chip", isClassic ? "classic" : "star")
  return node
}
