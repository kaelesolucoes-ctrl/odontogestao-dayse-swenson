import { cn } from '@/lib/cn'

interface ProgressRingProps {
  value: number
  size?: number
  strokeWidth?: number
  subtitle?: string
  className?: string
}

/**
 * Indicador circular de progresso no estilo HealthTech (Verde Esmeralda + Trilha #D5E0DE).
 */
export function ProgressRing({
  value,
  size = 132,
  strokeWidth = 8,
  subtitle = 'CONCLUÍDO',
  className,
}: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (clamped / 100) * circumference

  return (
    <div
      className={cn('relative inline-flex items-center justify-center', className)}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#D5E0DE"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#259688"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500 ease-out"
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <div className="flex items-baseline gap-0.5">
          <span className="text-3xl font-bold tracking-tight tabular-nums text-[#1E7569]">
            {clamped}
          </span>
          <span className="text-sm font-bold text-[#1E7569]">%</span>
        </div>
        {subtitle && (
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[#6C7A78]">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  )
}
