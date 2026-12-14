/**
 * Escapa caracteres curinga do LIKE/ILIKE do PostgreSQL (`\`, `%`, `_`)
 * para que a busca trate a entrada do usuário como texto literal.
 */
export function escapeLikePattern(value: string): string {
    return value.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}
