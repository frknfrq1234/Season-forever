import { Eye, EyeOff, LogIn } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Link } from 'react-router'
import { Emblem, usePageMeta } from '@/components/shared'
import { Field, FormError, Spinner } from '@/components/ui'
import { useSettings } from '@/hooks/useSite'
import { friendlyError, rpc } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { unlockAudio } from './lib'

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const { settings } = useSettings()
  return (
    <div className="flex min-h-dvh items-center justify-center bg-forest-900 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center text-cream-50">
          <Emblem className="mx-auto size-14 text-gold-300" />
          <p className="mt-3 font-display text-3xl">{settings.restaurant_name}</p>
          <p className="text-xs tracking-[0.3em] text-gold-300 uppercase">Staff dashboard</p>
        </div>
        <div className="card p-6">
          <h1 className="mb-4 text-2xl">{title}</h1>
          {children}
        </div>
        <p className="mt-4 text-center text-sm">
          <Link to="/" className="text-cream-200/80 hover:text-cream-50">
            ← Back to website
          </Link>
        </p>
      </div>
    </div>
  )
}

export function Login() {
  usePageMeta('Staff sign in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    unlockAudio()
    setError('')
    setBusy(true)
    const { error: failure } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (failure) setError(/invalid login credentials/i.test(failure.message) ? 'Wrong email or password.' : friendlyError(failure))
  }

  return (
    <Shell title="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input className="field" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password">
          <span className="relative block">
            <input className="field pr-12" type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="icon-btn absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </span>
        </Field>
        <FormError message={error} />
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? <Spinner className="size-4" /> : <LogIn className="size-4" />} Sign in
        </button>
        <p className="text-center text-xs text-ink-500">Forgot your password? Ask the owner to reset it.</p>
      </form>
    </Shell>
  )
}

/** Used both for the forced first-login change and from the account menu. */
export function ChangePasswordForm({ onDone, submitLabel = 'Save new password' }: { onDone: () => void; submitLabel?: string }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (password.length < 10) return setError('Use at least 10 characters.')
    if (password !== repeat) return setError('The two passwords do not match.')
    setBusy(true)
    try {
      const { error: failure } = await supabase.auth.updateUser({ password })
      if (failure) throw failure
      await rpc('complete_password_change')
      onDone()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="New password" hint="At least 10 characters.">
        <input className="field" type="password" required autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <Field label="Repeat new password">
        <input className="field" type="password" required autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      </Field>
      <FormError message={error} />
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy && <Spinner className="size-4" />} {submitLabel}
      </button>
    </form>
  )
}

export function ForcedPasswordChange({ onDone, onSignOut }: { onDone: () => void; onSignOut: () => void }) {
  return (
    <Shell title="Choose your own password">
      <p className="mb-4 text-sm text-ink-500">You are signed in with a temporary password. Please set a new one to continue.</p>
      <ChangePasswordForm onDone={onDone} />
      <button type="button" className="btn btn-ghost btn-sm mt-3 w-full" onClick={onSignOut}>
        Sign out
      </button>
    </Shell>
  )
}

export function AccessDenied({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  return (
    <Shell title="No access">
      <p className="text-sm">
        <strong>{email}</strong> does not have access to the staff dashboard. Ask the owner to add you, or sign in with a different account.
      </p>
      <button type="button" className="btn btn-primary mt-4 w-full" onClick={onSignOut}>
        Sign out
      </button>
    </Shell>
  )
}
