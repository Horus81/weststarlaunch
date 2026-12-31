// High-resolution artwork used only for full wallet card backgrounds.
// Small logo badges keep their lightweight originals.
import { cssLogoUrl } from "./wallet-logos.js"

const LOCAL_BACKGROUNDS = new Map([
  ["wstar.png", "wstar"],
  ["wstar.webp", "wstar"],
  ["rch.jpg", "rch"],
  ["slhi.jpg", "slhi"],
  ["mch.jpg", "mch"],
  ["mccoy.png", "mccoy"],
  ["xpr.png", "xpr"],
  ["xmd.png", "xmd"],
])

const REMOTE_BACKGROUNDS = new Map([
  ["4E7902ED1F.png", "xpm-remote"],
  ["C06E70C96A.png", "lht-remote"],
  ["6655550E55.png", "usdc-remote"],
  ["A737BB444B.png", "usdc-remote"],
])

export function cardArtworkName(logo) {
  if (!logo) return ""
  try {
    const href = typeof location !== "undefined" ? location.href : "https://weststarlaunch.com/"
    const url = new URL(logo, href)
    const name = url.pathname.split("/").pop()
    if (LOCAL_BACKGROUNDS.has(name) && url.href === new URL("./logos/" + name, href).href) {
      return LOCAL_BACKGROUNDS.get(name)
    }
    if (url.protocol === "https:" && ["s1.xrplmeta.org", "s2.xrplmeta.org", "s3.xrplmeta.org"].includes(url.hostname) &&
        url.pathname === "/icon/" + name) {
      return REMOTE_BACKGROUNDS.get(name) || ""
    }
  } catch {
    // Keep the original logo if its URL cannot be parsed.
  }
  return ""
}

export function cardArtworkUrl(logo, variant = "hd") {
  const name = cardArtworkName(logo)
  return name ? new URL("./logos/" + name + "-card-" + variant + ".webp", location.href).toString() : logo
}

export function cardBackgroundCss(logo) {
  if (!cardArtworkName(logo)) return cssLogoUrl(logo)
  const hd = cardArtworkUrl(logo, "hd")
  const md = cardArtworkUrl(logo, "md")
  const supportsSet = typeof CSS !== "undefined" && CSS.supports("background-image", 'image-set(url("a.webp") 1x)')
  const mobile = supportsSet ? 'image-set(url("' + md + '") 2x, url("' + hd + '") 3x)' : cssLogoUrl(md)
  return cssLogoUrl(hd) + "; --token-logo-md: " + mobile
}
