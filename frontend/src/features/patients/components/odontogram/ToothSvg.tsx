import type { OdontogramSurfaceKey, OdontogramToothData } from '@/features/patients/types';
import {
    getToothAnatomicalName,
    SURFACE_CONDITION_META,
    SURFACE_LABELS,
    TOOTH_STATUS_META,
} from '@/features/patients/utils/odontogram';
import { cn } from '@/shared/utils/cn';

interface ToothSvgProps {
    code: string;
    data: OdontogramToothData;
    isSelected: boolean;
    disabled?: boolean;
    onSelectTooth: (code: string) => void;
    onClickSurface: (code: string, surface: OdontogramSurfaceKey) => void;
}

function resolveQuadrantSurfaces(code: string): {
    top: OdontogramSurfaceKey;
    bottom: OdontogramSurfaceKey;
    left: OdontogramSurfaceKey;
    right: OdontogramSurfaceKey;
} {
    const q = code[0];
    const isUpper = q === '1' || q === '2' || q === '5' || q === '6';
    const isScreenLeft = q === '1' || q === '4' || q === '5' || q === '8';

    return {
        top: isUpper ? 'vestibular' : 'lingual',
        bottom: isUpper ? 'lingual' : 'vestibular',
        left: isScreenLeft ? 'distal' : 'mesial',
        right: isScreenLeft ? 'mesial' : 'distal',
    };
}

