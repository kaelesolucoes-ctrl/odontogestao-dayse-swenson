import type { InputHTMLAttributes, ReactNode } from 'react'
import { Search } from 'lucide-react'
import { cn } from '@/lib/cn'

interface SearchInputProps extends InputHTMLAttributes<HTMLInputElement> {
  rightSlot?: ReactNode
  containerClassName?: string
}

export function SearchInput({
  className,
  rightSlot,
  containerClassName,
  ...props
}: SearchInputProps) {
  return (
    <div
      className={cn(
        'flex h-11 w-full items-center gap-2 rounded-full border border-[#D5E0DE] bg-white px-4 shadow-[0_4px_16px_-10px_rgba(17,42,52,0.1)]',
        'focus-within:border-[#259688] focus-within:ring-2 focus-within:ring-[#259688]/25',
        containerClassName,
      )}
    >
      <Search className="h-4 w-4 shrink-0 text-[#6C7A78]" />
      <input
        type="search"
        className={cn(
          'w-full bg-transparent text-sm text-[#112A34] placeholder:text-[#6C7A78]/70 focus:outline-none',
          className,
        )}
        {...props}
      />
      {rightSlot && (
        <div className="flex items-center border-l border-[#D5E0DE] pl-3">
          {rightSlot}
        </div>
      )}
    </div>
  )
}
