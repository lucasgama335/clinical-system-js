import { cn } from '@/shared/utils/cn';
import {
    ArrowUpRight,
    Circle,
    Eraser,
    Palette,
    Pencil,
    Redo2,
    Square,
    Type,
    Undo2,
} from 'lucide-react';
import {
    ANNOTATION_COLORS,
    MAX_ANNOTATION_LINE_WIDTH,
    MIN_ANNOTATION_LINE_WIDTH,
    type AnnotationTool,
} from './tomographyAnnotations';

interface TomographyAnnotationToolbarProps {
    activeTool: AnnotationTool;
    onToolChange: (tool: AnnotationTool) => void;
    color: string;
    onColorChange: (color: string) => void;
    lineWidth: number;
    onLineWidthChange: (lineWidth: number) => void;
    canUndo: boolean;
    canRedo: boolean;
    canClear: boolean;
    onUndo: () => void;
    onRedo: () => void;
    onClear: () => void;
}

const ANNOTATION_TOOL_BUTTONS: ReadonlyArray<{
    id: AnnotationTool;
    label: string;
    icon: typeof Pencil;
}> = [
    { id: 'pen', label: 'Caneta', icon: Pencil },
    { id: 'rect', label: 'Retângulo', icon: Square },
    { id: 'ellipse', label: 'Elipse', icon: Circle },
    { id: 'arrow', label: 'Seta', icon: ArrowUpRight },
    { id: 'text', label: 'Texto', icon: Type },
];

export function TomographyAnnotationToolbar({
    activeTool,
    onToolChange,
    color,
    onColorChange,
    lineWidth,
    onLineWidthChange,
    canUndo,
    canRedo,
    canClear,
    onUndo,
    onRedo,
    onClear,
}: TomographyAnnotationToolbarProps) {
    const actionButtonClass =
        'inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-700 hover:text-white cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-700 disabled:hover:bg-slate-800/70 disabled:hover:text-slate-200';

    return (
        <div
            className="flex flex-wrap items-center gap-x-2 gap-y-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2"
            role="toolbar"
            aria-label="Ferramentas de anotação"
        >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                Anotação
            </span>
            <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tipo de anotação">
                {ANNOTATION_TOOL_BUTTONS.map((item) => {
                    const Icon = item.icon;
                    const active = item.id === activeTool;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => onToolChange(item.id)}
                            aria-pressed={active}
                            title={item.label}
                            className={cn(
                                'inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
                                active
                                    ? 'border-brand-400 bg-brand-600 text-white shadow-sm'
                                    : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:border-slate-500 hover:bg-slate-700',
                            )}
                        >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                            {item.label}
                        </button>
                    );
                })}
            </div>

            <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />

            <div className="flex items-center gap-1.5" role="group" aria-label="Cor da anotação">
                {ANNOTATION_COLORS.map((option) => {
                    const active = option.value === color;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            onClick={() => onColorChange(option.value)}
                            aria-label={`Cor ${option.label.toLowerCase()}`}
                            aria-pressed={active}
                            title={option.label}
                            className={cn(
                                'h-5 w-5 rounded-full border transition-transform cursor-pointer',
                                active
                                    ? 'scale-110 border-white ring-2 ring-white/70 ring-offset-1 ring-offset-slate-900'
                                    : 'border-white/30 hover:scale-105',
                            )}
                            style={{ backgroundColor: option.value }}
                        />
                    );
                })}
            </div>

            <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />

            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-300">
                Espessura
                <input
                    type="range"
                    min={MIN_ANNOTATION_LINE_WIDTH}
                    max={MAX_ANNOTATION_LINE_WIDTH}
                    step={1}
                    value={lineWidth}
                    onChange={(event) => onLineWidthChange(Number(event.target.value))}
                    aria-label="Espessura do traço"
                    className="h-1.5 w-24 cursor-pointer"
                    style={{ accentColor: color }}
                />
                <span className="w-4 text-center text-xs font-semibold tabular-nums text-slate-200">
                    {lineWidth}
                </span>
            </label>

            <span className="hidden h-5 w-px bg-slate-700 sm:inline-block" />

            <div
                className="flex flex-wrap items-center gap-1.5 sm:ml-auto"
                role="group"
                aria-label="Histórico de anotações"
            >
                <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    className={actionButtonClass}
                    title="Desfazer última anotação"
                >
                    <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Desfazer
                </button>
                <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    className={actionButtonClass}
                    title="Refazer anotação desfeita"
                >
                    <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Refazer
                </button>
                <button
                    type="button"
                    onClick={onClear}
                    disabled={!canClear}
                    className={actionButtonClass}
                    title="Limpar todas as anotações"
                >
                    <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                    Limpar
                </button>
            </div>
        </div>
    );
}
