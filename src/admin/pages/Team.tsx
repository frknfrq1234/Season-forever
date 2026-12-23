import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog, ErrorState, Field, FormError, Modal, PageLoader, Spinner, Switch } from '@/components/ui'
import { friendlyError, invokeFunction, unwrap } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { AdminUser, StaffRole } from '@/lib/types'
import { sitePath } from '@/lib/preview'
import { useAuth } from '../auth'
import { Chip, PageTitle } from '../components'
import { randomPassword } from '../lib'

const ROLE_HELP: Record<StaffRole, string> = {
  owner: 'Everything, including payments and the team.',
  manager: 'Menu, rooms, offers, gallery, reviews, settings and reports.',
  staff: 'Orders, bookings, reservations, messages and sold-out switches.',
}

export default function Team() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<AdminUser | null>(null)
  const [resetting, setResetting] = useState<AdminUser | null>(null)
  const [removing, setRemoving] = useState<AdminUser | null>(null)
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null)
  const team = useQuery({
    queryKey: ['admin', 'admin_users'],
    queryFn: () => unwrap<AdminUser[]>(supabase.from('admin_users').select('*').order('created_at')),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['admin', 'admin_users'] })

  return (
    <>
      <PageTitle title="Team" subtitle="Give each person their own sign-in.">
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add person
        </button>
      </PageTitle>
      {team.error ? (
        <ErrorState error={team.error} retry={() => void team.refetch()} />
      ) : !team.data ? (
        <PageLoader />
      ) : (
        <ul className="card divide-y divide-cream-300">
          {team.data.map((member) => (
            <li key={member.user_id} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-48 flex-1">
                <p className="font-semibold text-forest-900">
                  {member.full_name || member.email} {member.user_id === profile?.user_id && <span className="text-xs text-ink-500">(you)</span>}
                </p>
                <p className="text-sm break-all text-ink-500">{member.email}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Chip tone={member.role === 'owner' ? 'amber' : member.role === 'manager' ? 'blue' : 'grey'}>{member.role}</Chip>
                  {!member.is_active && <Chip tone="red">Access off</Chip>}
                  {member.must_change_password && <Chip>Temporary password</Chip>}
                </div>
              </div>
              <div className="flex gap-1">
                <button type="button" className="icon-btn" onClick={() => setEditing(member)} aria-label={`Edit ${member.email}`} title="Edit">
                  <Pencil className="size-4" />
                </button>
                <button type="button" className="icon-btn" onClick={() => setResetting(member)} aria-label={`Reset password for ${member.email}`} title="Reset password">
                  <KeyRound className="size-4" />
                </button>
                {member.user_id !== profile?.user_id && (
                  <button type="button" className="icon-btn text-nonveg" onClick={() => setRemoving(member)} aria-label={`Remove ${member.email}`} title="Remove">
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4 space-y-1 text-xs text-ink-500">
        {(Object.keys(ROLE_HELP) as StaffRole[]).map((r) => (
          <p key={r}>
            <strong className="capitalize">{r}:</strong> {ROLE_HELP[r]}
          </p>
        ))}
      </div>

      {adding && (
        <AddModal
          onClose={() => setAdding(false)}
          onDone={async (created) => {
            setAdding(false)
            setCredentials(created)
            await refresh()
          }}
        />
      )}
      {editing && (
        <EditModal
          member={editing}
          self={editing.user_id === profile?.user_id}
          onClose={() => setEditing(null)}
          onDone={async () => {
            setEditing(null)
            await refresh()
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(resetting)}
        onClose={() => setResetting(null)}
        title="Reset password?"
        message={`A new temporary password will be created for ${resetting?.email}.`}
        confirmLabel="Reset password"
        onConfirm={async () => {
          const password = randomPassword()
          await invokeFunction('admin-users', { action: 'reset_password', user_id: resetting!.user_id, password })
          setCredentials({ email: resetting!.email, password })
          await refresh()
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title="Remove this person?"
        message={`${removing?.email} will no longer be able to sign in.`}
        confirmLabel="Remove"
        danger
        onConfirm={async () => {
          await invokeFunction('admin-users', { action: 'remove', user_id: removing!.user_id })
          await refresh()
          toast.success('Removed')
        }}
      />
      <Modal open={Boolean(credentials)} onClose={() => setCredentials(null)} title="Share these sign-in details" size="sm">
        {credentials && (
          <div className="space-y-3 text-sm">
            <p>Send these to the person privately. They will be asked to choose their own password. This is shown only once.</p>
            <dl className="rounded-xl bg-cream-200/60 p-3 font-mono text-sm">
              <dt className="text-xs text-ink-500">Email</dt>
              <dd className="break-all">{credentials.email}</dd>
              <dt className="mt-2 text-xs text-ink-500">Temporary password</dt>
              <dd className="text-lg">{credentials.password}</dd>
            </dl>
            <button
              type="button"
              className="btn btn-primary w-full"
              onClick={() =>
                void navigator.clipboard
                  .writeText(`${window.location.origin}${sitePath('/admin')}\nEmail: ${credentials.email}\nTemporary password: ${credentials.password}`)
                  .then(() => toast.success('Copied'))
              }
            >
              <Copy className="size-4" /> Copy
            </button>
          </div>
        )}
      </Modal>
    </>
  )
}

function AddModal({ onClose, onDone }: { onClose: () => void; onDone: (c: { email: string; password: string }) => Promise<void> }) {
  const [f, setF] = useState({ full_name: '', email: '', role: 'staff' as StaffRole, password: randomPassword() })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await invokeFunction('admin-users', { action: 'create', ...f })
      await onDone({ email: f.email.trim().toLowerCase(), password: f.password })
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Add a team member"
      footer={
        <button type="submit" form="add-member" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Create sign-in
        </button>
      }
    >
      <form id="add-member" onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input className="field" required maxLength={80} value={f.full_name} onChange={(e) => setF((v) => ({ ...v, full_name: e.target.value }))} />
        </Field>
        <Field label="Email">
          <input className="field" type="email" required value={f.email} onChange={(e) => setF((v) => ({ ...v, email: e.target.value }))} />
        </Field>
        <Field label="Role" hint={ROLE_HELP[f.role]}>
          <select className="field" value={f.role} onChange={(e) => setF((v) => ({ ...v, role: e.target.value as StaffRole }))}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
            <option value="owner">Owner</option>
          </select>
        </Field>
        <Field label="Temporary password" hint="At least 10 characters. They must change it at first sign-in.">
          <input className="field font-mono" required minLength={10} value={f.password} onChange={(e) => setF((v) => ({ ...v, password: e.target.value }))} />
        </Field>
        <FormError message={error} />
      </form>
    </Modal>
  )
}

function EditModal({ member, self, onClose, onDone }: { member: AdminUser; self: boolean; onClose: () => void; onDone: () => Promise<void> }) {
  const [f, setF] = useState({ full_name: member.full_name, role: member.role, is_active: member.is_active })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await invokeFunction('admin-users', { action: 'update', user_id: member.user_id, ...f })
      toast.success('Saved')
      await onDone()
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Edit team member"
      footer={
        <button type="submit" form="edit-member" className="btn btn-primary" disabled={busy}>
          {busy && <Spinner className="size-4" />} Save
        </button>
      }
    >
      <form id="edit-member" onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input className="field" maxLength={80} value={f.full_name} onChange={(e) => setF((v) => ({ ...v, full_name: e.target.value }))} />
        </Field>
        <Field label="Role" hint={self ? 'You cannot change your own role.' : ROLE_HELP[f.role]}>
          <select className="field" disabled={self} value={f.role} onChange={(e) => setF((v) => ({ ...v, role: e.target.value as StaffRole }))}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
            <option value="owner">Owner</option>
          </select>
        </Field>
        <label className="flex items-center justify-between gap-3 text-sm font-semibold">
          Can sign in
          <Switch checked={f.is_active} disabled={self} label="Can sign in" onChange={(v) => setF((x) => ({ ...x, is_active: v }))} />
        </label>
        <FormError message={error} />
      </form>
    </Modal>
  )
}
