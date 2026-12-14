import type { ReactNode } from 'react'
import { AlertCircle, AlertTriangle, Check, Info, X } from 'lucide-react'
import { cn } from '@/lib/cn'

type NoticeTone = 'success' | 'info' | 'warning' | 'danger'

interface NoticeBannerProps {
  tone?: NoticeTone
  title: string
  description?: string
  action?: ReactNode
  onDismiss?: () => void
  className?: string
}

const toneClasses: Record<
  NoticeTone,
  { container: string; iconBg: string; title: string; desc: string }
> = {
  success: {
    container: 'border-[#D5E0DE] bg-[#EBF3F1]',
    iconBg: 'bg-[#259688] text-white',
    title: 'text-[#1E7569]',
    desc: 'text-[#1E7569]/90',
  },
  info: {
    container: 'border-[#D5E0DE] bg-[#EBF3F1]',
    iconBg: 'bg-[#1E7569] text-white',
    title: 'text-[#1E7569]',
    desc: 'text-[#6C7A78]',
  },
  warning: {
    container: 'border-[#F2D9AE] bg-[#FFF6E6]',
    iconBg: 'bg-[#B97719] text-white',
    title: 'text-[#6B450C]',
    desc: 'text-[#875914]',
  },
  danger: {
    container: 'border-[#F0CACA] bg-[#FDF0F0]',
    iconBg: 'bg-[#C04848] text-white',
    title: 'text-[#6B2323]',
    desc: 'text-[#8A3232]',
  },
}

export function NoticeBanner({
  tone = 'success',
  title,
  description,
  action,
  onDismiss,
  className,
}: NoticeBannerProps) {
  const styles = toneClasses[tone]
  const Icon =
    tone === 'success'
      ? Check
      : tone === 'warning'
        ? AlertTriangle
        : tone === 'danger'
          ? AlertCircle
          : Info

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-2xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
        styles.container,
        className,
      )}
    >
      <div className="flex items-start gap-3 min-w-0">
        <span
          className={cn(
            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
            styles.iconBg,
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className={cn('text-sm font-bold', styles.title)}>{title}</p>
          {description && (
            <p className={cn('mt-0.5 text-xs leading-relaxed', styles.desc)}>
              {description}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Fechar aviso"
            className="rounded-full p-1 text-[#6C7A78] hover:bg-black/5 hover:text-[#112A34] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  )
}
