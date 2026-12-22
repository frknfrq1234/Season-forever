import { Check } from 'lucide-react'
import { cx } from '../ui'

export function StatusTimeline({ steps, current }: { steps: { key: string; label: string; time?: string }[]; current: string }) {
  const index = steps.findIndex((s) => s.key === current)
  return (
    <ol className="space-y-0">
      {steps.map((step, i) => {
        const done = i < index || (i === index && i === steps.length - 1)
        const active = i === index && !done
        return (
          <li key={step.key} className="relative flex gap-4 pb-6 last:pb-0" aria-current={i === index ? 'step' : undefined}>
            {i < steps.length - 1 && <span className={cx('absolute top-8 bottom-0 left-4 w-0.5 -translate-x-1/2', i < index ? 'bg-forest-700' : 'bg-cream-300')} />}
            <span
              className={cx(
                'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold',
                done && 'border-forest-700 bg-forest-700 text-cream-50',
                active && 'pulse-ring border-gold-500 bg-gold-400 text-forest-950',
                !done && !active && 'border-cream-300 bg-cream-50 text-ink-400',
              )}
            >
              {done ? <Check className="size-4" /> : i + 1}
            </span>
            <span className="pt-1">
              <span className={cx('block font-semibold', i <= index ? 'text-forest-900' : 'text-ink-400')}>{step.label}</span>
              {step.time && <span className="text-xs text-ink-500">{step.time}</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
