// Boots a local Supabase-compatible backend with this project's migrations, seed and functions.
import { readFile, readdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { createBackend } from 'tinbase'
import { loadFunctions, serve } from 'tinbase/node'

export const root = fileURLToPath(new URL('../..', import.meta.url))

export const accounts = {
  owner: { email: 'owner@season.test', password: 'Owner-Password-1', role: 'owner', full_name: 'Test Owner' },
  manager: { email: 'manager@season.test', password: 'Manager-Password-1', role: 'manager', full_name: 'Test Manager' },
  staff: { email: 'staff@season.test', password: 'Staff-Password-1', role: 'staff', full_name: 'Test Staff' },
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer()
    probe.unref()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

export async function startBackend({ port, functionEnv = {}, quiet = true } = {}) {
  port ||= await freePort()
  const dir = `${root}supabase/migrations`
  const migrations = await Promise.all(
    (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort().map(async (name) => ({ name, sql: await readFile(`${dir}/${name}`, 'utf8') })),
  )
  const seedSql = await readFile(`${root}supabase/seed.sql`, 'utf8')
  const functions = await loadFunctions(root)
  const url = `http://127.0.0.1:${port}`
  const warn = console.warn
  if (quiet) console.warn = () => {}
  const backend = await createBackend({
    migrations,
    seedSql,
    functions,
    functionEnv: { SUPABASE_URL: url, ...functionEnv },
    authSettings: { disableSignup: true },
  })
  console.warn = warn
  // The emulator adds catch-all storage policies that hosted Supabase does not have; remove them
  // so the tests enforce exactly the policies this project ships.
  await backend.db.exec(`drop policy if exists tinbase_authenticated_all on storage.objects;
    drop policy if exists tinbase_public_read on storage.objects;`)
  const server = await serve(backend, { port, host: '127.0.0.1' })

  const client = (key = backend.anonKey) => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const service = client(backend.serviceRoleKey)

  for (const account of Object.values(accounts)) {
    const { data, error } = await service.auth.admin.createUser({ email: account.email, password: account.password, email_confirm: true })
    if (error) throw error
    const { error: insertError } = await service
      .from('admin_users')
      .insert({ user_id: data.user.id, email: account.email, full_name: account.full_name, role: account.role })
    if (insertError) throw insertError
  }

  return {
    backend,
    url,
    anonKey: backend.anonKey,
    anon: () => client(),
    service,
    async signedIn(who = 'owner') {
      const c = client()
      const { error } = await c.auth.signInWithPassword({ email: accounts[who].email, password: accounts[who].password })
      if (error) throw error
      return c
    },
    async sql(text) {
      return backend.db.exec(text)
    },
    async close() {
      await server.close().catch(() => {})
      await backend.close().catch(() => {})
    },
  }
}
