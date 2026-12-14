import {
  CalendarDays,
  CircleDollarSign,
  Home,
  KeyRound,
  Package,
  Percent,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { UserRole } from '@/types/database'

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  dentist: 'Dentista',
  receptionist: 'Secretária',
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin:
    'Acesso completo à clínica: agenda, pacientes, prontuário, financeiro geral, comissões, estoque e gestão de equipe.',
  dentist:
    'Acesso à agenda, cadastro de pacientes, anamnese, evolução clínica, estoque e apenas às suas próprias comissões.',
  receptionist:
    'Acesso à agenda, cadastro de pacientes, contas a receber/cobranças e estoque. Sem acesso à evolução clínica nem despesas gerais.',
}

export interface NavItem {
  path: string
  label: string
  shortLabel: string
  icon: LucideIcon
  roles: UserRole[]
  stageLabel: string
  isImplemented: boolean
  description: string
}

export const NAV_ITEMS: NavItem[] = [
  {
    path: '/',
    label: 'Início',
    shortLabel: 'Início',
    icon: Home,
    roles: ['admin', 'dentist', 'receptionist'],
    stageLabel: 'Etapa 1',
    isImplemented: true,
    description: 'Resumo do consultório e atalhos rápidos do seu perfil.',
  },
  {
    path: '/agenda',
    label: 'Agenda',
    shortLabel: 'Agenda',
    icon: CalendarDays,
    roles: ['admin', 'dentist', 'receptionist'],
    stageLabel: 'Etapa 3',
    isImplemented: true,
    description: 'Consultas por dentista, horários, status e confirmação no WhatsApp.',
  },
  {
    path: '/pacientes',
    label: 'Pacientes',
    shortLabel: 'Pacientes',
    icon: Users,
    roles: ['admin', 'dentist', 'receptionist'],
    stageLabel: 'Etapa 2',
    isImplemented: true,
    description: 'Cadastro, ficha de anamnese e histórico de evolução clínica.',
  },
  {
    path: '/estoque',
    label: 'Estoque',
    shortLabel: 'Estoque',
    icon: Package,
    roles: ['admin', 'dentist', 'receptionist'],
    stageLabel: 'Etapa 4',
    isImplemented: true,
    description: 'Produtos, controle de lotes, validade e alertas de estoque mínimo.',
  },
  {
    path: '/financeiro',
    label: 'Financeiro',
    shortLabel: 'Financeiro',
    icon: CircleDollarSign,
    roles: ['admin', 'receptionist'],
    stageLabel: 'Etapa 5',
    isImplemented: true,
    description: 'Contas a receber, parcelamentos e (para Admin) contas a pagar.',
  },
  {
    path: '/comissoes',
    label: 'Comissões',
    shortLabel: 'Comissões',
    icon: Percent,
    roles: ['admin', 'dentist'],
    stageLabel: 'Etapa 5',
    isImplemented: true,
    description: 'Apuração mensal de comissões sobre parcelas pagas.',
  },
  {
    path: '/equipe',
    label: 'Equipe e Permissões',
    shortLabel: 'Equipe',
    icon: ShieldCheck,
    roles: ['admin'],
    stageLabel: 'Etapa 1',
    isImplemented: true,
    description: 'Gerenciar cargos, CRO, comissão padrão e acesso dos usuários.',
  },
  {
    path: '/licenca',
    label: 'Assinatura e Licença',
    shortLabel: 'Licença',
    icon: KeyRound,
    roles: ['admin'],
    stageLabel: 'SaaS',
    isImplemented: true,
    description: 'Plano da clínica, limite de usuários ativos e ativação de chave.',
  },
]

export function getNavItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role))
}
