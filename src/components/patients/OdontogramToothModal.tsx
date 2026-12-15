import { useEffect, useState, type FormEvent } from 'react'
import {
  Ban,
  CheckCircle2,
  Clock,
  Layers,
  Plus,
  RotateCcw,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatDateTimeBR } from '@/lib/format'
import {
  CONDITION_META,
  getConditionDisplayLabel,
  getToothAnatomyKind,
  getToothName,
  isUpperTooth,
  REGION_LABELS,
  STATUS_META,
} from '@/lib/odontogram'
import type {
  OdontogramCondition,
  OdontogramRecord,
  OdontogramRegion,
  OdontogramStatus,
} from '@/types/database'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Label } from '@/components/ui/Label'
import { Textarea } from '@/components/ui/Textarea'

type ModalMode = 'restoration' | 'findings'

interface QuickConditionPreset {
  id: string
  label: string
  condition: OdontogramCondition
  preferredRegion: OdontogramRegion
  supportsMultiFace?: boolean
}

const FINDING_PRESETS: QuickConditionPreset[] = [
  {
    id: 'caries',
    label: 'Cárie',
    condition: 'caries',
    preferredRegion: 'occlusal',
    supportsMultiFace: true,
  },
  {
    id: 'fracture-crown',
    label: 'Fratura coronária',
    condition: 'fracture',
    preferredRegion: 'crown',
  },
  {
    id: 'fracture-root',
    label: 'Fratura radicular',
    condition: 'fracture',
    preferredRegion: 'root',
  },
  {
    id: 'endodontics',
    label: 'Endodontia (Canal)',
    condition: 'endodontics',
    preferredRegion: 'root',
  },
  {
    id: 'lesion',
    label: 'Lesão Periapical',
    condition: 'lesion',
    preferredRegion: 'root',
  },
  {
    id: 'prosthesis',
    label: 'Coroa / Prótese',
    condition: 'prosthesis',
    preferredRegion: 'crown',
  },
  {
    id: 'implant',
    label: 'Implante',
    condition: 'implant',
    preferredRegion: 'root',
  },
  {
    id: 'extraction',
    label: 'Extração indicada',
    condition: 'extraction',
    preferredRegion: 'whole',
  },
  {
    id: 'observation',
    label: 'Observação Clínica',
    condition: 'observation',
    preferredRegion: 'whole',
  },
]

const FACE_REGIONS: OdontogramRegion[] = [
  'mesial',
  'occlusal',
  'distal',
  'vestibular',
  'lingual',
]

const RESTORATION_MATERIALS = [
  'Resina Composta',
  'Amálgama',
  'Ionômero de Vidro',
  'Provisória',
  'Onlay / Inlay (Cerâmica)',
] as const

const VITA_SHADES = [
  'A1',
  'A2',
  'A3',
  'A3.5',
  'B1',
  'B2',
  'BL',
  'Não informar',
] as const

interface OdontogramToothModalProps {
  isOpen: boolean
  toothNumber: number
  initialRegion: OdontogramRegion
  records: OdontogramRecord[]
  isWriteLocked: boolean
  migrationPending: boolean
  isSaving: boolean
  isTogglingAbsent: boolean
  isUpdatingStatus: boolean
  isDeleting: boolean
  onClose: () => void
  onSaveRecords: (payload: {
    toothNumber: number
    regions: OdontogramRegion[]
    condition: OdontogramCondition
    status: OdontogramStatus
    notes: string | null
  }) => Promise<void>
  onToggleAbsent: (
    toothNumber: number,
    existingAbsentRecord?: OdontogramRecord,
  ) => void
  onToggleStatus: (record: OdontogramRecord) => void
  onDeleteRecord: (recordId: string) => void
}

function getRecordColor(record: OdontogramRecord): string {
  const meta = CONDITION_META[record.condition]
  return record.status === 'completed' ? meta.completedColor : meta.plannedColor
}

function buildRestorationCode(
  toothNumber: number,
  faces: OdontogramRegion[],
  upper: boolean,
): string {
  const order: OdontogramRegion[] = [
    'mesial',
    'occlusal',
    'distal',
    'vestibular',
    'lingual',
  ]
  const letters = order
    .filter((f) => faces.includes(f))
    .map((f) => {
      if (f === 'mesial') return 'M'
      if (f === 'occlusal') return 'O'
      if (f === 'distal') return 'D'
      if (f === 'vestibular') return 'V'
      return upper ? 'P' : 'L'
    })
    .join('')

  return letters ? `${toothNumber} ${letters}` : `${toothNumber}`
}

