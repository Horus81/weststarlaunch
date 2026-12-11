# West Star Launch

A static website for a one-person launch package:

- An XRPL token the customer issues in their own wallet, including the logo, the supply, and an `xrp-ledger.toml` file.
- Escrow setup coaching.
- Clawback decision guidance.
- AMM liquidity coaching.
- Coaching for an XPR Network account the customer creates in WebAuth, then uses on Metal X.

The customer creates their own Xaman wallet and their own WebAuth account. This site does not generate, ask for, or store secret keys, seeds, or recovery phrases.

The name, colors, the single package fee, XRP address, contact email, and Xaman public API key live in `site.config.js`. The XPR guide copy lives in `content/xpr.js`. The checklist of what the package includes lives in `content/package.js`.

## What you need to fill in

Open `site.config.js` and set:

| Field | What to put |
| --- | --- |
| `siteName`, `tagline`, `logo`, `colors` | Already set for West Star Launch. Change any of them if you want. |
| `xamanApiKey` | The **public** API key from the Xaman developer console. Not the secret. |
| `feeXrp` | The one package fee, in XRP. It is `"1000"` unless you change it. |
| `feeAddress` | Your public XRP address. It starts with `r`. The package fee is paid here. |
| `contact.email` | The email customers can use to send you an order summary. Leave it blank and the email line stays hidden. |
| `contactPhone` | Your mobile number. A US number such as `"+1 314 635 8326"` is shown as `(314) 635-8326`. Leave it blank and the phone and text links stay hidden. |
| `showOurStory` | `false` for now. Set it to `true` later if you want `content/our-story.js` linked again. |
| `xpr.testnet` and `xpr.mainnet` | Public chain id and RPC for the read-only WebAuth connection. Already filled from the XPR docs. |

Until the fee, address, and API key are filled in, the site still opens and says what is missing. Payment stays off until `feeXrp` and the address are real. The address and email start empty. `feeXrp` is already `1000`.

## 1. Get a free Xaman API key

