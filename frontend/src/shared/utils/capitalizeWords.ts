/**
 * Normaliza espaços e formata cada palavra com a primeira letra em maiúsculo
 * e as demais em minúsculo (suportando acentos e caracteres Unicode em pt-BR).
 */
export function capitalizeWords(value: string): string {
    return value
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('pt-BR')
        .replace(
            /(^|[\s/\\()[\]"'.,:;!?-]+)([\p{L}\p{N}])/gu,
            (_match, separator: string, firstChar: string) => {
                return `${separator}${firstChar.toLocaleUpperCase('pt-BR')}`;
            },
        );
}

/**
 * Alias semântico para nomes próprios — compartilha a mesma regra de capitalizeWords.
 */
export const capitalizeName = capitalizeWords;
