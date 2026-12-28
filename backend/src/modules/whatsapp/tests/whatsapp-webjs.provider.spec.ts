import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WhatsAppWebJsProvider } from '../providers/whatsapp-webjs.provider';

const tempDirs: string[] = [];

function makeTempDir(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whatsapp-provider-test-'));
    tempDirs.push(dir);
    return dir;
}

describe('[UNIT TEST]: Provider WhatsApp Web.js', () => {
    afterEach(() => {
        for (const dir of tempDirs.splice(0)) {
            fs.rmSync(dir, { recursive: true, force: true });
        }
    });

    it('remove o diretório da sessão local ao resetar a autenticação', async () => {
        const dataPath = makeTempDir();
        const sessionDir = path.join(dataPath, 'session-clinic-default');
        fs.mkdirSync(path.join(sessionDir, 'Default'), { recursive: true });
        fs.writeFileSync(path.join(sessionDir, 'Default', 'cache.tmp'), 'conteudo antigo');

        const provider = new WhatsAppWebJsProvider({ clientId: 'clinic-default', dataPath });
        await provider.resetAuthSession();

        expect(fs.existsSync(sessionDir)).toBe(false);
    });

    it('não falha quando o diretório da sessão ainda não existe', async () => {
        const dataPath = makeTempDir();
        const provider = new WhatsAppWebJsProvider({ clientId: 'clinic-default', dataPath });

        await expect(provider.resetAuthSession()).resolves.toBeUndefined();
    });
});
