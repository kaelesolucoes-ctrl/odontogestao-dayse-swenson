import { cn } from '@/lib/cn'
import {
  CONDITION_META,
  getToothAnatomyKind,
  isUpperTooth,
} from '@/lib/odontogram'
import type { OdontogramRecord, OdontogramRegion } from '@/types/database'

interface OdontogramToothSvgProps {
  toothNumber: number
  records: OdontogramRecord[]
  isSelected: boolean
  selectedRegion?: OdontogramRegion | null
  onSelect: (toothNumber: number, region: OdontogramRegion) => void
}

function getRecordColor(record: OdontogramRecord): string {
  const meta = CONDITION_META[record.condition]
  return record.status === 'completed' ? meta.completedColor : meta.plannedColor
}

function findRegionRecord(
  records: OdontogramRecord[],
  region: OdontogramRegion,
): OdontogramRecord | undefined {
  // Prioriza registros "planned" (a fazer) sobre "completed" para chamar atenção visual
  const matching = records.filter(
    (r) => r.region === region || r.region === 'whole',
  )
  return matching.find((r) => r.status === 'planned') ?? matching[0]
}

export function OdontogramToothSvg({
  toothNumber,
  records,
  isSelected,
  selectedRegion,
  onSelect,
}: OdontogramToothSvgProps) {
  const kind = getToothAnatomyKind(toothNumber)
  const upper = isUpperTooth(toothNumber)
  const isRightSide =
    (toothNumber >= 11 && toothNumber <= 18) ||
    (toothNumber >= 41 && toothNumber <= 48)

  const rootRec = findRegionRecord(records, 'root')
  const crownRec = findRegionRecord(records, 'crown')

  const endoRec = records.find((r) => r.condition === 'endodontics')
  const lesionRec = records.find((r) => r.condition === 'lesion')
  const fractureRec = records.find((r) => r.condition === 'fracture')
  const implantRec = records.find((r) => r.condition === 'implant')
  const prosthesisRec = records.find((r) => r.condition === 'prosthesis')
  const absentOrExtractRec = records.find(
    (r) => r.condition === 'absent' || r.condition === 'extraction',
  )

  const isAbsent = absentOrExtractRec?.condition === 'absent'

  // Formas anatômicas no espaço 44 x 66 (com raiz apontando para CIMA; para arcada inferior espelhamos em Y)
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

  const rootFill = isAbsent
    ? '#F1F5F4'
    : rootRec
      ? `${getRecordColor(rootRec)}26`
      : '#FBFDFC'
  const rootStroke = isAbsent
    ? '#B7C6C3'
    : rootRec
      ? getRecordColor(rootRec)
      : '#8CA09C'

  const crownFill = isAbsent
    ? '#F1F5F4'
    : prosthesisRec
      ? `${getRecordColor(prosthesisRec)}28`
      : crownRec
        ? `${getRecordColor(crownRec)}26`
        : '#FFFFFF'
  const crownStroke = isAbsent
    ? '#B7C6C3'
    : prosthesisRec
      ? getRecordColor(prosthesisRec)
      : crownRec
        ? getRecordColor(crownRec)
        : '#556B67'

  // Faces da vista oclusal (de cima): espelhamento Mesial/Distal conforme quadrante
  const leftFace: OdontogramRegion = isRightSide ? 'distal' : 'mesial'
  const rightFace: OdontogramRegion = isRightSide ? 'mesial' : 'distal'
  const topFace: OdontogramRegion = upper ? 'vestibular' : 'lingual'
  const bottomFace: OdontogramRegion = upper ? 'lingual' : 'vestibular'

  const faceFill = (face: OdontogramRegion): string => {
    const rec = records.find((r) => r.region === face)
    if (!rec) return '#FFFFFF'
    return `${getRecordColor(rec)}CC`
  }

  const faceStroke = (face: OdontogramRegion): string => {
    if (isSelected && selectedRegion === face) return '#112A34'
    const rec = records.find((r) => r.region === face)
    return rec ? getRecordColor(rec) : '#9BB0AC'
  }

  const hasPending = records.some((r) => r.status === 'planned')
  const hasCompleted = records.some((r) => r.status === 'completed')

  const anatomySvg = (
    <svg
      viewBox="0 0 44 66"
      className="h-[62px] w-[42px] overflow-visible"
      aria-label={`Dente ${toothNumber} vista anatômica`}
    >
      <g transform={upper ? undefined : 'translate(0 66) scale(1 -1)'}>
        {/* Raiz clicável */}
        <path
          d={rootPath}
          fill={rootFill}
          stroke={rootStroke}
          strokeWidth={isSelected && selectedRegion === 'root' ? 2.2 : 1.4}
          strokeLinejoin="round"
          className="cursor-pointer transition-opacity hover:opacity-80"
          onClick={() => onSelect(toothNumber, 'root')}
        >
          <title>Dente {toothNumber} — Raiz / Canal</title>
        </path>

        {/* Coroa clicável */}
        <path
          d={crownPath}
          fill={crownFill}
          stroke={crownStroke}
          strokeWidth={isSelected && selectedRegion === 'crown' ? 2.2 : 1.5}
          strokeLinejoin="round"
          className="cursor-pointer transition-opacity hover:opacity-80"
          onClick={() => onSelect(toothNumber, 'crown')}
        >
          <title>Dente {toothNumber} — Coroa</title>
        </path>

        {/* Ilustração: Endodontia (linhas de canal na raiz) */}
        {endoRec && (
          <g
            stroke={getRecordColor(endoRec)}
            strokeWidth="2.1"
            strokeLinecap="round"
            pointerEvents="none"
          >
            {kind === 'molar' ? (
              <>
                <line x1="14" y1="10" x2="17" y2="39" />
                <line x1="30" y1="11" x2="27" y2="39" />
              </>
            ) : (
              <line x1="22" y1="9" x2="22" y2="41" />
            )}
          </g>
        )}

        {/* Ilustração: Lesão Periapical no ápice da raiz */}
        {lesionRec && (
          <circle
            cx="22"
            cy="5"
            r="4.2"
            fill={`${getRecordColor(lesionRec)}45`}
            stroke={getRecordColor(lesionRec)}
            strokeWidth="1.5"
            pointerEvents="none"
          />
        )}

        {/* Ilustração: Implante (rosca na raiz) */}
        {implantRec && (
          <g
            stroke={getRecordColor(implantRec)}
            strokeWidth="1.6"
            strokeLinecap="round"
            pointerEvents="none"
          >
            <line x1="22" y1="10" x2="22" y2="34" />
            <line x1="17" y1="15" x2="27" y2="15" />
            <line x1="17" y1="21" x2="27" y2="21" />
            <line x1="17" y1="27" x2="27" y2="27" />
          </g>
        )}

        {/* Ilustração: Fratura / Trauma na coroa */}
        {fractureRec && (
          <polyline
            points="15,41 21,47 18,52 27,59"
            fill="none"
            stroke={getRecordColor(fractureRec)}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {/* Ilustração: Extração indicada / Ausente (X sobre o dente) */}
        {absentOrExtractRec && (
          <g
            stroke={getRecordColor(absentOrExtractRec)}
            strokeWidth="2.2"
            strokeLinecap="round"
            pointerEvents="none"
          >
            <line x1="9" y1="14" x2="35" y2="56" />
            <line x1="35" y1="14" x2="9" y2="56" />
          </g>
        )}
      </g>
    </svg>
  )

  const occlusalSvg = (
    <svg
      viewBox="0 0 36 36"
      className="h-8 w-8"
      aria-label={`Dente ${toothNumber} vista oclusal`}
    >
      {/* Topo */}
      <polygon
        points="2,2 34,2 25,11 11,11"
        fill={faceFill(topFace)}
        stroke={faceStroke(topFace)}
        strokeWidth="1.2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect(toothNumber, topFace)}
      >
        <title>Dente {toothNumber} — {topFace}</title>
      </polygon>
      {/* Base */}
      <polygon
        points="11,25 25,25 34,34 2,34"
        fill={faceFill(bottomFace)}
        stroke={faceStroke(bottomFace)}
        strokeWidth="1.2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect(toothNumber, bottomFace)}
      >
        <title>Dente {toothNumber} — {bottomFace}</title>
      </polygon>
      {/* Esquerda */}
      <polygon
        points="2,2 11,11 11,25 2,34"
        fill={faceFill(leftFace)}
        stroke={faceStroke(leftFace)}
        strokeWidth="1.2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect(toothNumber, leftFace)}
      >
        <title>Dente {toothNumber} — {leftFace}</title>
      </polygon>
      {/* Direita */}
      <polygon
        points="25,11 34,2 34,34 25,25"
        fill={faceFill(rightFace)}
        stroke={faceStroke(rightFace)}
        strokeWidth="1.2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect(toothNumber, rightFace)}
      >
        <title>Dente {toothNumber} — {rightFace}</title>
      </polygon>
      {/* Centro (Oclusal / Incisal) */}
      <rect
        x="11"
        y="11"
        width="14"
        height="14"
        rx="2"
        fill={faceFill('occlusal')}
        stroke={faceStroke('occlusal')}
        strokeWidth="1.2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect(toothNumber, 'occlusal')}
      >
        <title>Dente {toothNumber} — Oclusal / Incisal</title>
      </rect>
    </svg>
  )

  return (
    <div
      className={cn(
        'flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all',
        isSelected
          ? 'border-[#259688] bg-[#EBF3F1] shadow-xs ring-2 ring-[#259688]/25'
          : 'border-transparent hover:border-[#D5E0DE] hover:bg-[#EBF3F1]/45',
      )}
    >
      {upper ? (
        <>
          <button
            type="button"
            onClick={() => onSelect(toothNumber, 'whole')}
            className="flex items-center gap-1 text-[11px] font-bold tabular-nums text-[#112A34] cursor-pointer"
          >
            {toothNumber}
            {hasPending && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#D64545]" />
            )}
            {!hasPending && hasCompleted && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#259688]" />
            )}
          </button>
          {anatomySvg}
          {occlusalSvg}
        </>
      ) : (
        <>
          {occlusalSvg}
          {anatomySvg}
          <button
            type="button"
            onClick={() => onSelect(toothNumber, 'whole')}
            className="flex items-center gap-1 text-[11px] font-bold tabular-nums text-[#112A34] cursor-pointer"
          >
            {toothNumber}
            {hasPending && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#D64545]" />
            )}
            {!hasPending && hasCompleted && (
              <span className="h-1.5 w-1.5 rounded-full bg-[#259688]" />
            )}
          </button>
        </>
      )}
    </div>
  )
}
