import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useOfflineSync } from '@/contexts/OfflineSyncContext'
import { cn } from '@/lib/cn'
import { getNavItemsForRole, ROLE_LABELS } from '@/lib/roles'
import { OfflineSyncBanner } from '@/components/offline/OfflineSyncBanner'
import { SubscriptionBanner } from '@/components/licensing/SubscriptionBanner'
import { ClinicAiDrawer } from '@/components/ai/ClinicAiDrawer'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'

const INACTIVITY_LOGOUT_MS = 60 * 60 * 1000
const SIDEBAR_STORAGE_KEY = 'odontogestao_sidebar_collapsed'

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'OG'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, clinic, signOut } = useAuth()
  const { isOnline, pendingCount, failedCount } = useOfflineSync()
  const location = useLocation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // noop
      }
      return next
    })
  }

  // Encerramento automático por inatividade (LGPD em PC compartilhado),
  // nunca encerrando a sessão enquanto houver pendências offline locais.
  useEffect(() => {
    if (!profile || pendingCount > 0 || failedCount > 0) return

    let timerId = window.setTimeout(() => {
      void signOut()
    }, INACTIVITY_LOGOUT_MS)

    const resetTimer = () => {
      window.clearTimeout(timerId)
      timerId = window.setTimeout(() => {
        void signOut()
      }, INACTIVITY_LOGOUT_MS)
    }

    const events = ['mousemove', 'keydown', 'click', 'touchstart'] as const
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true })
    }

    return () => {
      window.clearTimeout(timerId)
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer)
      }
    }
  }, [profile, pendingCount, failedCount, signOut])

  if (!profile) return null

  const totalOutbox = pendingCount + failedCount
  const navItems = getNavItemsForRole(profile.role)
  const mobileQuickItems = navItems.slice(0, 4)
  const initials = getInitials(profile.full_name)

  return (
    <div className="min-h-screen bg-[#EBF3F1] text-[#112A34]">
      {/* Sidebar Desktop (recolhível e compacta) */}
      <aside
        className={cn(
          'hidden md:fixed md:inset-y-0 md:left-0 md:flex md:flex-col md:border-r md:border-[#D5E0DE] md:bg-white transition-[width] duration-200',
          sidebarCollapsed ? 'md:w-[68px]' : 'md:w-56',
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-[#D5E0DE]',
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5',
          )}
        >
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/pwa-icon.svg"
                alt="Dra. Dayse Swenson"
                className="h-8 w-8 shrink-0 rounded-xl shadow-xs"
              />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold leading-tight tracking-tight text-[#112A34]">
                  Dra. Dayse Swenson
                </p>
                <p className="truncate text-[10px] font-medium uppercase tracking-[0.1em] text-[#1E7569]">
                  {clinic?.name ?? 'Endodontista'}
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            aria-label={sidebarCollapsed ? 'Expandir menu' : 'Recolher menu'}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-ivory hover:text-ink cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive =
              location.pathname === item.path ||
              (item.path !== '/' && location.pathname.startsWith(`${item.path}/`))
            return (
              <Link
                key={item.path}
                to={item.path}
                title={sidebarCollapsed ? item.label : undefined}
                className={cn(
                  'flex items-center rounded-xl text-[13px] transition-all',
                  sidebarCollapsed
                    ? 'justify-center px-2 py-2'
                    : 'justify-between px-3 py-2',
                  isActive
                    ? 'bg-[#EBF3F1] font-bold text-[#1E7569] shadow-[0_2px_10px_-6px_rgba(17,42,52,0.12)]'
                    : 'font-medium text-[#6C7A78] hover:bg-[#EBF3F1]/60 hover:text-[#112A34]',
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-[#259688]' : 'text-[#6C7A78]',
                    )}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
              </Link>
            )
          })}
        </nav>

        {/* Cartão de Perfil compacto */}
        <div className="shrink-0 border-t border-[#D5E0DE] p-2.5 space-y-2">
          {!sidebarCollapsed && (
            <div className="flex items-center justify-between px-1">
              <Badge variant={isOnline ? 'teal' : 'amber'}>
                {isOnline ? (
                  <>
                    <Wifi className="h-3 w-3" />
                    Online
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" />
                    Offline{totalOutbox > 0 ? ` (${totalOutbox})` : ''}
                  </>
                )}
              </Badge>
              <span className="text-[10px] font-medium tracking-wider text-[#6C7A78]">
                v0.1.11
              </span>
            </div>
          )}

          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${profile.full_name} (${ROLE_LABELS[profile.role]})`}
                className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[#EBF3F1] text-xs font-bold text-[#1E7569]"
              >
                {initials}
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                    isOnline ? 'bg-[#259688]' : 'bg-[#B97719]',
                  )}
                />
              </div>
              <button
                type="button"
                title="Sair / Trocar usuário"
                aria-label="Sair / Trocar usuário"
                onClick={() => void signOut()}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1] hover:text-[#112A34] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1]/55 p-2.5">
              <div className="flex items-center gap-2.5">
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EBF3F1] text-[11px] font-bold text-[#1E7569] border border-[#D5E0DE]">
                  {initials}
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white',
                      isOnline ? 'bg-[#259688]' : 'bg-[#B97719]',
                    )}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-[#112A34]">
                    {profile.full_name}
                  </p>
                  <p className="truncate text-[11px] text-[#6C7A78]">
                    {ROLE_LABELS[profile.role]}
                    {profile.cro ? ` • ${profile.cro}` : ''}
                  </p>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                className="mt-2.5 h-8 w-full text-xs"
                onClick={() => void signOut()}
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair / Trocar
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Topbar Mobile */}
      <header className="sticky top-0 z-30 flex h-15 items-center justify-between border-b border-[#D5E0DE] bg-white/95 px-4 backdrop-blur-md md:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-icon.svg"
            alt="Dra. Dayse Swenson"
            className="h-8 w-8 shrink-0 rounded-xl"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#112A34]">
              Dra. Dayse Swenson
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant={isOnline ? 'sage' : 'amber'}>
            {isOnline ? (
              <Wifi className="h-3 w-3" />
            ) : (
              <WifiOff className="h-3 w-3" />
            )}
            {isOnline ? 'Online' : 'Offline'}
          </Badge>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Abrir menu"
            className="rounded-full p-2 text-ink-muted hover:bg-ivory cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>
      </header>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-15 z-40 bg-ink/25 backdrop-blur-[2px] md:hidden">
          <div className="border-b border-sand-soft bg-ivory-surface p-4 space-y-3 shadow-xl rounded-b-[24px]">
            <div className="flex items-center gap-3 rounded-2xl border border-[#D5E0DE] bg-[#EBF3F1] p-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#D5E0DE] text-xs font-bold text-[#1E7569]">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#112A34]">
                  {profile.full_name}
                </p>
                <p className="truncate text-xs text-[#6C7A78]">
                  {ROLE_LABELS[profile.role]} • {profile.email}
                </p>
              </div>
            </div>

            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon
                const isActive =
                  location.pathname === item.path ||
                  (item.path !== '/' &&
                    location.pathname.startsWith(`${item.path}/`))
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-full px-4 py-2.5 text-sm font-medium',
                      isActive
                        ? 'bg-[#EBF3F1] font-bold text-[#1E7569]'
                        : 'text-[#6C7A78] hover:bg-[#EBF3F1]/60 hover:text-[#112A34]',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                )
              })}
            </nav>

            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setMobileMenuOpen(false)
                void signOut()
              }}
            >
              <LogOut className="h-4 w-4" />
              Sair / Trocar usuário
            </Button>
          </div>
        </div>
      )}

      {/* Conteúdo Principal com mais espaço útil */}
      <main
        className={cn(
          'pb-28 md:pb-12 transition-[padding] duration-200',
          sidebarCollapsed ? 'md:pl-[68px]' : 'md:pl-56',
        )}
      >
        <div className="mx-auto max-w-7xl px-4 py-7 sm:px-7 lg:px-10">
          <OfflineSyncBanner />
          <SubscriptionBanner />
          {children}
        </div>
      </main>

      {/* Navegação Inferior Flutuante Mobile (estilo Calm Kit 10. Bottom Navigation) */}
      <nav
        aria-label="Navegação rápida mobile"
        className="fixed inset-x-3 bottom-3 z-30 flex h-16 items-center justify-around rounded-full border border-sand-soft bg-ivory-surface/95 px-3 shadow-[0_12px_32px_-8px_rgba(38,43,39,0.16)] backdrop-blur-md md:hidden"
      >
        {mobileQuickItems.map((item) => {
          const Icon = item.icon
          const isActive =
            location.pathname === item.path ||
            (item.path !== '/' && location.pathname.startsWith(`${item.path}/`))
          return (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                'flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium transition-colors',
                isActive ? 'text-sage-700 font-semibold' : 'text-ink-muted',
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate">{item.shortLabel}</span>
              <span
                aria-hidden="true"
                className={cn(
                  'mt-0.5 h-1 w-1 rounded-full transition-opacity',
                  isActive ? 'bg-sage-600 opacity-100' : 'opacity-0',
                )}
              />
            </Link>
          )
        })}
      </nav>

      <ClinicAiDrawer />
    </div>
  )
}
