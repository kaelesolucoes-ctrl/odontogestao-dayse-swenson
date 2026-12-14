import { Check } from 'lucide-react'
import { cn } from '@/lib/cn'

export type ChecklistStepStatus = 'done' | 'in_progress' | 'up_next'

export interface VerticalChecklistItem {
  id: string
  title: string
  subtitle?: string
  status: ChecklistStepStatus
  statusLabel?: string
  onClick?: () => void
}

interface VerticalChecklistProps {
  items: VerticalChecklistItem[]
  className?: string
}

const defaultStatusLabels: Record<ChecklistStepStatus, string> = {
  done: 'Concluído',
  in_progress: 'Em andamento',
  up_next: 'A seguir',
}

/**
 * Checklist vertical de fluxo clínico com ícones preenchidos (#259688) para etapas
 * concluídas, anel vazado com ponto para em andamento e cinza (#D5E0DE) para próximas.
 */
export function VerticalChecklist({ items, className }: VerticalChecklistProps) {
  return (
    <ul className={cn('space-y-0', className)}>
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1
        const label = item.statusLabel ?? defaultStatusLabels[item.status]
        const interactive = Boolean(item.onClick)

        const content = (
          <div className="flex items-start justify-between gap-3 py-2.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative flex flex-col items-center">
                {item.status === 'done' && (
                  <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#259688] text-white shadow-xs">
                    <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                  </span>
                )}
                {item.status === 'in_progress' && (
                  <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#259688] bg-white">
                    <span className="h-2 w-2 rounded-full bg-[#259688]" />
                  </span>
                )}
                {item.status === 'up_next' && (
                  <span className="relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-[#D5E0DE] bg-white" />
                )}

                {!isLast && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-1 w-0.5 flex-1 min-h-[20px]',
                      item.status === 'done' ? 'bg-[#259688]/40' : 'bg-[#D5E0DE]',
                    )}
                  />
                )}
              </div>

              <div className="min-w-0 pt-0.5">
                <p
                  className={cn(
                    'text-sm leading-snug',
                    item.status === 'up_next'
                      ? 'font-medium text-[#6C7A78]'
                      : 'font-bold text-[#112A34]',
                  )}
                >
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="mt-0.5 text-xs text-[#6C7A78]">{item.subtitle}</p>
                )}
              </div>
            </div>

            <span
              className={cn(
                'shrink-0 pt-0.5 text-xs font-medium',
                item.status === 'done' && 'text-[#259688]',
                item.status === 'in_progress' && 'text-[#1E7569]',
                item.status === 'up_next' && 'text-[#6C7A78]',
              )}
            >
              {label}
            </span>
          </div>
        )

        return (
          <li key={item.id}>
            {interactive ? (
              <button
                type="button"
                onClick={item.onClick}
                className="w-full rounded-xl px-2 text-left transition-colors hover:bg-[#EBF3F1]/70 cursor-pointer"
              >
                {content}
              </button>
            ) : (
              <div className="px-2">{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
