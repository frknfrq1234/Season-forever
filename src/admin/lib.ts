// Small helpers shared by the staff screens.
import { friendlyError, unwrap } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { uuid } from '@/lib/uuid'

const NO_ACCESS = 'You do not have permission to change this, or it no longer exists.'

/** Insert (no id) or update a row, failing loudly if the database silently ignored it. */
export async function saveRow<T = { id: string }>(table: string, values: Record<string, unknown>, id?: string | number): Promise<T> {
  const query = id === undefined ? supabase.from(table).insert(values).select() : supabase.from(table).update(values).eq('id', id).select()
  const rows = await unwrap<T[]>(query)
  if (!rows?.length) throw new Error(NO_ACCESS)
  return rows[0]
}

export async function deleteRow(table: string, id: string) {
  const rows = await unwrap<unknown[]>(supabase.from(table).delete().eq('id', id).select())
  if (!rows?.length) throw new Error(NO_ACCESS)
}

const MAX_SIDE = 1600

async function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Phone photos are huge: scale them down and re-encode before uploading. */
export async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('That file could not be read. Please choose a JPG, PNG or WebP photo.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const webp = await toBlob(canvas, 'image/webp', 0.82)
  // Some browsers cannot encode WebP and silently return PNG instead.
  const blob = webp?.type === 'image/webp' ? webp : await toBlob(canvas, 'image/jpeg', 0.85)
  if (!blob) throw new Error('This browser could not process the photo.')
  return blob
}

export async function uploadImage(file: File, folder: string) {
  const blob = await shrinkImage(file)
  const extension = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg'
  const path = `${folder}/${uuid()}.${extension}`
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw new Error(friendlyError(error))
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl
}

/** CSV download that spreadsheet apps cannot interpret as formulas. */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  const cell = (value: string | number | null | undefined) => {
    let text = String(value ?? '')
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const blob = new Blob(['\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

// ── Alert sound ─────────────────────────────────────────────────────────────
// Browsers only allow audio after the user has interacted with the page.
let audio: AudioContext | null = null

export function unlockAudio() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  } catch {
    audio = null
  }
}

export function chime() {
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  for (const [i, frequency] of [880, 1174.7, 1568].entries()) {
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    const at = start + i * 0.17
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.5)
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.55)
  }
}

export function randomPassword(length = 12) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('')
}
