import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Loader2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    buildTvPanelStreamUrl,
    fetchTvPanelSnapshot,
    getTvPairingStatus,
    isTvDeviceUnauthorizedError,
    requestTvPairing,
} from '../api/tvPanelPublicApi';
import { TvDisplayScreen } from '../components/TvDisplayScreen';
import { TvPairingScreen } from '../components/TvPairingScreen';
import type { TvPairingRequestResult, TvPanelSnapshot } from '../types';
import {
    enterFullscreen,
    requestScreenWakeLock,
    releaseScreenWakeLock,
    TvAnnouncer,
} from '../utils/tvRuntime';

type Phase = 'boot' | 'pairing' | 'paired';
type ConnectionStatus = 'online' | 'reconnecting' | 'offline';

interface PairingUiState {
    status: 'loading' | 'pending' | 'expired' | 'error';
    request: TvPairingRequestResult | null;
    error: string | null;
}

export function TvPanelPage() {
    const [phase, setPhase] = useState<Phase>('boot');
    const [snapshot, setSnapshot] = useState<TvPanelSnapshot | null>(null);
    const [connection, setConnection] = useState<ConnectionStatus>('offline');
    const [audioArmed, setAudioArmed] = useState(false);
    const [clockMs, setClockMs] = useState(() => Date.now());
    const [bootError, setBootError] = useState<string | null>(null);
    const [bootRetryNonce, setBootRetryNonce] = useState(0);
    const [pairingNotice, setPairingNotice] = useState<string | null>(null);
    const [pairingState, setPairingState] = useState<PairingUiState>({
        status: 'loading',
        request: null,
        error: null,
    });

    const announcerRef = useRef<TvAnnouncer | null>(null);
    const audioArmedRef = useRef(false);
    const serverOffsetRef = useRef(0);
    const callTrackingInitializedRef = useRef(false);
    const seenCallKeysRef = useRef<Set<string>>(new Set());
    const syncInFlightRef = useRef(false);
    const syncPendingRef = useRef(false);
    const sessionEpochRef = useRef(0);

    useEffect(() => {
        announcerRef.current = new TvAnnouncer();
        const previousTitle = document.title;
        document.title = 'Painel de Chamadas';
        return () => {
            announcerRef.current?.dispose();
            announcerRef.current = null;
            document.title = previousTitle;
            void releaseScreenWakeLock();
        };
    }, []);

    useEffect(() => {
        const intervalId = window.setInterval(() => setClockMs(Date.now()), 1000);
        return () => window.clearInterval(intervalId);
    }, []);

    const applySnapshot = useCallback((nextSnapshot: TvPanelSnapshot) => {
        const orderedCalls = [...nextSnapshot.recentCalls].reverse();
        if (nextSnapshot.currentCall) {
            orderedCalls.push(nextSnapshot.currentCall);
        }
        const seen = seenCallKeysRef.current;
        const callKey = (call: { id: string; callCount: number }) => `${call.id}:${call.callCount}`;

        if (!callTrackingInitializedRef.current) {
            callTrackingInitializedRef.current = true;
            for (const call of orderedCalls) {
                seen.add(callKey(call));
            }
        } else {
            const newCalls: typeof orderedCalls = [];
            for (const call of orderedCalls) {
                const key = callKey(call);
                if (!seen.has(key)) {
                    seen.add(key);
                    newCalls.push(call);
                }
            }
            if (seen.size > 200) {
                const recentKeys = [...seen].slice(-100);
                seen.clear();
                for (const key of recentKeys) seen.add(key);
            }
            if (audioArmedRef.current && announcerRef.current) {
                for (const call of newCalls) {
                    announcerRef.current.enqueue(nextSnapshot.panel, call);
                }
            }
        }

        const parsedServerTime = Date.parse(nextSnapshot.serverTime);
        if (Number.isFinite(parsedServerTime)) {
            serverOffsetRef.current = parsedServerTime - Date.now();
        }
        setSnapshot(nextSnapshot);
    }, []);

    const handleUnauthorized = useCallback((message: string) => {
        sessionEpochRef.current += 1;
        syncPendingRef.current = false;
        announcerRef.current?.clear();
        callTrackingInitializedRef.current = false;
        seenCallKeysRef.current.clear();
        setSnapshot(null);
        setConnection('offline');
        setPairingNotice(message);
        setPairingState({ status: 'loading', request: null, error: null });
        setPhase('pairing');
    }, []);

    const syncSnapshot = useCallback(async () => {
        if (syncInFlightRef.current) {
            syncPendingRef.current = true;
            return;
        }
        const epoch = sessionEpochRef.current;
        syncInFlightRef.current = true;
        try {
            const nextSnapshot = await fetchTvPanelSnapshot();
            if (epoch !== sessionEpochRef.current) {
                return;
            }
            applySnapshot(nextSnapshot);
            setConnection('online');
        } catch (error) {
            if (epoch !== sessionEpochRef.current) {
                return;
            }
            if (isTvDeviceUnauthorizedError(error)) {
                handleUnauthorized('Esta TV foi desconectada do painel. Gere um novo pareamento.');
            } else {
                setConnection('reconnecting');
            }
        } finally {
            syncInFlightRef.current = false;
            if (syncPendingRef.current && epoch === sessionEpochRef.current) {
                syncPendingRef.current = false;
                void syncSnapshot();
            }
        }
    }, [applySnapshot, handleUnauthorized]);

    // Boot: tenta reconectar com o cookie de dispositivo existente.
    useEffect(() => {
        let cancelled = false;
        const boot = async () => {
            try {
                const nextSnapshot = await fetchTvPanelSnapshot();
                if (cancelled) return;
                applySnapshot(nextSnapshot);
                setBootError(null);
                setPairingNotice(null);
                setConnection('online');
                setPhase('paired');
            } catch (error) {
                if (cancelled) return;
                if (isTvDeviceUnauthorizedError(error)) {
                    setPairingNotice(null);
                    setPhase('pairing');
                    return;
                }
                setBootError(getApiErrorMessage(error));
            }
        };
        void boot();
        return () => {
            cancelled = true;
        };
    }, [bootRetryNonce, applySnapshot]);

    // Pareamento: solicita código, faz polling do status e, ao aprovar, conecta.
    useEffect(() => {
        if (phase !== 'pairing') return;
        let cancelled = false;
        let pollTimer: number | null = null;
        let retryTimer: number | null = null;
        let currentRequest: TvPairingRequestResult | null = null;

        const clearTimer = (timer: number | null) => {
            if (timer !== null) window.clearTimeout(timer);
        };

        const schedulePoll = () => {
            pollTimer = window.setTimeout(() => {
                void pollStatus();
            }, 3000);
        };

        const createRequest = async () => {
            setPairingState({ status: 'loading', request: null, error: null });
            try {
                const request = await requestTvPairing();
                if (cancelled) return;
                currentRequest = request;
                setPairingState({ status: 'pending', request, error: null });
                schedulePoll();
            } catch (error) {
                if (cancelled) return;
                setPairingState({
                    status: 'error',
                    request: null,
                    error: getApiErrorMessage(error),
                });
                retryTimer = window.setTimeout(() => {
                    void createRequest();
                }, 4000);
            }
        };

        const pollStatus = async () => {
            if (!currentRequest || cancelled) return;
            const request = currentRequest;
            try {
                const result = await getTvPairingStatus(request.pairingId);
                if (cancelled) return;
                if (result.status === 'approved') {
                    try {
                        const nextSnapshot = await fetchTvPanelSnapshot();
                        if (cancelled) return;
                        callTrackingInitializedRef.current = false;
                        seenCallKeysRef.current.clear();
                        applySnapshot(nextSnapshot);
                        setPairingNotice(null);
                        setConnection('online');
                        setPhase('paired');
                        return;
                    } catch (error) {
                        if (cancelled) return;
                        if (isTvDeviceUnauthorizedError(error)) {
                            setPairingState((prev) => ({ ...prev, status: 'pending' }));
                        }
                        schedulePoll();
                        return;
                    }
                }
                if (result.status === 'expired') {
                    setPairingState((prev) => ({
                        ...prev,
                        status: 'expired',
                        request: prev.request,
                    }));
                    retryTimer = window.setTimeout(() => {
                        void createRequest();
                    }, 1500);
                    return;
                }
                schedulePoll();
            } catch (error) {
                if (cancelled) return;
                setPairingState((prev) => ({
                    ...prev,
                    status: prev.request ? prev.status : 'error',
                    error: prev.request ? prev.error : getApiErrorMessage(error),
                }));
                schedulePoll();
            }
        };

        void createRequest();

        return () => {
            cancelled = true;
            clearTimer(pollTimer);
            clearTimer(retryTimer);
        };
    }, [phase, applySnapshot]);

    // Tempo real: SSE + ressincronização periódica fail-open com reconexão automática após CLOSED.
    useEffect(() => {
        if (phase !== 'paired') return;
        let cancelled = false;
        let source: EventSource | null = null;
        let reconnectTimer: number | null = null;
        let reconnectDelayMs = 2000;

        const requestSync = () => {
            if (!cancelled) void syncSnapshot();
        };
        const handleRevoked = () => {
            if (cancelled) return;
            handleUnauthorized('Esta TV foi revogada do painel. Gere um novo pareamento.');
        };

        const connectStream = () => {
            if (cancelled) return;
            const currentSource = new EventSource(buildTvPanelStreamUrl(), {
                withCredentials: true,
            });
            source = currentSource;

            currentSource.onopen = () => {
                if (cancelled || source !== currentSource) return;
                reconnectDelayMs = 2000;
                setConnection('online');
                requestSync();
            };
            currentSource.onerror = () => {
                if (cancelled || source !== currentSource) return;
                setConnection('reconnecting');
                requestSync();
                if (currentSource.readyState === EventSource.CLOSED) {
                    currentSource.close();
                    source = null;
                    if (reconnectTimer !== null) {
                        window.clearTimeout(reconnectTimer);
                    }
                    const delay = reconnectDelayMs;
                    reconnectDelayMs = Math.min(reconnectDelayMs * 2, 30_000);
                    reconnectTimer = window.setTimeout(() => {
                        reconnectTimer = null;
                        connectStream();
                    }, delay);
                }
            };
            currentSource.addEventListener('panel.called', requestSync);
            currentSource.addEventListener('panel.updated', requestSync);
            currentSource.addEventListener('panel.config_changed', requestSync);
            currentSource.addEventListener('panel.revoked', handleRevoked);
        };

        connectStream();

        const pollId = window.setInterval(requestSync, 15000);
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') requestSync();
        };
        document.addEventListener('visibilitychange', handleVisibility);
        window.addEventListener('online', requestSync);
        window.addEventListener('focus', requestSync);

        return () => {
            cancelled = true;
            sessionEpochRef.current += 1;
            syncPendingRef.current = false;
            if (reconnectTimer !== null) {
                window.clearTimeout(reconnectTimer);
            }
            source?.close();
            source = null;
            window.clearInterval(pollId);
            document.removeEventListener('visibilitychange', handleVisibility);
            window.removeEventListener('online', requestSync);
            window.removeEventListener('focus', requestSync);
        };
    }, [phase, syncSnapshot, handleUnauthorized]);

    // Wake Lock: reativa quando a aba volta a ficar visível.
    useEffect(() => {
        if (!audioArmed) return;
        const handleVisibility = () => {
            if (document.visibilityState === 'visible') void requestScreenWakeLock();
        };
        document.addEventListener('visibilitychange', handleVisibility);
        return () => document.removeEventListener('visibilitychange', handleVisibility);
    }, [audioArmed]);

    const handleActivate = useCallback(async () => {
        await announcerRef.current?.arm();
        audioArmedRef.current = true;
        setAudioArmed(true);
        void enterFullscreen();
        void requestScreenWakeLock();
    }, []);

    if (phase === 'boot') {
        return (
            <div className="flex min-h-screen w-full flex-col items-center justify-center gap-4 bg-[radial-gradient(circle_at_50%_20%,#1e293b_0%,#020617_70%)] px-6 text-center text-slate-100">
                {bootError ? (
                    <>
                        <RefreshCw className="h-10 w-10 text-amber-400" aria-hidden="true" />
                        <div className="space-y-1">
                            <h1 className="font-display text-xl font-bold text-white">
                                Não foi possível conectar ao painel
                            </h1>
                            <p className="max-w-md text-sm text-slate-300">{bootError}</p>
                        </div>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                                setBootError(null);
                                setPhase('boot');
                                setBootRetryNonce((value) => value + 1);
                            }}
                        >
                            Tentar novamente
                        </Button>
                    </>
                ) : (
                    <>
                        <Loader2 className="h-9 w-9 animate-spin text-sky-400" aria-hidden="true" />
                        <p className="text-sm text-slate-300">
                            Conectando ao painel de chamadas...
                        </p>
                    </>
                )}
            </div>
        );
    }

    if (phase === 'pairing' || !snapshot) {
        return (
            <TvPairingScreen
                status={pairingState.status}
                request={pairingState.request}
                error={pairingState.error}
                notice={pairingNotice}
            />
        );
    }

    const displayNow = new Date(clockMs + serverOffsetRef.current);
    return (
        <TvDisplayScreen
            snapshot={snapshot}
            now={displayNow}
            connection={connection}
            audioArmed={audioArmed}
            onActivate={handleActivate}
        />
    );
}
