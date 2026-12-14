import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type ButtonVariant = 'primary' | 'petrol' | 'secondary' | 'outline' | 'ghost' | 'danger'
type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#259688] text-white hover:bg-[#1E7569] focus-visible:ring-[#259688] shadow-[0_6px_18px_-8px_rgba(30,117,105,0.5)]',
  petrol:
    'bg-[#112A34] text-white hover:bg-[#183845] focus-visible:ring-[#112A34] shadow-[0_6px_18px_-8px_rgba(17,42,52,0.45)]',
  secondary:
    'bg-[#EBF3F1] text-[#1E7569] hover:bg-[#D5E0DE]/70 focus-visible:ring-[#259688]',
  outline:
    'border border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]/60 focus-visible:ring-[#259688]',
  ghost:
    'bg-transparent text-[#6C7A78] hover:bg-[#EBF3F1] hover:text-[#112A34] focus-visible:ring-[#D5E0DE]',
  danger:
    'bg-[#C04848] text-white hover:bg-[#A63A3A] focus-visible:ring-[#C04848] shadow-xs',
}

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-3.5 text-xs rounded-full',
  md: 'h-10 px-5 text-sm rounded-full',
  lg: 'h-11 px-6 text-sm rounded-full',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-all cursor-pointer',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#EBF3F1]',
          'disabled:pointer-events-none disabled:opacity-50',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      />
    )
  },
)

Button.displayName = 'Button'
