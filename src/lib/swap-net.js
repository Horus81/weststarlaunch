// Read-only XRPL Mainnet requests for the swap page.
// Tries xrplcluster.com over JSON-RPC, then WebSocket, then s1.ripple.com and s2.ripple.com.
import { SWAP_SERVERS } from "../../content/swap.js"

let preferred = 0
// Servers that just rate-limited a request are tried last for a few seconds.
const coolingUntil = new Map()
const COOLDOWN_MS = 15000

// The server is up but asked us to slow down. That is not an answer, so try the next option.
const BUSY_ERRORS = new Set(["tooBusy", "slowDown", "noNetwork", "failedToForward"])
const BUSY_RETRY_MS = [900, 1800, 2700]
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let socket = null
let socketUrl = ""
let nextId = 1
const waiting = new Map()

async function rpcPost(url, command, params, timeoutMs) {
  const controller = typeof AbortController === "function" ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ method: command, params: [params] }),
      signal: controller?.signal,
    })
    if (response.status === 429 || response.status === 503) return { status: "error", error: "tooBusy" }
    if (!response.ok) throw new Error("HTTP " + response.status)
    const data = await response.json()
    return data.result
  } finally {
    if (timer) clearTimeout(timer)
  }
}

function openSocket(url, timeoutMs) {
  if (socket && socketUrl === url && socket.readyState === WebSocket.OPEN) return Promise.resolve(socket)
  if (socket) {
    try { socket.close() } catch {}
  }
  return new Promise((resolve, reject) => {
    let ws
    try {
      ws = new WebSocket(url)
    } catch (error) {
      reject(error)
      return
    }
    const timer = setTimeout(() => {
      try { ws.close() } catch {}
      reject(new Error("WebSocket timed out"))
    }, timeoutMs)
    ws.addEventListener("open", () => {
      clearTimeout(timer)
      socket = ws
      socketUrl = url
      resolve(ws)
    })
    ws.addEventListener("error", () => {
      clearTimeout(timer)
      reject(new Error("WebSocket failed"))
    })
    ws.addEventListener("message", (event) => {
      let message
      try { message = JSON.parse(event.data) } catch { return }
      const pending = waiting.get(message.id)
      if (!pending) return
      waiting.delete(message.id)
      pending(message)
    })
    ws.addEventListener("close", () => {
      if (socket === ws) socket = null
      for (const [id, pending] of waiting) {
        waiting.delete(id)
        pending({ error: "closed" })
      }
    })
  })
}

async function wsRequest(url, command, params, timeoutMs) {
  const ws = await openSocket(url, timeoutMs)
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id)
      reject(new Error("Request timed out"))
    }, timeoutMs)
    waiting.set(id, (message) => {
      clearTimeout(timer)
      if (message.error && !message.result) reject(new Error(String(message.error)))
      else resolve(message.result)
    })
    ws.send(JSON.stringify({ id, command, ...params }))
  })
}

/**
 * Send a read request. Ledger "error" results such as actNotFound are returned, not thrown,
 * so callers can tell "no pool" from "server down".
 */
export async function xrplRequest(command, params = {}, { timeoutMs = 9000 } = {}) {
  const failures = []
  const order = SWAP_SERVERS.map((_, index) => (index + preferred) % SWAP_SERVERS.length)
  const now = Date.now()
  const cooling = (index) => (coolingUntil.get(index) || 0) > now
  order.sort((a, b) => Number(cooling(a)) - Number(cooling(b)))
  const busy = new Map()

  for (const index of order) {
    const server = SWAP_SERVERS[index]
    const attempts = []
    if (server.rpc) attempts.push(() => rpcPost(server.rpc, command, params, timeoutMs))
    if (server.ws && typeof WebSocket === "function") attempts.push(() => wsRequest(server.ws, command, params, timeoutMs))
    for (const attempt of attempts) {
      try {
        const result = await attempt()
        if (result && BUSY_ERRORS.has(result.error)) {
          failures.push(server.name + ": " + result.error)
          // Switch servers right away instead of retrying the server that is rate limiting us.
          coolingUntil.set(index, Date.now() + COOLDOWN_MS)
          busy.set(index, attempt)
          break
        }
        if (result && (result.status === "success" || result.error)) {
          preferred = index
          coolingUntil.delete(index)
          return { ...result, server: server.name }
        }
        failures.push(server.name + ": empty reply")
      } catch (error) {
        failures.push(server.name + ": " + (error?.message || "failed"))
      }
    }
  }

  // Every server failed. Only now wait and retry the ones that asked us to slow down.
  for (const wait of BUSY_RETRY_MS) {
    if (!busy.size) break
    await sleep(wait)
    for (const [index, attempt] of busy) {
      const server = SWAP_SERVERS[index]
      try {
        const again = await attempt()
        if (again && (again.status === "success" || again.error) && !BUSY_ERRORS.has(again.error)) {
          preferred = index
          coolingUntil.delete(index)
          return { ...again, server: server.name }
        }
        failures.push(server.name + ": " + (again?.error || "empty reply"))
      } catch (error) {
        failures.push(server.name + ": " + (error?.message || "failed"))
      }
    }
  }
  throw new Error("No XRPL Mainnet server answered. " + failures.join("; "))
}

export function activeServerName() {
  return SWAP_SERVERS[preferred]?.name || ""
}
