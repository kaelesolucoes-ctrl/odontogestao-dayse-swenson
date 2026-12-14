import { cn } from '@/lib/cn'

interface ProgressBarProps {
  value: number
  label?: string
  showPercentage?: boolean
  className?: string
}

export function ProgressBar({
  value,
  label,
  showPercentage = true,
  className,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))

  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <p className="text-xs font-medium text-[#6C7A78]">{label}</p>
      )}
      <div className="flex items-center gap-3">
        <div
          role="progressbar"
          aria-valuenow={clamped}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#D5E0DE]"
        >
          <div
            className="h-full rounded-full bg-[#259688] transition-all duration-300"
            style={{ width: `${clamped}%` }}
          />
        </div>
        {showPercentage && (
          <span className="w-10 text-right text-xs font-bold tabular-nums text-[#112A34]">
            {clamped}%
          </span>
        )}
      </div>
    </div>
  )
}
