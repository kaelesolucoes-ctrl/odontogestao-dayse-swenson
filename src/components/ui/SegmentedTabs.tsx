import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/cn'

export interface SegmentedTabItem<T extends string> {
  id: T
  label: string
  icon?: LucideIcon
  count?: number
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex flex-wrap items-center gap-1 rounded-2xl border border-[#D5E0DE] bg-white p-1 shadow-[0_4px_14px_-10px_rgba(17,42,52,0.12)]',
        className,
      )}
    >
      {items.map((item) => {
        const Icon = item.icon
        const isActive = item.id === value
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-medium transition-all cursor-pointer',
              isActive
                ? 'bg-[#259688] text-white shadow-xs'
                : 'text-[#6C7A78] hover:bg-[#EBF3F1] hover:text-[#112A34]',
            )}
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" />}
            <span>{item.label}</span>
            {item.count !== undefined && item.count > 0 && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                  isActive
                    ? 'bg-white/20 text-white'
                    : 'bg-[#EBF3F1] text-[#1E7569]',
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
