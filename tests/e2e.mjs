// End-to-end check of the built website against the local backend, in a real (headless) browser.
// Run with `npm run e2e` from tests/. Screenshots land in tests/artifacts/screens/.
import { spawn } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { chromium } from 'playwright-core'
import { accounts, root, startBackend } from './helpers/backend.mjs'
import { mockRazorpay, paidResponse, testKeys } from './helpers/razorpay.mjs'

const artifacts = `${root}tests/artifacts`
const screens = `${artifacts}/screens`
const vite = `${root}node_modules/vite/bin/vite.js`
const tz = 'Asia/Kolkata'
const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())
const day = (offset) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10)

await rm(artifacts, { recursive: true, force: true })
await mkdir(screens, { recursive: true })

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })

const run = (args, env) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(out))))
  })

async function launch() {
  if (process.env.CHROMIUM_PATH) return chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
  try {
    return await chromium.launch()
  } catch {
    const { default: sparticuz } = await import('@sparticuz/chromium')
    return chromium.launch({ executablePath: await sparticuz.executablePath(), args: sparticuz.args.filter((a) => a !== '--single-process') })
  }
}

const razorpay = await mockRazorpay()
const t = await startBackend({ functionEnv: { RAZORPAY_API_BASE: razorpay.url } })
// Keep the run independent of the time of day.
await t.service.from('business_settings').update({ accept_orders_outside_hours: true, whatsapp: '9419000000', phone: '9419000000' }).eq('id', 1)

console.log('Building the site…')
const env = { ...process.env, VITE_SUPABASE_URL: '/', VITE_SUPABASE_PUBLISHABLE_KEY: t.anonKey, LOCAL_BACKEND: t.url }
await run([vite, 'build', '--outDir', `${artifacts}/dist`, '--emptyOutDir'], env)
const port = await freePort()
const preview = spawn(process.execPath, [vite, 'preview', '--outDir', `${artifacts}/dist`, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
  cwd: root,
  env,
  stdio: 'ignore',
})
const base = `http://127.0.0.1:${port}`
for (let i = 0; ; i++) {
  try {
    await fetch(base)
    break
  } catch (e) {
    if (i > 100) throw e
    await new Promise((r) => setTimeout(r, 100))
  }
}

const browser = await launch()
const problems = []
const results = []

async function newPage(viewport, label) {
  const context = await browser.newContext({ viewport, timezoneId: tz, locale: 'en-IN' })
  const page = await context.newPage()
  page.setDefaultTimeout(10_000)
  page.on('console', (m) => m.type() === 'error' && problems.push(`[${label}] console: ${m.text()}`))
  page.on('pageerror', (e) => problems.push(`[${label}] page error: ${e.message}`))
  page.on('response', (r) => r.status() >= 400 && problems.push(`[${label}] HTTP ${r.status()} ${r.request().method()} ${r.url()}`))
  return page
}

const guest = await newPage({ width: 390, height: 844 }, 'guest')
const owner = await newPage({ width: 1366, height: 850 }, 'owner')
let current = guest

async function step(name, fn) {
  const started = Date.now()
  try {
    await fn()
    results.push(`✔ ${name} (${Date.now() - started} ms)`)
  } catch (e) {
    results.push(`✖ ${name}\n    ${e.message.split('\n').slice(0, 6).join('\n    ')}`)
    await current.screenshot({ path: `${screens}/failed-${results.length}.png` }).catch(() => {})
  }
}
const shot = async (page, name) => {
  await page.waitForTimeout(700) // let entrance animations finish
  await page.screenshot({ path: `${screens}/${name}.png` })
}
const noSideScroll = async (page) => {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (extra > 0) throw new Error(`page scrolls sideways by ${extra}px: ${page.url()}`)
}

const links = {}

