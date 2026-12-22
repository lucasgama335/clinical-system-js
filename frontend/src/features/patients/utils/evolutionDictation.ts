export interface InsertDictationTextParams {
    currentValue: string;
    index: number;
    chunk: string;
    maxLength: number;
    /**
     * Fim do trecho a ser substituído pelo primeiro bloco ditado. Quando ausente,
     * o texto é apenas inserido na posição `index`.
     */
    replaceEndIndex?: number;
}

export interface InsertDictationTextResult {
    value: string;
    nextIndex: number;
    insertedLength: number;
    truncated: boolean;
}

const NO_SPACE_BEFORE_PATTERN = /^[,.;:!?…)\]]/;

function clampIndex(value: number, length: number): number {
    if (!Number.isFinite(value)) return length;
    return Math.min(Math.max(Math.trunc(value), 0), length);
}

export function insertDictationText({
    currentValue,
    index,
    chunk,
    maxLength,
    replaceEndIndex,
}: InsertDictationTextParams): InsertDictationTextResult | null {
    const normalizedChunk = chunk.replace(/\s+/g, ' ').trim();
    if (normalizedChunk.length === 0) return null;

    const start = clampIndex(index, currentValue.length);
    const rawEnd =
        replaceEndIndex === undefined ? start : clampIndex(replaceEndIndex, currentValue.length);
    const end = Math.max(start, rawEnd);
    const before = currentValue.slice(0, start);
    const after = currentValue.slice(end);

    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace =
        after.length > 0 && !/^\s/.test(after) && !NO_SPACE_BEFORE_PATTERN.test(after);
    const leading = needsLeadingSpace ? ' ' : '';
    const trailing = needsTrailingSpace ? ' ' : '';

    const available = maxLength - before.length - after.length - leading.length - trailing.length;
    if (available <= 0) return null;

    const truncated = normalizedChunk.length > available;
    const piece = truncated ? normalizedChunk.slice(0, available).trimEnd() : normalizedChunk;
    const insertedLength = leading.length + piece.length + trailing.length;
    if (piece.length === 0) return null;

    return {
        value: `${before}${leading}${piece}${trailing}${after}`,
        nextIndex: start + insertedLength,
        insertedLength,
        truncated,
    };
}
