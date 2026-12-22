import { ShoppingBag, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useMenu, useSettings } from '@/hooks/useSite'
import { money } from '@/lib/format'
import { cart, closeCart, useCartItems, useCartOpen } from '@/lib/store'
import { Drawer, EmptyState, QuantityStepper, Spinner } from '../ui'
import { SmartImage, VegMark } from '../shared'

export function CartDrawer() {
  const open = useCartOpen()
  const items = useCartItems()
  const { data: menu, isLoading } = useMenu()
  const { settings } = useSettings()
  const navigate = useNavigate()
  const [noteFor, setNoteFor] = useState<string | null>(null)

  const lines = items.map((line) => ({ line, item: menu?.items.find((m) => m.id === line.id) }))
  const subtotal = lines.reduce((sum, { line, item }) => sum + (item && !item.is_sold_out ? Number(item.final_price) * line.quantity : 0), 0)
  const fmt = (n: number) => money(n, settings.currency_code, settings.locale)

  return (
    <Drawer
      open={open}
      onClose={closeCart}
      title="Your order"
      footer={
        items.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-ink-500">Subtotal (before taxes & delivery)</span>
              <span className="text-lg font-bold text-forest-900">{fmt(subtotal)}</span>
            </div>
            <button
              type="button"
              className="btn btn-gold btn-lg w-full"
              onClick={() => {
                closeCart()
                navigate('/checkout')
              }}
            >
              Checkout
            </button>
          </div>
        )
      }
    >
      {items.length === 0 ? (
        <EmptyState icon={<ShoppingBag className="size-8" />} title="Your cart is empty">
          <button
            type="button"
            className="btn btn-primary mt-2"
            onClick={() => {
              closeCart()
              navigate('/menu')
            }}
          >
            Browse the menu
          </button>
        </EmptyState>
      ) : isLoading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <ul className="divide-y divide-cream-300">
          {lines.map(({ line, item }) => (
            <li key={line.id} className="py-4">
              {!item || item.is_sold_out ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm text-nonveg">{item ? `${item.name} is sold out.` : 'This dish is no longer available.'}</p>
                  <button type="button" className="icon-btn" onClick={() => cart.remove(line.id)} aria-label="Remove">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ) : (
                <div className="flex gap-3">
                  <SmartImage src={item.image_url} alt="" className="size-16 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="flex items-start gap-1.5 text-sm font-semibold text-forest-900">
                        <VegMark veg={item.is_veg} className="mt-0.5" />
                        {item.name}
                      </p>
                      <p className="text-sm font-bold whitespace-nowrap text-forest-900">{fmt(Number(item.final_price) * line.quantity)}</p>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <QuantityStepper small value={line.quantity} onChange={(q) => cart.setQuantity(line.id, q)} label={item.name} />
                      <button
                        type="button"
                        className="cursor-pointer text-xs font-semibold text-gold-700 underline-offset-2 hover:underline"
                        onClick={() => setNoteFor(noteFor === line.id ? null : line.id)}
                      >
                        {line.instructions ? 'Edit note' : 'Add note'}
                      </button>
                    </div>
                    {noteFor === line.id ? (
                      <input
                        className="field mt-2 py-1.5"
                        placeholder="e.g. less spicy, no onion"
                        maxLength={200}
                        autoFocus
                        defaultValue={line.instructions}
                        onBlur={(e) => cart.setInstructions(line.id, e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.blur(), setNoteFor(null))}
                        aria-label={`Note for ${item.name}`}
                      />
                    ) : (
                      line.instructions && <p className="mt-1 text-xs text-ink-500 italic">“{line.instructions}”</p>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  )
}
