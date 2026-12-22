import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'

export function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : (error as { message?: string })?.message
  if (!message) return 'Something went wrong. Please try again.'
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return 'We could not reach the server. Please check your internet connection and try again.'
  }
  if (/jwt expired/i.test(message)) return 'Your session has expired. Please sign in again.'
  if (/permission denied|row-level security/i.test(message)) return 'You do not have permission to do that.'
  if (/duplicate key/i.test(message)) return 'That already exists.'
  if (/violates foreign key constraint/i.test(message)) return 'This is still in use elsewhere, so it cannot be removed.'
  return message
}

type Result<T> = { data: T | null; error: { message: string } | null }

/** Unwraps a Supabase response, throwing a readable Error on failure. */
export async function unwrap<T>(request: PromiseLike<Result<T>>): Promise<T> {
  const { data, error } = await request
  if (error) throw new Error(friendlyError(error))
  return data as T
}

export function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  return unwrap<T>(supabase.rpc(name, args) as unknown as PromiseLike<Result<T>>)
}

export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null)
      throw new Error(payload?.error ?? 'The request failed. Please try again.')
    }
    throw new Error(friendlyError(error))
  }
  return data as T
}
