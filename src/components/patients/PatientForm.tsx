import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { AlertCircle } from 'lucide-react'
import { formatCpf, formatPhone, onlyDigits } from '@/lib/format'
import type { Patient } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

const patientSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(3, 'Informe o nome completo (mínimo 3 caracteres).'),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => {
        const len = onlyDigits(val).length
        return len >= 10 && len <= 13
      },
      'Informe um telefone com DDD válido (ex.: 11 99999-9999).',
    ),
  cpf: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || onlyDigits(val).length === 11,
      'CPF inválido. Informe os 11 dígitos ou deixe em branco.',
    ),
  birth_date: z.string(),
  email: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || z.string().email().safeParse(val).success,
      'Informe um e-mail válido ou deixe em branco.',
    ),
  address: z.string(),
  guardian_name: z.string(),
  notes: z.string(),
})

type PatientFormValues = z.infer<typeof patientSchema>

export interface PatientFormPayload {
  full_name: string
  phone: string
  cpf: string | null
  birth_date: string | null
  email: string | null
  address: string | null
  guardian_name: string | null
  notes: string | null
}

interface PatientFormProps {
  initialData?: Patient | null
  onSubmit: (payload: PatientFormPayload) => Promise<void>
  onCancel?: () => void
  submitLabel?: string
  externalError?: string | null
}

function toFormValues(patient?: Patient | null): PatientFormValues {
  if (!patient) {
    return {
      full_name: '',
      phone: '',
      cpf: '',
      birth_date: '',
      email: '',
      address: '',
      guardian_name: '',
      notes: '',
    }
  }

  return {
    full_name: patient.full_name,
    phone: patient.phone ? formatPhone(patient.phone) : '',
    cpf: patient.cpf ? formatCpf(patient.cpf) : '',
    birth_date: patient.birth_date ?? '',
    email: patient.email ?? '',
    address: patient.address ?? '',
    guardian_name: patient.guardian_name ?? '',
    notes: patient.notes ?? '',
  }
}

export function PatientForm({
  initialData,
  onSubmit,
  onCancel,
  submitLabel = 'Salvar paciente',
  externalError,
}: PatientFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PatientFormValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: toFormValues(initialData),
  })

  useEffect(() => {
    reset(toFormValues(initialData))
  }, [initialData, reset])

  const handleFormSubmit = async (values: PatientFormValues) => {
    const cleanCpf = onlyDigits(values.cpf)
    await onSubmit({
      full_name: values.full_name.trim(),
      phone: onlyDigits(values.phone),
      cpf: cleanCpf ? cleanCpf : null,
      birth_date: values.birth_date.trim() || null,
      email: values.email.trim() || null,
      address: values.address.trim() || null,
      guardian_name: values.guardian_name.trim() || null,
      notes: values.notes.trim() || null,
    })
  }

  return (
    <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="patient-full-name">Nome completo *</Label>
          <Input
            id="patient-full-name"
            placeholder="Ex.: Maria da Silva"
            {...register('full_name')}
          />
          {errors.full_name && (
            <p className="text-xs text-[#A23B3B]">{errors.full_name.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-phone">Telefone / WhatsApp *</Label>
          <Input
            id="patient-phone"
            type="tel"
            placeholder="(11) 99999-9999"
            {...register('phone')}
          />
          {errors.phone && (
            <p className="text-xs text-[#A23B3B]">{errors.phone.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-cpf">CPF</Label>
          <Input
            id="patient-cpf"
            placeholder="000.000.000-00"
            {...register('cpf')}
          />
          {errors.cpf && (
            <p className="text-xs text-[#A23B3B]">{errors.cpf.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-birth-date">Data de nascimento</Label>
          <Input
            id="patient-birth-date"
            type="date"
            {...register('birth_date')}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-email">E-mail</Label>
          <Input
            id="patient-email"
            type="email"
            placeholder="paciente@email.com"
            {...register('email')}
          />
          {errors.email && (
            <p className="text-xs text-[#A23B3B]">{errors.email.message}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-guardian">Responsável (se menor)</Label>
          <Input
            id="patient-guardian"
            placeholder="Nome do pai, mãe ou responsável"
            {...register('guardian_name')}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="patient-address">Endereço</Label>
          <Input
            id="patient-address"
            placeholder="Rua, número, bairro"
            {...register('address')}
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="patient-notes">
            Observações da recepção / preferências de horário
          </Label>
          <Textarea
            id="patient-notes"
            rows={2}
            placeholder="Ex.: Prefere atendimentos no período da tarde."
            {...register('notes')}
          />
        </div>
      </div>

      {externalError && (
        <div className="flex items-start gap-2 rounded-xl border border-[#F0CACA] bg-[#FDF0F0] px-3.5 py-2.5 text-xs text-[#8A3232]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{externalError}</span>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button variant="outline" onClick={onCancel} disabled={isSubmitting}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Salvando...' : submitLabel}
        </Button>
      </div>
    </form>
  )
}
