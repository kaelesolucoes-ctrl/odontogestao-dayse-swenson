import { lazy, Suspense } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { OfflineSyncProvider } from '@/contexts/OfflineSyncContext'
import { SubscriptionProvider } from '@/contexts/SubscriptionContext'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppShell } from '@/components/layout/AppShell'
import { PwaUpdatePrompt } from '@/components/pwa/PwaUpdatePrompt'
import { DesktopUpdaterPrompt } from '@/components/desktop/DesktopUpdaterPrompt'
import { AccessDeniedPage } from '@/pages/AccessDeniedPage'
import { LoginPage } from '@/pages/LoginPage'

const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const PatientsPage = lazy(() =>
  import('@/pages/PatientsPage').then((m) => ({ default: m.PatientsPage })),
)
const PatientDetailPage = lazy(() =>
  import('@/pages/PatientDetailPage').then((m) => ({
    default: m.PatientDetailPage,
  })),
)
const AgendaPage = lazy(() =>
  import('@/pages/AgendaPage').then((m) => ({ default: m.AgendaPage })),
)
const StockPage = lazy(() =>
  import('@/pages/StockPage').then((m) => ({ default: m.StockPage })),
)
const FinancePage = lazy(() =>
  import('@/pages/FinancePage').then((m) => ({ default: m.FinancePage })),
)
const CommissionsPage = lazy(() =>
  import('@/pages/CommissionsPage').then((m) => ({
    default: m.CommissionsPage,
  })),
)
const TeamPage = lazy(() =>
  import('@/pages/TeamPage').then((m) => ({ default: m.TeamPage })),
)
const SubscriptionPage = lazy(() =>
  import('@/pages/SubscriptionPage').then((m) => ({
    default: m.SubscriptionPage,
  })),
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,
      retry: 1,
    },
  },
})

function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-3 border-teal-700 border-t-transparent" />
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <OfflineSyncProvider>
          <SubscriptionProvider>
            <BrowserRouter>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/acesso-negado" element={<AccessDeniedPage />} />

                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <DashboardPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/pacientes"
                  element={
                    <ProtectedRoute
                      allowedRoles={['admin', 'dentist', 'receptionist']}
                    >
                      <AppShell>
                        <PatientsPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/pacientes/:id"
                  element={
                    <ProtectedRoute
                      allowedRoles={['admin', 'dentist', 'receptionist']}
                    >
                      <AppShell>
                        <PatientDetailPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/agenda"
                  element={
                    <ProtectedRoute
                      allowedRoles={['admin', 'dentist', 'receptionist']}
                    >
                      <AppShell>
                        <AgendaPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/estoque"
                  element={
                    <ProtectedRoute
                      allowedRoles={['admin', 'dentist', 'receptionist']}
                    >
                      <AppShell>
                        <StockPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/financeiro"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'receptionist']}>
                      <AppShell>
                        <FinancePage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/comissoes"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'dentist']}>
                      <AppShell>
                        <CommissionsPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/equipe"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AppShell>
                        <TeamPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route
                  path="/licenca"
                  element={
                    <ProtectedRoute
                      allowedRoles={['admin', 'dentist', 'receptionist']}
                    >
                      <AppShell>
                        <SubscriptionPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            <PwaUpdatePrompt />
            <DesktopUpdaterPrompt />
          </BrowserRouter>
          </SubscriptionProvider>
        </OfflineSyncProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}

export default App
