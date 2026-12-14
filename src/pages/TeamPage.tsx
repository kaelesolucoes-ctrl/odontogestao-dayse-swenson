import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, UserCheck, UserX } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSubscription } from '@/contexts/SubscriptionContext'
import { ROLE_LABELS } from '@/lib/roles'
import { supabase } from '@/lib/supabase'
import type { Profile, UserRole } from '@/types/database'
import { Badge } from '@/components/ui/Badge'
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
import { Switch } from '@/components/ui/Switch'

interface EditDraft {
  id: string
  full_name: string
  role: UserRole
  cro: string
  commission_rate: string
  is_active: boolean
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'EQ'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function TeamPage() {
  const { clinic, profile: currentProfile, refreshProfile } = useAuth()
  const { activeUsersCount, maxActiveUsers, canAddActiveUser, refreshSubscription } =
    useSubscription()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<EditDraft | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const {
    data: members = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['team-profiles', clinic?.id],
    enabled: Boolean(supabase && clinic?.id),
    queryFn: async () => {
      if (!supabase || !clinic?.id) return []
      const { data, error: queryErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('clinic_id', clinic.id)
        .order('role', { ascending: true })
        .order('full_name', { ascending: true })

      if (queryErr) throw queryErr
      return (data ?? []).map((row) => ({
        ...(row as Profile),
        commission_rate: Number((row as Profile).commission_rate ?? 0),
      }))
    },
  })

  const updateMemberMutation = useMutation({
    mutationFn: async (draft: EditDraft) => {
      if (!supabase) throw new Error('Supabase não configurado.')

      const parsedCommission = Number(draft.commission_rate.replace(',', '.'))
      if (
        Number.isNaN(parsedCommission) ||
        parsedCommission < 0 ||
        parsedCommission > 100
      ) {
        throw new Error('A comissão deve ser um número entre 0 e 100.')
      }

      if (draft.full_name.trim().length < 2) {
        throw new Error('Informe o nome completo (mínimo 2 caracteres).')
      }

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          full_name: draft.full_name.trim(),
          role: draft.role,
          cro: draft.cro.trim() || null,
          commission_rate: parsedCommission,
          is_active: draft.is_active,
        })
        .eq('id', draft.id)

      if (updateErr) throw updateErr
    },
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({
        queryKey: ['team-profiles', clinic?.id],
      })
      if (variables.id === currentProfile?.id) {
        await refreshProfile()
      }
      await refreshSubscription()
      setEditing(null)
      setFeedback('Dados do membro atualizados com sucesso.')
    },
  })

  const startEdit = (member: Profile) => {
    setFeedback(null)
    updateMemberMutation.reset()
    setEditing({
      id: member.id,
      full_name: member.full_name,
      role: member.role,
      cro: member.cro ?? '',
      commission_rate: String(member.commission_rate ?? 0),
      is_active: member.is_active,
    })
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-ink-muted">
          Administração
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#112A34]">
          Equipe e Permissões
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Gerencie os perfis de acesso, CRO e percentual padrão de comissão da sua clínica.
        </p>
      </div>

      <NoticeBanner
        tone={canAddActiveUser ? 'info' : 'warning'}
        title={`Limite do plano: ${activeUsersCount} de ${maxActiveUsers} usuário(s) ativo(s)`}
        description={
          canAddActiveUser
            ? 'Novos logins são criados no painel do Supabase em Authentication → Users → Add user e vinculados na tabela profiles. Depois disso, você edita cargo, CRO e comissão por esta tela.'
            : 'Você atingiu o limite de usuários ativos do plano atual. Desative um usuário ou faça upgrade em Assinatura e Licença para ativar mais membros.'
        }
      />

      {feedback && (
        <NoticeBanner
          tone="success"
          title="Alterações salvas!"
          description={feedback}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {editing && (
        <Card className="border-moss">
          <CardHeader>
            <CardTitle>Editar membro da equipe</CardTitle>
            <CardDescription>
              Ajuste o perfil de acesso, CRO ou comissão padrão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={(e) => {
                e.preventDefault()
                updateMemberMutation.mutate(editing)
              }}
              className="grid gap-4 sm:grid-cols-2"
            >
              <div className="space-y-1.5">
                <Label htmlFor="edit-name">Nome completo</Label>
                <Input
                  id="edit-name"
                  value={editing.full_name}
                  onChange={(e) =>
                    setEditing({ ...editing, full_name: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-role">Perfil de acesso</Label>
                <select
                  id="edit-role"
                  value={editing.role}
                  disabled={editing.id === currentProfile?.id}
                  onChange={(e) =>
                    setEditing({ ...editing, role: e.target.value as UserRole })
                  }
                  className="flex h-10 w-full rounded-xl border border-sand/80 bg-ivory-surface px-3.5 text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500/40 disabled:bg-ivory disabled:text-ink-muted"
                >
                  <option value="admin">Administrador</option>
                  <option value="dentist">Dentista</option>
                  <option value="receptionist">Secretária</option>
                </select>
                {editing.id === currentProfile?.id && (
                  <p className="text-[11px] text-ink-muted">
                    Você não pode alterar o seu próprio cargo.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-cro">CRO (opcional para dentistas)</Label>
                <Input
                  id="edit-cro"
                  placeholder="Ex.: CRO-SP 12345"
                  value={editing.cro}
                  onChange={(e) =>
                    setEditing({ ...editing, cro: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-commission">Comissão padrão (%)</Label>
                <Input
                  id="edit-commission"
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={editing.commission_rate}
                  onChange={(e) =>
                    setEditing({ ...editing, commission_rate: e.target.value })
                  }
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-between rounded-2xl border border-sand-soft bg-ivory/60 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-ink">
                    Usuário ativo no sistema
                  </p>
                  <p className="text-xs text-ink-muted">
                    Usuários desativados não conseguem fazer login.
                  </p>
                </div>
                <Switch
                  checked={editing.is_active}
                  disabled={editing.id === currentProfile?.id}
                  onCheckedChange={(v) =>
                    setEditing({ ...editing, is_active: v })
                  }
                  label="Usuário ativo no sistema"
                />
              </div>

              {updateMemberMutation.error && (
                <div className="sm:col-span-2">
                  <NoticeBanner
                    tone="danger"
                    title="Erro ao salvar"
                    description={(updateMemberMutation.error as Error).message}
                  />
                </div>
              )}

              <div className="sm:col-span-2 flex justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => setEditing(null)}
                  disabled={updateMemberMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={updateMemberMutation.isPending}
                >
                  {updateMemberMutation.isPending
                    ? 'Salvando...'
                    : 'Salvar alterações'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Usuários cadastrados ({members.length})</CardTitle>
          <CardDescription>
            Apenas usuários com perfil ativo acessam os dados da clínica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              Carregando equipe...
            </p>
          ) : error ? (
            <p className="py-6 text-center text-sm text-[#A23B3B]">
              Erro ao carregar a equipe. Verifique as políticas RLS no Supabase.
            </p>
          ) : members.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-muted">
              Nenhum membro encontrado nesta clínica.
            </p>
          ) : (
            <div className="divide-y divide-sand-soft/70">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-mist text-xs font-semibold text-[#1E7569]">
                      {getInitials(member.full_name)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-ink">
                          {member.full_name}
                        </p>
                        <Badge variant="sage">{ROLE_LABELS[member.role]}</Badge>
                        {member.is_active ? (
                          <Badge variant="default">
                            <UserCheck className="h-3 w-3 text-sage-700" />
                            Ativo
                          </Badge>
                        ) : (
                          <Badge variant="rose">
                            <UserX className="h-3 w-3" />
                            Inativo
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted">
                        {member.email}
                        {member.cro ? ` • ${member.cro}` : ''}
                        {member.role === 'dentist'
                          ? ` • Comissão: ${member.commission_rate}%`
                          : ''}
                      </p>
                    </div>
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => startEdit(member)}
                    className="self-start sm:self-auto"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
