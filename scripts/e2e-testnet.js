/**
 * Proves the token-setup sequence on XRPL Testnet.
 * Signing uses faucet wallets created in this process only.
 * The website does not import this file and never sees these seeds.
 */
import { Client } from "xrpl"
import { encodeCurrencyCode } from "../src/lib/currency.js"
import { fetchReserves, verifyAmm, verifyBlackhole, verifyDefaultRipple, verifySupply, verifyTrustLine } from "../src/lib/verify.js"
import { setupSteps } from "../src/lib/steps.js"
import { buildAmmCreate, buildAmmDeposit, tradingFeeFromPercent } from "../src/lib/transactions.js"

const SERVERS = [
  "wss://s.altnet.rippletest.net:51233",
  "wss://testnet.xrpl-labs.com",
]

const SUPPLY = "1000"
const TICKER = "WGDT"

async function main() {
  const client = await connect()
  try {
    const reserves = await fetchReserves(client)
    console.log(`Reserves from server_info: base ${reserves.baseXrp} XRP, owner ${reserves.ownerXrp} XRP`)
    const issuer = await fund(client, "issuer")
    const holder = await fund(client, "holder")
    const currency = encodeCurrencyCode(TICKER)
    if (!currency.ok) throw new Error(currency.error)
    console.log(`Currency ${TICKER} -> ${currency.code}`)

    const order = {
      issuer: issuer.address,
      distribution: holder.address,
      currencyCode: currency.code,
      supply: SUPPLY,
      domain: "westgraphics.test",
      blackhole: true,
      tokenName: "West Graphics Test",
      tickerInput: TICKER,
    }
    const wallets = { issuer, distribution: holder }
    for (const step of setupSteps(order, "West Graphics Digital")) {
      const wallet = wallets[step.role]
      await submit(client, wallet, step.transaction, step.id)
      await checkStep(client, order, step.id)
    }

    const tradingFee = tradingFeeFromPercent(0.5)
    await submit(client, holder, buildAmmCreate({
      account: holder.address,
      currency: currency.code,
      issuer: issuer.address,
      tokenValue: "100",
      xrpDrops: "10000000",
      tradingFee,
    }), "ammCreate")
    const created = await verifyAmm(client, { currency: currency.code, issuer: issuer.address })
    console.log(`AMM trading fee ${created.tradingFee}`)
    if (!created.ok || created.tradingFee !== tradingFee) {
      throw new Error(`AMM create check failed: ${JSON.stringify(created.amm || created)}`)
    }
    const before = poolToken(created.amm)

    await submit(client, holder, buildAmmDeposit({
      account: holder.address,
      currency: currency.code,
      issuer: issuer.address,
      tokenValue: "50",
      xrpDrops: "5000000",
    }), "ammDeposit")
    const deposited = await verifyAmm(client, { currency: currency.code, issuer: issuer.address })
    const after = poolToken(deposited.amm)
    console.log(`Pool token amount ${before} -> ${after}`)
    if (!(Number(after) > Number(before))) {
      throw new Error("AMM deposit did not increase the pool.")
    }
    console.log("Testnet sequence validated.")
  } finally {
    await client.disconnect()
  }
}

async function connect() {
  let last
  for (const url of SERVERS) {
    const client = new Client(url)
    try {
      console.log(`Connecting ${url}`)
      await client.connect()
      console.log(`Connected ${url}`)
      return client
    } catch (error) {
      last = error
      console.log(`Could not connect ${url}: ${error.message}`)
      await client.disconnect().catch(() => {})
    }
  }
  throw last
}

async function fund(client, label) {
  let last
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      console.log(`Funding ${label}, attempt ${attempt}`)
      const funded = await client.fundWallet(null, { amount: "200" })
      console.log(`${label} ${funded.wallet.address} balance ${funded.balance}`)
      return funded.wallet
    } catch (error) {
      last = error
      console.log(`Faucet failed for ${label}: ${error.message}`)
      await sleep(4000 * attempt)
    }
  }
  throw last
}

async function submit(client, wallet, tx, label) {
  const prepared = await client.autofill(tx)
  const signed = wallet.sign(prepared)
  const response = await client.submitAndWait(signed.tx_blob)
  const meta = response.result.meta || response.result.metaData
  const engine = meta.TransactionResult
  console.log(`${label} ${engine} ${response.result.hash}`)
  if (engine !== "tesSUCCESS") throw new Error(`${label} failed with ${engine}`)
  return response.result
}

async function checkStep(client, order, id) {
  if (id === "accountset") {
    const check = await verifyDefaultRipple(client, order)
    if (!check.ok) throw new Error(`Default Ripple check failed: ${JSON.stringify(check)}`)
    if (check.transferRate) throw new Error("TransferRate was set, and it should have stayed unset.")
    if (check.tickSize) throw new Error("TickSize was set, and it should have stayed unset.")
  }
  if (id === "trustset") {
    const check = await verifyTrustLine(client, order)
    if (!check.ok) throw new Error(`Trust line check failed: ${JSON.stringify(check)}`)
  }
  if (id === "supply") {
    const check = await verifySupply(client, order)
    if (!check.ok) throw new Error(`Supply check failed: ${JSON.stringify(check)}`)
  }
  if (id === "disableMaster") {
    const check = await verifyBlackhole(client, order.issuer)
    if (!check.ok) throw new Error(`Blackhole check failed: ${JSON.stringify(check)}`)
  }
}

function poolToken(amm) {
  const amounts = [amm.amount, amm.amount2]
  const token = amounts.find((amount) => amount && typeof amount === "object")
  return token?.value || "0"
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
