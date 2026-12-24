import { gateAllows } from "./kyc-gate.js"
import { connectCrossmark, connectGem, submitCrossmark, submitGem } from "./extensions.js"
import { waitForValidated } from "./ledger.js"
import { getNetworkId, clearPending, clearWallet, loadPending, loadWallet, savePending, saveSignResult, saveWallet } from "./storage.js"
import { connectXaman, createXamanPayload, disconnectXaman, readXamanPayload, readXamanSession } from "./xaman.js"

let watching = null

export async function readSession() {
  const xaman = await readXamanSession()
  if (xaman?.account) {
    saveWallet(xaman)
    return xaman
  }
  const stored = loadWallet()
  if (stored?.provider === "xaman") {
    clearWallet()
    return null
  }
  return stored
}

export async function connectProvider(provider) {
  if (provider === "xaman") {
    const session = await connectXaman()
    if (session) saveWallet(session)
    return session
  }
  if (provider === "gemwallet") {
    const session = await connectGem()
    saveWallet(session)
    return session
  }
  if (provider === "crossmark") {
    const session = await connectCrossmark()
    saveWallet(session)
    return session
  }
  throw new Error("Unknown wallet.")
}

export async function disconnectProvider() {
  clearWallet()
  // The swap page keeps its Xaman session only in the Xaman SDK, not in saved wallet storage,
  // so always end the Xaman session too. Otherwise the old wallet comes back on the next visit.
  await disconnectXaman().catch(() => {})
}

export async function requestSignature({ purpose, label, tx, instruction, networkId = getNetworkId() }) {
  const session = await readSession()
  if (!session?.account) throw new Error("Connect a wallet first.")
  // KYC / KYB gate: unverified wallets cannot submit orders, setup steps or pool transactions.
  const gate = gateAllows(session.account)
  if (!gate.allowed) {
    throw new Error("KYC / KYB verification is required before this wallet can sign. Open the Verify page (Pass Through the Gates of Lera) to verify this wallet.")
  }
  if (purpose === "fee" && networkId !== "mainnet") {
    throw new Error("The service fee is a Mainnet payment. It is not sent on Testnet.")
  }
  const xamanFee = purpose === "fee" && session.provider === "xaman"
  if (!xamanFee && session.networkId && session.networkId !== networkId) {
    throw new Error(purpose === "fee"
      ? "The service fee is a real Mainnet payment. Switch your wallet to Mainnet before you sign. It is not sent on Testnet."
      : `Your wallet is on ${session.networkId}, and this page is set to ${networkId}. Switch one of them before you sign.`)
  }
  if (session.provider !== "xaman" && tx.Account && tx.Account !== session.account) {
    throw new Error("This step has to be signed by a different account. Switch to that account in your wallet, then connect again.")
  }
  if (session.provider === "xaman") {
    const created = await createXamanPayload({ tx, instruction, identifier: purpose, networkId })
    const pending = {
      purpose,
      label,
      uuid: created.uuid,
      networkId,
      qr: created.qr,
      openUrl: created.openUrl,
      pushed: created.pushed,
      returnPath: location.pathname.split("/").pop() || "index.html",
    }
    savePending(pending)
    emit({ phase: "created", ...pending })
    ensureWatch()
    return pending
  }
  emit({ phase: "waiting", purpose, label })
  const hash = session.provider === "gemwallet" ? await submitGem(tx) : await submitCrossmark(tx)
  emit({ phase: "signed", purpose, label, hash })
  const ledger = await waitForValidated(networkId, hash)
  finish({ ...ledger, purpose, label })
  return ledger
}

export function ensureWatch() {
  const pending = loadPending()
  if (!pending || watching) return watching
  watching = poll(pending).finally(() => {
    watching = null
  })
  return watching
}

async function poll(pending) {
  const started = Date.now()
  while (Date.now() - started < 12 * 60 * 1000) {
    const current = loadPending()
    if (!current || current.uuid !== pending.uuid) return
    try {
      const payload = await readXamanPayload(pending.uuid)
      if (payload?.meta?.expired) {
        finish({
          status: "expired",
          purpose: pending.purpose,
          label: pending.label,
          message: "The Xaman request expired. You can try again.",
        })
        return
      }
      if (payload?.meta?.cancelled || (payload?.meta?.resolved && payload.meta.signed === false)) {
        finish({
          status: "rejected",
          purpose: pending.purpose,
          label: pending.label,
          message: "The request was declined in Xaman. Nothing was submitted.",
        })
        return
      }
      const hash = payload?.response?.txid
      if (payload?.meta?.signed && hash) {
        emit({ phase: "signed", purpose: pending.purpose, label: pending.label, hash })
        const ledger = await waitForValidated(pending.networkId, hash)
        finish({ ...ledger, purpose: pending.purpose, label: pending.label })
        return
      }
    } catch (error) {
      emit({
        phase: "waiting",
        purpose: pending.purpose,
        label: pending.label,
        qr: pending.qr,
        openUrl: pending.openUrl,
        pushed: pending.pushed,
        message: error.message,
      })
    }
    emit({
      phase: "waiting",
      purpose: pending.purpose,
      label: pending.label,
      qr: pending.qr,
      openUrl: pending.openUrl,
      pushed: pending.pushed,
    })
    await sleep(2000)
  }
  finish({
    status: "timeout",
    purpose: pending.purpose,
    label: pending.label,
    message: "Still waiting on Xaman. If the request expired, start it again.",
  })
}

function finish(result) {
  clearPending()
  saveSignResult(result)
  emit({ phase: "done", purpose: result.purpose, label: result.label, result })
}

function emit(detail) {
  window.dispatchEvent(new CustomEvent("wgd-sign", { detail }))
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
