import { describe, expect, it } from 'vitest';
import { escapeHtml } from '../escape-html';

describe('[UNIT TEST]: Util - Escape HTML', () => {
    it('deve escapar caracteres especiais HTML para prevenir injeção em e-mails', () => {
        const malicious = `<script>alert("xss" & 'test')</script>`;

        expect(escapeHtml(malicious)).toBe('&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;test&#39;)&lt;/script&gt;');
    });

    it('deve manter textos comuns inalterados', () => {
        expect(escapeHtml('Maria Silva')).toBe('Maria Silva');
        expect(escapeHtml('')).toBe('');
    });
});