export function OdontogramToothModal({
  isOpen,
  toothNumber,
  initialRegion,
  records,
  isWriteLocked,
  migrationPending,
  isSaving,
  isTogglingAbsent,
  isUpdatingStatus,
  isDeleting,
  onClose,
  onSaveRecords,
  onToggleAbsent,
  onToggleStatus,
  onDeleteRecord,
}: OdontogramToothModalProps) {
  const [mode, setMode] = useState<ModalMode>('findings')

  // Estado para aba Achados & Procedimentos
  const [selectedRegions, setSelectedRegions] = useState<OdontogramRegion[]>([
    initialRegion,
  ])
  const [selectedPresetId, setSelectedPresetId] = useState<string>('caries')
  const [selectedCondition, setSelectedCondition] =
    useState<OdontogramCondition>('caries')
  const [selectedStatus, setSelectedStatus] =
    useState<OdontogramStatus>('planned')
  const [notes, setNotes] = useState('')

  // Estado dedicado para aba Restauração
  const [restorationFaces, setRestorationFaces] = useState<OdontogramRegion[]>([
    'occlusal',
  ])
  const [restorationMaterial, setRestorationMaterial] =
    useState<string>('Resina Composta')
  const [restorationShade, setRestorationShade] = useState<string>('A2')
  const [restorationStatus, setRestorationStatus] =
    useState<OdontogramStatus>('planned')
  const [restorationNotes, setRestorationNotes] = useState('')

  useEffect(() => {
    if (!isOpen) return
    setNotes('')
    setRestorationNotes('')
    setSelectedStatus('planned')
    setRestorationStatus('planned')
    setRestorationMaterial('Resina Composta')
    setRestorationShade('A2')

    if (FACE_REGIONS.includes(initialRegion)) {
      setRestorationFaces([initialRegion])
      setSelectedRegions([initialRegion])
      setSelectedPresetId('caries')
      setSelectedCondition('caries')
      setMode('restoration')
    } else if (initialRegion === 'root') {
      setRestorationFaces(['occlusal'])
      setSelectedRegions(['root'])
      setSelectedPresetId('endodontics')
      setSelectedCondition('endodontics')
      setMode('findings')
    } else {
      setRestorationFaces(['mesial', 'occlusal', 'distal'])
      setSelectedRegions([initialRegion])
      setSelectedPresetId('caries')
      setSelectedCondition('caries')
      setMode('findings')
    }
  }, [isOpen, toothNumber, initialRegion])

  if (!isOpen) return null

  const kind = getToothAnatomyKind(toothNumber)
  const upper = isUpperTooth(toothNumber)
  const isRightSide =
    (toothNumber >= 11 && toothNumber <= 18) ||
    (toothNumber >= 41 && toothNumber <= 48)

  const absentRecord = records.find((r) => r.condition === 'absent')
  const isAbsent = Boolean(absentRecord)

  const leftFace: OdontogramRegion = isRightSide ? 'distal' : 'mesial'
  const rightFace: OdontogramRegion = isRightSide ? 'mesial' : 'distal'
  const topFace: OdontogramRegion = upper ? 'vestibular' : 'lingual'
  const bottomFace: OdontogramRegion = upper ? 'lingual' : 'vestibular'

  const previewColor =
    selectedStatus === 'completed'
      ? CONDITION_META[selectedCondition].completedColor
      : CONDITION_META[selectedCondition].plannedColor

  const restorationColor =
    restorationStatus === 'completed' ? '#259688' : '#D64545'

  const activePreset =
    FINDING_PRESETS.find((p) => p.id === selectedPresetId) ?? FINDING_PRESETS[0]

  const restorationCode = buildRestorationCode(
    toothNumber,
    restorationFaces,
    upper,
  )

  const toggleFindingRegion = (region: OdontogramRegion) => {
    if (activePreset.supportsMultiFace && FACE_REGIONS.includes(region)) {
      setSelectedRegions((prev) => {
        const onlyFaces = prev.filter((r) => FACE_REGIONS.includes(r))
        if (onlyFaces.includes(region)) {
          const next = onlyFaces.filter((r) => r !== region)
          return next.length > 0 ? next : [region]
        }
        return [...onlyFaces, region]
      })
      return
    }
    setSelectedRegions([region])
    if (selectedCondition === 'fracture') {
      setSelectedPresetId(region === 'root' ? 'fracture-root' : 'fracture-crown')
    }
  }

  const toggleRestorationFace = (face: OdontogramRegion) => {
    setRestorationFaces((prev) => {
      if (prev.includes(face)) {
        const next = prev.filter((f) => f !== face)
        return next.length > 0 ? next : [face]
      }
      return [...prev, face]
    })
  }

  const handleSelectPreset = (preset: QuickConditionPreset) => {
    setSelectedPresetId(preset.id)
    setSelectedCondition(preset.condition)
    if (preset.id === 'fracture-root') {
      setSelectedRegions(['root'])
    } else if (preset.id === 'fracture-crown') {
      setSelectedRegions(['crown'])
    } else if (preset.supportsMultiFace) {
      setSelectedRegions((prev) => {
        const faces = prev.filter((r) => FACE_REGIONS.includes(r))
        return faces.length > 0 ? faces : [preset.preferredRegion]
      })
    } else {
      setSelectedRegions([preset.preferredRegion])
    }
  }

  const handleSaveFinding = async (e: FormEvent) => {
    e.preventDefault()
    if (isWriteLocked || migrationPending || selectedRegions.length === 0) return
    await onSaveRecords({
      toothNumber,
      regions: selectedRegions,
      condition: selectedCondition,
      status: selectedStatus,
      notes: notes.trim() || null,
    })
    setNotes('')
  }

  const handleSaveRestoration = async (e: FormEvent) => {
    e.preventDefault()
    if (isWriteLocked || migrationPending || restorationFaces.length === 0) {
      return
    }
    const metaParts = [`Restauração ${restorationCode}`, restorationMaterial]
    if (
      restorationMaterial === 'Resina Composta' &&
      restorationShade !== 'Não informar'
    ) {
      metaParts.push(`Cor ${restorationShade}`)
    }
    const finalNotes = restorationNotes.trim()
      ? `${metaParts.join(' • ')} — ${restorationNotes.trim()}`
      : metaParts.join(' • ')

    await onSaveRecords({
      toothNumber,
      regions: restorationFaces,
      condition: 'restoration',
      status: restorationStatus,
      notes: finalNotes,
    })
    setRestorationNotes('')
  }

  // Formas anatômicas no espaço 44 x 66
  const rootPath =
    kind === 'molar'
      ? 'M11 36 C10 24 8 12 13 6 C16 4 19 14 21 22 C22 12 24 5 26 6 C29 14 31 22 33 10 C35 5 38 14 36 36 Z'
      : kind === 'premolar'
        ? 'M14 36 C13 24 14 10 18 6 C21 5 22 14 23 20 C24 14 26 6 29 7 C32 11 31 24 30 36 Z'
        : kind === 'canine'
          ? 'M15 36 C15 24 18 8 22 4 C26 8 29 24 29 36 Z'
          : 'M15 36 C16 24 18 11 22 7 C26 11 28 24 29 36 Z'

  const crownPath =
    kind === 'molar'
      ? 'M9 36 C7 45 8 56 13 60 C17 62 20 59 22 59 C24 59 27 62 31 60 C36 56 37 45 35 36 Z'
      : kind === 'premolar'
        ? 'M12 36 C10 46 12 56 17 60 C20 62 24 62 27 60 C32 56 34 46 32 36 Z'
        : kind === 'canine'
          ? 'M13 36 C12 46 14 55 22 62 C30 55 32 46 31 36 Z'
          : 'M13 36 C12 46 13 57 15 60 L29 60 C31 57 32 46 31 36 Z'

  const existingFaceRecord = (face: OdontogramRegion) => {
    const matches = records.filter((r) => r.region === face)
    return matches.find((r) => r.status === 'planned') ?? matches[0]
  }

  const getInteractiveFaceFill = (face: OdontogramRegion): string => {
    if (selectedRegions.includes(face)) {
      return `${previewColor}55`
    }
    const existing = existingFaceRecord(face)
    if (existing) {
      return `${getRecordColor(existing)}35`
    }
    return '#FFFFFF'
  }

  const getInteractiveFaceStroke = (face: OdontogramRegion): string => {
    if (selectedRegions.includes(face)) return previewColor
    const existing = existingFaceRecord(face)
    if (existing) return getRecordColor(existing)
    return '#9BB0AC'
  }

  const faceShortLetter = (face: OdontogramRegion): string => {
    if (face === 'vestibular') return 'V'
    if (face === 'lingual') return upper ? 'P' : 'L'
    if (face === 'mesial') return 'M'
    if (face === 'distal') return 'D'
    return 'O'
  }

  const hasLeftResto = restorationFaces.includes(leftFace)
  const hasRightResto = restorationFaces.includes(rightFace)
  const hasCenterResto = restorationFaces.includes('occlusal')
  const hasTopResto = restorationFaces.includes(topFace)
  const hasBottomResto = restorationFaces.includes(bottomFace)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#112A34]/45 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Detalhes do Dente ${toothNumber}`}
        className="flex max-h-[93vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-[#D5E0DE] bg-white shadow-2xl"
      >
        {/* Cabeçalho do Pop-up */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D5E0DE] bg-[#EBF3F1]/75 px-6 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#112A34] px-3 py-0.5 text-xs font-bold tabular-nums text-white">
                Dente {toothNumber}
              </span>
              <Badge variant={isAbsent ? 'slate' : 'teal'}>
                {isAbsent ? 'Dente ausente' : 'Presente na arcada'}
              </Badge>
            </div>
            <h2 className="mt-1 text-lg font-bold tracking-tight text-[#112A34]">
              {getToothName(toothNumber)}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={isAbsent ? 'primary' : 'outline'}
              disabled={isWriteLocked || migrationPending || isTogglingAbsent}
              onClick={() => onToggleAbsent(toothNumber, absentRecord)}
            >
              {isAbsent ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restaurar dente
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5 text-[#A23B3B]" />
                  Marcar dente ausente
                </>
              )}
            </Button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela do dente"
              className="rounded-full p-2 text-[#6C7A78] hover:bg-white hover:text-[#112A34] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Seletor de Modo: Campo Específico de Restauração vs Achados & Procedimentos */}
        {!isAbsent && (
          <div className="flex items-center justify-between gap-3 border-b border-[#D5E0DE] bg-white px-6 py-3">
            <div className="inline-flex rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] p-1">
              <button
                type="button"
                onClick={() => setMode('restoration')}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer',
                  mode === 'restoration'
                    ? 'bg-[#259688] text-white shadow-xs'
                    : 'text-[#6C7A78] hover:text-[#112A34]',
                )}
              >
                <Layers className="h-4 w-4" />
                Restauração (Faces &amp; Material)
              </button>
              <button
                type="button"
                onClick={() => setMode('findings')}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all cursor-pointer',
                  mode === 'findings'
                    ? 'bg-[#112A34] text-white shadow-xs'
                    : 'text-[#6C7A78] hover:text-[#112A34]',
                )}
              >
                <Stethoscope className="h-4 w-4" />
                Achados, Fraturas &amp; Canal
              </button>
            </div>

            {mode === 'restoration' && (
              <span className="hidden sm:inline-flex items-center rounded-full border border-[#259688]/30 bg-[#EBF3F1] px-3.5 py-1 text-xs font-bold tracking-wide text-[#1E7569]">
                {restorationCode}
              </span>
            )}
          </div>
        )}

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isAbsent ? (
            <div className="rounded-2xl border border-dashed border-[#D5E0DE] bg-[#F8FBFA] p-8 text-center space-y-3">
              <p className="text-base font-bold text-[#112A34]">
                Dente {toothNumber} marcado como ausente na arcada
              </p>
              <p className="mx-auto max-w-md text-xs leading-relaxed text-[#6C7A78]">
                Este dente está oculto na visão anatômica e sinalizado com quadrado tracejado na vista geométrica. Clique em <strong>Restaurar dente</strong> acima caso deseje reativá-lo.
              </p>
            </div>
          ) : mode === 'restoration' ? (
            /* ============================================================
               CAMPO ESPECÍFICO DE RESTAURAÇÃO (3 DESENHOS SINCRONIZADOS)
               ============================================================ */
            <form
              onSubmit={(e) => void handleSaveRestoration(e)}
              className="space-y-6"
            >
              {/* Painel dos 3 Desenhos Sincronizados */}
              <div className="rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#1E7569]">
                    Uma restauração, três desenhos — clique nas faces abaixo
                  </p>
                  <span className="rounded-xl border border-[#259688]/35 bg-[#EBF3F1] px-3 py-1 text-xs font-bold tabular-nums text-[#112A34]">
                    {restorationCode}
                  </span>
                </div>

                <div className="grid items-center gap-6 sm:grid-cols-3">
                  {/* 1. Odontograma Geométrico (Clicável) */}
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6C7A78]">
                      Odontograma Geométrico
                    </span>
                    <svg viewBox="0 0 120 120" className="h-32 w-32">
                      {/* Topo */}
                      <polygon
                        points="6,6 114,6 84,36 36,36"
                        fill={hasTopResto ? restorationColor : '#FFFFFF'}
                        stroke={hasTopResto ? restorationColor : '#9BB0AC'}
                        strokeWidth="1.8"
                        className="cursor-pointer transition-all hover:opacity-85"
                        onClick={() => toggleRestorationFace(topFace)}
                      />
                      {hasTopResto ? (
                        <circle cx="60" cy="21" r="6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" pointerEvents="none" />
                      ) : (
                        <text x="60" y="25" textAnchor="middle" className="pointer-events-none select-none fill-[#6C7A78] text-[11px] font-bold">
                          {faceShortLetter(topFace)}
                        </text>
                      )}

                      {/* Base */}
                      <polygon
                        points="36,84 84,84 114,114 6,114"
                        fill={hasBottomResto ? restorationColor : '#FFFFFF'}
                        stroke={hasBottomResto ? restorationColor : '#9BB0AC'}
                        strokeWidth="1.8"
                        className="cursor-pointer transition-all hover:opacity-85"
                        onClick={() => toggleRestorationFace(bottomFace)}
                      />
                      {hasBottomResto ? (
                        <circle cx="60" cy="99" r="6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" pointerEvents="none" />
                      ) : (
                        <text x="60" y="103" textAnchor="middle" className="pointer-events-none select-none fill-[#6C7A78] text-[11px] font-bold">
                          {faceShortLetter(bottomFace)}
                        </text>
                      )}

                      {/* Esquerda */}
                      <polygon
                        points="6,6 36,36 36,84 6,114"
                        fill={hasLeftResto ? restorationColor : '#FFFFFF'}
                        stroke={hasLeftResto ? restorationColor : '#9BB0AC'}
                        strokeWidth="1.8"
                        className="cursor-pointer transition-all hover:opacity-85"
                        onClick={() => toggleRestorationFace(leftFace)}
                      />
                      {hasLeftResto ? (
                        <circle cx="21" cy="60" r="6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" pointerEvents="none" />
                      ) : (
                        <text x="21" y="64" textAnchor="middle" className="pointer-events-none select-none fill-[#6C7A78] text-[11px] font-bold">
                          {faceShortLetter(leftFace)}
                        </text>
                      )}

                      {/* Direita */}
                      <polygon
                        points="84,36 114,6 114,114 84,84"
                        fill={hasRightResto ? restorationColor : '#FFFFFF'}
                        stroke={hasRightResto ? restorationColor : '#9BB0AC'}
                        strokeWidth="1.8"
                        className="cursor-pointer transition-all hover:opacity-85"
                        onClick={() => toggleRestorationFace(rightFace)}
                      />
                      {hasRightResto ? (
                        <circle cx="99" cy="60" r="6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" pointerEvents="none" />
                      ) : (
                        <text x="99" y="64" textAnchor="middle" className="pointer-events-none select-none fill-[#6C7A78] text-[11px] font-bold">
                          {faceShortLetter(rightFace)}
                        </text>
                      )}

                      {/* Centro (Oclusal) */}
                      <rect
                        x="36"
                        y="36"
                        width="48"
                        height="48"
                        rx="4"
                        fill={hasCenterResto ? restorationColor : '#FFFFFF'}
                        stroke={hasCenterResto ? restorationColor : '#9BB0AC'}
                        strokeWidth="1.8"
                        className="cursor-pointer transition-all hover:opacity-85"
                        onClick={() => toggleRestorationFace('occlusal')}
                      />
                      {hasCenterResto ? (
                        <circle cx="60" cy="60" r="6" fill="none" stroke="#FFFFFF" strokeWidth="2.4" pointerEvents="none" />
                      ) : (
                        <text x="60" y="64" textAnchor="middle" className="pointer-events-none select-none fill-[#6C7A78] text-[12px] font-bold">
                          O
                        </text>
                      )}
                    </svg>
                  </div>

                  {/* 2. Visto pela Face de Mastigação (Oval Anatômica) */}
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6C7A78]">
                      Face de Mastigação
                    </span>
                    <svg viewBox="0 0 140 100" className="h-28 w-36">
                      <rect
                        x="10"
                        y="14"
                        width="120"
                        height="72"
                        rx="36"
                        fill="#EBF3F1"
                        stroke="#9BB0AC"
                        strokeWidth="1.8"
                      />
                      {/* Bloco Esquerdo (Mesial/Distal) */}
                      {hasLeftResto && (
                        <g
                          className="cursor-pointer"
                          onClick={() => toggleRestorationFace(leftFace)}
                        >
                          <rect
                            x="14"
                            y="34"
                            width="26"
                            height="32"
                            rx="5"
                            fill={restorationColor}
                          />
                          <circle cx="27" cy="50" r="5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
                        </g>
                      )}
                      {/* Bloco Central (Oclusal) */}
                      {hasCenterResto && (
                        <g
                          className="cursor-pointer"
                          onClick={() => toggleRestorationFace('occlusal')}
                        >
                          <rect
                            x="36"
                            y="41"
                            width="68"
                            height="18"
                            rx="4"
                            fill={restorationColor}
                          />
                          <circle cx="70" cy="50" r="5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
                        </g>
                      )}
                      {/* Bloco Direito (Distal/Mesial) */}
                      {hasRightResto && (
                        <g
                          className="cursor-pointer"
                          onClick={() => toggleRestorationFace(rightFace)}
                        >
                          <rect
                            x="100"
                            y="34"
                            width="26"
                            height="32"
                            rx="5"
                            fill={restorationColor}
                          />
                          <circle cx="113" cy="50" r="5" fill="none" stroke="#FFFFFF" strokeWidth="2.2" />
                        </g>
                      )}
                      {/* Topo (Vestibular/Lingual) */}
                      {hasTopResto && (
                        <g
                          className="cursor-pointer"
                          onClick={() => toggleRestorationFace(topFace)}
                        >
                          <rect
                            x="54"
                            y="17"
                            width="32"
                            height="18"
                            rx="5"
                            fill={restorationColor}
                          />
                          <circle cx="70" cy="26" r="4.2" fill="none" stroke="#FFFFFF" strokeWidth="2" />
                        </g>
                      )}
                      {/* Base (Lingual/Vestibular) */}
                      {hasBottomResto && (
                        <g
                          className="cursor-pointer"
                          onClick={() => toggleRestorationFace(bottomFace)}
                        >
                          <rect
                            x="54"
                            y="65"
                            width="32"
                            height="18"
                            rx="5"
                            fill={restorationColor}
                          />
                          <circle cx="70" cy="74" r="4.2" fill="none" stroke="#FFFFFF" strokeWidth="2" />
                        </g>
                      )}
                    </svg>
                  </div>

                  {/* 3. Odontograma Anatômico */}
                  <div className="flex flex-col items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#6C7A78]">
                      Odontograma Anatômico
                    </span>
                    <div className="flex h-32 w-24 items-center justify-center rounded-2xl border border-[#D5E0DE] bg-white">
                      <svg viewBox="0 0 44 66" className="h-28 w-20">
                        <g
                          transform={
                            upper ? undefined : 'translate(0 66) scale(1 -1)'
                          }
                        >
                          <path
                            d={rootPath}
                            fill="#EBF3F1"
                            stroke="#6E8580"
                            strokeWidth="1.5"
                          />
                          <path
                            d={crownPath}
                            fill="#FFFFFF"
                            stroke="#495E5A"
                            strokeWidth="1.6"
                          />
                          {hasCenterResto && (
                            <ellipse
                              cx="22"
                              cy="58"
                              rx="6.8"
                              ry="2.8"
                              fill={restorationColor}
                            />
                          )}
                          {hasLeftResto && (
                            <ellipse
                              cx="10.5"
                              cy="49"
                              rx="2.8"
                              ry="4.4"
                              fill={restorationColor}
                            />
                          )}
                          {hasRightResto && (
                            <ellipse
                              cx="33.5"
                              cy="49"
                              rx="2.8"
                              ry="4.4"
                              fill={restorationColor}
                            />
                          )}
                          {(hasTopResto || hasBottomResto) && (
                            <circle
                              cx="22"
                              cy="47"
                              r="3.4"
                              fill={restorationColor}
                            />
                          )}
                        </g>
                      </svg>
                    </div>
                  </div>
                </div>

                {/* Atalhos Rápidos de Combinação de Faces */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-[#D5E0DE] pt-3">
                  <span className="mr-1 text-[11px] font-medium text-[#6C7A78]">
                    Atalhos rápidos:
                  </span>
                  {(
                    [
                      { label: 'O', faces: ['occlusal'] },
                      { label: 'MO', faces: ['mesial', 'occlusal'] },
                      { label: 'OD', faces: ['occlusal', 'distal'] },
                      { label: 'MOD', faces: ['mesial', 'occlusal', 'distal'] },
                      { label: 'V', faces: ['vestibular'] },
                      { label: upper ? 'P' : 'L', faces: ['lingual'] },
                    ] as { label: string; faces: OdontogramRegion[] }[]
                  ).map((combo) => {
                    const isExact =
                      combo.faces.length === restorationFaces.length &&
                      combo.faces.every((f) => restorationFaces.includes(f))
                    return (
                      <button
                        key={combo.label}
                        type="button"
                        onClick={() => setRestorationFaces(combo.faces)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer',
                          isExact
                            ? 'border-[#112A34] bg-[#112A34] text-white'
                            : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                        )}
                      >
                        {combo.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Campos Específicos da Restauração */}
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label>Material restaurador</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {RESTORATION_MATERIALS.map((mat) => (
                      <button
                        key={mat}
                        type="button"
                        onClick={() => setRestorationMaterial(mat)}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                          restorationMaterial === mat
                            ? 'border-[#259688] bg-[#259688] text-white'
                            : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                        )}
                      >
                        {mat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Situação da restauração</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRestorationStatus('planned')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                        restorationStatus === 'planned'
                          ? 'border-[#D64545] bg-[#FDF0F0] text-[#A23B3B]'
                          : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Indicada / A fazer
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestorationStatus('completed')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                        restorationStatus === 'completed'
                          ? 'border-[#259688] bg-[#EBF3F1] text-[#1E7569]'
                          : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Existente / Feita
                    </button>
                  </div>
                </div>
              </div>

              {restorationMaterial === 'Resina Composta' && (
                <div className="space-y-2">
                  <Label>Cor da Resina (Escala Vita)</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {VITA_SHADES.map((shade) => (
                      <button
                        key={shade}
                        type="button"
                        onClick={() => setRestorationShade(shade)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer',
                          restorationShade === shade
                            ? 'border-[#112A34] bg-[#112A34] text-white'
                            : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                        )}
                      >
                        {shade}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="restoration-notes">
                  Observações da restauração (opcional)
                </Label>
                <Textarea
                  id="restoration-notes"
                  rows={2}
                  value={restorationNotes}
                  onChange={(e) => setRestorationNotes(e.target.value)}
                  placeholder="Ex.: Troca de restauração infiltrada, forramento com ionômero, ajuste oclusal..."
                  disabled={isWriteLocked || migrationPending}
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#D5E0DE] pt-4">
                <Button type="button" variant="outline" onClick={onClose}>
                  Fechar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={
                    isWriteLocked ||
                    migrationPending ||
                    isSaving ||
                    restorationFaces.length === 0
                  }
                >
                  <Plus className="h-4 w-4" />
                  {isSaving
                    ? 'Salvando...'
                    : `Salvar Restauração (${restorationCode})`}
                </Button>
              </div>
            </form>
          ) : (
            /* ============================================================
               ABA ACHADOS, FRATURAS & CANAL
               ============================================================ */
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-[#D5E0DE] bg-[#F8FBFA] p-4 flex flex-col items-center gap-4">
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#6C7A78]">
                    Clique direto no dente ou nas faces
                  </p>

                  <div className="flex items-center justify-center gap-6">
                    <div className="flex flex-col items-center gap-1.5">
                      <svg
                        viewBox="0 0 44 66"
                        className="h-36 w-24 overflow-visible"
                      >
                        <g
                          transform={
                            upper ? undefined : 'translate(0 66) scale(1 -1)'
                          }
                        >
                          <path
                            d={rootPath}
                            fill={
                              selectedRegions.includes('root')
                                ? `${previewColor}40`
                                : '#EBF3F1'
                            }
                            stroke={
                              selectedRegions.includes('root')
                                ? previewColor
                                : '#6E8580'
                            }
                            strokeWidth={
                              selectedRegions.includes('root') ? 2.4 : 1.5
                            }
                            className="cursor-pointer transition-all hover:opacity-80"
                            onClick={() => toggleFindingRegion('root')}
                          />
                          <path
                            d={crownPath}
                            fill={
                              selectedRegions.includes('crown') ||
                              selectedRegions.includes('whole')
                                ? `${previewColor}38`
                                : '#FFFFFF'
                            }
                            stroke={
                              selectedRegions.includes('crown') ||
                              selectedRegions.includes('whole')
                                ? previewColor
                                : '#495E5A'
                            }
                            strokeWidth={
                              selectedRegions.includes('crown') ||
                              selectedRegions.includes('whole')
                                ? 2.4
                                : 1.6
                            }
                            className="cursor-pointer transition-all hover:opacity-80"
                            onClick={() => toggleFindingRegion('crown')}
                          />

                          {selectedCondition === 'endodontics' && (
                            <line
                              x1="22"
                              y1="9"
                              x2="22"
                              y2="41"
                              stroke={previewColor}
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              pointerEvents="none"
                            />
                          )}
                          {selectedCondition === 'lesion' && (
                            <circle
                              cx="22"
                              cy="5"
                              r="4.5"
                              fill={`${previewColor}45`}
                              stroke={previewColor}
                              strokeWidth="1.6"
                              pointerEvents="none"
                            />
                          )}
                          {selectedCondition === 'fracture' &&
                            !selectedRegions.includes('root') && (
                              <polyline
                                points="17,40 23,46 19,51 26,58"
                                fill="none"
                                stroke={previewColor}
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pointerEvents="none"
                              />
                            )}
                          {selectedCondition === 'fracture' &&
                            selectedRegions.includes('root') && (
                              <polyline
                                points="13,25 18,22 20,27 25,24"
                                fill="none"
                                stroke={previewColor}
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                pointerEvents="none"
                              />
                            )}
                          {selectedCondition === 'implant' && (
                            <g
                              stroke={previewColor}
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              pointerEvents="none"
                            >
                              <line x1="22" y1="10" x2="22" y2="34" />
                              <line x1="17" y1="16" x2="27" y2="16" />
                              <line x1="17" y1="22" x2="27" y2="22" />
                              <line x1="17" y1="28" x2="27" y2="28" />
                            </g>
                          )}
                          {selectedCondition === 'extraction' && (
                            <g
                              stroke={previewColor}
                              strokeWidth="2.4"
                              strokeLinecap="round"
                              pointerEvents="none"
                            >
                              <line x1="9" y1="14" x2="35" y2="56" />
                              <line x1="35" y1="14" x2="9" y2="56" />
                            </g>
                          )}
                        </g>
                      </svg>
                      <span className="text-[11px] font-medium text-[#6C7A78]">
                        Raiz &amp; Coroa
                      </span>
                    </div>

                    <div className="flex flex-col items-center gap-1.5">
                      <svg viewBox="0 0 120 120" className="h-32 w-32">
                        <polygon
                          points="6,6 114,6 84,36 36,36"
                          fill={getInteractiveFaceFill(topFace)}
                          stroke={getInteractiveFaceStroke(topFace)}
                          strokeWidth={selectedRegions.includes(topFace) ? 3 : 1.6}
                          className="cursor-pointer transition-all hover:opacity-85"
                          onClick={() => toggleFindingRegion(topFace)}
                        />
                        <text x="60" y="25" textAnchor="middle" className="pointer-events-none select-none fill-[#112A34] text-[12px] font-bold">
                          {faceShortLetter(topFace)}
                        </text>

                        <polygon
                          points="36,84 84,84 114,114 6,114"
                          fill={getInteractiveFaceFill(bottomFace)}
                          stroke={getInteractiveFaceStroke(bottomFace)}
                          strokeWidth={selectedRegions.includes(bottomFace) ? 3 : 1.6}
                          className="cursor-pointer transition-all hover:opacity-85"
                          onClick={() => toggleFindingRegion(bottomFace)}
                        />
                        <text x="60" y="104" textAnchor="middle" className="pointer-events-none select-none fill-[#112A34] text-[12px] font-bold">
                          {faceShortLetter(bottomFace)}
                        </text>

                        <polygon
                          points="6,6 36,36 36,84 6,114"
                          fill={getInteractiveFaceFill(leftFace)}
                          stroke={getInteractiveFaceStroke(leftFace)}
                          strokeWidth={selectedRegions.includes(leftFace) ? 3 : 1.6}
                          className="cursor-pointer transition-all hover:opacity-85"
                          onClick={() => toggleFindingRegion(leftFace)}
                        />
                        <text x="21" y="64" textAnchor="middle" className="pointer-events-none select-none fill-[#112A34] text-[12px] font-bold">
                          {faceShortLetter(leftFace)}
                        </text>

                        <polygon
                          points="84,36 114,6 114,114 84,84"
                          fill={getInteractiveFaceFill(rightFace)}
                          stroke={getInteractiveFaceStroke(rightFace)}
                          strokeWidth={selectedRegions.includes(rightFace) ? 3 : 1.6}
                          className="cursor-pointer transition-all hover:opacity-85"
                          onClick={() => toggleFindingRegion(rightFace)}
                        />
                        <text x="99" y="64" textAnchor="middle" className="pointer-events-none select-none fill-[#112A34] text-[12px] font-bold">
                          {faceShortLetter(rightFace)}
                        </text>

                        <rect
                          x="36"
                          y="36"
                          width="48"
                          height="48"
                          rx="6"
                          fill={getInteractiveFaceFill('occlusal')}
                          stroke={getInteractiveFaceStroke('occlusal')}
                          strokeWidth={selectedRegions.includes('occlusal') ? 3 : 1.6}
                          className="cursor-pointer transition-all hover:opacity-85"
                          onClick={() => toggleFindingRegion('occlusal')}
                        />
                        <text x="60" y="65" textAnchor="middle" className="pointer-events-none select-none fill-[#112A34] text-[13px] font-bold">
                          O
                        </text>
                      </svg>
                      <span className="text-[11px] font-medium text-[#6C7A78]">
                        Vista de cima (5 faces)
                      </span>
                    </div>
                  </div>

                  <div className="w-full rounded-xl border border-[#D5E0DE] bg-white px-3 py-2 text-center">
                    <p className="text-[11px] font-medium text-[#6C7A78]">
                      Selecionado agora:
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-[#112A34]">
                      {selectedRegions.map((r) => REGION_LABELS[r]).join(' + ')}
                    </p>
                  </div>
                </div>
              </div>

              <form
                onSubmit={(e) => void handleSaveFinding(e)}
                className="lg:col-span-7 space-y-5"
              >
                <div className="space-y-2">
                  <Label>1. Achado, trauma ou procedimento</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {FINDING_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                          selectedPresetId === preset.id
                            ? 'border-[#259688] bg-[#259688] text-white'
                            : 'border-[#D5E0DE] bg-white text-[#112A34] hover:bg-[#EBF3F1]',
                        )}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>2. Situação clínica</Label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedStatus('planned')}
                      className={cn(
                        'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                        selectedStatus === 'planned'
                          ? 'border-[#D64545] bg-[#FDF0F0] text-[#A23B3B]'
                          : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                      )}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      A fazer (Problema)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedStatus('completed')}
                      className={cn(
                        'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors cursor-pointer',
                        selectedStatus === 'completed'
                          ? 'border-[#259688] bg-[#EBF3F1] text-[#1E7569]'
                          : 'border-[#D5E0DE] bg-white text-[#6C7A78] hover:bg-[#EBF3F1]/60',
                      )}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Já realizado
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tooth-modal-notes">
                    3. Observações (o que deverá ser feito ou o que já foi feito)
                  </Label>
                  <Textarea
                    id="tooth-modal-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex.: Lesão periapical na raiz mesial, planejar retratamento endodôntico..."
                    disabled={isWriteLocked || migrationPending}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#D5E0DE] pt-4">
                  <Button type="button" variant="outline" onClick={onClose}>
                    Fechar
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={
                      isWriteLocked ||
                      migrationPending ||
                      isSaving ||
                      selectedRegions.length === 0
                    }
                  >
                    <Plus className="h-4 w-4" />
                    {isSaving
                      ? 'Salvando...'
                      : selectedRegions.length > 1
                        ? `Salvar em ${selectedRegions.length} faces`
                        : `Salvar no dente ${toothNumber}`}
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Histórico Individual do Dente (sempre visível no rodapé do pop-up) */}
          {!isAbsent && (
            <div className="border-t border-[#D5E0DE] pt-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#6C7A78]">
                Histórico registrado no dente {toothNumber} ({records.length})
              </p>

              {records.length === 0 ? (
                <p className="text-xs text-[#6C7A78]">
                  Nenhuma marcação registrada neste dente ainda.
                </p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {records.map((rec) => {
                    const stMeta = STATUS_META[rec.status]
                    const condLabel = getConditionDisplayLabel(
                      rec.condition,
                      rec.region,
                    )
                    return (
                      <div
                        key={rec.id}
                        className="rounded-xl border border-[#D5E0DE] bg-[#F8FBFA] p-3 space-y-1.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={stMeta.badgeVariant}>
                              {stMeta.label}
                            </Badge>
                            <span className="text-xs font-bold text-[#112A34]">
                              {condLabel}
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-[#1E7569]">
                            {REGION_LABELS[rec.region]}
                          </span>
                        </div>

                        {rec.notes && (
                          <p className="text-xs text-[#112A34]">{rec.notes}</p>
                        )}

                        <div className="flex items-center justify-between gap-2 border-t border-[#D5E0DE]/70 pt-1.5">
                          <span className="text-[10px] text-[#6C7A78]">
                            {formatDateTimeBR(rec.created_at)}
                          </span>
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2.5 text-[11px]"
                              disabled={isWriteLocked || isUpdatingStatus}
                              onClick={() => onToggleStatus(rec)}
                            >
                              {rec.status === 'planned'
                                ? 'Concluir'
                                : 'Reabrir'}
                            </Button>
                            <button
                              type="button"
                              disabled={isWriteLocked || isDeleting}
                              onClick={() => onDeleteRecord(rec.id)}
                              aria-label="Excluir marcação"
                              className="rounded-full p-1 text-[#6C7A78] hover:bg-[#FDF0F0] hover:text-[#A23B3B] disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