1. Install Xaman on your phone.
2. On a computer, open [https://apps.xumm.dev](https://apps.xumm.dev).
3. Sign in by scanning the QR code with Xaman.
4. Create an application. Any name is fine, for example `West Star Launch`.
5. Copy the **API Key**. It looks like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`.
6. Leave the **API Secret** where it is. Do not copy it into this project. Anyone who has the secret can create signature requests that look like they came from you.
7. Paste the public API key into `xamanApiKey` in `site.config.js`.

### Allow this site's address

Xaman only sends people back to origins you list.

1. In the same application on [apps.xumm.dev](https://apps.xumm.dev), find **Origin / Redirect URIs**.
2. Put each origin on its own line. Include every address you will actually use:
   - `https://weststarlaunch.com`
   - `http://localhost:5173`
   - `http://127.0.0.1:5173`
3. Save.

An origin is the scheme, host, and port. `https://weststarlaunch.com` and `http://localhost:5173` are different. Opening the HTML file directly (`file://`) will not work with Xaman.

The live site is [https://weststarlaunch.com](https://weststarlaunch.com). The publish folder includes a `CNAME` file with `weststarlaunch.com`, which is what GitHub Pages uses for that domain. Point the domain's DNS at GitHub Pages from GoDaddy. The package-fee payment is always a Mainnet payment, even while the token-setup toggle stays on Testnet.

## 2. Run it on your computer

Install Node.js 20 or newer from [https://nodejs.org](https://nodejs.org). Then, in this folder:

```bash
npm install
npm test
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The banner should say **Testnet**. Leave it there until you mean to use real XRP.

`npm test` checks the ticker encoding and the transaction builders. It does not spend XRP and it does not need an API key.

### Optional: prove the ledger sequence on Testnet

```bash
npm run test:e2e
```

This script funds two Testnet accounts from the public faucet, then runs the same transaction builders the site uses: Default Ripple, trust line, full supply, AMM create, AMM deposit, and the issuer lock. It signs **inside the test only**, with those faucet wallets. It can take a few minutes. If the faucet is busy, run it again.

The website does not include this script, and it never asks a customer to do this.

## 3. Publish on GitHub Pages

1. Create a new empty repository on GitHub.
2. Push this project to it. If you use `main` as the default branch, the included workflow can deploy it.
3. On GitHub, open **Settings → Pages**.
4. Under **Build and deployment**, set **Source** to **GitHub Actions**.
5. Open the **Actions** tab and wait until **Deploy GitHub Pages** finishes.
6. The live address is [https://weststarlaunch.com](https://weststarlaunch.com). The build writes `CNAME` into the published folder.
7. Add `https://weststarlaunch.com` to the Xaman allowed origins from step 1, and save.
8. Open the live site on your phone and confirm the Testnet banner, the order form, and that **Connect Xaman** opens Xaman.

The workflow file is `.github/workflows/pages.yml`. It runs the unit tests, builds the site, and publishes the `dist` folder. It does not run the Testnet script.

To check the production build locally:

```bash
npm run build
npm run preview
```

Assets use relative paths, and the canonical and social links use `https://weststarlaunch.com`.

## How a customer uses it

1. They stay on **Testnet** while learning. The banner is always visible. The same toggle selects the XRP Ledger network and the XPR Network used by Connect WebAuth.
2. They order the one launch package. The fee is a flat amount of XRP from `feeXrp`. The page says that the dollar value moves with the XRP price, and that they still need their own XRP for reserves, transaction fees, and the liquidity they add.
3. They connect Xaman and approve a **Mainnet** XRP payment of that fee to the address in `feeAddress`. The page stays on Testnet for practice setup, but the fee itself is never sent on Testnet. The memo is the order id. Their email is not written on the ledger. The site waits until the Mainnet ledger validates the payment. The pay button stays off until `xamanApiKey` is set.
4. They copy two public addresses from Xaman, an issuer and a distribution account. The setup page reads the current base reserve and owner reserve from the ledger, then they sign Default Ripple, the trust line, the supply, and, only if they confirm it, the permanent issuer lock.
5. The liquidity page explains LP tokens, the trading fee, and impermanent loss, then they sign `AMMCreate` and, if they want, `AMMDeposit` or `AMMWithdraw`.
6. For the XPR part of the same package they create the account themselves at [WebAuth.com](https://webauth.com) or in the WebAuth app. The guide links the official bridge and Metal X Lending pages. Connect WebAuth only displays the account name and public XPR and XXRP balances.

Switching the toggle to **Mainnet** asks for confirmation. Mainnet uses real XRP and the live XPR Network.

## XPR Network and Metal X

The guide is `content/xpr.js` and the page is `xpr.html`. It only states what Metallicus, XPR Network, and Metal X publish, and it links those pages. It does not quote live interest rates.

`learn.html` is the longer background page: lending farms and LOAN rewards, Metal Blockchain, FedNow quotations, and a layer 0 / 1 / 2 explainer that is not attributed to FedNow. The copy is in `content/learn.js`.

Connect WebAuth uses `@proton/web-sdk` with the chain id and RPC in `site.config.js`. The customer approves the login in WebAuth. This site then calls the public `get_currency_balance` RPC for `eosio.token` / XPR and `xtokens` / XXRP. It never calls `transact`.

## Our Story

`content/our-story.js` is still in the repo. `showOurStory` is `false`, so the page is not in the nav. Set the flag to `true` when you want it public, and replace the TODO lines first.

FAQ text is in `content/faq.js`. The liquidity lesson is in `content/liquidity.js`.

## Custody rules

- Do not add a field for a seed, family seed, recovery phrase, or secret numbers.
- Do not put the Xaman API secret in `site.config.js` or anywhere else in this site.
- The public API key is meant to be in the frontend. The secret is not.
- `npm run test:e2e` is the only place that signs with a local secret, and only for faucet wallets it just created.

## If something goes wrong

- **Xaman says the origin is not allowed.** Add the exact origin, including `http` or `https` and the port, then save and try again.
- **Connect Xaman does nothing.** You are probably on `file://`, or the API key is empty or not the public key.
- **Connect WebAuth fails.** The RPC in `site.config.js` may be unreachable, or the customer closed the wallet prompt. The page does not ask them to paste a key instead.
- **The account does not exist.** On Testnet, create or fund the account inside Xaman. An unfunded address is not on the ledger yet. Do not paste its secret here.
- **A signature comes back with a code other than `tesSUCCESS`.** The page shows the code. Common ones: not enough XRP (`tecUNFUNDED_PAYMENT`), no trust line yet (`tecNO_LINE`), or Default Ripple was not on (`terNO_RIPPLE`).
- **The reserve numbers fail to load.** The browser could not reach the ledger websocket. Check the network toggle and try again. The amounts are not hardcoded, so the page would rather show an error than an old guess.

