import { cn } from '@/lib/cn'

interface DraDayseLogoProps {
  variant?: 'emerald' | 'light' | 'petrol'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Logotipo oficial da Dra. Dayse Swenson — Endodontista em vetor SVG.
 */
export function DraDayseLogo({
  variant = 'emerald',
  size = 'md',
  className,
}: DraDayseLogoProps) {
  const iconColor =
    variant === 'light'
      ? '#FFFFFF'
      : variant === 'petrol'
        ? '#112A34'
        : '#259688'

  const titleColor =
    variant === 'light'
      ? 'text-white'
      : 'text-[#112A34]'

  const subtitleColor =
    variant === 'light'
      ? 'text-white/85'
      : 'text-[#1E7569]'

  const lineColor =
    variant === 'light'
      ? 'bg-white/60'
      : 'bg-[#259688]/60'

  const dimensions =
    size === 'sm'
      ? { svg: 'h-9 w-9', title: 'text-base', sub: 'text-[9px]' }
      : size === 'lg'
        ? { svg: 'h-14 w-14', title: 'text-2xl sm:text-[26px]', sub: 'text-[11px]' }
        : { svg: 'h-11 w-11', title: 'text-xl', sub: 'text-[10px]' }

  return (
    <div
      className={cn('inline-flex items-center gap-2.5 select-none', className)}
      aria-label="Dra. Dayse Swenson — Endodontista"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn('shrink-0', dimensions.svg)}
        aria-hidden="true"
      >
        {/* Contorno estilizado do dente inspirado na assinatura oficial */}
        <path
          d="M21 12C13.5 12 9 18.2 9 26.5C9 36.2 14.2 46.5 18.6 54.5C19.6 56.3 21.8 55.6 22.1 53.6C23.1 46.8 25.8 39.2 32 39.2C38.2 39.2 40.9 46.8 41.9 53.6C42.2 55.6 44.4 56.3 45.4 54.5C49.8 46.5 55 36.2 55 26.5C55 18.2 50.5 12 43 12C38.3 12 35.1 14.5 32 16.4C28.9 14.5 25.7 12 21 12Z"
          stroke={iconColor}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M15.5 24.5C15.5 19.8 18.3 16.8 22.2 16.8C24.8 16.8 27.1 18.1 29.2 19.6"
          stroke={iconColor}
          strokeWidth="1.9"
          strokeLinecap="round"
          opacity="0.7"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <span
          className={cn(
            'font-serif font-medium tracking-tight',
            dimensions.title,
            titleColor,
          )}
          style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
        >
          Dra. Dayse Swenson
        </span>
        <span className="mt-1.5 flex items-center gap-2">
          <span className={cn('h-px w-5 rounded-full', lineColor)} />
          <span
            className={cn(
              'font-medium uppercase tracking-[0.24em]',
              dimensions.sub,
              subtitleColor,
            )}
          >
            Endodontista
          </span>
        </span>
      </div>
    </div>
  )
}
