import type {
  OdontogramCondition,
  OdontogramRegion,
  OdontogramStatus,
} from '@/types/database'

export const UPPER_RIGHT_TEETH = [18, 17, 16, 15, 14, 13, 12, 11] as const
export const UPPER_LEFT_TEETH = [21, 22, 23, 24, 25, 26, 27, 28] as const
export const LOWER_RIGHT_TEETH = [48, 47, 46, 45, 44, 43, 42, 41] as const
export const LOWER_LEFT_TEETH = [31, 32, 33, 34, 35, 36, 37, 38] as const

export type ToothAnatomyKind = 'molar' | 'premolar' | 'canine' | 'incisor'

export function getToothAnatomyKind(toothNumber: number): ToothAnatomyKind {
  const unit = toothNumber % 10
  if (unit >= 6) return 'molar'
  if (unit >= 4) return 'premolar'
  if (unit === 3) return 'canine'
  return 'incisor'
}

export function isUpperTooth(toothNumber: number): boolean {
  return toothNumber < 30
}

export function getToothName(toothNumber: number): string {
  const unit = toothNumber % 10
  const arch = isUpperTooth(toothNumber) ? 'Superior' : 'Inferior'
  const side =
    toothNumber >= 11 && toothNumber <= 18
      ? 'Direito'
      : toothNumber >= 41 && toothNumber <= 48
        ? 'Direito'
        : 'Esquerdo'

  const names: Record<number, string> = {
    1: 'Incisivo Central',
    2: 'Incisivo Lateral',
    3: 'Canino',
    4: '1º Pré-molar',
    5: '2º Pré-molar',
    6: '1º Molar',
    7: '2º Molar',
    8: '3º Molar (Siso)',
  }

  return `${names[unit] ?? 'Dente'} ${arch} ${side}`
}

export const REGION_LABELS: Record<OdontogramRegion, string> = {
  root: 'Raiz / Canal',
  crown: 'Coroa',
  occlusal: 'Face Oclusal / Incisal',
  vestibular: 'Face Vestibular',
  lingual: 'Face Lingual / Palatina',
  mesial: 'Face Mesial',
  distal: 'Face Distal',
  whole: 'Dente Inteiro',
}

export const CONDITION_META: Record<
  OdontogramCondition,
  {
    label: string
    shortLabel: string
    defaultRegion: OdontogramRegion
    plannedColor: string
    completedColor: string
  }
> = {
  caries: {
    label: 'Cárie',
    shortLabel: 'Cárie',
    defaultRegion: 'occlusal',
    plannedColor: '#D64545',
    completedColor: '#259688',
  },
  endodontics: {
    label: 'Endodontia (Canal)',
    shortLabel: 'Canal',
    defaultRegion: 'root',
    plannedColor: '#D64545',
    completedColor: '#1E7569',
  },
  lesion: {
    label: 'Lesão Periapical / Abscesso',
    shortLabel: 'Lesão',
    defaultRegion: 'root',
    plannedColor: '#C04848',
    completedColor: '#259688',
  },
  fracture: {
    label: 'Fratura / Trauma',
    shortLabel: 'Fratura',
    defaultRegion: 'crown',
    plannedColor: '#D64545',
    completedColor: '#259688',
  },
  restoration: {
    label: 'Restauração',
    shortLabel: 'Restaur.',
    defaultRegion: 'occlusal',
    plannedColor: '#D64545',
    completedColor: '#2563EB',
  },
  prosthesis: {
    label: 'Prótese / Coroa Protética',
    shortLabel: 'Prótese',
    defaultRegion: 'crown',
    plannedColor: '#7C3AED',
    completedColor: '#2563EB',
  },
  implant: {
    label: 'Implante',
    shortLabel: 'Implante',
    defaultRegion: 'root',
    plannedColor: '#0284C7',
    completedColor: '#1E7569',
  },
  extraction: {
    label: 'Extração Indicada / Feita',
    shortLabel: 'Extração',
    defaultRegion: 'whole',
    plannedColor: '#C04848',
    completedColor: '#6C7A78',
  },
  absent: {
    label: 'Dente Ausente',
    shortLabel: 'Ausente',
    defaultRegion: 'whole',
    plannedColor: '#6C7A78',
    completedColor: '#6C7A78',
  },
  observation: {
    label: 'Observação Clínica',
    shortLabel: 'Obs.',
    defaultRegion: 'whole',
    plannedColor: '#0F766E',
    completedColor: '#259688',
  },
}

export const STATUS_META: Record<
  OdontogramStatus,
  { label: string; badgeVariant: 'rose' | 'teal' }
> = {
  planned: { label: 'A fazer', badgeVariant: 'rose' },
  completed: { label: 'Já realizado', badgeVariant: 'teal' },
}

export function getConditionDisplayLabel(
  condition: OdontogramCondition,
  region: OdontogramRegion,
): string {
  if (condition === 'fracture') {
    return region === 'root' ? 'Fratura radicular' : 'Fratura coronária'
  }
  return CONDITION_META[condition].label
}
