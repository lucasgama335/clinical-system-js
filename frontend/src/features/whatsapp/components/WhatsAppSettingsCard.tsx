import { getApiErrorMessage } from '@/shared/api/httpClient';
import { Button } from '@/shared/components/ui/Button';
import { Input, Textarea } from '@/shared/components/ui/FormFields';
import { Switch } from '@/shared/components/ui/Switch';
import { useAppStore } from '@/shared/stores/appStore';
import { cn } from '@/shared/utils/cn';
import { ChevronDown, ChevronUp, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { useUpdateWhatsAppSettings, type UpdateWhatsAppSettingsPayload } from '../api/whatsappApi';
import type { WhatsappSessionView } from '../schemas/whatsappResponseSchemas';
import { WhatsAppLimitSlider } from './WhatsAppLimitSlider';
import { WhatsAppFormSection } from './WhatsAppPage';

const WEEKDAY_OPTIONS: readonly { key: string; label: string; shortLabel: string }[] = [
    { key: '1', label: 'Segunda-feira', shortLabel: 'Seg' },
    { key: '2', label: 'Terça-feira', shortLabel: 'Ter' },
    { key: '3', label: 'Quarta-feira', shortLabel: 'Qua' },
    { key: '4', label: 'Quinta-feira', shortLabel: 'Qui' },
    { key: '5', label: 'Sexta-feira', shortLabel: 'Sex' },
    { key: '6', label: 'Sábado', shortLabel: 'Sáb' },
    { key: '0', label: 'Domingo', shortLabel: 'Dom' },
];

interface WeekdayWindowForm {
    enabled: boolean;
    start: string;
    end: string;
}

interface SettingsFormState {
    clinicDisplayName: string;
    clinicContactPhone: string;
    googleReviewUrl: string;
    footerText: string;
    dailyLimit: number | null;
    hourlyLimit: number;
    dailyRecommendationLimit: number | null;
    dailyRecallLimit: number | null;
    minDelaySeconds: string;
    maxDelaySeconds: string;
    passiveOptOutEnabled: boolean;
    weekly: Record<string, WeekdayWindowForm>;
}

function buildSettingsForm(session: WhatsappSessionView): SettingsFormState {
    const weekly: Record<string, WeekdayWindowForm> = {};
    for (const day of WEEKDAY_OPTIONS) {
        const windows = session.settings.businessHours.weekly[day.key] ?? [];
        const first = windows[0];
        weekly[day.key] = {
            enabled: Boolean(first),
            start: first?.start ?? '08:00',
            end: first?.end ?? '18:00',
        };
    }
    return {
        clinicDisplayName: session.settings.clinicDisplayName ?? '',
        clinicContactPhone: session.settings.clinicContactPhone ?? '',
        googleReviewUrl: session.settings.googleReviewUrl ?? '',
        footerText: session.settings.footerText ?? '',
        dailyLimit: session.limits.daily,
        hourlyLimit: session.limits.hourly,
        dailyRecommendationLimit: session.limits.recommendation,
        dailyRecallLimit: session.limits.recall,
        minDelaySeconds: String(session.pacing.minDelaySeconds),
        maxDelaySeconds: String(session.pacing.maxDelaySeconds),
        passiveOptOutEnabled: session.settings.passiveOptOutEnabled,
        weekly,
    };
}

interface WhatsAppSettingsCardProps {
    session: WhatsappSessionView;
    expanded: boolean;
    onToggle: () => void;
    className?: string;
}

export function WhatsAppSettingsCard({
    session,
    expanded,
    onToggle,
    className,
}: WhatsAppSettingsCardProps) {
    const addToast = useAppStore((s) => s.addToast);
    const updateSettingsMutation = useUpdateWhatsAppSettings();
    const [form, setForm] = useState<SettingsFormState>(() => buildSettingsForm(session));

    const handleSaveSettings = async () => {
        const numericFields: Array<[string, string, number]> = [
            ['Intervalo mínimo (s)', form.minDelaySeconds, 5],
            ['Intervalo máximo (s)', form.maxDelaySeconds, 6],
        ];
        const parsed: Record<string, number> = {};
        for (const [label, raw, min] of numericFields) {
            const value = Number(raw);
            if (!Number.isFinite(value) || value < min) {
                addToast({
                    variant: 'error',
                    title: 'Valor inválido',
                    description: `${label}: informe um número maior ou igual a ${min}.`,
                });
                return;
            }
            parsed[label] = value;
        }

        const weekly: Record<string, Array<{ start: string; end: string }>> = {};
        for (const day of WEEKDAY_OPTIONS) {
            const window = form.weekly[day.key];
            if (window.enabled) {
                if (window.start >= window.end) {
                    addToast({
                        variant: 'error',
                        title: 'Horário inválido',
                        description: `Em ${day.label.toLowerCase()}, o horário final precisa ser depois do inicial.`,
                    });
                    return;
                }
                weekly[day.key] = [{ start: window.start, end: window.end }];
            } else {
                weekly[day.key] = [];
            }
        }

        const payload: UpdateWhatsAppSettingsPayload = {
            clinicDisplayName: form.clinicDisplayName.trim() || null,
            clinicContactPhone: form.clinicContactPhone.trim() || null,
            googleReviewUrl: form.googleReviewUrl.trim() || null,
            footerText: form.footerText.trim() || null,
            dailyLimit: form.dailyLimit,
            hourlyLimit: form.hourlyLimit,
            dailyRecommendationLimit: form.dailyRecommendationLimit,
            dailyRecallLimit: form.dailyRecallLimit,
            minDelaySeconds: parsed['Intervalo mínimo (s)'],
            maxDelaySeconds: parsed['Intervalo máximo (s)'],
            passiveOptOutEnabled: form.passiveOptOutEnabled,
            businessHours: {
                timezone: session.settings.businessHours.timezone,
                holidays: session.settings.businessHours.holidays,
                weekly,
            },
        };

        try {
            const updated = await updateSettingsMutation.mutateAsync(payload);
            setForm(buildSettingsForm(updated));
            addToast({
                variant: 'success',
                title: 'Configurações salvas',
                description: 'As novas regras já valem para os próximos envios.',
            });
        } catch (error) {
            addToast({
                variant: 'error',
                title: 'Não foi possível salvar as configurações',
                description: getApiErrorMessage(error),
            });
        }
    };

    return (
        <section
            className={cn(
                'rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900',
                className,
            )}
        >
            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
                <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">
                        <Settings2 className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                            Configurações de envio e anti-banimento
                        </h2>
                        <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                            Dados da clínica, limites de envio, horários permitidos e opções de
                            privacidade.
                        </p>
                    </div>
                </div>
                <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={onToggle}
                    aria-expanded={expanded}
                    aria-controls="whatsapp-settings-panel"
                    leftIcon={
                        expanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )
                    }
                    className="self-start shrink-0"
                >
                    {expanded ? 'Recolher' : 'Expandir configurações'}
                </Button>
            </div>

            {expanded && (
                <div
                    id="whatsapp-settings-panel"
                    className="space-y-5 border-t border-slate-100 p-5 sm:p-6 dark:border-slate-800"
                >
                    <WhatsAppFormSection
                        title="Dados da clínica"
                        description="Essas informações aparecem nas mensagens enviadas aos pacientes."
                    >
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                            <Input
                                label="Nome da clínica"
                                value={form.clinicDisplayName}
                                maxLength={120}
                                placeholder="Ex.: Clínica Vida"
                                helperText="Usado no lugar de {{clinica_nome}}."
                                onChange={(event) =>
                                    setForm({ ...form, clinicDisplayName: event.target.value })
                                }
                            />
                            <Input
                                label="Telefone de contato"
                                value={form.clinicContactPhone}
                                maxLength={30}
                                placeholder="Ex.: (11) 3333-4444"
                                helperText="Usado no lugar de {{clinica_telefone}}."
                                onChange={(event) =>
                                    setForm({ ...form, clinicContactPhone: event.target.value })
                                }
                            />
                        </div>

                        <Input
                            label="Link de avaliação do Google"
                            type="url"
                            value={form.googleReviewUrl}
                            maxLength={500}
                            placeholder="https://g.page/r/.../review"
                            helperText="Usado na mensagem de avaliação após a consulta. Sem o link, essa automação não envia."
                            onChange={(event) =>
                                setForm({ ...form, googleReviewUrl: event.target.value })
                            }
                        />

                        <Textarea
                            label="Rodapé das mensagens"
                            value={form.footerText}
                            maxLength={300}
                            rows={2}
                            placeholder="Mensagem automática da clínica. Este número não recebe respostas. Para falar conosco: (11) 3333-4444."
                            helperText="Acrescentado ao final de todas as mensagens. Recomendamos avisar que a mensagem é automática e informar o telefone da recepção."
                            onChange={(event) =>
                                setForm({ ...form, footerText: event.target.value })
                            }
                        />
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Limites de envio"
                        description="Defina os tetos de envio. Campos marcados como Ilimitado não aplicam limite próprio."
                    >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <WhatsAppLimitSlider
                                id="whatsapp-daily-limit"
                                label="Mensagens por dia"
                                description="Total de envios por dia."
                                value={form.dailyLimit}
                                min={0}
                                max={session.limits.maxDaily}
                                defaultValue={20}
                                unit="dia"
                                allowUnlimited
                                onChange={(value) => setForm({ ...form, dailyLimit: value })}
                            />
                            <WhatsAppLimitSlider
                                id="whatsapp-hourly-limit"
                                label="Mensagens por hora"
                                description="Envios em qualquer intervalo de 60 minutos."
                                value={form.hourlyLimit}
                                min={0}
                                max={30}
                                defaultValue={15}
                                unit="hora"
                                onChange={(value) =>
                                    setForm({ ...form, hourlyLimit: value ?? 15 })
                                }
                            />
                            <WhatsAppLimitSlider
                                id="whatsapp-recommendation-limit"
                                label="Recomendações por dia"
                                description="Aniversários, avaliações e campanhas."
                                value={form.dailyRecommendationLimit}
                                min={0}
                                max={100}
                                defaultValue={25}
                                unit="dia"
                                allowUnlimited
                                onChange={(value) =>
                                    setForm({ ...form, dailyRecommendationLimit: value })
                                }
                            />
                            <WhatsAppLimitSlider
                                id="whatsapp-recall-limit"
                                label="Retornos por dia"
                                description="Campanhas de retorno de pacientes."
                                value={form.dailyRecallLimit}
                                min={0}
                                max={100}
                                defaultValue={30}
                                unit="dia"
                                allowUnlimited
                                onChange={(value) =>
                                    setForm({ ...form, dailyRecallLimit: value })
                                }
                            />
                        </div>
                        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            Entre cada mensagem o sistema aguarda de {form.minDelaySeconds} a{' '}
                            {form.maxDelaySeconds} segundos e faz pausas automáticas a cada{' '}
                            {session.pacing.batchPauseEveryMin}–{session.pacing.batchPauseEveryMax}{' '}
                            envios para proteger o número da clínica.
                        </p>
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Horário de envio"
                        description="As mensagens só saem nos dias e horários marcados. Fora deles, ficam guardadas para o próximo horário disponível."
                    >
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {WEEKDAY_OPTIONS.map((day) => {
                                const window = form.weekly[day.key];
                                return (
                                    <div
                                        key={day.key}
                                        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900"
                                    >
                                        <div className="flex min-w-0 flex-1 items-center gap-2 sm:min-w-32 sm:flex-none">
                                            <Switch
                                                checked={window.enabled}
                                                onChange={(checked) =>
                                                    setForm({
                                                        ...form,
                                                        weekly: {
                                                            ...form.weekly,
                                                            [day.key]: {
                                                                ...window,
                                                                enabled: checked,
                                                            },
                                                        },
                                                    })
                                                }
                                                ariaLabel={`Ativar envios em ${day.label}`}
                                            />
                                            <span className="text-sm text-slate-700 dark:text-slate-200">
                                                <span className="sm:hidden">{day.shortLabel}</span>
                                                <span className="hidden sm:inline">
                                                    {day.label}
                                                </span>
                                            </span>
                                        </div>
                                        {window.enabled && (
                                            <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:flex sm:w-auto sm:flex-1 sm:justify-end">
                                                <span className="shrink-0 text-xs text-slate-400">
                                                    Das
                                                </span>
                                                <input
                                                    type="time"
                                                    aria-label={`Início em ${day.label}`}
                                                    value={window.start}
                                                    onChange={(event) =>
                                                        setForm({
                                                            ...form,
                                                            weekly: {
                                                                ...form.weekly,
                                                                [day.key]: {
                                                                    ...window,
                                                                    start: event.target.value,
                                                                },
                                                            },
                                                        })
                                                    }
                                                    className="min-h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-auto sm:flex-none"
                                                />
                                                <span className="shrink-0 text-xs text-slate-400">
                                                    às
                                                </span>
                                                <input
                                                    type="time"
                                                    aria-label={`Fim em ${day.label}`}
                                                    value={window.end}
                                                    onChange={(event) =>
                                                        setForm({
                                                            ...form,
                                                            weekly: {
                                                                ...form.weekly,
                                                                [day.key]: {
                                                                    ...window,
                                                                    end: event.target.value,
                                                                },
                                                            },
                                                        })
                                                    }
                                                    className="min-h-9 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-auto sm:flex-none"
                                                />
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Um horário por dia. Fuso horário:{' '}
                            <span className="font-mono">
                                {session.settings.businessHours.timezone}
                            </span>
                            .
                        </p>
                    </WhatsAppFormSection>

                    <WhatsAppFormSection
                        title="Privacidade e descadastro"
                        description="Como o paciente pode deixar de receber mensagens."
                    >
                        <div className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
                            <div>
                                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                    Cancelar recebimento respondendo à mensagem
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    Se o paciente responder PARAR, SAIR, CANCELAR ou STOP, ele é
                                    descadastrado automaticamente e não recebe mais mensagens. O
                                    sistema não responde a essas mensagens.
                                </p>
                            </div>
                            <Switch
                                checked={form.passiveOptOutEnabled}
                                onChange={(checked) =>
                                    setForm({ ...form, passiveOptOutEnabled: checked })
                                }
                                ariaLabel="Ativar cancelamento automático por resposta"
                            />
                        </div>
                    </WhatsAppFormSection>

                    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end dark:border-slate-800">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setForm(buildSettingsForm(session))}
                            disabled={updateSettingsMutation.isPending}
                        >
                            Descartar alterações
                        </Button>
                        <Button
                            type="button"
                            onClick={() => void handleSaveSettings()}
                            loading={updateSettingsMutation.isPending}
                        >
                            Salvar alterações
                        </Button>
                    </div>
                </div>
            )}
        </section>
    );
}
