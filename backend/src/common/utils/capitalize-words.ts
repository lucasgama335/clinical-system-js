/**
 * Capitaliza a primeira letra de cada palavra (suportando acentos e caracteres Unicode),
 * preservando separadores/pontuação e normalizando espaços múltiplos internos.
 */
export function capitalizeWords(value: string): string {
    return value
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/(^|[\s/\\()[\]"'.,:;!?-]+)([\p{L}\p{N}])/gu, (_match, separator: string, firstChar: string) => {
            return `${separator}${firstChar.toLocaleUpperCase('pt-BR')}`;
        });
}