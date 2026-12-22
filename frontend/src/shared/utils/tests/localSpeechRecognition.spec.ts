import {
    installSpeechRecognitionMock,
    type SpeechRecognitionMockHandle,
} from '@/test/speechRecognitionMock';
import { LocalSpeechDictation, type LocalSpeechDictationOptions } from '../localSpeechRecognition';
import { afterEach, describe, expect, it, vi } from 'vitest';

function createHarness(options: LocalSpeechDictationOptions = {}) {
    const onCapabilityChange = vi.fn();
    const onStatusChange = vi.fn();
    const onInterim = vi.fn();
    const onElapsed = vi.fn();
    const onFinal = vi.fn();
    const onError = vi.fn();
    const onTimeLimit = vi.fn();
    const controller = new LocalSpeechDictation(
        { restartDelayMs: 100, stopFallbackMs: 500, ...options },
        {
            onCapabilityChange,
            onStatusChange,
            onInterim,
            onElapsed,
            onFinal,
            onError,
            onTimeLimit,
        },
    );
    return {
        controller,
        onCapabilityChange,
        onStatusChange,
        onInterim,
        onElapsed,
        onFinal,
        onError,
        onTimeLimit,
    };
}

describe('[UNIT TEST]: LocalSpeechDictation (STT nativo local)', () => {
    let mock: SpeechRecognitionMockHandle | null = null;

    afterEach(() => {
        mock?.restore();
        mock = null;
        vi.useRealTimers();
    });

    it('fica indisponível quando o navegador não expõe SpeechRecognition', async () => {
        const harness = createHarness();

        await harness.controller.checkCapability();

        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('unsupported');
        await expect(harness.controller.start()).resolves.toBe(false);
    });

    it('exige contexto seguro (HTTPS) antes de consultar a disponibilidade', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available', secureContext: false });
        const harness = createHarness();

        await harness.controller.checkCapability();

        expect(mock.available).not.toHaveBeenCalled();
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('unsupported');
    });

    it('fica indisponível quando o pacote pt-BR não é suportado pelo dispositivo', async () => {
        mock = installSpeechRecognitionMock({ availability: 'unavailable' });
        const harness = createHarness();

        await harness.controller.checkCapability();

        expect(mock.available).toHaveBeenNthCalledWith(1, {
            langs: ['pt-BR'],
            quality: 'dictation',
            processLocally: true,
        });
        expect(mock.available).toHaveBeenNthCalledWith(2, {
            langs: ['pt-BR'],
            quality: 'command',
            processLocally: true,
        });
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('unsupported');
    });

    it('cai para o nível command quando o dispositivo só expõe o pacote básico', async () => {
        mock = installSpeechRecognitionMock({
            availableImpl: async (options) =>
                options.quality === 'command' ? 'downloadable' : 'unavailable',
        });
        const harness = createHarness();

        await harness.controller.checkCapability();
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('ready');
        expect(mock.available).toHaveBeenCalledTimes(2);

        const startPromise = harness.controller.start();
        expect(mock.install).toHaveBeenCalledWith({
            langs: ['pt-BR'],
            processLocally: true,
        });
        await expect(startPromise).resolves.toBe(true);

        expect(mock.instances).toHaveLength(1);
        expect(mock.instances[0].lang).toBe('pt-BR');
        expect(mock.instances[0].processLocally).toBe(true);

        harness.controller.stop();
        mock.instances[0].emitEnd();
        await expect(harness.controller.start()).resolves.toBe(true);
        expect(mock.install).toHaveBeenCalledTimes(1);
        expect(mock.available).toHaveBeenCalledTimes(2);
    });

    it('conclui o preparo quando o modelo fica disponível mesmo sem o install resolver', async () => {
        vi.useFakeTimers();
        let availableCalls = 0;
        mock = installSpeechRecognitionMock({
            availableImpl: async () => {
                availableCalls += 1;
                return availableCalls === 1 ? 'downloadable' : 'available';
            },
            installImpl: () => new Promise<boolean>(() => undefined),
        });
        const harness = createHarness({ installPollIntervalMs: 100, installTimeoutMs: 5000 });
        await harness.controller.checkCapability();
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('ready');

        const startPromise = harness.controller.start();
        expect(mock.install).toHaveBeenCalledTimes(1);
        expect(mock.instances).toHaveLength(0);

        await vi.advanceTimersByTimeAsync(100);
        await expect(startPromise).resolves.toBe(true);

        expect(mock.instances).toHaveLength(1);
        expect(mock.instances[0].processLocally).toBe(true);
        expect(harness.onError).not.toHaveBeenCalled();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('listening');
    });

    it('informa erro recuperável quando o preparo excede o tempo máximo', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({
            availability: 'downloadable',
            installImpl: () => new Promise<boolean>(() => undefined),
        });
        const harness = createHarness({ installPollIntervalMs: 100, installTimeoutMs: 1000 });
        await harness.controller.checkCapability();

        const startPromise = harness.controller.start();
        await vi.advanceTimersByTimeAsync(1000);
        await expect(startPromise).resolves.toBe(false);

        expect(harness.onError).toHaveBeenCalledTimes(1);
        expect(harness.onError).toHaveBeenCalledWith('install-timeout');
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
        expect(mock.instances).toHaveLength(0);
    });

    it('inicia o reconhecimento exigindo processamento local em pt-BR', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness();

        await harness.controller.checkCapability();
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('ready');

        await expect(harness.controller.start()).resolves.toBe(true);

        const instance = mock.instances[0];
        expect(instance.lang).toBe('pt-BR');
        expect(instance.processLocally).toBe(true);
        expect(instance.continuous).toBe(true);
        expect(instance.interimResults).toBe(true);
        expect(instance.maxAlternatives).toBe(1);
        expect(instance.unspokenPunctuation).toBe(true);
        expect(instance.start).toHaveBeenCalledTimes(1);
        expect(mock.install).not.toHaveBeenCalled();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('listening');
    });

    it('instala o pacote de idioma no primeiro uso, ainda dentro do clique', async () => {
        mock = installSpeechRecognitionMock({ availability: 'downloadable' });
        const harness = createHarness();

        await harness.controller.checkCapability();
        expect(harness.onCapabilityChange).toHaveBeenLastCalledWith('ready');

        const startPromise = harness.controller.start();
        expect(mock.install).toHaveBeenCalledTimes(1);
        expect(mock.install).toHaveBeenCalledWith({
            langs: ['pt-BR'],
            quality: 'dictation',
            processLocally: true,
        });
        await expect(startPromise).resolves.toBe(true);

        expect(mock.instances).toHaveLength(1);
        expect(mock.instances[0].processLocally).toBe(true);

        harness.controller.stop();
        mock.instances[0].emitEnd();
        await expect(harness.controller.start()).resolves.toBe(true);
        expect(mock.install).toHaveBeenCalledTimes(1);
    });

    it('informa erro e não inicia quando a instalação do pacote falha', async () => {
        mock = installSpeechRecognitionMock({
            availability: 'downloadable',
            installImpl: async () => false,
        });
        const harness = createHarness();

        await harness.controller.checkCapability();
        await expect(harness.controller.start()).resolves.toBe(false);

        expect(harness.onError).toHaveBeenCalledWith('language-pack-unavailable');
        expect(mock.instances).toHaveLength(0);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
    });

    it('cancelar durante o preparo do pacote impede o início posterior', async () => {
        let resolveInstall: (value: boolean) => void = () => undefined;
        const installPromise = new Promise<boolean>((resolve) => {
            resolveInstall = resolve;
        });
        mock = installSpeechRecognitionMock({
            availability: 'downloadable',
            installImpl: () => installPromise,
        });
        const harness = createHarness();

        await harness.controller.checkCapability();
        const startPromise = harness.controller.start();
        expect(mock.install).toHaveBeenCalledTimes(1);

        harness.controller.abort();
        resolveInstall(true);

        await expect(startPromise).resolves.toBe(false);
        expect(mock.instances).toHaveLength(0);
        expect(harness.onError).not.toHaveBeenCalled();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
    });

    it('acumula resultados finais sem duplicar e publica o texto interino', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness();
        await harness.controller.checkCapability();
        await harness.controller.start();
        const instance = mock.instances[0];

        instance.emitResults(
            [
                { transcript: 'paciente relata dor', isFinal: true },
                { transcript: 'há', isFinal: false },
            ],
            0,
        );
        expect(harness.onFinal).toHaveBeenCalledTimes(1);
        expect(harness.onFinal).toHaveBeenCalledWith('paciente relata dor');
        expect(harness.onInterim).toHaveBeenLastCalledWith('há');

        instance.emitResults(
            [
                { transcript: 'paciente relata dor', isFinal: true },
                { transcript: 'há três dias', isFinal: true },
            ],
            1,
        );
        expect(harness.onFinal).toHaveBeenCalledTimes(2);
        expect(harness.onFinal).toHaveBeenLastCalledWith('há três dias');
        expect(harness.onInterim).toHaveBeenLastCalledWith('');
    });

    it('entrega o resultado final pendente ao parar e só então volta para idle', async () => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness();
        await harness.controller.checkCapability();
        await harness.controller.start();
        const instance = mock.instances[0];

        harness.controller.stop();
        expect(instance.stop).toHaveBeenCalledTimes(1);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('stopping');

        instance.emitResults([{ transcript: 'texto final', isFinal: true }], 0);
        expect(harness.onFinal).toHaveBeenCalledWith('texto final');
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('stopping');

        instance.emitEnd();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
        expect(harness.onElapsed).toHaveBeenLastCalledWith(0);
    });

    it('finaliza a sessão se o navegador não enviar o evento end após parar', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness({ stopFallbackMs: 500 });
        await harness.controller.checkCapability();
        await harness.controller.start();

        harness.controller.stop();
        vi.advanceTimersByTime(499);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('stopping');
        vi.advanceTimersByTime(1);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
    });

    it('reinicia a escuta automaticamente quando a sessão termina sozinha', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness({ restartDelayMs: 100 });
        await harness.controller.checkCapability();
        await harness.controller.start();
        expect(mock.instances).toHaveLength(1);

        mock.instances[0].emitEnd();
        vi.advanceTimersByTime(99);
        expect(mock.instances).toHaveLength(1);

        vi.advanceTimersByTime(1);
        expect(mock.instances).toHaveLength(2);
        expect(mock.instances[1].processLocally).toBe(true);
        expect(mock.instances[1].start).toHaveBeenCalledTimes(1);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('listening');

        mock.instances[1].emitResults([{ transcript: 'continuação', isFinal: true }], 0);
        expect(harness.onFinal).toHaveBeenCalledWith('continuação');
    });

    it('trata no-speech como evento não fatal e retoma a escuta', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness({ restartDelayMs: 100 });
        await harness.controller.checkCapability();
        await harness.controller.start();

        mock.instances[0].emitError('no-speech');
        expect(harness.onError).not.toHaveBeenCalled();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('listening');

        vi.advanceTimersByTime(100);
        expect(mock.instances).toHaveLength(2);
        expect(harness.onError).not.toHaveBeenCalled();
    });

    it.each([
        ['not-allowed', 'permission-denied'],
        ['audio-capture', 'no-microphone'],
        ['service-not-allowed', 'language-pack-unavailable'],
        ['language-not-supported', 'language-pack-unavailable'],
        ['network', 'generic'],
    ] as const)('mapeia o erro %s para %s e encerra a sessão', async (error, code) => {
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness();
        await harness.controller.checkCapability();
        await harness.controller.start();

        mock.instances[0].emitError(error);

        expect(harness.onError).toHaveBeenCalledTimes(1);
        expect(harness.onError).toHaveBeenCalledWith(code);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
    });

    it('interrompe o ditado ao atingir o tempo máximo, mantendo o texto já entregue', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness({ maxDurationMs: 3000, elapsedTickMs: 1000 });
        await harness.controller.checkCapability();
        await harness.controller.start();
        const instance = mock.instances[0];

        instance.emitResults([{ transcript: 'texto parcial', isFinal: true }], 0);

        vi.advanceTimersByTime(2000);
        expect(harness.onTimeLimit).not.toHaveBeenCalled();

        vi.advanceTimersByTime(1000);
        expect(harness.onTimeLimit).toHaveBeenCalledTimes(1);
        expect(instance.stop).toHaveBeenCalledTimes(1);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('stopping');
        expect(harness.onFinal).toHaveBeenCalledWith('texto parcial');

        instance.emitEnd();
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('idle');
    });

    it('não reinicia nem dispara callbacks depois de dispose', async () => {
        vi.useFakeTimers();
        mock = installSpeechRecognitionMock({ availability: 'available' });
        const harness = createHarness({ restartDelayMs: 100 });
        await harness.controller.checkCapability();
        await harness.controller.start();
        const instance = mock.instances[0];

        harness.controller.dispose();
        expect(instance.abort).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1000);
        expect(mock.instances).toHaveLength(1);
        expect(harness.onStatusChange).toHaveBeenLastCalledWith('listening');
    });
});
