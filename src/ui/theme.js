import { siteConfig } from "../../site.config.js"

const map = {
  background: "--bg",
  backgroundElevated: "--bg-elev",
  surface: "--surface",
  ink: "--ink",
  muted: "--muted",
  gold: "--gold",
  goldBright: "--gold-bright",
  amber: "--amber",
  line: "--line",
  danger: "--danger",
  success: "--success",
  warning: "--warning",
}

export function applyTheme(config = siteConfig) {
  const root = document.documentElement
  for (const [key, variable] of Object.entries(map)) {
    if (config.colors?.[key]) root.style.setProperty(variable, config.colors[key])
  }
  const theme = document.querySelector('meta[name="theme-color"]')
  if (theme && config.colors?.background) theme.setAttribute("content", config.colors.background)
}
