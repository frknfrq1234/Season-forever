// Local development backend: the real migrations, sample data and Edge Functions on a
// Supabase-compatible emulator. Nothing here touches your hosted project.
import { accounts, startBackend } from './helpers/backend.mjs'

const t = await startBackend({ port: Number(process.env.PORT || 54321), quiet: true })

console.log(`Local backend running on ${t.url}

Start the website against it (from the project root):

  LOCAL_BACKEND=${t.url} VITE_SUPABASE_URL=/ VITE_SUPABASE_PUBLISHABLE_KEY=${t.anonKey} npm run dev

Local test sign-ins for /admin:
${Object.values(accounts)
  .map((a) => `  ${a.role.padEnd(8)} ${a.email}  ${a.password}`)
  .join('\n')}
`)

const stop = async () => {
  await t.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
