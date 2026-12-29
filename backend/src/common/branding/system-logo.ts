import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SYSTEM_LOGO_RELATIVE_PATHS = [
    path.join('src', 'assets', 'brand', 'logo.png'),
    path.join('dist', 'src', 'assets', 'brand', 'logo.png'),
    path.join('backend', 'src', 'assets', 'brand', 'logo.png'),
    path.join('backend', 'dist', 'src', 'assets', 'brand', 'logo.png'),
];

let cachedLogo: Buffer | null | undefined;

/**
 * Retorna o PNG da logo do sistema usado nos PDFs gerados pelo backend.
 * Em ambientes sem o arquivo, retorna null para permitir o fallback textual do cabeçalho.
 */
export function getSystemLogoPng(): Buffer | null {
    if (cachedLogo !== undefined) {
        return cachedLogo;
    }

    for (const relativePath of SYSTEM_LOGO_RELATIVE_PATHS) {
        const candidate = path.resolve(process.cwd(), relativePath);
        try {
            if (!existsSync(candidate)) {
                continue;
            }
            const file = readFileSync(candidate);
            if (file.byteLength > 0) {
                cachedLogo = file;
                return cachedLogo;
            }
        } catch {
            // Tenta o próximo caminho; o PDF continua sendo gerado sem logo.
        }
    }

    cachedLogo = null;
    return cachedLogo;
}