await step('guest orders food for takeaway', async () => {
  current = guest
  await guest.goto(`${base}/`)
  await guest.getByRole('heading', { name: /every season/i }).waitFor()
  await noSideScroll(guest)
  await guest.goto(`${base}/menu`)
  await guest.getByRole('button', { name: 'Add Rajma Chawal to cart' }).click()
  await guest.getByRole('button', { name: 'Add Butter Naan to cart' }).click()
  await guest.getByRole('button', { name: 'More Butter Naan' }).click()
  await noSideScroll(guest)
  await shot(guest, '01-menu')
  await guest.getByRole('button', { name: /view cart/i }).click()
  await shot(guest, '02-cart')
  await guest.getByRole('button', { name: 'Checkout' }).click()
  await guest.getByRole('radio', { name: /takeaway/i }).click()
  await guest.getByLabel('Name').fill('Aisha Khan')
  await guest.getByLabel('Mobile number').fill('94190 12345')
  await guest.getByText('Pay at the restaurant').click()
  await guest.getByText('₹300').first().waitFor() // 180 + 2 × 60, no tax by default
  await shot(guest, '03-checkout')
  await noSideScroll(guest)
  await guest.getByRole('button', { name: 'Place order' }).click()
  await guest.waitForURL(/\/order\//)
  await guest.getByText('Order received').first().waitFor()
  links.order = guest.url()
  await shot(guest, '04-order-status')
  await noSideScroll(guest)
})

await step('guest requests a room', async () => {
  current = guest
  await guest.goto(`${base}/rooms`)
  await noSideScroll(guest)
  await shot(guest, '05-rooms')
  await guest.goto(`${base}/rooms/hill-view-deluxe`)
  await guest.getByLabel('Check-in').fill(day(5))
  await guest.getByLabel('Check-out').fill(day(7))
  await guest.getByLabel('Your name').fill('Aisha Khan')
  await guest.getByLabel('Mobile number').fill('94190 12345')
  await shot(guest, '06-room')
  await noSideScroll(guest)
  await guest.getByRole('button', { name: 'Request booking' }).click()
  await guest.waitForURL(/\/booking\//)
  await guest.getByText(/awaiting confirmation|request received/i).first().waitFor()
  links.booking = guest.url()
  await shot(guest, '07-booking-status')
})

await step('guest reserves a table', async () => {
  current = guest
  await guest.goto(`${base}/reserve`)
  await guest.locator('input[type=date]').fill(day(1))
  await guest.getByRole('button', { name: /^1(:00)? PM$/ }).click()
  await guest.getByLabel('Name').fill('Aisha Khan')
  await guest.getByLabel('Mobile number').fill('94190 12345')
  await noSideScroll(guest)
  await shot(guest, '08-reserve')
  await guest.getByRole('button', { name: 'Request table' }).click()
  await guest.waitForURL(/\/reservation\//)
  links.reservation = guest.url()
  await shot(guest, '09-reservation-status')
})

await step('guest sends a message and a review', async () => {
  current = guest
  await guest.goto(`${base}/contact`)
  await guest.getByLabel('Name').fill('Vikram Sharma')
  await guest.getByLabel('Phone').fill('9906000000')
  await guest.getByLabel('Message').fill('Do you have space for a birthday dinner for 20 people next month?')
  await noSideScroll(guest)
  await guest.getByRole('button', { name: 'Send message' }).click()
  await guest.getByRole('heading', { name: 'Message sent' }).waitFor()
  await guest.goto(`${base}/reviews`)
  await guest.getByLabel('Your name').fill('Neha')
  await guest.getByRole('radio', { name: '5 stars' }).click()
  await guest.getByLabel('Your review').fill('The rajma chawal tasted like home. Lovely staff and a calm room.')
  await guest.getByRole('button', { name: 'Submit review' }).click()
  await guest.getByRole('heading', { name: 'Thank you!' }).waitFor()
  await noSideScroll(guest)
})

await step('guest finds the order again with its reference', async () => {
  current = guest
  await guest.goto(`${base}/my`)
  await shot(guest, '10-my-bookings')
  await noSideScroll(guest)
  await guest.getByLabel('Reference').fill('SF-1001')
  await guest.getByLabel('Mobile number used').fill('9419012345')
  await guest.locator('form button[type=submit]').click()
  await guest.waitForURL(/\/order\//)
})

const signIn = async (page, who) => {
  await page.goto(`${base}/admin`)
  await page.getByLabel('Email').fill(accounts[who].email)
  await page.locator('input[type=password]').fill(accounts[who].password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('heading', { level: 1 }).filter({ hasText: /good|hello/i }).waitFor()
}

await step('owner signs in and sees what is waiting', async () => {
  current = owner
  await signIn(owner, 'owner')
  await owner.getByText('Orders today').waitFor()
  await shot(owner, '11-admin-dashboard')
  await noSideScroll(owner)
})

await step('owner accepts the order and the guest page updates by itself', async () => {
  current = owner
  await guest.goto(links.order)
  await guest.getByText('Order received').first().waitFor()
  await owner.goto(`${base}/admin/orders`)
  await owner.getByRole('button', { name: 'Accept order' }).click()
  await owner.getByRole('button', { name: /accept — ready in/i }).click()
  await owner.getByText(/SF-1001 accepted/).waitFor()
  await shot(owner, '12-admin-orders')
  await noSideScroll(owner)
  await guest.getByText('Accepted by restaurant').first().waitFor({ timeout: 20_000 })
  await shot(guest, '13-order-accepted')
})

await step('owner confirms the room booking', async () => {
  current = owner
  await owner.goto(`${base}/admin/bookings`)
  await shot(owner, '14-admin-bookings')
  await noSideScroll(owner)
  await owner.getByRole('button', { name: 'Confirm', exact: true }).click()
  await owner.getByRole('button', { name: 'Confirm booking' }).click()
  await owner.getByText(/SF-R1001: confirmed/).waitFor()
  await owner.getByRole('tab', { name: 'Calendar' }).click()
  await shot(owner, '15-admin-calendar')
  await guest.goto(links.booking)
  await guest.getByText('Confirmed').first().waitFor()
  await shot(guest, '16-booking-confirmed')
})

await step('owner handles the table request, message and review', async () => {
  current = owner
  await owner.goto(`${base}/admin/reservations`)
  await owner.getByRole('button', { name: 'Confirm', exact: true }).click()
  await owner.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click()
  await owner.getByText(/SF-T1001: confirmed/).waitFor()
  await shot(owner, '17-admin-reservations')
  await owner.goto(`${base}/admin/messages`)
  await owner.getByText('birthday dinner').click()
  await owner.getByRole('dialog').getByRole('button', { name: 'Save as note' }).click()
  await owner.getByText('Note saved').waitFor()
  await shot(owner, '18-admin-message')
  await owner.getByRole('button', { name: 'Close', exact: true }).click()
  await owner.goto(`${base}/admin/reviews`)
  await owner.getByRole('button', { name: 'Publish' }).click()
  await owner.getByText('Published', { exact: true }).first().waitFor()
  await guest.goto(`${base}/reviews`)
  await guest.getByText('tasted like home').waitFor()
})

await step('owner changes the menu and the website follows', async () => {
  current = owner
  await owner.goto(`${base}/admin/menu`)
  await owner.getByRole('switch', { name: 'Rajma Chawal sold out' }).click()
  await owner.getByRole('button', { name: 'Dish', exact: true }).click()
  const dialog = owner.getByRole('dialog')
  await dialog.getByLabel('Name').fill('Masala Chai')
  await dialog.getByLabel('Price').fill('40')
  await dialog.getByRole('button', { name: 'Save dish' }).click()
  await owner.getByText('Dish added').waitFor()
  await shot(owner, '19-admin-menu')
  await noSideScroll(owner)
  await guest.goto(`${base}/menu`)
  await guest.getByRole('heading', { name: 'Masala Chai' }).waitFor()
  await guest.locator('article', { hasText: 'Rajma Chawal' }).getByText('Sold out', { exact: true }).waitFor()
})

await step('owner turns on online payment and a guest pays online', async () => {
  current = owner
  await owner.goto(`${base}/admin/settings?tab=payments`)
  await owner.getByLabel('Key ID').fill(testKeys.keyId)
  await owner.getByLabel(/^Key Secret/).fill(testKeys.keySecret)
  await owner.getByLabel(/^Webhook secret/).fill(testKeys.webhookSecret)
  await owner.getByRole('switch', { name: /Online payments/ }).click()
  await owner.getByRole('button', { name: 'Save payment settings' }).click()
  await owner.getByText('Payment settings saved').waitFor()

  // The real checkout window cannot load here: a stand-in "pays" and returns a signed response.
  current = guest
  await guest.context().route('https://checkout.razorpay.com/v1/checkout.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.Razorpay = class {
        constructor(options) { this.options = options }
        on() {}
        open() { window.__pay(this.options.order_id).then(this.options.handler) }
      }`,
    }),
  )
  await guest.exposeFunction('__pay', (orderId) => paidResponse(orderId))
  await guest.goto(`${base}/menu`)
  await guest.getByRole('button', { name: 'Add Paneer Tikka to cart' }).click()
  await guest.getByRole('button', { name: /view cart/i }).click()
  await guest.getByRole('button', { name: 'Checkout' }).click()
  await guest.getByRole('radio', { name: /takeaway/i }).click()
  await guest.getByText('Pay online (UPI, cards, netbanking)').click()
  await guest.getByRole('button', { name: 'Place order & pay' }).click()
  await guest.getByText('Payment received — your order is with the restaurant.').waitFor()
  await guest.waitForURL(/\/order\//)
  await guest.getByText('Paid', { exact: true }).waitFor()
  await shot(guest, '23-paid-order')
})

await step('every other admin page opens', async () => {
  current = owner
  for (const [path, name] of [
    ['rooms', 'rooms'],
    ['offers', 'offers'],
    ['gallery', 'gallery'],
    ['customers', 'customers'],
    ['reports', 'reports'],
    ['settings', 'settings'],
    ['settings?tab=hours', 'settings-hours'],
    ['settings?tab=payments', 'settings-payments'],
    ['team', 'team'],
  ]) {
    await owner.goto(`${base}/admin/${path}`)
    await owner.getByRole('heading', { level: 1 }).first().waitFor()
    await owner.waitForLoadState('networkidle')
    await shot(owner, `20-admin-${name}`)
    await noSideScroll(owner)
  }
})

await step('staff see only their pages, also on a phone', async () => {
  const staff = await newPage({ width: 390, height: 844 }, 'staff')
  current = staff
  await signIn(staff, 'staff')
  await shot(staff, '21-staff-phone-home')
  await noSideScroll(staff)
  await staff.goto(`${base}/admin/team`)
  await staff.getByText('Not available for your role').waitFor()
  await staff.goto(`${base}/admin/orders`)
  await staff.getByRole('heading', { name: 'Food orders' }).waitFor()
  await shot(staff, '22-staff-phone-orders')
  await noSideScroll(staff)
})

await browser.close()
preview.kill()
await t.close()
razorpay.close()

console.log(`\n${results.join('\n')}`)
const unique = [...new Set(problems)]
if (unique.length) console.log(`\nBrowser problems:\n  ${unique.slice(0, 20).join('\n  ')}`)
const failed = results.some((r) => r.startsWith('✖')) || unique.length > 0
console.log(failed ? '\nFAILED' : '\nAll end-to-end checks passed.')
process.exit(failed ? 1 : 0)
