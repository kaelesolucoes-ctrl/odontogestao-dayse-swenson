import { useState } from 'react'
import { DatabaseBackup, Download, FileSpreadsheet } from 'lucide-react'
import {
  exportClinicBackupJson,
  exportFinanceCsv,
  exportPatientsCsv,
  getLastBackupDate,
} from '@/lib/backup'
import { formatDateTimeBR } from '@/lib/format'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/Card'
import { NoticeBanner } from '@/components/ui/NoticeBanner'

interface BackupCardProps {
  clinicId: string
  clinicName: string
  isOnline: boolean
}

export function BackupCard({
  clinicId,
  clinicName,
  isOnline,
}: BackupCardProps) {
  const [lastBackup, setLastBackup] = useState<string | null>(() =>
    getLastBackupDate(clinicId),
  )
  const [busyAction, setBusyAction] = useState<
    'json' | 'patients' | 'finance' | null
  >(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isBackupOverdue = (() => {
    if (!lastBackup) return true
    const diffDays =
      (Date.now() - new Date(lastBackup).getTime()) / (1000 * 60 * 60 * 24)
    return diffDays >= 7
  })()

  const handleJsonBackup = async () => {
    setBusyAction('json')
    setFeedback(null)
    setError(null)
    try {
      const summary = await exportClinicBackupJson(clinicId, clinicName)
      setLastBackup(getLastBackupDate(clinicId))
      setFeedback(
        `Backup completo baixado (${summary.patients} pacientes, ${summary.appointments} consultas, ${summary.transactions} lançamentos).`,
      )
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyAction(null)
    }
  }

  const handlePatientsCsv = async () => {
    setBusyAction('patients')
    setFeedback(null)
    setError(null)
    try {
      const count = await exportPatientsCsv(clinicId)
      setFeedback(`Planilha CSV de pacientes exportada (${count} registros).`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyAction(null)
    }
  }

  const handleFinanceCsv = async () => {
    setBusyAction('finance')
    setFeedback(null)
    setError(null)
    try {
      const count = await exportFinanceCsv(clinicId)
      setFeedback(`Planilha CSV do financeiro exportada (${count} lançamentos).`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <Card className={isBackupOverdue ? 'border-[#F2D9AE]' : undefined}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mist text-sage-700">
              <DatabaseBackup className="h-4 w-4" />
            </span>
            <CardTitle>Backup de Segurança</CardTitle>
          </div>
          <Badge variant={isBackupOverdue ? 'amber' : 'sage'}>
            {lastBackup
              ? isBackupOverdue
                ? 'Recomendado exportar'
                : 'Em dia'
              : 'Nunca exportado'}
          </Badge>
        </div>
        <CardDescription>
          Exporte semanalmente uma cópia completa dos dados para seu Google Drive ou pen drive.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <p className="text-xs text-ink-muted">
          Último backup neste PC:{' '}
          <strong className="font-medium text-ink">
            {lastBackup ? formatDateTimeBR(lastBackup) : 'Nenhum registrado'}
          </strong>
        </p>

        <div className="flex flex-col gap-2">
          <Button
            onClick={() => void handleJsonBackup()}
            disabled={!isOnline || busyAction !== null}
            className="w-full"
          >
            <Download className="h-4 w-4" />
            {busyAction === 'json'
              ? 'Gerando backup...'
              : 'Backup Completo (.JSON)'}
          </Button>

          <div className="grid grid-cols-2 gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handlePatientsCsv()}
              disabled={!isOnline || busyAction !== null}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {busyAction === 'patients' ? 'Gerando...' : 'Pacientes (.CSV)'}
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleFinanceCsv()}
              disabled={!isOnline || busyAction !== null}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {busyAction === 'finance' ? 'Gerando...' : 'Financeiro (.CSV)'}
            </Button>
          </div>
        </div>

        {!isOnline && (
          <p className="text-xs text-[#946016]">
            Conecte-se à internet para baixar o backup atualizado da nuvem.
          </p>
        )}

        {feedback && (
          <NoticeBanner
            tone="success"
            title="Arquivo gerado"
            description={feedback}
            onDismiss={() => setFeedback(null)}
          />
        )}

        {error && (
          <NoticeBanner
            tone="danger"
            title="Falha ao exportar"
            description={error}
            onDismiss={() => setError(null)}
          />
        )}
      </CardContent>
    </Card>
  )
}
