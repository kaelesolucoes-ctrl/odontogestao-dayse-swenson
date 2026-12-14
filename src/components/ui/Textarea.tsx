import { forwardRef, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, rows = 3, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(
        'flex w-full rounded-xl border border-sand/80 bg-ivory-surface px-3.5 py-2.5 text-sm text-ink',
        'placeholder:text-ink-muted/60',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40 focus-visible:border-sage-500',
        'disabled:cursor-not-allowed disabled:bg-ivory disabled:text-ink-muted',
        className,
      )}
      {...props}
    />
  )
})

Textarea.displayName = 'Textarea'