export function ToothSvg({
    code,
    data,
    isSelected,
    disabled = false,
    onSelectTooth,
    onClickSurface,
}: ToothSvgProps) {
    const orient = resolveQuadrantSurfaces(code);
    const hasNotes = Boolean(data.notes?.trim());
    const toothName = getToothAnatomicalName(code);
    const isMissingOrUnerupted = data.status === 'missing' || data.status === 'unerupted';
    const isUpper = code[0] === '1' || code[0] === '2' || code[0] === '5' || code[0] === '6';

    const fillOf = (surface: OdontogramSurfaceKey) =>
        SURFACE_CONDITION_META[data.surfaces[surface]].fillHex;

    const handleSurfaceClick = (e: React.MouseEvent, surface: OdontogramSurfaceKey) => {
        e.stopPropagation();
        if (disabled) {
            onSelectTooth(code);
            return;
        }
        onClickSurface(code, surface);
    };

    const codeLabel = (
        <div className="flex items-center justify-center gap-1">
            <span
                className={cn(
                    'font-mono text-[11px] font-bold tabular-nums leading-none',
                    isSelected
                        ? 'text-brand-700 dark:text-brand-300'
                        : 'text-slate-700 dark:text-slate-300',
                )}
            >
                {code}
            </span>
            {hasNotes && (
                <span
                    title="Dente possui observações"
                    className="h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0"
                />
            )}
        </div>
    );

    const statusBadge =
        data.status !== 'present' ? (
            <span
                className="text-[9px] font-semibold leading-none truncate max-w-13 text-center"
                style={{ color: TOOTH_STATUS_META[data.status].colorHex }}
            >
                {TOOTH_STATUS_META[data.status].shortLabel}
            </span>
        ) : (
            <span className="text-[9px] leading-none text-transparent select-none">.</span>
        );

    return (
        <div
            onClick={() => onSelectTooth(code)}
            role="button"
            tabIndex={0}
            aria-label={`Dente ${code} — ${toothName}`}
            aria-pressed={isSelected}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectTooth(code);
                }
            }}
            className={cn(
                'group flex flex-col items-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600',
                isSelected
                    ? 'border-brand-600 bg-brand-50/70 shadow-xs dark:border-brand-400 dark:bg-brand-500/15'
                    : 'border-transparent hover:border-slate-200 hover:bg-slate-50/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/40',
            )}
        >
            {isUpper && codeLabel}

            <svg
                viewBox="0 0 60 60"
                className={cn(
                    'h-11 w-11 sm:h-12 sm:w-12 shrink-0 transition-opacity',
                    isMissingOrUnerupted && 'opacity-65',
                )}
            >
                <polygon
                    points="2,2 58,2 42,18 18,18"
                    fill={fillOf(orient.top)}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={(e) => handleSurfaceClick(e, orient.top)}
                >
                    <title>{`${code} · ${SURFACE_LABELS[orient.top]}: ${SURFACE_CONDITION_META[data.surfaces[orient.top]].label}`}</title>
                </polygon>

                <polygon
                    points="18,42 42,42 58,58 2,58"
                    fill={fillOf(orient.bottom)}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={(e) => handleSurfaceClick(e, orient.bottom)}
                >
                    <title>{`${code} · ${SURFACE_LABELS[orient.bottom]}: ${SURFACE_CONDITION_META[data.surfaces[orient.bottom]].label}`}</title>
                </polygon>

                <polygon
                    points="2,2 18,18 18,42 2,58"
                    fill={fillOf(orient.left)}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={(e) => handleSurfaceClick(e, orient.left)}
                >
                    <title>{`${code} · ${SURFACE_LABELS[orient.left]}: ${SURFACE_CONDITION_META[data.surfaces[orient.left]].label}`}</title>
                </polygon>

                <polygon
                    points="58,2 58,58 42,42 42,18"
                    fill={fillOf(orient.right)}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={(e) => handleSurfaceClick(e, orient.right)}
                >
                    <title>{`${code} · ${SURFACE_LABELS[orient.right]}: ${SURFACE_CONDITION_META[data.surfaces[orient.right]].label}`}</title>
                </polygon>

                <rect
                    x="18"
                    y="18"
                    width="24"
                    height="24"
                    fill={fillOf('occlusal')}
                    stroke="#64748b"
                    strokeWidth="1.5"
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    onClick={(e) => handleSurfaceClick(e, 'occlusal')}
                >
                    <title>{`${code} · ${SURFACE_LABELS.occlusal}: ${SURFACE_CONDITION_META[data.surfaces.occlusal].label}`}</title>
                </rect>

                {data.status === 'crown' && (
                    <circle
                        cx="30"
                        cy="30"
                        r="26"
                        fill="none"
                        stroke="#4f46e5"
                        strokeWidth="3"
                        className="pointer-events-none"
                    />
                )}

                {data.status === 'unerupted' && (
                    <rect
                        x="3"
                        y="3"
                        width="54"
                        height="54"
                        rx="6"
                        fill="none"
                        stroke="#0d9488"
                        strokeWidth="2.5"
                        strokeDasharray="5 3"
                        className="pointer-events-none"
                    />
                )}

                {data.status === 'endodontics' && (
                    <polygon
                        points="30,22 38,38 22,38"
                        fill="#9333ea"
                        fillOpacity="0.85"
                        stroke="#ffffff"
                        strokeWidth="1"
                        className="pointer-events-none"
                    />
                )}

                {data.status === 'implant' && (
                    <g className="pointer-events-none" stroke="#0891b2" strokeWidth="2.5">
                        <line x1="22" y1="23" x2="38" y2="23" />
                        <line x1="30" y1="23" x2="30" y2="39" />
                        <line x1="24" y1="29" x2="36" y2="29" />
                        <line x1="25" y1="35" x2="35" y2="35" />
                    </g>
                )}

                {(data.status === 'missing' || data.status === 'extraction_indicated') && (
                    <g
                        className="pointer-events-none"
                        stroke={data.status === 'extraction_indicated' ? '#dc2626' : '#475569'}
                        strokeWidth="3.5"
                        strokeLinecap="round"
                    >
                        <line x1="10" y1="10" x2="50" y2="50" />
                        <line x1="50" y1="10" x2="10" y2="50" />
                    </g>
                )}
            </svg>

            {!isUpper && codeLabel}
            {statusBadge}
        </div>
    );
}
