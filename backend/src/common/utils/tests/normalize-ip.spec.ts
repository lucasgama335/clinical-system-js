import { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { normalizeIpAddress, resolveRequestIp, resolveRequiredRequestIp } from '../normalize-ip';

describe('[UNIT TEST]: Util - normalizeIpAddress / resolveRequestIp (Colunas inet)', () => {
    it('deve aceitar IPv4 e IPv6 válidos removendo espaços extras', () => {
        expect(normalizeIpAddress('  203.0.113.10  ')).toBe('203.0.113.10');
        expect(normalizeIpAddress('2001:db8::1')).toBe('2001:db8::1');
        expect(normalizeIpAddress('::1')).toBe('::1');
    });

    it('deve remover prefixo IPv4-mapped (::ffff:), portas anexas, colchetes e zone ID IPv6 (%iface)', () => {
        expect(normalizeIpAddress('::ffff:127.0.0.1')).toBe('127.0.0.1');
        expect(normalizeIpAddress('::FFFF:198.51.100.42')).toBe('198.51.100.42');
        expect(normalizeIpAddress('203.0.113.10:54321')).toBe('203.0.113.10');
        expect(normalizeIpAddress('[2001:db8::1]:443')).toBe('2001:db8::1');
        expect(normalizeIpAddress('[::1]')).toBe('::1');
        expect(normalizeIpAddress('fe80::1%eth0')).toBe('fe80::1');
    });

    it.each(['', '   ', 'unknown', 'not-an-ip', '999.999.999.999', '1.2.3.4, 5.6.7.8', null, undefined, 12345])(
        'SEGURANÇA (anti-22P02): deve retornar null para entradas inválidas (%o)',
        (invalidInput) => {
            expect(normalizeIpAddress(invalidInput)).toBeNull();
        },
    );

    it('resolveRequestIp deve fazer fallback de req.ip inválido para socket.remoteAddress válido', () => {
        const req = {
            ip: 'cabecalho-invalido',
            socket: { remoteAddress: '::ffff:192.168.0.25' },
        } as unknown as Request;

        expect(resolveRequestIp(req)).toBe('192.168.0.25');
        expect(resolveRequiredRequestIp(req)).toBe('192.168.0.25');
    });

    it('resolveRequiredRequestIp deve retornar "0.0.0.0" quando nem req.ip nem socket.remoteAddress forem IPs válidos', () => {
        const req = {
            ip: 'malformado',
            socket: { remoteAddress: '' },
        } as unknown as Request;

        expect(resolveRequestIp(req)).toBeNull();
        expect(resolveRequiredRequestIp(req)).toBe('0.0.0.0');
    });
});
