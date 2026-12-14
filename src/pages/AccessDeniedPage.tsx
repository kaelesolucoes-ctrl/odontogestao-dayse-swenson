import { Link } from 'react-router-dom'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { ROLE_LABELS } from '@/lib/roles'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'

export function AccessDeniedPage() {
  const { profile } = useAuth()

  return (
    <div className="flex min-h-screen items-center justify-center bg-ivory px-4">
      <Card className="w-full max-w-md text-center">
        <CardContent className="pt-8 pb-6 space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF0F0] text-[#A23B3B]">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-ink">
              Acesso não permitido
            </h1>
            <p className="mt-2 text-sm text-ink-muted">
              {profile
                ? `Seu perfil (${ROLE_LABELS[profile.role]}) não tem permissão para acessar esta área.`
                : 'Você não tem permissão para acessar esta área.'}
            </p>
          </div>
          <Link to="/" className="inline-block">
            <Button>
              <ArrowLeft className="h-4 w-4" />
              Voltar ao Início
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  )
}
