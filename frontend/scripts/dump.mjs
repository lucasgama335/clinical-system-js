/* eslint-disable no-undef */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

const OUT_DIR = 'dumps';
const WARN_SIZE_KB = 85; // acima disso há risco de truncar no upload
const IGNORE = '**/*.spec.*,**/*.test.*,**/tests/**,**/__tests__/**';

const CHUNKS = [
    {
        name: 'frontend-01-core',
        include:
            'src/main.tsx,src/index.css,index.html,src/app/**,src/shared/**,package.json,tsconfig*.json,vite.config.ts',
    },
    {
        name: 'frontend-02-auth-profile-dashboard',
        include:
            'src/features/auth/**,src/features/consents/**,src/features/profile/**,src/features/dashboard/**',
    },
    {
        name: 'frontend-03-access-control',
        include:
            'src/features/users/**,src/features/departments/**,src/features/permissions/**,src/features/audit-logs/**',
    },
    {
        name: 'frontend-04-patients-core',
        include:
            'src/features/patients/types/**,src/features/patients/utils/**,src/features/patients/schemas/**,src/features/patients/api/**,src/features/patients/hooks/**',
    },
    {
        name: 'frontend-05-patients-pages-tools',
        include:
            'src/features/patients/pages/**,src/features/patients/components/odontogram/**,src/features/patients/components/AnthropometryBodySilhouette.tsx,src/features/patients/components/PatientAccessGrantsModal.tsx',
    },
    {
        name: 'frontend-06-patients-components',
        include:
            'src/features/patients/components/clinical-evolutions/**,src/features/patients/components/clinical-profile/**,src/features/patients/components/documents/**,src/features/patients/components/form/**',
    },
    {
        name: 'frontend-07-appointments-core-seasonal',
        include:
            'src/features/appointments/api/**,src/features/appointments/pages/**,src/features/appointments/schemas/**,src/features/appointments/utils/**,src/features/appointments/types.ts,src/features/seasonal/**',
    },
    {
        name: 'frontend-08-appointments-components',
        include: 'src/features/appointments/components/**',
    },
    {
        name: 'frontend-09-financial-core',
        include:
            'src/features/financial/api/**,src/features/financial/pages/**,src/features/financial/schemas/**,src/features/financial/types/**,src/features/financial/utils/**',
    },
    {
        name: 'frontend-10-financial-components-and-uploads',
        include: 'src/features/financial/components/**,src/features/uploads/**',
    },
];

const rawArgs = process.argv.slice(2);
const compress = rawArgs.includes('--compress');
const filters = rawArgs.filter((arg) => !arg.startsWith('--')).map((f) => f.toLowerCase());

const selected =
    filters.length > 0 ? CHUNKS.filter((c) => filters.some((f) => c.name.includes(f))) : CHUNKS;

if (selected.length === 0) {
    console.error(`Nenhum chunk encontrado para: ${filters.join(', ')}`);
    process.exit(1);
}

if (filters.length === 0) {
    rmSync(OUT_DIR, { recursive: true, force: true });
}
mkdirSync(OUT_DIR, { recursive: true });

const isWin = process.platform === 'win32';
const quoteWin = (arg) => (isWin && /[\s,*]/.test(arg) ? `"${arg}"` : arg);
const modeTag = compress ? ' [compress]' : '';
const results = [];

for (const chunk of selected) {
    const outFile = path.join(OUT_DIR, `${chunk.name}.xml`);
    const repomixArgs = [
        'repomix',
        '--style',
        'xml',
        '--no-file-summary',
        '--remove-comments',
        '--remove-empty-lines',
        ...(compress ? ['--compress'] : []),
        '--include',
        chunk.include,
        '--ignore',
        IGNORE,
        '-o',
        outFile,
    ];

    execFileSync('npx', repomixArgs.map(quoteWin), {
        stdio: 'inherit',
        shell: isWin,
    });

    const sizeKb = statSync(outFile).size / 1024;
    const isLarge = sizeKb > WARN_SIZE_KB;
    results.push({ outFile, sizeKb, isLarge });
}

console.log('\n--- Resumo dos dumps ---');
for (const { outFile, sizeKb, isLarge } of results) {
    const status = isLarge ? '⚠️  GRANDE (dividir)' : '✅ OK';
    console.log(`${status}  ${outFile} (${sizeKb.toFixed(1)} KB)${modeTag}`);
}
