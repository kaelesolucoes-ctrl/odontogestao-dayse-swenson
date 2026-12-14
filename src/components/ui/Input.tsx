import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(({ className, type = 'text', ...props }, ref) => {
  return (
    <input
      ref={ref}
      type={type}
      className={cn(
        'flex h-10 w-full rounded-xl border border-[#D5E0DE] bg-white px-3.5 py-2 text-sm text-[#112A34]',
        'placeholder:text-[#6C7A78]/70',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#259688]/30 focus-visible:border-[#259688]',
        'disabled:cursor-not-allowed disabled:bg-[#EBF3F1] disabled:text-[#6C7A78]',
        className,
      )}
      {...props}
    />
  )
})

Input.displayName = 'Input'
