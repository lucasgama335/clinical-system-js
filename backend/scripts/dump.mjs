/* eslint-disable no-undef */
// scripts/dump-backend.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.join('dumps');
const MAX_KB = 85;

const IGNORE_PATTERNS = ['**/*.spec.ts', '**/*.test.ts', '**/tests/**', '**/__tests__/**', '**/in-memory-*.ts', '**/*.d.ts', '!src/@types/**/*.d.ts'].join(',');

const CHUNKS = [
    {
        name: 'backend-01-core.xml',
        include: ['src/@types/**', 'src/common/**', 'src/env/**', 'src/instrument.ts', 'src/routes.ts', 'src/server.ts', 'src/worker.ts'],
    },
    {
        name: 'backend-02-database.xml',
        include: ['src/database/**'],
    },
    {
        name: 'backend-03-auth-compliance.xml',
        include: ['src/modules/authentication/**', 'src/modules/consents/**', 'src/modules/audit-logs/**', 'src/modules/uploads/**'],
    },
    {
        name: 'backend-04-patients-core.xml',
        include: [
            'src/modules/patients/registration/**',
            'src/modules/patients/timeline/**',
            'src/modules/patients/grants/**',
            'src/modules/patients/shared/**',
            'src/modules/patients/patients.composition.ts',
            'src/modules/patients/patients.limiters.ts',
            'src/modules/patients/patients.routes.ts',
        ],
    },
    {
        name: 'backend-05-patients-evolutions-profile.xml',
        include: ['src/modules/patients/clinical-evolutions/**', 'src/modules/patients/clinical-profile/**'],
    },
    {
        name: 'backend-06-patients-docs-tools.xml',
        include: ['src/modules/patients/documents/**', 'src/modules/patients/odontogram/**', 'src/modules/patients/anthropometry/**'],
    },
    {
        name: 'backend-07-appointments.xml',
        include: ['src/modules/appointments/**'],
    },
    {
        name: 'backend-08-users-access.xml',
        include: ['src/modules/users/**', 'src/modules/user-access/**', 'src/modules/departments/**', 'src/modules/permissions/**'],
    },
    {
        name: 'backend-09-financial.xml',
        include: ['src/modules/financial/**'],
    },
];

fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const results = [];

for (const chunk of CHUNKS) {
    const outFile = path.join(OUT_DIR, chunk.name);
    const args = [
        '--yes',
        'repomix',
        '--style',
        'xml',
        '--remove-comments',
        '--remove-empty-lines',
        '--include',
        chunk.include.join(','),
        '--ignore',
        IGNORE_PATTERNS,
        '--output',
        outFile,
    ];

    execFileSync(npxCmd, args, {
        stdio: 'inherit',
        shell: process.platform === 'win32',
    });

    const sizeBytes = fs.statSync(outFile).size;
    const sizeKb = +(sizeBytes / 1024).toFixed(1);
    results.push({ name: chunk.name, sizeKb, ok: sizeKb <= MAX_KB });
}

console.log('\nResumo do dump do backend:');
for (const r of results) {
    const status = r.ok ? 'OK' : `ACIMA DE ${MAX_KB} KB (dividir)`;
    console.log(`  ${r.name.padEnd(44)} ${String(r.sizeKb).padStart(6)} KB  [${status}]`);
}

if (results.some((r) => !r.ok)) {
    process.exitCode = 1;
}
