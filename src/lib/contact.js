import { siteConfig } from "../../site.config.js"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function contactLinks(config = siteConfig) {
  const email = String(config.contact?.email || "").trim()
  const phone = normalizePhone(config.contactPhone)
  return {
    email: EMAIL.test(email) ? email : "",
    phone: phone?.display || "",
    tel: phone?.tel || "",
    sms: phone?.sms || "",
  }
}

function normalizePhone(value) {
  const display = String(value || "").trim()
  if (!display) return null
  const digits = display.replace(/\D/g, "")
  if (digits.length < 7 || digits.length > 15) return null
  if (!/^\+?[\d\s().-]+$/.test(display)) return null
  const dial = `${display.startsWith("+") ? "+" : ""}${digits}`
  return { display: nationalDisplay(digits, display), tel: `tel:${dial}`, sms: `sms:${dial}` }
}

function nationalDisplay(digits, fallback) {
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits.length === 10 ? digits : ""
  if (!local) return fallback
  return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`
}
