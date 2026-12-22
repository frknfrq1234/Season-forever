import { createPortal } from 'react-dom'
import { useSettings } from '@/hooks/useSite'
import { formatDateTime, money } from '@/lib/format'
import type { OrderRow } from '@/lib/types'
import { formatPhone } from '@/lib/links'

const Rule = () => <div style={{ borderTop: '1px dashed #000', margin: '6px 0' }} />
const Line = ({ left, right, bold }: { left: string; right: string; bold?: boolean }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontWeight: bold ? 700 : 400 }}>
    <span>{left}</span>
    <span style={{ whiteSpace: 'nowrap' }}>{right}</span>
  </div>
)

/** 80 mm thermal-printer friendly receipt. Invisible on screen; printed by window.print(). */
export function Receipt({ order }: { order: OrderRow }) {
  const { settings } = useSettings()
  const fmt = (n: number) => money(n, order.currency, settings.locale)
  const items = [...order.order_items].sort((a, b) => a.position - b.position)
  return createPortal(
    <div className="print-root">
      <div style={{ textAlign: 'center' }}>
        <strong style={{ fontSize: 16 }}>{settings.restaurant_name}</strong>
        <div>{[settings.address, settings.city].filter(Boolean).join(', ')}</div>
        {settings.phone && <div>Ph: {settings.phone}</div>}
        {settings.gstin && <div>GSTIN: {settings.gstin}</div>}
      </div>
      <Rule />
      <Line left={`SF-${order.order_no}`} right={order.order_type === 'delivery' ? 'DELIVERY' : 'TAKEAWAY'} bold />
      <div>{formatDateTime(order.placed_at, settings.timezone)}</div>
      <div>
        {order.customer_name} · {formatPhone(order.customer_phone)}
      </div>
      {order.delivery_address && (
        <div>
          {order.delivery_address}
          {order.landmark ? ` (${order.landmark})` : ''}
        </div>
      )}
      <Rule />
      {items.map((item) => (
        <div key={item.id}>
          <Line left={`${item.quantity} × ${item.name}`} right={fmt(item.line_total)} />
          {item.instructions && <div style={{ paddingLeft: 12 }}>* {item.instructions}</div>}
        </div>
      ))}
      {order.special_instructions && <div style={{ marginTop: 4, fontWeight: 700 }}>Note: {order.special_instructions}</div>}
      <Rule />
      <Line left="Subtotal" right={fmt(order.subtotal)} />
      {order.discount > 0 && <Line left="Discount" right={`-${fmt(order.discount)}`} />}
      {order.tax > 0 && <Line left={settings.tax_label} right={fmt(order.tax)} />}
      {order.delivery_charge > 0 && <Line left="Delivery" right={fmt(order.delivery_charge)} />}
      <Line left="TOTAL" right={fmt(order.total)} bold />
      <Line left="Payment" right={order.payment_status === 'paid' ? 'PAID' : `COLLECT ${fmt(order.total)}`} bold />
      <Rule />
      <div style={{ textAlign: 'center' }}>Thank you! Visit again.</div>
    </div>,
    document.body,
  )
}
