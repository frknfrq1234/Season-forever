// Small device-local stores: the shopping cart, the cart drawer, and "my orders & bookings".
// The database stays the source of truth — these only remember things on the visitor's own device.
import { useSyncExternalStore } from 'react'

function createStore<T>(key: string | null, initial: T) {
  const read = (): T => {
    if (!key) return initial
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  }
  let value = read()
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((l) => l())
  if (key && typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === key) {
        value = read()
        emit()
      }
    })
  }
  return {
    get: () => value,
    set(next: T | ((current: T) => T)) {
      value = typeof next === 'function' ? (next as (c: T) => T)(value) : next
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify(value))
        } catch {
          // private browsing: the cart simply won't survive a reload
        }
      }
      emit()
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    use() {
      return useSyncExternalStore(this.subscribe, this.get, this.get)
    },
  }
}

export type CartItem = { id: string; quantity: number; instructions: string }

const cartStore = createStore<CartItem[]>('sf.cart.v1', [])
export const useCartItems = () => cartStore.use()

export const cart = {
  add(id: string, quantity = 1, instructions = '') {
    cartStore.set((items) => {
      const found = items.find((i) => i.id === id)
      if (found) {
        return items.map((i) => (i.id === id ? { ...i, quantity: Math.min(50, i.quantity + quantity), instructions: instructions || i.instructions } : i))
      }
      return [...items, { id, quantity: Math.min(50, quantity), instructions }]
    })
  },
  setQuantity(id: string, quantity: number) {
    cartStore.set((items) =>
      quantity <= 0 ? items.filter((i) => i.id !== id) : items.map((i) => (i.id === id ? { ...i, quantity: Math.min(50, quantity) } : i)),
    )
  },
  setInstructions(id: string, instructions: string) {
    cartStore.set((items) => items.map((i) => (i.id === id ? { ...i, instructions: instructions.slice(0, 200) } : i)))
  },
  remove(id: string) {
    cartStore.set((items) => items.filter((i) => i.id !== id))
  },
  clear() {
    cartStore.set([])
  },
}

const drawerStore = createStore<boolean>(null, false)
export const useCartOpen = () => drawerStore.use()
export const openCart = () => drawerStore.set(true)
export const closeCart = () => drawerStore.set(false)

export type HistoryEntry = { kind: 'order' | 'booking' | 'reservation'; token: string; at: string }
const historyStore = createStore<HistoryEntry[]>('sf.history.v1', [])
export const useHistoryEntries = () => historyStore.use()
export const rememberReference = (kind: HistoryEntry['kind'], token: string) =>
  historyStore.set((list) => [{ kind, token, at: new Date().toISOString() }, ...list.filter((e) => e.token !== token)].slice(0, 40))

export type GuestDetails = { name: string; phone: string; email: string; address: string; landmark: string }
const guestStore = createStore<GuestDetails>('sf.guest.v1', { name: '', phone: '', email: '', address: '', landmark: '' })
export const guestDetails = () => guestStore.get()
export const rememberGuest = (details: Partial<GuestDetails>) => guestStore.set((g) => ({ ...g, ...details }))
