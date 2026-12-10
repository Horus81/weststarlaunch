# West Graphics Digital

A static website for a one-person service: a customer pays in XRP, then the site walks them through issuing their own token on the XRP Ledger and adding liquidity on the XRPL AMM.

The customer creates their own wallet in [Xaman](https://xaman.app) (formerly Xumm). Every transaction is signed there. This site does not generate, ask for, or store secret keys or seeds.

The name, colors, fee, XRP address, contact email, tribute line, and Xaman public API key all live in one file: `site.config.js`. The Our Story text lives in `content/our-story.js`.

## What you need to fill in

Open `site.config.js` and set:

| Field | What to put |
| --- | --- |
| `siteName`, `tagline`, `logo`, `colors`, `tribute` | Already set for West Graphics Digital. Change any of them if you want. |
| `xamanApiKey` | The **public** API key from the Xaman developer console. Not the secret. |
| `feeXrp` | The fee in XRP, such as `"25"`. |
| `feeAddress` | Your public XRP address. It starts with `r`. |
| `contact.email` | The email customers can use to send you an order summary. |

Then replace the `TODO` lines in `content/our-story.js` with the real story, and add a historic photo if you have one. Do not invent details that are not yours to publish.

Until those fields are filled in, the site still opens, and it says what is missing. The Xaman button and the payment button stay off until the key, fee, and address are real.

## 1. Get a free Xaman API key

1. Install Xaman on your phone.
2. On a computer, open [https://apps.xumm.dev](https://apps.xumm.dev).
3. Sign in by scanning the QR code with Xaman.
4. Create an application. Any name is fine, for example `West Graphics Digital`.
5. Copy the **API Key**. It looks like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`.
6. Leave the **API Secret** where it is. Do not copy it into this project. Anyone who has the secret can create signature requests that look like they came from you.
7. Paste the public API key into `xamanApiKey` in `site.config.js`.

### Allow this site's address

Xaman only sends people back to origins you list.

1. In the same application on [apps.xumm.dev](https://apps.xumm.dev), find **Origin / Redirect URIs**.
2. Put each origin on its own line. Include every address you will actually use:
   - `http://localhost:5173`
   - `http://127.0.0.1:5173`
   - Your GitHub Pages origin, once you have it, such as `https://yourname.github.io`
3. Save.

An origin is the scheme, host, and port. `http://localhost:5173` and `https://yourname.github.io` are different. Opening the HTML file directly (`file://`) will not work with Xaman.

While you are only practicing, you can skip the GitHub origin and add it after the first deploy.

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
6. GitHub shows the site URL, usually `https://yourname.github.io/your-repo/` or `https://yourname.github.io/`.
7. Add that origin (not the full page path) to the Xaman allowed origins from step 1, and save.
8. Open the live site on your phone and confirm the Testnet banner, the order form, and that **Connect Xaman** opens Xaman.

The workflow file is `.github/workflows/pages.yml`. It runs the unit tests, builds the site, and publishes the `dist` folder. It does not run the Testnet script.

To check the production build locally:

```bash
npm run build
npm run preview
```

Assets use relative paths, so the same build works at a user site (`https://yourname.github.io/`) and a project site (`https://yourname.github.io/your-repo/`).

## How a customer uses it

1. They stay on **Testnet** while learning. The banner is always visible.
2. They connect Xaman. On a phone, Xaman opens and sends them back. On a computer, they can scan the QR code. GemWallet and Crossmark work too, if those extensions are installed. They are optional.
3. They fill in the order: name, email, token name, ticker, supply, optional domain, optional logo URL, and whether they want the issuer locked later.
4. They approve an XRP payment of your fee to your address. The memo is the order id. Their email is not written on the ledger. The site waits until the ledger validates the payment.
5. They copy two public addresses from Xaman: an issuer and a distribution (holder) account. Both need enough XRP for the reserve. The setup page reads the current base reserve and owner reserve from the ledger.
6. They sign, one at a time:
   - Issuer: turn on Default Ripple, and the domain if they entered one. Transfer fee and tick size are left at the ledger defaults.
   - Distribution: trust the issuer for the full supply.
   - Issuer: send the full supply to the distribution account.
   - Optional lock: set the regular key to `rrrrrrrrrrrrrrrrrrrrBZbvji`, then disable the master key. The page requires a typed confirmation because this cannot be undone.
7. The setup page can copy an `xrp-ledger.toml` file for their domain.
8. The liquidity page explains LP tokens, the trading fee, and impermanent loss, then they sign `AMMCreate` and, if they want, `AMMDeposit` or `AMMWithdraw`.

Switching the toggle to **Mainnet** asks for confirmation. Mainnet uses real XRP.

## Our Story

Edit `content/our-story.js`.

- `dedication` is the one sentence this repo is willing to state: Jim West ran the West Graphics film company in the 1980s and 1990s.
- Every `TODO` is placeholder copy. Replace it, or delete it, before you send customers to the site.
- For the photo, put a file in `public/` (for example `public/history.jpg`) and set `photo.src` to `"./history.jpg"`. Or use an `https://` URL. Leave `src` empty to keep the empty frame.

The footer line `tribute` is in `site.config.js`, not in the story file.

FAQ text is in `content/faq.js`. The liquidity lesson is in `content/liquidity.js`.

## Custody rules

- Do not add a field for a seed, family seed, or secret numbers.
- Do not put the Xaman API secret in `site.config.js` or anywhere else in this site.
- The public API key is meant to be in the frontend. The secret is not.
- `npm run test:e2e` is the only place that signs with a local secret, and only for faucet wallets it just created.

## If something goes wrong

- **Xaman says the origin is not allowed.** Add the exact origin, including `http` or `https` and the port, then save and try again.
- **Connect Xaman does nothing.** You are probably on `file://`, or the API key is empty or not the public key.
- **The account does not exist.** On Testnet, create or fund the account inside Xaman. An unfunded address is not on the ledger yet. Do not paste its secret here.
- **A signature comes back with a code other than `tesSUCCESS`.** The page shows the code. Common ones: not enough XRP (`tecUNFUNDED_PAYMENT`), no trust line yet (`tecNO_LINE`), or Default Ripple was not on (`terNO_RIPPLE`).
- **The reserve numbers fail to load.** The browser could not reach the ledger websocket. Check the network toggle and try again. The amounts are not hardcoded, so the page would rather show an error than an old guess.
