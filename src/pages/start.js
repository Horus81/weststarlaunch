import "../styles/start.css"
import { siteConfig } from "../../site.config.js"
import { el } from "../ui/dom.js"
import { mountPage, setPageMeta } from "../ui/shell.js"

const main = mountPage("start")
setPageMeta({
  title: "Get Started — West Star Launch",
  description: "A step-by-step guide for beginners: create an XRP Ledger wallet with Xaman, buy your first XRP, and optionally add a WebAuth wallet.",
})

const strong = (text) => el("strong", {}, text)
const p = (...children) => el("p", {}, children)
const ext = (href, label, cls = null) => el("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, label)
const externalButton = (href, label, primary = true) => ext(href, label + " ↗", "btn " + (primary ? "primary" : "ghost"))
const internalButton = (href, label, primary = true) => el("a", { class: "btn " + (primary ? "primary" : "ghost"), href }, label)
const actions = (...buttons) => el("div", { class: "actions row start-actions" }, buttons)
const badge = (tone, label) => el("span", { class: "start-badge " + tone }, label)

function step(number, id, title, children) {
  return el("section", { class: "card start-step", id, ariaLabelledby: id + "-title" }, [
    el("p", { class: "kicker" }, "Step " + number),
    el("h2", { id: id + "-title" }, title),
    ...children,
  ])
}

main.append(
  el("div", { class: "start-page" }, [
    el("section", { class: "page-intro" }, [
      el("p", { class: "kicker" }, siteConfig.siteName),
      el("h1", {}, "Get Started"),
      el("p", { class: "lede" }, "If you don't have any XRP or a crypto wallet yet, that's fine. This guide takes you through setting up your first wallet and buying your first XRP. Take your time and go one step at a time."),
    ]),
    el("section", { class: "card start-custody", ariaLabel: "Your money and your keys" }, [
      el("h2", {}, "You stay in control"),
      p(strong("West Star Launch is 100% non-custodial."), " That means West Star never holds your money, never asks for your secret key or recovery phrase, and never processes your card. You buy directly through regulated third-party providers (Xaman's partners or Metal Pay), and you hold your own keys."),
      p("A wallet is an app where you keep your crypto. XRP is the digital currency of the XRP Ledger, also called XRPL."),
    ]),

    step(1, "step-wallet", "Get Your XRPL Wallet (Xaman)", [
      el("ol", { class: "steps" }, [
        el("li", {}, "Open Xaman's official website and download Xaman for your iPhone or iPad (iOS) from the App Store, or for Android from Google Play."),
        el("li", {}, "Open Xaman and follow its instructions to create a new XRP Ledger account."),
        el("li", {}, [strong("Write down your recovery phrase on paper"), " (Xaman may call it your secret numbers or secret key) and store it somewhere safe, offline. Never share it with anyone, including West Star Launch. Anyone who has it can take the funds in your wallet."]),
        el("li", {}, ["Find your public wallet address in Xaman. It starts with the letter ", el("span", { class: "mono" }, "r"), ". This address is safe to share with someone who needs to send you XRP."]),
      ]),
      p(["A brand-new wallet needs a small ", strong("1 XRP base reserve"), " to activate on the XRP Ledger. Each token you want to hold later needs a trust line, which is simply your permission for your wallet to hold that token. Each trust line adds an owner reserve of ", strong("0.2 XRP"), ". This reserved XRP stays in your wallet, but you cannot spend it."]),
      p("Buy a little more than you plan to keep in reserve, so you have some XRP left to use and to pay very small transaction fees. These reserve amounts can change when the network votes to change them."),
      actions(externalButton("https://xaman.app/", "Download Xaman")),
    ]),

    step(2, "step-buy", "Buy Your First XRP (Two Easy Options)", [
      p("Choose whichever option is easier for you. You only need one. The provider will usually ask you to verify your identity. Before you confirm a purchase, check the fees and the amount of XRP you will receive."),
      el("div", { class: "start-options" }, [
        el("div", { class: "start-option" }, [
          el("h3", {}, "Option A — Buy right inside Xaman"),
          p("If you are in the US, you can choose ", strong("MoonPay"), ", ", strong("Topper (by Uphold)"), ", or ", strong("Banxa"), " right inside Xaman, using its Buy/Sell XRP options."),
          p("The XRP you buy goes straight into your Xaman wallet, so you don't need to copy and paste an address. If you live outside the US, check which providers are available in your country."),
          actions(externalButton("https://buy-sell-xrp.xumm.app", "Buy XRP with Xaman")),
        ]),
        el("div", { class: "start-option" }, [
          el("h3", {}, "Option B — Buy directly on Metal Pay"),
          p("Buy XRP with a debit or credit card through ", ext("https://www.metalpay.com/", "Metal Pay"), ". The XRP is sourced from Metal X, and this option is available in the US, Australia, and New Zealand."),
          p("Once you have purchased XRP, withdraw it to your Xaman address (the public address that starts with ", el("span", { class: "mono" }, "r"), "), choosing the XRP Ledger as the network. If you want to use XPR Network or Metal X, you can instead withdraw it to WebAuth, as described in the optional step below."),
          p("Metal Pay holds the XRP until you withdraw it to your own wallet. Double-check the address and network before you send, because transfers cannot be undone."),
          actions(
            externalButton("https://onramp.metalpay.com/buy/xrp", "Buy XRP on Metal Pay"),
            externalButton("https://www.metalpay.com/", "Visit Metal Pay", false),
          ),
        ]),
      ]),
    ]),

    step(3, "step-webauth", "Optional: Add a WebAuth Wallet (XPR Network & Metal X)", [
      p("You can skip this step if Xaman is all you need. Add a WebAuth wallet if you also want to use XPR Network and Metal X to lend, borrow, or trade tokens. XPR Network has zero gas fees, meaning it does not charge its own fees for transactions, and your account has an easy-to-read name such as ", strong("@name"), "."),
      el("ol", { class: "steps" }, [
        el("li", {}, "Create a free wallet in WebAuth and choose your account name. Write down this wallet's recovery phrase and keep it safe, offline."),
        el("li", {}, "To add funds, withdraw XRP, USDC, or XPR from Metal Pay to your WebAuth account. Follow the receiving instructions in WebAuth and check that you select the matching network. If WebAuth or Metal X gives you a deposit address and a memo (a note that identifies your account), include both."),
        el("li", {}, ["Open ", el("a", { href: "./wallet.html?chain=xpr" }, "West Star Wallet in XPR Network mode"), " and connect WebAuth to see your account."]),
      ]),
      el("p", { class: "hint" }, "Metal X may require identity verification before you can use some features. Lending and borrowing carry risks, including losing funds you put up as collateral."),
      actions(
        externalButton("https://webauth.com", "Create a WebAuth Wallet"),
        externalButton("https://app.metalx.com", "Open Metal X", false),
        internalButton("./wallet.html?chain=xpr", "View XPR Network Wallet", false),
      ),
    ]),

    step(4, "step-explore", "Connect & Explore West Star", [
      p("When your XRP has arrived, come back to West Star Launch. Open Wallet to see your balance, or open Swap to exchange one token for another. You connect and approve transactions in your own wallet."),
      p("If the toggle at the top of the page says ", strong("Testnet"), ", switch it to ", strong("Mainnet"), " to see the XRP you bought. Testnet is only for practice with test funds."),
      el("div", { class: "start-destinations" }, [
        el("div", { class: "start-destination" }, [
          internalButton("./wallet.html", "Open West Star Wallet"),
          p("Connect Xaman or WebAuth to view your accounts."),
        ]),
        el("div", { class: "start-destination" }, [
          internalButton("./swap.html", "Open West Star Swap", false),
          p("Exchange XRP and other tokens using your own wallet."),
        ]),
        el("div", { class: "start-destination" }, [
          internalButton("./verify.html", "Pass Through the Gates of Lera", false),
          p("For token creators or businesses who want a verified badge."),
        ]),
      ]),
      el("div", { class: "start-safety" }, [
        el("h3", {}, "A few things to remember"),
        p(strong("Never share your secret keys or seed phrases (recovery phrases) with anyone"), ", including West Star Launch. West Star will never ask you for them."),
        p("Before swapping, always check for verified badges on the token:"),
        el("ul", { class: "plain start-badges" }, [
          el("li", {}, [badge("gold", "Platform Verified"), el("span", {}, "Gold: a token issued by West Star Launch. On Swap, this badge reads “West Star Platform”.")]),
          el("li", {}, [badge("blue", "Official Stablecoin ✓"), el("span", {}, "Blue: an official stablecoin from its verified issuer.")]),
          el("li", {}, [el("span", { class: "start-badge-pair" }, [badge("green", "Creator KYC Verified"), " / ", badge("green", "KYB Verified")]), el("span", {}, "Green: the token creator or the business has passed verification.")]),
        ]),
        el("p", { class: "hint" }, "A verified badge does not remove the risk of losing money. Crypto prices can go up or down."),
      ]),
    ]),
  ]),
)
