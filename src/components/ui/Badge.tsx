import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type BadgeVariant = 'default' | 'teal' | 'sage' | 'petrol' | 'amber' | 'rose' | 'slate'

const badgeVariants: Record<BadgeVariant, string> = {
  default: 'bg-[#EBF3F1]/70 text-[#6C7A78] border-[#D5E0DE]',
  teal: 'bg-[#EBF3F1] text-[#1E7569] border-[#D5E0DE]',
  sage: 'bg-[#EBF3F1] text-[#1E7569] border-[#D5E0DE]',
  petrol: 'bg-[#112A34] text-white border-[#112A34]',
  amber: 'bg-[#FFF6E6] text-[#946016] border-[#F2D9AE]',
  rose: 'bg-[#FDF0F0] text-[#A23B3B] border-[#F0CACA]',
  slate: 'bg-[#EBF3F1]/60 text-[#6C7A78] border-[#D5E0DE]',
}

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  )
}
