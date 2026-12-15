import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle, ArrowRight, LogOut, MapPin } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { isSupabaseConfigured } from '@/lib/supabase'
import { SupabaseSetupNotice } from '@/components/auth/SupabaseSetupNotice'
import { DraDayseLogo } from '@/components/branding/DraDayseLogo'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

const loginSchema = z.object({
  email: z.string().email('Informe um e-mail válido.'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
})

type LoginFormValues = z.infer<typeof loginSchema>

export function LoginPage() {
  const { user, profile, isLoading, profileError, signIn, signOut } = useAuth()
  const [submitError, setSubmitError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  })

  if (!isLoading && user && profile) {
    return <Navigate to="/" replace />
  }

  const onSubmit = async (values: LoginFormValues) => {
    setSubmitError(null)
    const { error } = await signIn(values.email, values.password)
    if (error) {
      setSubmitError(error)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#EBF3F1] text-[#112A34] lg:h-screen lg:overflow-hidden">
      {/* Brilhos ambientais sutis da paleta HealthTech */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -left-24 h-72 w-72 rounded-full bg-[#259688]/12 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -right-24 h-80 w-80 rounded-full bg-[#1E7569]/10 blur-3xl"
      />

      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-4 sm:px-8 lg:min-h-0 lg:px-10 lg:py-5">
        {/* Header / Branding Oficial no Topo */}
        <header className="flex shrink-0 flex-col items-center justify-between gap-2.5 sm:flex-row">
          <DraDayseLogo variant="emerald" size="md" />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D5E0DE] bg-white/85 px-3.5 py-1.5 text-xs font-medium text-[#1E7569] backdrop-blur-xs">
            <MapPin className="h-3.5 w-3.5 text-[#259688]" />
            Praça do Feijão, 18 • Sala 03 • Irecê - BA
          </span>
        </header>

        {/* Conteúdo Principal Centralizado e Proporcional à Tela */}
        <main className="my-auto grid flex-1 items-center gap-6 py-4 lg:min-h-0 lg:grid-cols-12 lg:gap-10 lg:py-2">
          {/* Coluna de Destaque: Foto da Dra. Dayse Swenson com Fade-in e Fusão Gradiente na Base */}
          <section className="order-1 flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
            <div className="relative mx-auto flex justify-center lg:mx-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-8 bottom-10 rounded-full bg-[#259688]/14 blur-3xl"
              />
              <img
                src="/branding/dra-dayse-swenson.png"
                alt="Dra. Dayse Swenson — Endodontista"
                className="animate-brand-fade-up portrait-gradient-mask relative z-10 max-h-[38vh] w-auto select-none object-contain sm:max-h-[44vh] lg:max-h-[54vh]"
              />
            </div>

            <div className="-mt-5 relative z-20 max-w-md space-y-1.5">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-[#1E7569]">
                Consultório Odontológico
              </p>
              <h1 className="text-xl font-bold tracking-tight text-[#112A34] sm:text-2xl lg:text-[28px] lg:leading-tight">
                Saúde bucal completa em um só lugar.
              </h1>
              <p className="text-xs leading-relaxed text-[#6C7A78] sm:text-sm">
                Atendimento especializado, agenda clínica, prontuário e gestão integrados para toda a equipe.
              </p>
            </div>
          </section>

          {/* Coluna de Acesso: Card de Login Branco Puro */}
          <section className="order-2 mx-auto w-full max-w-md space-y-3.5 lg:col-span-6 lg:ml-auto lg:mr-0">
            {!isSupabaseConfigured && <SupabaseSetupNotice />}

            {user && profileError && (
              <NoticeBanner
                tone="danger"
                title="Não foi possível abrir sua conta"
                description={profileError}
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void signOut()}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sair
                  </Button>
                }
              />
            )}

            <Card className="border-[#D5E0DE] bg-white shadow-[0_18px_42px_-20px_rgba(17,42,52,0.18)]">
              <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#259688]">
                  Acesso da Equipe
                </p>
                <CardTitle className="mt-1 text-xl font-bold text-[#112A34]">
                  Entrar no consultório
                </CardTitle>
                <CardDescription>
                  Use seu e-mail e senha cadastrados pelo Administrador.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-5 pt-3 sm:p-6 sm:pt-3">
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">E-mail</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="nome@clinica.com"
                      disabled={!isSupabaseConfigured || isSubmitting}
                      {...register('email')}
                    />
                    {errors.email && (
                      <p className="text-xs text-[#A23B3B]">
                        {errors.email.message}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="password">Senha</Label>
                    <Input
                      id="password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="••••••"
                      disabled={!isSupabaseConfigured || isSubmitting}
                      {...register('password')}
                    />
                    {errors.password && (
                      <p className="text-xs text-[#A23B3B]">
                        {errors.password.message}
                      </p>
                    )}
                  </div>

                  {submitError && (
                    <div className="flex items-center gap-2 rounded-xl border border-[#F0CACA] bg-[#FDF0F0] px-3.5 py-2 text-xs text-[#8A3232]">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span>{submitError}</span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    variant="primary"
                    className="w-full"
                    disabled={!isSupabaseConfigured || isSubmitting}
                  >
                    {isSubmitting ? 'Entrando...' : 'Entrar'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </form>

                <p className="mt-4 border-t border-[#D5E0DE] pt-3.5 text-center text-xs text-[#6C7A78]">
                  Acesso restrito à equipe do consultório. Solicite suas credenciais ao Administrador.
                </p>
              </CardContent>
            </Card>
          </section>
        </main>
      </div>
    </div>
  )
}
