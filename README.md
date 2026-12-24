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
| `feeUsd` | The one package fee, in US dollars. It is `"700"`, the Founding Client Launch Rate for the first 10 businesses. `regularFeeUsd` (`"1000"`) is the regular flat fee and `foundingClientLimit` is `10`. West Star Launch keeps the whole fee. |
| `payment` | Every way to pay: the XRP buffer percent, the accepted XRPL tokens (Circle USDC and Ripple RLUSD, each with its issuer and hex currency code), the Ethereum USDC address and contract, and the XPR Network account and tokens. Only these are accepted. |
| `feeAddress` | Your public XRP address. It starts with `r`. XRP, USDC and RLUSD on the XRP Ledger are paid here. |
| `contact.email` | The email customers can use to send you an order summary. Leave it blank and the email line stays hidden. |
| `contactPhone` | Your mobile number. A US number such as `"+1 314 635 8326"` is shown as `(314) 635-8326`. Leave it blank and the phone and text links stay hidden. |
| `showOurStory` | `false` for now. Set it to `true` later if you want `content/our-story.js` linked again. |
| `xpr.testnet` and `xpr.mainnet` | Public chain id and RPC for the read-only WebAuth connection. Already filled from the XPR docs. |

`feeUsd`, `feeAddress`, `payment`, the contact email and phone, and the public `xamanApiKey` are already set. Leave the API secret out of this project. XRP, USDC and RLUSD payments stay off only if the fee amount or the receiving address is removed.

## 1. Get a free Xaman API key

1. Install Xaman on your phone.
2. On a computer, open [https://apps.xumm.dev](https://apps.xumm.dev).
3. Sign in by scanning the QR code with Xaman.
4. Create an application. Any name is fine, for example `West Star Launch`.
5. Copy the **API Key**. It looks like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`.
6. Leave the **API Secret** where it is. Do not copy it into this project. Anyone who has the secret can create signature requests that look like they came from you.
7. The public API key is already in `xamanApiKey` in `site.config.js`. Do not replace it with the API secret.

### Allow this site's address

Xaman only sends people back to origins you list. This site's OAuth2 PKCE redirect is always `https://weststarlaunch.com` (the same page path when you are already on that site).

1. In the same application on [apps.xumm.dev](https://apps.xumm.dev), find **Origin / Redirect URIs**.
2. Put `https://weststarlaunch.com` on its own line.
3. Save.

An origin is the scheme, host, and port. Opening the HTML file directly (`file://`) will not work with Xaman. A preview on `localhost` still sends the sign-in back to `https://weststarlaunch.com`.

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

The workflow is `.github/workflows/pages.yml`. It runs the unit tests, builds the site, checks that `dist` contains `CNAME`, `.nojekyll`, and `.well-known`, and publishes that folder. `.nojekyll` tells GitHub not to hide `/.well-known`. The `CNAME` file contains `weststarlaunch.com`.

After the GitHub repository exists:

1. Push this project to the repository's `main` branch.
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. Open the **Actions** tab. Wait until **Deploy GitHub Pages** finishes. If it does not start, open that workflow and run it with **Run workflow**.
5. Return to **Settings → Pages**. In **Custom domain**, enter `weststarlaunch.com` and save. The published `CNAME` file sets the same name.
6. When GitHub finishes the domain check, turn on **Enforce HTTPS** and save.
7. Add `https://weststarlaunch.com` to the Xaman allowed origins from step 1, and save.
8. Open the live site on your phone and confirm the order form and the payment options. Check that **Pay with Xaman** opens Xaman for a Mainnet payment.

The workflow does not run the Testnet script.

To check the production build locally:

```bash
npm run build
npm run preview
```

Assets use relative paths, and the canonical and social links use `https://weststarlaunch.com`.

## How a customer uses it

1. They stay on **Testnet** while learning. The banner is always visible. The same toggle selects the XRP Ledger network and the XPR Network used by Connect WebAuth.
2. They order the one launch package. The fee is the $700 Founding Client Launch Rate for the first 10 businesses (regularly $1,000 flat fee) and includes a verified listing on West Star Swap and xrp-ledger.toml explorer metadata. They still need their own XRP for reserves, transaction fees, and the liquidity they add.
3. They pick one way to pay. Each option has a red warning box with the exact network, coin, issuer or contract, address and memo, and a copy button.
   - **XRP on the XRP Ledger.** The amount is $700 at the live XRP price (CoinGecko, then Bitstamp, then Kraken, never older than 3 minutes) plus a 1% buffer, rounded up to 0.01 XRP. It is locked when they tap pay and saved with the order. With no live price this option is off.
   - **USDC (Circle) or RLUSD (Ripple) on the XRP Ledger.** 1,000 of the token, from the issuer in `site.config.js` only. The page reads the receiving account's trust lines and switches an option off if the account has no trust line for that issuer yet.
   - **Sign and check.** XRP Ledger payments are signed in Xaman with the order id as the memo. After the ledger validates the payment, the page reads it back and checks the destination, the sender, the memo, the currency and issuer, and that `delivered_amount` is at least what was required. Only then is the order marked paid.
   - **USDC on Ethereum, and XMD or XUSDT on XPR Network.** The customer ticks "I understand I must use this exact network" before the address shows. They send from their own wallet and paste the transaction hash or id. The order is saved as payment submitted, awaiting the owner's confirmation, and setup opens. Check each one on Etherscan or the XPR explorer yourself.
   The site has no server, so a browser check is not proof. Always confirm manual payments, and confirm XRP Ledger payments on the ledger, before you do paid work.
   Their email is not written on the ledger. Sign-in returns to `https://weststarlaunch.com`.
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

