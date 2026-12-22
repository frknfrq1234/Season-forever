import type { Session } from '@supabase/supabase-js'
import { useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { AdminUser } from '@/lib/types'

type Auth = {
  loading: boolean
  session: Session | null
  /** null when signed out, or when the account has no staff access */
  profile: AdminUser | null
  denied: boolean
  error: string
  reload: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [profile, setProfile] = useState<{ userId: string; row: AdminUser | null } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  const reload = useCallback(async () => {
    if (!userId) return setProfile(null)
    setError('')
    const { data, error: failure } = await supabase.from('admin_users').select('*').eq('user_id', userId).maybeSingle()
    if (failure) return setError(failure.message)
    setProfile({ userId, row: data as AdminUser | null })
  }, [userId])

  useEffect(() => {
    void reload()
  }, [reload])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' })
    queryClient.removeQueries({ queryKey: ['admin'] })
    setProfile(null)
  }, [queryClient])

  const current = profile && profile.userId === userId ? profile.row : null
  const value: Auth = {
    loading: session === undefined || Boolean(userId && profile?.userId !== userId && !error),
    session: session ?? null,
    profile: current?.is_active ? current : null,
    denied: Boolean(userId && profile?.userId === userId && !current?.is_active),
    error,
    reload,
    signOut,
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside AuthProvider')
  return auth
}

export function useRole() {
  const { profile } = useAuth()
  const role = profile?.role ?? 'staff'
  return { role, isOwner: role === 'owner', canManage: role === 'owner' || role === 'manager' }
}
