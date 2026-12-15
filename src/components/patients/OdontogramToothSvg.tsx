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

  const absentRec = records.find((r) => r.condition === 'absent')
  const isAbsent = Boolean(absentRec)

  const rootRec = findRegionRecord(records, 'root')
  const crownRec = findRegionRecord(records, 'crown')

  const endoRec = records.find((r) => r.condition === 'endodontics')
  const lesionRec = records.find((r) => r.condition === 'lesion')
  const crownFractureRec = records.find(
    (r) => r.condition === 'fracture' && r.region !== 'root',
  )
  const rootFractureRec = records.find(
    (r) => r.condition === 'fracture' && r.region === 'root',
  )
  const implantRec = records.find((r) => r.condition === 'implant')
  const prosthesisRec = records.find((r) => r.condition === 'prosthesis')
  const extractionRec = records.find((r) => r.condition === 'extraction')
  const cariesRecords = records.filter((r) => r.condition === 'caries')
  const restorationRecords = records.filter((r) => r.condition === 'restoration')

  // Formas anatômicas no espaço 44 x 66 (raiz para CIMA; arcada inferior espelhada em Y)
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

  const rootFill = rootRec ? `${getRecordColor(rootRec)}26` : '#EBF3F1'
  const rootStroke = rootRec ? getRecordColor(rootRec) : '#8CA09C'

  const crownFill = prosthesisRec
    ? `${getRecordColor(prosthesisRec)}28`
    : crownRec
      ? `${getRecordColor(crownRec)}22`
      : '#FFFFFF'
  const crownStroke = prosthesisRec
    ? getRecordColor(prosthesisRec)
    : crownRec
      ? getRecordColor(crownRec)
      : '#556B67'

  // Faces da vista oclusal (de cima)
  const leftFace: OdontogramRegion = isRightSide ? 'distal' : 'mesial'
  const rightFace: OdontogramRegion = isRightSide ? 'mesial' : 'distal'
  const topFace: OdontogramRegion = upper ? 'vestibular' : 'lingual'
  const bottomFace: OdontogramRegion = upper ? 'lingual' : 'vestibular'

  const faceRecord = (face: OdontogramRegion) => {
    const matches = records.filter((r) => r.region === face)
    return matches.find((r) => r.status === 'planned') ?? matches[0]
  }

  const faceFill = (face: OdontogramRegion): string => {
    const rec = faceRecord(face)
    if (!rec) return '#FFFFFF'
    if (rec.condition === 'caries') return `${getRecordColor(rec)}30`
    return `${getRecordColor(rec)}BB`
  }

  const faceStroke = (face: OdontogramRegion): string => {
    if (isSelected && selectedRegion === face) return '#112A34'
    const rec = faceRecord(face)
    return rec ? getRecordColor(rec) : '#9BB0AC'
  }

  const faceStrokeWidth = (face: OdontogramRegion): number => {
    const rec = faceRecord(face)
    if (isSelected && selectedRegion === face) return 2
    if (rec?.condition === 'caries') return 2
    return 1.2
  }

  const hasPending = records.some((r) => r.status === 'planned')
  const hasCompleted = records.some(
    (r) => r.status === 'completed' && r.condition !== 'absent',
  )

  // Dente Ausente: espaço anatômico vazio (clicável para restaurar) + quadrado tracejado com X no geométrico
  const anatomySvg = isAbsent ? (
    <button
      type="button"
      onClick={() => onSelect(toothNumber, 'whole')}
      title={`Dente ${toothNumber} ausente — clique para restaurar ou ver detalhes`}
      className="flex h-[62px] w-[42px] items-center justify-center rounded-lg border border-dashed border-[#D5E0DE] bg-transparent text-[9px] font-medium text-[#6C7A78]/65 transition-colors hover:border-[#259688] hover:text-[#1E7569] cursor-pointer"
    >
      Ausente
    </button>
  ) : (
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

        {/* Ilustração anatômica de Cárie nas regiões marcadas da coroa */}
        {cariesRecords.map((c) => {
          const color = getRecordColor(c)
          if (c.region === 'occlusal' || c.region === 'crown' || c.region === 'whole') {
            return (
              <ellipse
                key={c.id}
                cx="22"
                cy="57"
                rx="6.5"
                ry="3"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          if (c.region === leftFace) {
            return (
              <circle
                key={c.id}
                cx="12"
                cy="49"
                r="3.2"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          if (c.region === rightFace) {
            return (
              <circle
                key={c.id}
                cx="32"
                cy="49"
                r="3.2"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          return (
            <circle
              key={c.id}
              cx="22"
              cy="47"
              r="3.2"
              fill={color}
              pointerEvents="none"
            />
          )
        })}

        {/* Ilustração anatômica de Restauração nas bordas da coroa */}
        {restorationRecords.map((r) => {
          const color = getRecordColor(r)
          if (r.region === 'occlusal' || r.region === 'crown' || r.region === 'whole') {
            return (
              <ellipse
                key={r.id}
                cx="22"
                cy="58"
                rx="6.8"
                ry="2.8"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          if (r.region === leftFace) {
            return (
              <ellipse
                key={r.id}
                cx="10.5"
                cy="49"
                rx="2.6"
                ry="4.2"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          if (r.region === rightFace) {
            return (
              <ellipse
                key={r.id}
                cx="33.5"
                cy="49"
                rx="2.6"
                ry="4.2"
                fill={color}
                pointerEvents="none"
              />
            )
          }
          return (
            <circle
              key={r.id}
              cx="22"
              cy="47"
              r="3.2"
              fill={color}
              pointerEvents="none"
            />
          )
        })}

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

        {/* Ilustração: Fratura Coronária (trinca vermelha na coroa) */}
        {crownFractureRec && (
          <polyline
            points="17,40 23,46 19,51 26,58"
            fill="none"
            stroke={getRecordColor(crownFractureRec)}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {/* Ilustração: Fratura Radicular (trinca vermelha na raiz, abaixo da gengiva) */}
        {rootFractureRec && (
          <polyline
            points="13,25 18,22 20,27 25,24"
            fill="none"
            stroke={getRecordColor(rootFractureRec)}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}

        {/* Ilustração: Extração indicada (X vermelho sobre o dente) */}
        {extractionRec && (
          <g
            stroke={getRecordColor(extractionRec)}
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

  const occlusalSvg = isAbsent ? (
    <svg
      viewBox="0 0 36 36"
      className="h-8 w-8 cursor-pointer"
      aria-label={`Dente ${toothNumber} ausente`}
      onClick={() => onSelect(toothNumber, 'whole')}
    >
      <rect
        x="3"
        y="3"
        width="30"
        height="30"
        rx="6"
        fill="#F8FBFA"
        stroke="#B4C2BF"
        strokeWidth="1.4"
        strokeDasharray="3.5 2.5"
      />
      <line
        x1="8"
        y1="8"
        x2="28"
        y2="28"
        stroke="#9BA9A6"
        strokeWidth="1.5"
        strokeDasharray="3 2"
        strokeLinecap="round"
      />
      <line
        x1="28"
        y1="8"
        x2="8"
        y2="28"
        stroke="#9BA9A6"
        strokeWidth="1.5"
        strokeDasharray="3 2"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <div className="relative flex flex-col items-center">
      {/* Indicador geométrico de Fratura Radicular (ziguezague na borda da raiz) */}
      {rootFractureRec && upper && (
        <svg viewBox="0 0 16 10" className="-mb-1 h-2.5 w-4" aria-hidden="true">
          <polyline
            points="6,9 10,6 5,3 9,1"
            fill="none"
            stroke={getRecordColor(rootFractureRec)}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}

      <svg
        viewBox="0 0 36 36"
        className="h-8 w-8"
        aria-label={`Dente ${toothNumber} vista oclusal`}
      >
        <polygon
          points="2,2 34,2 25,11 11,11"
          fill={faceFill(topFace)}
          stroke={faceStroke(topFace)}
          strokeWidth={faceStrokeWidth(topFace)}
          className="cursor-pointer hover:opacity-80"
          onClick={() => onSelect(toothNumber, topFace)}
        >
          <title>Dente {toothNumber} — {topFace}</title>
        </polygon>
        <polygon
          points="11,25 25,25 34,34 2,34"
          fill={faceFill(bottomFace)}
          stroke={faceStroke(bottomFace)}
          strokeWidth={faceStrokeWidth(bottomFace)}
          className="cursor-pointer hover:opacity-80"
          onClick={() => onSelect(toothNumber, bottomFace)}
        >
          <title>Dente {toothNumber} — {bottomFace}</title>
        </polygon>
        <polygon
          points="2,2 11,11 11,25 2,34"
          fill={faceFill(leftFace)}
          stroke={faceStroke(leftFace)}
          strokeWidth={faceStrokeWidth(leftFace)}
          className="cursor-pointer hover:opacity-80"
          onClick={() => onSelect(toothNumber, leftFace)}
        >
          <title>Dente {toothNumber} — {leftFace}</title>
        </polygon>
        <polygon
          points="25,11 34,2 34,34 25,25"
          fill={faceFill(rightFace)}
          stroke={faceStroke(rightFace)}
          strokeWidth={faceStrokeWidth(rightFace)}
          className="cursor-pointer hover:opacity-80"
          onClick={() => onSelect(toothNumber, rightFace)}
        >
          <title>Dente {toothNumber} — {rightFace}</title>
        </polygon>
        <rect
          x="11"
          y="11"
          width="14"
          height="14"
          rx="2"
          fill={faceFill('occlusal')}
          stroke={faceStroke('occlusal')}
          strokeWidth={faceStrokeWidth('occlusal')}
          className="cursor-pointer hover:opacity-80"
          onClick={() => onSelect(toothNumber, 'occlusal')}
        >
          <title>Dente {toothNumber} — Oclusal / Incisal</title>
        </rect>

        {/* Indicador geométrico de Fratura Coronária (ziguezague vermelho horizontal) */}
        {crownFractureRec && (
          <polyline
            points="3,19 9,14 14,21 20,14 26,21 33,16"
            fill="none"
            stroke={getRecordColor(crownFractureRec)}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}
      </svg>

      {rootFractureRec && !upper && (
        <svg viewBox="0 0 16 10" className="-mt-1 h-2.5 w-4" aria-hidden="true">
          <polyline
            points="6,1 10,4 5,7 9,9"
            fill="none"
            stroke={getRecordColor(rootFractureRec)}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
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
            className={cn(
              'flex items-center gap-1 text-[11px] font-bold tabular-nums cursor-pointer',
              isAbsent ? 'text-[#6C7A78] line-through' : 'text-[#112A34]',
            )}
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
            className={cn(
              'flex items-center gap-1 text-[11px] font-bold tabular-nums cursor-pointer',
              isAbsent ? 'text-[#6C7A78] line-through' : 'text-[#112A34]',
            )}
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
