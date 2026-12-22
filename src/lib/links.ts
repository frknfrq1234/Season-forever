/** Turns a local or international phone number into digits suitable for wa.me / tel: links. */
export function phoneDigits(number: string, countryCode = '91') {
  let digits = number.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  if (digits.length === 10 && !number.trim().startsWith('+')) digits = countryCode + digits
  return digits
}

/** Display form of a stored number, e.g. 919906000000 becomes +91 99060 00000. */
export function formatPhone(number: string) {
  const digits = number.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`
  if (digits.length === 10 && !number.trim().startsWith('+')) return `${digits.slice(0, 5)} ${digits.slice(5)}`
  return number
}

export function whatsappLink(number: string, text = '', countryCode = '91') {
  const base = `https://wa.me/${phoneDigits(number, countryCode)}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}

export const telLink = (number: string, countryCode = '91') => `tel:+${phoneDigits(number, countryCode)}`

/** Only allow http(s) links that staff typed into settings (never javascript: URLs). */
export function safeUrl(url: string | undefined | null) {
  if (!url) return null
  const value = url.trim()
  if (/^https?:\/\//i.test(value)) return value
  if (/^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(value)) return `https://${value}`
  return null
}
