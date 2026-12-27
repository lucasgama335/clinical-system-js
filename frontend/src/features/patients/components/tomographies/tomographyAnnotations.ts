import type {
    TomographyAnnotation,
    TomographyAnnotationTool,
    TomographyAnnotationView,
} from '../../schemas/tomographySchemas';

export type AnnotationTool = TomographyAnnotationTool;

export type AnnotationViewKey = TomographyAnnotationView;

export type AnnotationPoint = [number, number, number];

export type ViewerAnnotation = TomographyAnnotation;

export interface AnnotationColorOption {
    id: string;
    label: string;
    value: string;
}

export const ANNOTATION_COLORS: readonly AnnotationColorOption[] = [
    { id: 'yellow', label: 'Amarelo', value: '#facc15' },
    { id: 'red', label: 'Vermelho', value: '#ef4444' },
    { id: 'green', label: 'Verde', value: '#22c55e' },
    { id: 'blue', label: 'Azul', value: '#38bdf8' },
    { id: 'white', label: 'Branco', value: '#ffffff' },
    { id: 'purple', label: 'Roxo', value: '#a78bfa' },
];

export const DEFAULT_ANNOTATION_COLOR = ANNOTATION_COLORS[0]!.value;
export const DEFAULT_ANNOTATION_LINE_WIDTH = 3;
export const MIN_ANNOTATION_LINE_WIDTH = 1;
export const MAX_ANNOTATION_LINE_WIDTH = 10;
export const MAX_ANNOTATION_POINTS = 3000;

export function createAnnotationId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `annotation-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getTextAnnotationFontSize(lineWidth: number): number {
    return 14 + Math.max(0, lineWidth - MIN_ANNOTATION_LINE_WIDTH) * 2;
}
